import { computed, reactive, ref, type Ref } from 'vue';
import { open, save } from '@tauri-apps/plugin-dialog';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { createClientId } from './api';
import { isGithubImageURL, normalizeProxyURL, withGithubProxy } from './imageProxy';
import type { BatchFile, BatchFileSource, ConversionRecord, ConversionTask, MarkdownImage, PicbedConfig, ReplaceMarkdownResponse, ReplaceMarkdownResult, ScannedMarkdown, TaskDocumentProgress, TaskKind, TaskProgressStatus } from './types';
import { t } from '../../i18n';
import { localizeBackendText } from '../../i18n/errorText';
import { taskFailureDetail } from './taskProgress';

type WorkspaceRequest = <T>(path: string, options?: RequestInit) => Promise<T>;
const CONVERT_WORKSPACE_STORAGE_KEY = 'picbed_convert_workspace';

type ConvertTaskData = { task: ConversionTask; records: ConversionRecord[]; documents?: TaskDocumentProgress[]; resumable?: boolean };

type PersistedConvertWorkspace = {
  targetConfigId: number;
  batchFiles: BatchFile[];
  activeTaskId?: number;
  savedAt: number;
};

function taskFinished(task: ConversionTask) {
  return task.status === 'success' || task.status === 'failed' || task.status === 'interrupted' || task.status === 'cancelled';
}

function taskProgressValue(task: ConversionTask) {
  return Math.min(task.success + task.partial + task.failed + task.skipped, task.total);
}

