import { computed, ref, type Ref } from 'vue';
import { open } from '@tauri-apps/plugin-dialog';
import { createClientId } from './api';
import type {
  ConversionTask,
  DownloadDocument,
  DownloadImageFilter,
  DownloadImageItem,
  DownloadTaskImage,
  MarkdownImage,
  ScannedMarkdown,
  TaskDocumentProgress,
  TaskKind,
  TaskProgressStatus,
} from './types';
import { t } from '../../i18n';
import { localizeBackendText } from '../../i18n/errorText';
import { taskFailureDetail } from './taskProgress';
import type { WorkspaceStorage } from './workspaceStorage';

type WorkspaceRequest = <T>(path: string, options?: RequestInit) => Promise<T>;

export const DOWNLOAD_WORKSPACE_STORAGE_KEY = 'picbed_download_workspace';
const LEGACY_DOWNLOAD_DIR_STORAGE_KEY = 'picbed_download_target_dir';

type DownloadTaskData = {
  task: ConversionTask;
  documents?: TaskDocumentProgress[];
  images?: DownloadTaskImage[];
  resumable?: boolean;
};

type PersistedDownloadWorkspace = {
  documents: DownloadDocument[];
  items?: DownloadImageItem[];
  targetDir: string;
  activeTaskId?: number;
  savedAt: number;
};

type DownloadWorkspaceDeps = {
  request: WorkspaceRequest;
  storage: WorkspaceStorage;
  showMessage: (text: string) => void;
  showError: (text: string) => void;
  loading: Ref<boolean>;
  startTaskProgress: (input: { title: string; message: string; total: number; detail?: string; detailKey?: string; detailParams?: Record<string, string | number>; imageTotal?: number; taskId?: number; taskKind?: TaskKind }) => void;
  updateTaskProgress: (input: {
    message?: string;
    detail?: string;
    detailKey?: string;
    detailParams?: Record<string, string | number>;
    current?: number;
    total?: number;
    success?: number;
    partial?: number;
    failed?: number;
    skipped?: number;
    documents?: TaskDocumentProgress[];
    taskId?: number;
    taskKind?: TaskKind;
    resumable?: boolean;
  }) => void;
  finishTaskProgress: (input: { status: Exclude<TaskProgressStatus, 'idle' | 'running'>; message: string; detail?: string; detailKey?: string; detailParams?: Record<string, string | number>; current?: number; resumable?: boolean; taskId?: number }) => void;
};