function waitForNextPoll(ms: number) {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

type ConvertWorkspaceDeps = {
  configs: Ref<PicbedConfig[]>;
  request: WorkspaceRequest;
  showMessage: (text: string) => void;
  showError: (text: string) => void;
  clearNotice: () => void;
  loadRecords: () => Promise<void>;
  typeLabel: (value: string) => string;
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

export function useWorkspaceConvert({
  configs,
  request,
  showMessage,
  showError,
  clearNotice,
  loadRecords,
  typeLabel,
  loading,
  startTaskProgress,
  updateTaskProgress,
  finishTaskProgress,
}: ConvertWorkspaceDeps) {
  const convertForm = reactive({ target_config_id: 0 });
  const pasteForm = reactive({ filename: 'pasted.md', content: '' });
  const batchFiles = ref<BatchFile[]>([]);
  const targetDropdownOpen = ref(false);
  const uploadDragActive = ref(false);
  const githubProxyDialogOpen = ref(false);
  const githubProxyEnabled = ref(true);
  const githubProxyURL = ref('https://gh-proxy.com/');
  const pendingFolder = ref<{ path: string; name: string } | null>(null);
  const replaceConfirmOpen = ref(false);
  const replaceBackup = ref(false);
  const replacing = ref(false);
  let activeTaskId = 0;
  let pollVersion = 0;
  let quotaWarningShown = false;

  const targetConfigs = computed(() => configs.value);
  const defaultTarget = computed(() => targetConfigs.value.find(item => item.is_default) || targetConfigs.value[0]);
  const selectedTargetConfig = computed(() =>
    targetConfigs.value.find(item => item.id === convertForm.target_config_id)
  );
  const totalImages = computed(() => batchFiles.value.reduce((sum, item) => sum + item.images.length, 0));
  const convertedCount = computed(() => batchFiles.value.filter(item => item.status === 'success').length);
  const downloadableCount = computed(() => batchFiles.value.filter(item => item.convertedContent).length);
  const replaceableCount = computed(
    () =>
      batchFiles.value.filter(
        item =>
          (item.status === 'success' || item.status === 'partial') &&
          item.convertedContent &&
          item.sourcePath
      ).length
  );
  const replaceSkippedCount = computed(() => batchFiles.value.length - replaceableCount.value);
  const isBatchAnalyzed = computed(
    () => batchFiles.value.length > 0 && batchFiles.value.every(item => item.status === 'analyzed')
  );
  const canConvertBatch = computed(() => isBatchAnalyzed.value && totalImages.value > 0);
  const hasGithubImages = computed(() =>
    batchFiles.value.some(file =>
      file.status === 'analyzed' && file.images.some(image => image.picbed === 'github' || isGithubImageURL(image.url))
    )
  );

  function statusLabel(status: BatchFile['status']) {
    return { ready: t('msg.convert.statusReady'), analyzed: t('msg.convert.statusAnalyzed'), success: t('msg.convert.statusConverted'), partial: t('msg.convert.statusPartial'), skipped: t('msg.convert.statusSkipped'), failed: t('msg.statusFailed') }[status];
  }
  function targetConfigLabel(config?: PicbedConfig) {
    return config ? `${config.config_name} · ${typeLabel(config.picbed_type)}` : t('common.pleaseSelect');
  }
  function selectTargetConfig(id: number) {
    convertForm.target_config_id = id;
    targetDropdownOpen.value = false;
  }
  function ensureQueueEditable() {
    if (activeTaskId || loading.value) {
      showError(t('msg.convert.taskRunning'));
      return false;
    }
    return true;
  }

  function readPersistedConvertWorkspace() {
    try {
      const raw = localStorage.getItem(CONVERT_WORKSPACE_STORAGE_KEY);
      if (!raw) return null;
      const state = JSON.parse(raw) as PersistedConvertWorkspace;
      if (!Array.isArray(state.batchFiles)) return null;
      return state;
    } catch {
      return null;
    }
  }
  function persistConvertWorkspace(taskId = activeTaskId) {
    try {
      const state: PersistedConvertWorkspace = {
        targetConfigId: convertForm.target_config_id,
        batchFiles: batchFiles.value,
        activeTaskId: taskId || undefined,
        savedAt: Date.now(),
      };
      localStorage.setItem(CONVERT_WORKSPACE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      if (!quotaWarningShown) {
        quotaWarningShown = true;
        showMessage(t('msg.convert.queueTooLarge'));
      }
    }
  }
  function clearPersistedConvertWorkspace() {
    localStorage.removeItem(CONVERT_WORKSPACE_STORAGE_KEY);
  }
  function stopConvertTaskPolling() {
    pollVersion += 1;
    activeTaskId = 0;
  }
  function resetConvertForm() {
    if (activeTaskId) return;
    clearNotice();
    stopConvertTaskPolling();
    convertForm.target_config_id = defaultTarget.value?.id || 0;
    targetDropdownOpen.value = false;
    pasteForm.filename = 'pasted.md';
    pasteForm.content = '';
    pendingFolder.value = null;
    replaceConfirmOpen.value = false;
    replaceBackup.value = false;
    replacing.value = false;
    quotaWarningShown = false;
    persistConvertWorkspace();
    batchFiles.value = [];
    closeGithubProxyDialog();
    clearPersistedConvertWorkspace();
  }
  function syncTaskProgress(task: ConversionTask, documents?: TaskDocumentProgress[]) {
    updateTaskProgress({
      taskId: task.id,
      taskKind: 'convert',
      current: taskProgressValue(task),
      total: task.total,
      success: task.success,
      partial: task.partial,
      failed: task.failed,
      skipped: task.skipped,
      message: localizeBackendText(task.message) || t('msg.convert.taskRunning'),
      documents,
    });
  }
  function applyTaskRecords(data: ConvertTaskData) {
    const recordsByIndex = new Map<number, ConversionRecord>();
    const recordsByFilename = new Map<string, ConversionRecord[]>();
    const pendingByPosition: ConversionRecord[] = [];
    for (const record of data.records) {
      const indexed =
        typeof record.document_index === 'number' &&
        record.document_index >= 0 &&
        record.document_index < batchFiles.value.length;
      if (indexed) {
        recordsByIndex.set(record.document_index as number, record);
        continue;
      }
      pendingByPosition.push(record);
      const filename = record.original_filename || '';
      recordsByFilename.set(filename, [...(recordsByFilename.get(filename) || []), record]);
    }
    const canFallbackToPosition =
      recordsByIndex.size === 0 && pendingByPosition.length === batchFiles.value.length;

    for (const [index, file] of batchFiles.value.entries()) {
      let record = recordsByIndex.get(index);
      if (!record) {
        const filenameRecords = recordsByFilename.get(file.filename) || [];
        record = filenameRecords.shift();
        if (filenameRecords.length) {
          recordsByFilename.set(file.filename, filenameRecords);
        } else {
          recordsByFilename.delete(file.filename);
        }
        if (!record && canFallbackToPosition) record = pendingByPosition[index];
      }
      file.actionError = '';
      file.replacedAt = undefined;
      if (!record) {
        file.status = 'failed';
        file.convertedContent = '';
        file.changed = 0;
        file.error = t('msg.convert.noResult');
        file.details = [];
        continue;
      }
      file.status = record.status === 'success' ? 'success' : record.status === 'partial' ? 'partial' : record.status === 'skipped' ? 'skipped' : 'failed';
      file.convertedContent = record.converted_content || '';
      file.changed = record.image_count || 0;
      file.error = record.error_message || '';
      file.details = record.details || [];
    }
  }
  async function addMarkdownFiles(fileList: FileList | File[], sourceKind: BatchFileSource = 'file') {
    if (!ensureQueueEditable()) return;
    const candidates = Array.from(fileList).filter(file => file.name.toLowerCase().endsWith('.md'));
    if (!candidates.length) {
      showError(t('msg.needMdFiles'));
      return;
    }
    const existing = new Set(batchFiles.value.map(file => file.filename.trim().toLowerCase()));
    const files = candidates.filter(file => {
      const key = file.name.trim().toLowerCase();
      if (existing.has(key)) return false;
      existing.add(key);
      return true;
    });
    const skipped = candidates.length - files.length;
    if (!files.length) {
      showMessage(t('msg.convert.duplicateDocsSkipped', { count: skipped }));
      return;
    }
    const loaded = await Promise.all(
      files.map(async file => ({
        id: `${file.name}-${file.size}-${createClientId()}`,
        filename: file.name,
        content: await file.text(),
        images: [],
        convertedContent: '',
        changed: 0,
        status: 'ready' as const,
        error: '',
        previewOpen: false,
        sourceKind,
      }))
    );
    batchFiles.value = [...batchFiles.value, ...loaded];
    persistConvertWorkspace();
    if (skipped > 0) showMessage(t('msg.convert.addedFilesSkipped', { added: loaded.length, skipped }));
    else showMessage(t('msg.convert.addedFiles', { count: loaded.length }));
  }
  function folderDisplayName(path: string) {
    const normalized = path.replace(/[\\/]+$/, '');
    const parts = normalized.split(/[\\/]/).filter(Boolean);
    return parts[parts.length - 1] || normalized;
  }
  function addScannedMarkdownFiles(docs: ScannedMarkdown[], rootName: string) {
    const existingPaths = new Set(
      batchFiles.value
        .map(file => file.sourcePath)
        .filter((path): path is string => Boolean(path))
        .map(path => path.trim())
    );
    const added: BatchFile[] = [];
    let skipped = 0;
    for (const doc of docs) {
      const sourcePath = (doc.path || '').trim();
      if (!sourcePath || existingPaths.has(sourcePath)) {
        skipped += 1;
        continue;
      }
      existingPaths.add(sourcePath);
      const relativePath = (doc.relativePath || doc.filename || 'document.md').replace(/\\/g, '/');
      added.push({
        id: `folder-${createClientId()}`,
        filename: doc.filename || relativePath.split('/').pop() || 'document.md',
        content: doc.content || '',
        images: [],
        convertedContent: '',
        changed: 0,
        status: 'ready',
        error: '',
        previewOpen: false,
        sourceKind: 'folder',
        sourcePath,
        relativePath,
        displayPath: rootName ? `${rootName}/${relativePath}` : relativePath,
      });
    }
    if (added.length) batchFiles.value = [...batchFiles.value, ...added];
    if (added.length) persistConvertWorkspace();
    return { added: added.length, skipped };
  }
  async function chooseMarkdownFolder() {
    if (!ensureQueueEditable()) return;
    try {
      const directory = await open({ directory: true, multiple: false, title: t('convert.chooseFolder') });
      if (typeof directory !== 'string' || !directory) return;
      pendingFolder.value = { path: directory, name: folderDisplayName(directory) };
    } catch (err) {
      showError(err instanceof Error ? err.message : t('msg.convert.folderScanFailed'));
    }
  }
  async function confirmFolderScope(recursive: boolean) {
    const folder = pendingFolder.value;
    if (!folder) return;
    if (!ensureQueueEditable()) {
      pendingFolder.value = null;
      return;
    }
    pendingFolder.value = null;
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
      const result = addScannedMarkdownFiles(documents, data.rootName || folder.name);
      const skipped = result.skipped + (data.skipped || 0);
      if (skipped > 0) {
        showMessage(t('msg.convert.folderAddedSkipped', { added: result.added, skipped }));
      } else if (data.truncated) {
        showMessage(t('msg.convert.folderTruncated', { count: result.added }));
      } else {
        showMessage(t('msg.convert.folderAdded', { count: result.added }));
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : t('msg.convert.folderScanFailed'));
    } finally {
      loading.value = false;
    }
  }
  async function handleFiles(event: Event) {
    const input = event.target as HTMLInputElement;
    await addMarkdownFiles(input.files || [], 'file');
    input.value = '';
  }
  async function handleFileDrop(event: DragEvent) {
    uploadDragActive.value = false;
    await addMarkdownFiles(event.dataTransfer?.files || [], 'drop');
  }
  function addPastedDocument() {
    if (!ensureQueueEditable()) return;
    if (!pasteForm.content.trim()) {
      showError(t('msg.convert.needPasteContent'));
      return;
    }
    const filename = pasteForm.filename.trim() || 'pasted.md';
    if (batchFiles.value.some(file => file.filename.trim().toLowerCase() === filename.toLowerCase())) {
      showMessage(t('msg.convert.duplicateDocName'));
      return;
    }
    batchFiles.value.push({
      id: `paste-${createClientId()}`,
      filename,
      content: pasteForm.content,
      images: [],
      convertedContent: '',
      changed: 0,
      status: 'ready',
      error: '',
      previewOpen: false,
      sourceKind: 'paste',
    });
    pasteForm.content = '';
    persistConvertWorkspace();
    showMessage(t('msg.convert.addedPaste'));
  }
  function removeBatchFile(id: string) {
    if (!ensureQueueEditable()) return;
    batchFiles.value = batchFiles.value.filter(item => item.id !== id);
    persistConvertWorkspace();
  }
  function removeBatchFiles(ids: string[]) {
    if (!ids.length) return;
    const removeSet = new Set(ids);
    const before = batchFiles.value.length;
    batchFiles.value = batchFiles.value.filter(item => !removeSet.has(item.id));
    const count = before - batchFiles.value.length;
    if (!count) return;
    persistConvertWorkspace();
    showMessage(t('queue.removedCount', { count }));
  }
  /// 清空整个转换队列：保留目标配置选择，已转换结果与本地文件不受影响
  function clearBatchFiles() {
    const count = batchFiles.value.length;
    if (!count) return;
    batchFiles.value = [];
    persistConvertWorkspace();
    showMessage(t('msg.convert.cleared', { count }));
  }
  function closeGithubProxyDialog() {
    githubProxyDialogOpen.value = false;
    githubProxyEnabled.value = true;
    githubProxyURL.value = 'https://gh-proxy.com/';
  }
  function confirmGithubProxyConvert() {
    void runConvertBatch(githubProxyEnabled.value ? normalizeProxyURL(githubProxyURL.value) : '');
  }
  async function analyzeBatch() {
    if (!batchFiles.value.length) {
      showError(t('msg.convert.needFiles'));
      return;
    }
    loading.value = true;
    try {
      for (const file of batchFiles.value) {
        const data = await request<{ images: MarkdownImage[]; total: number }>('/api/convert/analyze', {
          method: 'POST',
          body: JSON.stringify({ content: file.content }),
        });
        file.images = data.images;
        file.status = 'analyzed';
      }
      showMessage(t('msg.convert.analyzed', { count: totalImages.value }));
      persistConvertWorkspace();
    } catch (err) {
      showError(err instanceof Error ? err.message : t('msg.convert.analyzeFailed'));
    } finally {
      loading.value = false;
    }
  }
  async function convertBatch() {
    if (!convertForm.target_config_id) {
      showError(t('msg.needTarget'));
      return;
    }
    if (!batchFiles.value.length) {
      showError(t('msg.convert.needFiles'));
      return;
    }
    if (!isBatchAnalyzed.value) {
      showError(t('msg.convert.needAnalyze'));
      return;
    }
    if (!totalImages.value) {
      showError(t('msg.convert.noImages'));
      return;
    }
    if (hasGithubImages.value) {
      githubProxyDialogOpen.value = true;
      githubProxyEnabled.value = true;
      githubProxyURL.value = githubProxyURL.value.trim() || 'https://gh-proxy.com/';
      return;
    }
    await runConvertBatch('');
  }
  async function pollConvertTask(taskId: number, initialDelay = 600) {
    const currentPollVersion = ++pollVersion;
    activeTaskId = taskId;
    persistConvertWorkspace(taskId);
    if (initialDelay > 0) await waitForNextPoll(initialDelay);

    while (currentPollVersion === pollVersion) {
      const data = await request<ConvertTaskData>(`/api/convert/tasks/${taskId}`);
      if (currentPollVersion !== pollVersion) return;
      syncTaskProgress(data.task, data.documents);

      if (taskFinished(data.task)) {
        activeTaskId = 0;
        applyTaskRecords(data);
        if (data.task.status === 'interrupted') {
          activeTaskId = taskId;
          persistConvertWorkspace(taskId);
          const message = t('msg.convert.progressInterrupted');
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
          persistConvertWorkspace(0);
          finishTaskProgress({
            taskId,
            status: 'cancelled',
            message: t('msg.taskCancelled'),
            current: data.task.success + data.task.partial + data.task.failed + data.task.skipped,
          });
          showMessage(t('msg.taskCancelled'));
        } else {
          persistConvertWorkspace(0);
          const finalStatus = data.task.failed > 0 ? 'failed' : 'success';
          const message = localizeBackendText(data.task.message) || t('msg.convert.taskDone', { success: data.task.success, failed: data.task.failed });
          finishTaskProgress({
            taskId,
            status: finalStatus,
            message,
            detailKey: 'msg.convert.taskDoneHint',
          });
          if (finalStatus === 'success') {
            if (data.task.partial > 0) showMessage(t('msg.convert.batchDonePartial', { success: convertedCount.value, partial: data.task.partial }));
            else showMessage(t('msg.convert.batchDone', { count: convertedCount.value }));
          } else {
            showError(message);
          }
        }
        await loadRecords();
        return;
      }

      await waitForNextPoll(1200);
    }
  }
  function restoreConvertWorkspace(): 'convert' | null {
    const state = readPersistedConvertWorkspace();
    if (!state) return null;
    convertForm.target_config_id = state.targetConfigId || defaultTarget.value?.id || 0;
    batchFiles.value = state.batchFiles.map(file => ({
      ...file,
      sourceKind: file.sourceKind || (file.sourcePath ? 'folder' : 'file'),
      actionError: file.actionError || '',
    }));
    if (!state.activeTaskId) return null;

    loading.value = true;
    startTaskProgress({
      taskId: state.activeTaskId,
      taskKind: 'convert',
      title: t('msg.convert.progressTitle'),
      message: t('msg.convert.progressRestoring'),
      detailKey: 'msg.convert.progressRestored',
      detailParams: { count: batchFiles.value.length },
      imageTotal: totalImages.value,
      total: Math.max(batchFiles.value.length, 1),
    });
    void pollConvertTask(state.activeTaskId, 0)
      .catch(err => {
        activeTaskId = state.activeTaskId || 0;
        persistConvertWorkspace(activeTaskId);
        finishTaskProgress({
          taskId: state.activeTaskId || undefined,
          status: 'failed',
          message: t('msg.convert.progressSyncFailed'),
          ...taskFailureDetail(err),
        });
        showError(err instanceof Error ? err.message : t('msg.convert.progressSyncFailed'));
      })
      .finally(() => {
        loading.value = false;
      });
    return 'convert';
  }
  async function runConvertBatch(githubProxyURLForConvert: string) {
    loading.value = true;
    githubProxyDialogOpen.value = false;
    startTaskProgress({
      taskKind: 'convert',
      title: t('msg.convert.progressTitle'),
      message: t('msg.convert.creating'),
      detailKey: 'msg.convert.progressDetail',
      detailParams: { documents: batchFiles.value.length, images: totalImages.value },
      imageTotal: totalImages.value,
      total: batchFiles.value.length,
    });
    try {
      const payloadFiles = batchFiles.value.map(file => ({
        target_config_id: convertForm.target_config_id,
        filename: file.filename,
        content: githubProxyURLForConvert ? withGithubProxy(file.content, githubProxyURLForConvert) : file.content,
        source_path: file.sourcePath || '',
      }));
      const created = await request<{ task: ConversionTask }>('/api/convert/tasks', {
        method: 'POST',
        body: JSON.stringify({ target_config_id: convertForm.target_config_id, files: payloadFiles }),
      });
      const taskId = created.task.id;
      activeTaskId = taskId;
      persistConvertWorkspace(taskId);
      updateTaskProgress({ taskId, taskKind: 'convert', message: localizeBackendText(created.task.message) || t('msg.convert.taskQueued'), current: 0, success: 0, failed: 0 });
      await pollConvertTask(taskId);
    } catch (err) {
      persistConvertWorkspace(activeTaskId);
      finishTaskProgress({
        taskId: activeTaskId || undefined,
        status: 'failed',
        message: activeTaskId ? t('msg.convert.progressSyncFailed') : t('msg.convert.batchFailed'),
        ...taskFailureDetail(err, 'msg.convert.batchFailedHint'),
      });
      showError(err instanceof Error ? err.message : t('msg.convert.batchFailed'));
      await loadRecords();
    } finally {
      loading.value = false;
    }
  }
  async function resumeConvertTask(taskId: number) {
    loading.value = true;
    startTaskProgress({
      taskId,
      taskKind: 'convert',
      title: t('msg.convert.progressTitle'),
      message: t('msg.taskResuming'),
      imageTotal: totalImages.value,
      total: Math.max(batchFiles.value.length, 1),
    });
    try {
      await request(`/api/convert/tasks/${taskId}/resume`, { method: 'POST' });
    } catch (err) {
      persistConvertWorkspace(taskId);
      finishTaskProgress({
        taskId,
        status: 'interrupted',
        message: t('msg.taskResumeFailed'),
        ...taskFailureDetail(err),
        resumable: true,
      });
      showError(err instanceof Error ? err.message : t('msg.taskResumeFailed'));
      loading.value = false;
      return;
    }
    try {
      persistConvertWorkspace(taskId);
      await pollConvertTask(taskId, 0);
    } catch (err) {
      persistConvertWorkspace(taskId);
      finishTaskProgress({
        taskId,
        status: 'failed',
        message: t('msg.convert.progressSyncFailed'),
        ...taskFailureDetail(err),
      });
      showError(err instanceof Error ? err.message : t('msg.convert.progressSyncFailed'));
    } finally {
      loading.value = false;
    }
  }
  async function cancelConvertTask(taskId: number): Promise<boolean> {
    try {
      await request(`/api/convert/tasks/${taskId}/cancel`, { method: 'POST' });
      updateTaskProgress({ message: t('msg.taskCancelling') });
      return true;
    } catch (err) {
      showError(err instanceof Error ? err.message : t('msg.taskCancelFailed'));
      return false;
    }
  }
  function clearActiveConvertTaskMarker() {
    activeTaskId = 0;
    persistConvertWorkspace(0);
  }
  async function revealSourceFile(file: BatchFile) {
    const path = file.sourcePath || '';
    if (!path) return;
    try {
      await revealItemInDir(path);
    } catch (err) {
      showError(err instanceof Error ? err.message : typeof err === 'string' && err ? err : t('msg.convert.revealFailed'));
    }
  }
  async function downloadFile(file: BatchFile) {
    if (!file.convertedContent) return;
    try {
      const targetPath = await save({
        defaultPath: file.filename || 'converted.md',
        filters: [{ name: 'Markdown', extensions: ['md'] }],
      });
      if (!targetPath) return;
      await request('/api/files/write', {
        method: 'POST',
        body: JSON.stringify({ path: targetPath, content: file.convertedContent }),
      });
      showMessage(t('msg.convert.saved'));
    } catch (err) {
      showError(err instanceof Error ? err.message : t('records.saveFailed'));
    }
  }
  function safeRelativePath(file: BatchFile) {
    const raw = (file.sourceKind === 'folder' ? file.relativePath : '') || file.filename || 'converted.md';
    const parts = raw
      .replace(/\\/g, '/')
      .split('/')
      .filter(part => part && part !== '.' && part !== '..');
    return parts.join('/') || 'converted.md';
  }
  function uniqueDownloadPath(directory: string, relativePath: string, used: Set<string>) {
    const baseDir = directory.replace(/[\\/]+$/, '');
    const build = (relative: string) => `${baseDir}/${relative}`;
    const candidate = build(relativePath);
    if (!used.has(candidate.toLowerCase())) {
      used.add(candidate.toLowerCase());
      return candidate;
    }
    const slash = relativePath.lastIndexOf('/');
    const dirPart = slash >= 0 ? relativePath.slice(0, slash + 1) : '';
    const name = slash >= 0 ? relativePath.slice(slash + 1) : relativePath;
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    const extension = dot > 0 ? name.slice(dot) : '';
    for (let index = 2; index < 1000; index += 1) {
      const next = build(`${dirPart}${base} (${index})${extension}`);
      if (!used.has(next.toLowerCase())) {
        used.add(next.toLowerCase());
        return next;
      }
    }
    throw new Error(t('msg.convert.downloadFailed'));
  }
  async function downloadAll() {
    const targets = batchFiles.value.filter(file => file.convertedContent);
    if (!targets.length) return;
    try {
      const directory = await open({ directory: true, title: t('msg.chooseSaveDir'), multiple: false });
      if (typeof directory !== 'string' || !directory) return;
      const used = new Set<string>();
      let saved = 0;
      let failed = 0;
      for (const file of targets) {
        try {
          const targetPath = uniqueDownloadPath(directory, safeRelativePath(file), used);
          await request('/api/files/write', {
            method: 'POST',
            body: JSON.stringify({ path: targetPath, content: file.convertedContent }),
          });
          file.actionError = '';
          saved += 1;
        } catch (err) {
          file.actionError = err instanceof Error ? err.message : t('msg.convert.downloadFailed');
          failed += 1;
        }
      }
      if (failed > 0) showError(t('msg.convert.downloadDonePartial', { saved, failed }));
      else showMessage(t('msg.convert.savedCount', { count: saved }));
    } catch (err) {
      showError(err instanceof Error ? err.message : t('records.saveFailed'));
    }
  }
  function openReplaceConfirm() {
    if (!replaceableCount.value) {
      showMessage(t('msg.convert.replaceNothing'));
      return;
    }
    replaceBackup.value = false;
    replaceConfirmOpen.value = true;
  }
  async function replaceAll() {
    if (replacing.value) return;
    const targets = batchFiles.value.filter(
      file =>
        (file.status === 'success' || file.status === 'partial') &&
        file.convertedContent &&
        file.sourcePath
    );
    if (!targets.length) {
      replaceConfirmOpen.value = false;
      showMessage(t('msg.convert.replaceNothing'));
      return;
    }
    replacing.value = true;
    try {
      const data = await request<ReplaceMarkdownResponse>('/api/files/replace-markdown', {
        method: 'POST',
        body: JSON.stringify({
          files: targets.map(file => ({ path: file.sourcePath || '', content: file.convertedContent })),
          backup: replaceBackup.value,
        }),
      });
      const resultsByPath = new Map<string, ReplaceMarkdownResult>();
      for (const result of data.results || []) {
        resultsByPath.set((result.path || '').trim(), result);
      }
      let replaced = 0;
      for (const file of targets) {
        const result = resultsByPath.get((file.sourcePath || '').trim());
        if (result?.status === 'replaced') {
          file.replacedAt = Date.now();
          file.actionError = '';
          replaced += 1;
        } else {
          file.actionError = result?.error || t('msg.convert.replaceFailed');
        }
      }
      replaceConfirmOpen.value = false;
      const failed = targets.length - replaced;
      if (failed === 0) showMessage(t('msg.convert.replaceDone', { count: replaced }));
      else if (replaced > 0) showError(t('msg.convert.replaceDonePartial', { replaced, failed }));
      else showError(t('msg.convert.replaceFailed'));
      persistConvertWorkspace();
    } catch (err) {
      showError(err instanceof Error ? err.message : t('msg.convert.replaceFailed'));
    } finally {
      replacing.value = false;
    }
  }
  function togglePreview(file: BatchFile) {
    file.previewOpen = !file.previewOpen;
  }
  function changedLines(file: BatchFile) {
    if (!file.convertedContent) return [];
    const before = file.content.split('\n');
    const after = file.convertedContent.split('\n');
    const rows = [] as Array<{ line: number; before: string; after: string }>;
    const max = Math.max(before.length, after.length);
    for (let index = 0; index < max; index += 1) {
      if ((before[index] || '') !== (after[index] || '')) rows.push({ line: index + 1, before: before[index] || '', after: after[index] || '' });
    }
    return rows;
  }
  return {
    convertForm,
    pasteForm,
    batchFiles,
    targetDropdownOpen,
    uploadDragActive,
    githubProxyDialogOpen,
    githubProxyEnabled,
    githubProxyURL,
    targetConfigs,
    defaultTarget,
    selectedTargetConfig,
    totalImages,
    convertedCount,
    downloadableCount,
    replaceableCount,
    replaceSkippedCount,
    pendingFolder,
    replaceConfirmOpen,
    replaceBackup,
    replacing,
    canConvertBatch,
    hasGithubImages,
    statusLabel,
    targetConfigLabel,
    selectTargetConfig,
    restoreConvertWorkspace,
    resumeConvertTask,
    cancelConvertTask,
    clearActiveConvertTaskMarker,
    stopConvertTaskPolling,
    resetConvertForm,
    handleFiles,
    handleFileDrop,
    chooseMarkdownFolder,
    confirmFolderScope,
    addPastedDocument,
    removeBatchFile,
    removeBatchFiles,
    clearBatchFiles,
    analyzeBatch,
    convertBatch,
    closeGithubProxyDialog,
    confirmGithubProxyConvert,
    revealSourceFile,
    downloadFile,
    downloadAll,
    openReplaceConfirm,
    replaceAll,
    togglePreview,
    changedLines,
  };
}