function decodeURIComponentSafe(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function urlFileName(url: string) {
  const cleanPath = url.split(/[?#]/)[0];
  const last = cleanPath.split('/').filter(Boolean).pop() || 'image';
  return decodeURIComponentSafe(last);
}

function taskFinished(task: ConversionTask) {
  return task.status === 'success' || task.status === 'failed' || task.status === 'interrupted' || task.status === 'cancelled';
}

function waitForNextPoll(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

export function useWorkspaceDownload({
  request,
  storage,
  showMessage,
  showError,
  loading,
  startTaskProgress,
  updateTaskProgress,
  finishTaskProgress,
}: DownloadWorkspaceDeps) {
  const downloadDocuments = ref<DownloadDocument[]>([]);
  const downloadDragActive = ref(false);
  const downloadItems = ref<DownloadImageItem[]>([]);
  const downloadTargetDir = ref('');
  const downloadActive = ref(false);
  const downloadFilter = ref<DownloadImageFilter>('all');
  const pendingDownloadFolder = ref<{ path: string; name: string } | null>(null);
  let activeDownloadTaskId = 0;
  let downloadPollVersion = 0;

  localStorage.removeItem(LEGACY_DOWNLOAD_DIR_STORAGE_KEY);

  const downloadTotalCount = computed(() => downloadItems.value.length);
  const downloadSuccessCount = computed(
    () => downloadItems.value.filter(item => item.status === 'success').length
  );
  const downloadFailedCount = computed(
    () => downloadItems.value.filter(item => item.status === 'failed').length
  );
  const downloadSkippedCount = computed(
    () => downloadItems.value.filter(item => item.status === 'skipped').length
  );
  const downloadFilteredItems = computed(() =>
    downloadFilter.value === 'all'
      ? downloadItems.value
      : downloadItems.value.filter(item => item.status === downloadFilter.value)
  );
  const canDownloadBatch = computed(
    () =>
      !downloadActive.value &&
      downloadItems.value.length > 0 &&
      downloadTargetDir.value.trim().length > 0
  );

  function setDownloadFilter(filter: DownloadImageFilter) {
    downloadFilter.value = filter;
  }

  function downloadStatusLabel(status: DownloadDocument['status']) {
    return {
      ready: t('download.docStatusReady'),
      analyzed: t('download.docStatusAnalyzed'),
      success: t('download.docStatusSuccess'),
      partial: t('download.docStatusPartial'),
      failed: t('download.docStatusFailed'),
    }[status];
  }

  function readPersistedDownloadWorkspace() {
    try {
      const raw = storage.get(DOWNLOAD_WORKSPACE_STORAGE_KEY);
      if (!raw) return null;
      const state = JSON.parse(raw) as PersistedDownloadWorkspace;
      if (!Array.isArray(state.documents)) return null;
      return state;
    } catch {
      return null;
    }
  }

  function persistDownloadWorkspace(taskId = activeDownloadTaskId) {
    try {
      const state: PersistedDownloadWorkspace = {
        documents: downloadDocuments.value,
        items: downloadItems.value,
        targetDir: downloadTargetDir.value,
        activeTaskId: taskId || undefined,
        savedAt: Date.now(),
      };
      storage.set(DOWNLOAD_WORKSPACE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      showError(t('msg.workspace.saveFailed'));
    }
  }

  function downloadTotalImageReferences() {
    return downloadDocuments.value.reduce((sum, document) => sum + document.images.length, 0);
  }

  function applyPersistedItems(items?: DownloadImageItem[]) {
    if (!items?.length) return;
    const byUrl = new Map(items.map(item => [item.url, item]));
    for (const item of downloadItems.value) {
      const saved = byUrl.get(item.url);
      if (!saved) continue;
      item.status = saved.status;
      item.error = saved.error;
      item.savedPath = saved.savedPath;
      if (saved.name) item.name = saved.name;
    }
  }

  function clearPersistedDownloadWorkspace() {
    storage.remove(DOWNLOAD_WORKSPACE_STORAGE_KEY);
  }

  function folderDisplayName(path: string) {
    const normalized = path.replace(/[\\/]+$/, '');
    const parts = normalized.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || normalized;
  }

  function addScannedDownloadDocuments(docs: ScannedMarkdown[], rootName: string) {
    const existingNames = new Set(downloadDocuments.value.map(document => document.filename.trim().toLowerCase()));
    const existingPaths = new Set(
      downloadDocuments.value.map(document => (document.sourcePath || '').trim()).filter(Boolean)
    );
    const added: DownloadDocument[] = [];
    let skipped = 0;
    for (const doc of docs) {
      const sourcePath = (doc.path || '').trim();
      const relativePath = (doc.relativePath || doc.filename || 'document.md').replace(/\\/g, '/');
      const filename = doc.filename || relativePath.split('/').pop() || 'document.md';
      const key = filename.trim().toLowerCase();
      if (!sourcePath || existingPaths.has(sourcePath) || existingNames.has(key)) {
        skipped += 1;
        continue;
      }
      existingPaths.add(sourcePath);
      existingNames.add(key);
      added.push({
        id: `folder-${createClientId()}`,
        filename,
        content: doc.content || '',
        images: [],
        status: 'ready',
        error: '',
        sourcePath,
        relativePath,
        displayPath: rootName ? `${rootName}/${relativePath}` : relativePath,
      });
    }
    if (added.length) downloadDocuments.value = [...downloadDocuments.value, ...added];
    if (added.length) persistDownloadWorkspace();
    return { added: added.length, skipped };
  }

  async function chooseDownloadDocumentFolder() {
    try {
      const directory = await open({ directory: true, multiple: false, title: t('convert.chooseFolder') });
      if (typeof directory !== 'string' || !directory) return;
      pendingDownloadFolder.value = { path: directory, name: folderDisplayName(directory) };
    } catch (error) {
      showError(error instanceof Error ? error.message : t('msg.convert.folderScanFailed'));
    }
  }

  async function confirmDownloadFolderScope(recursive: boolean) {
    const folder = pendingDownloadFolder.value;
    if (!folder) return;
    pendingDownloadFolder.value = null;
    loading.value = true;
    try {
      const data = await request<{
        rootName?: string;
        documents?: ScannedMarkdown[];
        truncated?: boolean;
        skipped?: number;
      }>('/api/files/scan-markdown', {
        method: 'POST',
        body: JSON.stringify({ path: folder.path, recursive }),
      });
      const documents = (data.documents || []).map(document => ({
        ...document,
        relativePath: document.relativePath || document.filename,
      }));
      if (!documents.length) {
        showMessage(t('msg.convert.folderEmpty'));
        return;
      }
      const result = addScannedDownloadDocuments(documents, data.rootName || folder.name);
      const skipped = result.skipped + (data.skipped || 0);
      if (result.added) await analyzeDownloadDocuments();
      if (skipped > 0) showMessage(t('msg.convert.folderAddedSkipped', { added: result.added, skipped }));
      else if (data.truncated) showMessage(t('msg.convert.folderTruncated', { count: result.added }));
      else showMessage(t('msg.convert.folderAdded', { count: result.added }));
    } catch (error) {
      showError(error instanceof Error ? error.message : t('msg.convert.folderScanFailed'));
    } finally {
      loading.value = false;
    }
  }

  function rebuildItems() {
    const items: DownloadImageItem[] = [];
    const seen = new Set<string>();
    for (const doc of downloadDocuments.value) {
      for (const image of doc.images) {
        const url = image.url.trim();
        if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
        seen.add(url);
        items.push({
          key: `${doc.id}-${url}`,
          docId: doc.id,
          name: urlFileName(url),
          url,
          picbed: image.picbed,
          status: 'pending',
          error: '',
        });
      }
    }
    downloadItems.value = items;
  }

  function applyTaskImages(images?: DownloadTaskImage[]) {
    if (!images?.length) return;
    const byUrl = new Map(images.map(image => [image.url, image]));
    for (const item of downloadItems.value) {
      const row = byUrl.get(item.url);
      if (!row) continue;
      if (row.status === 'success') {
        item.status = 'success';
        item.error = '';
        item.savedPath = row.saved_path;
      } else if (row.status === 'skipped') {
        item.status = 'skipped';
        item.error = '';
        item.savedPath = row.saved_path;
      } else if (row.status === 'failed') {
        item.status = 'failed';
        item.error = row.error || t('msg.download.failed');
      } else if (row.status === 'cancelled') {
        item.status = 'cancelled';
        item.error = '';
      } else if (row.status === 'running') {
        item.status = 'downloading';
        item.error = '';
      } else {
        item.status = 'pending';
        item.error = '';
      }
    }
  }

  function applyTaskDocuments(documents?: TaskDocumentProgress[]) {
    if (!documents?.length) return;
    for (const [index, document] of downloadDocuments.value.entries()) {
      const progress = documents[index];
      if (!progress) continue;
      if (progress.status === 'success' || progress.status === 'partial' || progress.status === 'failed') {
        document.status = progress.status;
      }
    }
  }

  async function analyzeDownloadDocuments(notify = false) {
    if (downloadDocuments.value.length === 0) {
      downloadItems.value = [];
      clearPersistedDownloadWorkspace();
      return;
    }
    loading.value = true;
    try {
      for (const doc of downloadDocuments.value) {
        const data = await request<{ images: MarkdownImage[]; total: number }>('/api/convert/analyze', {
          method: 'POST',
          body: JSON.stringify({ content: doc.content }),
        });
        doc.images = (data.images || []).filter(image => /^https?:\/\//i.test(image.url.trim()));
        doc.status = 'analyzed';
        doc.error = '';
      }
      rebuildItems();
      persistDownloadWorkspace();
      if (notify) {
        const images = downloadDocuments.value.reduce((sum, doc) => sum + doc.images.length, 0);
        const duplicates = Math.max(0, images - downloadItems.value.length);
        showMessage(t('msg.download.analyzed', {
          documents: downloadDocuments.value.length,
          images,
          duplicateSuffix: duplicates > 0 ? t('download.duplicateSuffix', { count: duplicates }) : '',
        }));
      }
    } catch (error) {
      showError(error instanceof Error ? error.message : t('msg.download.analyzeFailed'));
    } finally {
      loading.value = false;
    }
  }

  async function addDownloadDocuments(files: File[]) {
    const markdownFiles = files.filter(file => /\.md$/i.test(file.name) || file.type === 'text/markdown');
    if (markdownFiles.length === 0) return;
    loading.value = true;
    try {
      for (const file of markdownFiles) {
        const content = await file.text();
        const existing = downloadDocuments.value.findIndex(item => item.filename === file.name);
        const doc: DownloadDocument = {
          id: createClientId(),
          filename: file.name,
          content,
          images: [],
          status: 'ready',
          error: '',
        };
        if (existing >= 0) downloadDocuments.value.splice(existing, 1, doc);
        else downloadDocuments.value.push(doc);
      }
      await analyzeDownloadDocuments();
    } finally {
      loading.value = false;
      if (downloadDocuments.value.length) persistDownloadWorkspace();
    }
  }

  function handleDownloadDocumentFiles(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    void addDownloadDocuments(files);
  }

  function handleDownloadDocumentDrop(event: DragEvent) {
    downloadDragActive.value = false;
    const files = Array.from(event.dataTransfer?.files || []);
    void addDownloadDocuments(files);
  }

  function removeDownloadDocument(id: string) {
    downloadDocuments.value = downloadDocuments.value.filter(item => item.id !== id);
    rebuildItems();
    if (downloadDocuments.value.length) persistDownloadWorkspace();
    else clearPersistedDownloadWorkspace();
  }

  function removeDownloadDocuments(ids: string[]) {
    if (!ids.length) return;
    const removeSet = new Set(ids);
    const before = downloadDocuments.value.length;
    downloadDocuments.value = downloadDocuments.value.filter(item => !removeSet.has(item.id));
    const count = before - downloadDocuments.value.length;
    if (!count) return;
    rebuildItems();
    if (downloadDocuments.value.length) persistDownloadWorkspace();
    else clearPersistedDownloadWorkspace();
    showMessage(t('queue.removedCount', { count }));
  }

  function clearDownloadDocuments() {
    const count = downloadDocuments.value.length;
    if (!count) return;
    downloadDocuments.value = [];
    downloadItems.value = [];
    downloadFilter.value = 'all';
    clearPersistedDownloadWorkspace();
    showMessage(t('msg.download.cleared', { count }));
  }

  async function selectDownloadDir() {
    const dir = await open({ directory: true, multiple: false });
    if (typeof dir === 'string' && dir) {
      downloadTargetDir.value = dir;
      if (downloadDocuments.value.length) persistDownloadWorkspace();
    }
  }

  function syncDownloadTaskProgress(task: ConversionTask, documents?: TaskDocumentProgress[]) {
    updateTaskProgress({
      taskId: task.id,
      taskKind: 'download',
      current: Math.min(task.success + task.partial + task.failed + task.skipped, task.total),
      total: task.total,
      success: task.success,
      partial: task.partial,
      failed: task.failed,
      skipped: task.skipped,
      message: localizeBackendText(task.message) || t('msg.download.taskRunning'),
      documents,
    });
  }

  async function pollDownloadTask(taskId: number, initialDelay = 600) {
    const currentPollVersion = ++downloadPollVersion;
    activeDownloadTaskId = taskId;
    downloadActive.value = true;
    persistDownloadWorkspace(taskId);
    if (initialDelay > 0) await waitForNextPoll(initialDelay);

    while (currentPollVersion === downloadPollVersion) {
      const data = await request<DownloadTaskData>(`/api/convert/tasks/${taskId}`);
      if (currentPollVersion !== downloadPollVersion) return;
      syncDownloadTaskProgress(data.task, data.documents);
      applyTaskImages(data.images);

      if (taskFinished(data.task)) {
        activeDownloadTaskId = 0;
        downloadActive.value = false;
        applyTaskImages(data.images);
        applyTaskDocuments(data.documents);
        if (data.task.status === 'interrupted') {
          activeDownloadTaskId = taskId;
          persistDownloadWorkspace(taskId);
          const message = t('msg.download.progressInterrupted');
          finishTaskProgress({
            taskId,
            status: 'interrupted',
            message,
            detailKey: 'msg.taskInterruptedHint',
            current: data.task.success + data.task.partial + data.task.failed + data.task.skipped,
            resumable: data.resumable === true,
          });
          showError(message);
        } else if (data.task.status === 'cancelled') {
          persistDownloadWorkspace(0);
          finishTaskProgress({
            taskId,
            status: 'cancelled',
            message: t('msg.taskCancelled'),
            current: data.task.success + data.task.partial + data.task.failed + data.task.skipped,
          });
          showMessage(t('msg.taskCancelled'));
        } else {
          persistDownloadWorkspace(0);
          const failed = downloadFailedCount.value;
          const skipped = downloadSkippedCount.value;
          const skipSuffix = skipped > 0 ? t('msg.download.skippedSuffix', { count: skipped }) : '';
          const message = failed > 0
            ? `${t('msg.download.donePartial', { success: downloadSuccessCount.value, failed })}${skipSuffix}`
            : `${t('msg.download.done', { success: downloadSuccessCount.value, dir: downloadTargetDir.value.trim() })}${skipSuffix}`;
          finishTaskProgress({
            taskId,
            status: data.task.failed > 0 ? 'failed' : 'success',
            message: localizeBackendText(data.task.message) || message,
            detailKey: 'msg.download.taskDoneHint',
          });
          if (failed > 0 || data.task.failed > 0) showError(message);
          else showMessage(message);
        }
        return;
      }

      await waitForNextPoll(1200);
    }
  }

  async function downloadAllImages() {
    if (!canDownloadBatch.value) return;
    const groups = downloadDocuments.value
      .map(document => ({
        document,
        urls: downloadItems.value.filter(item => item.docId === document.id).map(item => item.url),
      }))
      .filter(group => group.urls.length > 0);
    const totalImages = groups.reduce((sum, group) => sum + group.urls.length, 0);
    const progressDocuments: TaskDocumentProgress[] = groups.map((group, index) => ({
      id: index + 1,
      filename: group.document.filename,
      total_images: group.urls.length,
      processed_images: 0,
      status: 'queued',
      error: '',
    }));
    downloadFilter.value = 'all';
    downloadItems.value.forEach(item => {
      item.status = 'pending';
      item.error = '';
    });
    downloadActive.value = true;
    startTaskProgress({
      taskKind: 'download',
      title: t('msg.download.progressTitle'),
      message: t('msg.download.creating'),
      detailKey: 'msg.download.progressDetail',
      detailParams: { documents: groups.length, images: totalImages },
      imageTotal: downloadTotalImageReferences(),
      total: groups.length,
    });
    updateTaskProgress({ documents: progressDocuments.map(document => ({ ...document })) });
    try {
      const created = await request<{ task: ConversionTask }>('/api/download/tasks', {
        method: 'POST',
        body: JSON.stringify({
          documents: groups.map(group => ({ filename: group.document.filename, urls: group.urls })),
          target_dir: downloadTargetDir.value.trim(),
        }),
      });
      const taskId = created.task.id;
      updateTaskProgress({ taskId, taskKind: 'download', message: localizeBackendText(created.task.message) || t('msg.download.taskQueued'), current: 0, success: 0, partial: 0, failed: 0 });
      await pollDownloadTask(taskId, 0);
    } catch (error) {
      downloadActive.value = false;
      const message = error instanceof Error ? error.message : t('msg.download.failed');
      finishTaskProgress({ status: 'failed', message: t('msg.download.taskFailed'), detail: message });
      showError(message);
    }
  }

  async function resumeDownloadTask(taskId: number) {
    loading.value = true;
    startTaskProgress({
      taskId,
      taskKind: 'download',
      title: t('msg.download.progressTitle'),
      message: t('msg.taskResuming'),
      imageTotal: downloadTotalImageReferences(),
      total: Math.max(downloadDocuments.value.length, 1),
    });
    try {
      await request(`/api/convert/tasks/${taskId}/resume`, { method: 'POST' });
    } catch (error) {
      persistDownloadWorkspace(taskId);
      finishTaskProgress({
        taskId,
        status: 'interrupted',
        message: t('msg.taskResumeFailed'),
        ...taskFailureDetail(error),
        resumable: true,
      });
      showError(error instanceof Error ? error.message : t('msg.taskResumeFailed'));
      loading.value = false;
      return;
    }
    try {
      persistDownloadWorkspace(taskId);
      await pollDownloadTask(taskId, 0);
    } catch (error) {
      persistDownloadWorkspace(taskId);
      downloadActive.value = false;
      finishTaskProgress({
        taskId,
        status: 'failed',
        message: t('msg.download.taskFailed'),
        ...taskFailureDetail(error),
      });
      showError(error instanceof Error ? error.message : t('msg.download.taskFailed'));
    } finally {
      loading.value = false;
    }
  }

  async function cancelDownloadTask(taskId: number): Promise<boolean> {
    try {
      await request(`/api/convert/tasks/${taskId}/cancel`, { method: 'POST' });
      updateTaskProgress({ message: t('msg.taskCancelling') });
      return true;
    } catch (error) {
      showError(error instanceof Error ? error.message : t('msg.taskCancelFailed'));
      return false;
    }
  }

  function clearActiveDownloadTaskMarker() {
    activeDownloadTaskId = 0;
    persistDownloadWorkspace(0);
  }

  function markCancelledState() {
    downloadItems.value.forEach(item => {
      if (item.status === 'pending' || item.status === 'downloading') item.status = 'cancelled';
    });
    persistDownloadWorkspace(0);
  }

  function restoreDownloadWorkspace(): 'download' | null {
    const state = readPersistedDownloadWorkspace();
    if (!state) return null;
    if (!state.documents.length && !state.activeTaskId) {
      clearPersistedDownloadWorkspace();
      return null;
    }
    downloadDocuments.value = state.documents;
    downloadTargetDir.value = state.activeTaskId ? (state.targetDir || '') : '';
    rebuildItems();
    applyPersistedItems(state.items);
    if (!state.activeTaskId) return null;
    startTaskProgress({
      taskId: state.activeTaskId,
      taskKind: 'download',
      title: t('msg.download.progressTitle'),
      message: t('msg.convert.progressRestoring'),
      detailKey: 'msg.convert.progressRestored',
      detailParams: { count: downloadDocuments.value.length },
      imageTotal: downloadTotalImageReferences(),
      total: Math.max(downloadDocuments.value.length, 1),
    });
    void pollDownloadTask(state.activeTaskId, 0)
      .catch(error => {
        persistDownloadWorkspace(state.activeTaskId);
        downloadActive.value = false;
        finishTaskProgress({
          taskId: state.activeTaskId || undefined,
          status: 'failed',
          message: t('msg.download.taskFailed'),
          ...taskFailureDetail(error),
        });
        showError(error instanceof Error ? error.message : t('msg.download.taskFailed'));
      })
      .finally(() => {
        loading.value = false;
      });
    return 'download';
  }

  return {
    downloadDocuments,
    downloadDragActive,
    downloadItems,
    downloadTargetDir,
    downloadActive,
    downloadTotalCount,
    downloadSuccessCount,
    downloadFailedCount,
    downloadSkippedCount,
    downloadFilter,
    downloadFilteredItems,
    pendingDownloadFolder,
    canDownloadBatch,
    downloadStatusLabel,
    setDownloadFilter,
    handleDownloadDocumentFiles,
    handleDownloadDocumentDrop,
    chooseDownloadDocumentFolder,
    confirmDownloadFolderScope,
    removeDownloadDocument,
    removeDownloadDocuments,
    clearDownloadDocuments,
    selectDownloadDir,
    analyzeDownloadDocuments,
    downloadAllImages,
    restoreDownloadWorkspace,
    resumeDownloadTask,
    cancelDownloadTask,
    clearActiveDownloadTaskMarker,
    markCancelledState,
  };
}
