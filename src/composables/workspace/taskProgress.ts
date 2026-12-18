import { computed, reactive, ref } from 'vue';
import { t } from '../../i18n';
import type { TaskDocumentProgress, TaskKind, TaskProgressState, TaskProgressStatus } from './types';
import type { WorkspaceStorage } from './workspaceStorage';

export const TASK_SESSIONS_STORAGE_KEY = 'picbed_task_sessions';
const TASK_PROGRESS_STATUSES: TaskProgressStatus[] = ['idle', 'running', 'success', 'failed', 'interrupted', 'cancelled'];
const TASK_DOCUMENT_STATUSES: TaskDocumentProgress['status'][] = ['queued', 'running', 'success', 'partial', 'failed', 'skipped', 'interrupted', 'cancelled'];

type TaskTextParams = Record<string, string | number>;

type StartTaskInput = {
  title: string;
  message: string;
  total: number;
  detail?: string;
  detailKey?: string;
  detailParams?: TaskTextParams;
  imageTotal?: number;
  taskId?: number;
  taskKind?: TaskKind;
};

type UpdateTaskInput = Partial<Pick<TaskProgressState, 'message' | 'detail' | 'detailKey' | 'detailParams' | 'current' | 'success' | 'partial' | 'failed' | 'skipped' | 'documents' | 'total' | 'taskId' | 'taskKind' | 'resumable'>> & {
  status?: TaskProgressStatus;
};

type FinishTaskInput = {
  status: Exclude<TaskProgressStatus, 'idle' | 'running'>;
  message: string;
  detail?: string;
  detailKey?: string;
  detailParams?: TaskTextParams;
  current?: number;
  resumable?: boolean;
  taskId?: number;
};

export type TaskProgressSession = {
  id: string;
  state: TaskProgressState;
  updatedAt: number;
};

function emptyTaskState(): TaskProgressState {
  return {
    open: false,
    title: '',
    message: '',
    detail: '',
    detailKey: '',
    detailParams: {},
    imageTotal: 0,
    current: 0,
    total: 0,
    success: 0,
    partial: 0,
    failed: 0,
    skipped: 0,
    status: 'idle',
    closable: true,
    documents: [],
    taskId: 0,
    taskKind: '',
    resumable: false,
  };
}

function cloneState(state: TaskProgressState): TaskProgressState {
  return {
    ...state,
    documents: state.documents.map(document => ({ ...document })),
  };
}

function toFiniteNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function normalizeDocumentProgress(value: unknown): TaskDocumentProgress | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Partial<TaskDocumentProgress>;
  const status =
    typeof source.status === 'string' && TASK_DOCUMENT_STATUSES.includes(source.status as TaskDocumentProgress['status'])
      ? (source.status as TaskDocumentProgress['status'])
      : 'queued';
  return {
    id: toFiniteNumber(source.id),
    filename: typeof source.filename === 'string' ? source.filename : '',
    total_images: toFiniteNumber(source.total_images),
    processed_images: toFiniteNumber(source.processed_images),
    status,
    error: typeof source.error === 'string' ? source.error : '',
  };
}

function normalizePersistedState(value: unknown): TaskProgressState | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Partial<TaskProgressState>;
  const status =
    typeof source.status === 'string' && TASK_PROGRESS_STATUSES.includes(source.status as TaskProgressStatus)
      ? (source.status as TaskProgressStatus)
      : 'idle';
  const taskKind: TaskKind =
    source.taskKind === 'convert' || source.taskKind === 'localUpload' || source.taskKind === 'download'
      ? source.taskKind
      : '';
  const detailParams =
    source.detailParams && typeof source.detailParams === 'object' && !Array.isArray(source.detailParams)
      ? Object.fromEntries(
          Object.entries(source.detailParams).filter(([, item]) => typeof item === 'string' || typeof item === 'number')
        )
      : {};
  return {
    open: false,
    title: typeof source.title === 'string' ? source.title : '',
    message: typeof source.message === 'string' ? source.message : '',
    detail: typeof source.detail === 'string' ? source.detail : '',
    detailKey: typeof source.detailKey === 'string' ? source.detailKey : '',
    detailParams,
    imageTotal: toFiniteNumber(source.imageTotal),
    current: toFiniteNumber(source.current),
    total: toFiniteNumber(source.total),
    success: toFiniteNumber(source.success),
    partial: toFiniteNumber(source.partial),
    failed: toFiniteNumber(source.failed),
    skipped: toFiniteNumber(source.skipped),
    status: status === 'running' ? 'interrupted' : status,
    closable: source.closable !== false,
    documents: Array.isArray(source.documents)
      ? source.documents
          .map(normalizeDocumentProgress)
          .filter((document): document is TaskDocumentProgress => document !== null)
      : [],
    taskId: toFiniteNumber(source.taskId),
    taskKind,
    resumable: source.resumable === true,
  };
}

function applyUpdate(state: TaskProgressState, input: UpdateTaskInput) {
  if (input.message !== undefined) state.message = input.message;
  if (input.detail !== undefined) state.detail = input.detail;
  if (input.detailKey !== undefined) state.detailKey = input.detailKey;
  if (input.detailParams !== undefined) state.detailParams = input.detailParams;
  if (input.current !== undefined) state.current = input.current;
  if (input.total !== undefined) state.total = input.total;
  if (input.success !== undefined) state.success = input.success;
  if (input.partial !== undefined) state.partial = input.partial;
  if (input.failed !== undefined) state.failed = input.failed;
  if (input.skipped !== undefined) state.skipped = input.skipped;
  if (input.documents !== undefined) state.documents = input.documents;
  if (input.taskId !== undefined) state.taskId = input.taskId;
  if (input.taskKind !== undefined) state.taskKind = input.taskKind;
  if (input.resumable !== undefined) state.resumable = input.resumable;
  if (input.status !== undefined) state.status = input.status;
}

function terminalTaskId(session: TaskProgressSession) {
  if (session.state.taskId <= 0) return 0;
  const status = session.state.status;
  return status === 'success' || status === 'failed' || status === 'cancelled' ? session.state.taskId : 0;
}

export function useTaskProgress(storage: WorkspaceStorage) {
  const taskProgress = reactive<TaskProgressState>(emptyTaskState());
  const taskSessions = reactive<Record<string, TaskProgressSession>>({});
  const activeSessionId = ref('');
  const sessionTaskIds = new Map<number, string>();
  let sessionSequence = 0;

  const taskProgressSessions = computed(() =>
    Object.values(taskSessions).sort((left, right) => right.updatedAt - left.updatedAt)
  );
  const activeTaskCount = computed(
    () =>
      taskProgressSessions.value.filter(
        session => session.state.status === 'running' || session.state.status === 'interrupted'
      ).length
  );

  let restored = false;

  function persistTaskSessions() {
    const sessions = Object.values(taskSessions).sort((left, right) => right.updatedAt - left.updatedAt);
    storage.set(TASK_SESSIONS_STORAGE_KEY, JSON.stringify({ sessions, savedAt: Date.now() }));
  }

  function restoreTaskSessions() {
    if (restored) return;
    restored = true;
    try {
      const raw = storage.get(TASK_SESSIONS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { sessions?: unknown };
      if (!Array.isArray(parsed.sessions)) return;
      for (const entry of parsed.sessions) {
        if (!entry || typeof entry !== 'object') continue;
        const source = entry as { id?: unknown; state?: unknown; updatedAt?: unknown };
        if (typeof source.id !== 'string' || !source.id) continue;
        const state = normalizePersistedState(source.state);
        if (!state) continue;
        const updatedAt =
          typeof source.updatedAt === 'number' && Number.isFinite(source.updatedAt) ? source.updatedAt : Date.now();
        taskSessions[source.id] = { id: source.id, state, updatedAt };
        if (state.taskId > 0) sessionTaskIds.set(state.taskId, source.id);
      }
    } catch {
      return;
    }
  }

  function nextSessionId() {
    sessionSequence += 1;
    return `task_session_${Date.now()}_${sessionSequence}`;
  }

  function rememberActiveSession() {
    const sessionId = activeSessionId.value;
    if (!sessionId) return;
    const snapshot = cloneState(taskProgress);
    const existing = taskSessions[sessionId];
    if (existing) {
      existing.state = snapshot;
      existing.updatedAt = Date.now();
    } else {
      taskSessions[sessionId] = { id: sessionId, state: snapshot, updatedAt: Date.now() };
    }
    persistTaskSessions();
  }

  function attachTaskId(taskId: number) {
    if (taskId <= 0 || !activeSessionId.value) return;
    const previous = sessionTaskIds.get(taskId);
    if (previous && previous !== activeSessionId.value) {
      delete taskSessions[previous];
      persistTaskSessions();
    }
    sessionTaskIds.set(taskId, activeSessionId.value);
    taskProgress.taskId = taskId;
  }

  function resolveSession(taskId: number) {
    if (!taskId) return { id: activeSessionId.value, active: true };
    const mapped = sessionTaskIds.get(taskId);
    if (mapped && taskSessions[mapped]) {
      return { id: mapped, active: mapped === activeSessionId.value };
    }
    if (taskProgress.taskId === taskId) {
      return { id: activeSessionId.value, active: true };
    }
    if (taskProgress.taskId === 0 && activeSessionId.value) {
      attachTaskId(taskId);
      return { id: activeSessionId.value, active: true };
    }
    return null;
  }

  function startTaskProgress(input: StartTaskInput) {
    const sessionId = nextSessionId();
    Object.assign(taskProgress, {
      open: true,
      title: input.title,
      message: input.message,
      detail: input.detail || '',
      detailKey: input.detailKey || '',
      detailParams: input.detailParams || {},
      imageTotal: input.imageTotal || 0,
      current: 0,
      total: input.total,
      success: 0,
      partial: 0,
      failed: 0,
      skipped: 0,
      status: 'running',
      closable: false,
      documents: [],
      taskId: input.taskId || 0,
      taskKind: input.taskKind || '',
      resumable: false,
    });
    activeSessionId.value = sessionId;
    taskSessions[sessionId] = { id: sessionId, state: cloneState(taskProgress), updatedAt: Date.now() };
    if (input.taskId) {
      const previous = sessionTaskIds.get(input.taskId);
      if (previous && previous !== sessionId) delete taskSessions[previous];
      sessionTaskIds.set(input.taskId, sessionId);
    }
    persistTaskSessions();
  }

  function updateTaskProgress(input: UpdateTaskInput) {
    const taskId = input.taskId && input.taskId > 0 ? input.taskId : 0;
    const target = resolveSession(taskId);
    if (!target) return;
    if (target.active) {
      applyUpdate(taskProgress, input);
      rememberActiveSession();
      return;
    }
    const session = taskSessions[target.id];
    if (!session) return;
    applyUpdate(session.state, input);
    session.updatedAt = Date.now();
    persistTaskSessions();
  }

  function finishTaskProgress(input: FinishTaskInput) {
    const taskId = input.taskId && input.taskId > 0 ? input.taskId : 0;
    const target = resolveSession(taskId);
    if (!target) return;
    const state = target.active ? taskProgress : taskSessions[target.id]?.state;
    if (!state) return;
    state.status = input.status;
    state.message = input.message;
    state.detail = input.detail || '';
    state.detailKey = input.detailKey || '';
    state.detailParams = input.detailParams || {};
    state.current = input.current ?? state.total;
    state.closable = true;
    state.resumable = input.resumable === true;
    if (target.active) rememberActiveSession();
    else {
      taskSessions[target.id].updatedAt = Date.now();
      persistTaskSessions();
    }
  }

  function minimizeTaskProgress() {
    if (!taskProgress.open) return;
    rememberActiveSession();
    taskProgress.open = false;
  }

  function openTaskProgress(sessionId: string) {
    const session = taskSessions[sessionId];
    if (!session) return;
    rememberActiveSession();
    activeSessionId.value = sessionId;
    Object.assign(taskProgress, cloneState(session.state), { open: true });
    if (taskProgress.taskId > 0) {
      sessionTaskIds.set(taskProgress.taskId, sessionId);
    }
  }

  function dismissTaskProgress(sessionId: string) {
    const session = taskSessions[sessionId];
    if (!session || session.state.status === 'running') return [];
    const removedTaskId = terminalTaskId(session);
    delete taskSessions[sessionId];
    if (session.state.taskId > 0 && sessionTaskIds.get(session.state.taskId) === sessionId) {
      sessionTaskIds.delete(session.state.taskId);
    }
    if (activeSessionId.value === sessionId) {
      activeSessionId.value = '';
      Object.assign(taskProgress, emptyTaskState());
    }
    persistTaskSessions();
    return removedTaskId > 0 ? [removedTaskId] : [];
  }

  function clearFinishedTaskProgress() {
    const removedTaskIds: number[] = [];
    let changed = false;
    for (const [sessionId, session] of Object.entries(taskSessions)) {
      if (session.state.status === 'running' || session.state.status === 'interrupted') continue;
      const taskId = terminalTaskId(session);
      delete taskSessions[sessionId];
      changed = true;
      if (taskId > 0) removedTaskIds.push(taskId);
      if (session.state.taskId > 0 && sessionTaskIds.get(session.state.taskId) === sessionId) {
        sessionTaskIds.delete(session.state.taskId);
      }
      if (activeSessionId.value === sessionId) {
        activeSessionId.value = '';
        Object.assign(taskProgress, emptyTaskState());
      }
    }
    if (changed) persistTaskSessions();
    return removedTaskIds;
  }

  function closeTaskProgress() {
    if (!taskProgress.open || !taskProgress.closable) return [];
    const sessionId = activeSessionId.value;
    const removedTaskIds: number[] = [];
    if (sessionId) {
      const taskId = taskProgress.taskId;
      const session = taskSessions[sessionId];
      if (session) {
        const terminalId = terminalTaskId(session);
        if (terminalId > 0) removedTaskIds.push(terminalId);
      }
      delete taskSessions[sessionId];
      if (taskId > 0 && sessionTaskIds.get(taskId) === sessionId) {
        sessionTaskIds.delete(taskId);
      }
    }
    activeSessionId.value = '';
    Object.assign(taskProgress, emptyTaskState());
    persistTaskSessions();
    return removedTaskIds;
  }

  return {
    taskProgress,
    taskProgressSessions,
    activeTaskCount,
    activeSessionId,
    startTaskProgress,
    updateTaskProgress,
    finishTaskProgress,
    minimizeTaskProgress,
    openTaskProgress,
    dismissTaskProgress,
    clearFinishedTaskProgress,
    closeTaskProgress,
    restoreTaskSessions,
  };
}

/// 任务标题按任务类型实时取当前语言文案
export function taskTitleText(taskKind: TaskKind, fallback: string) {
  if (taskKind === 'convert') return t('msg.convert.progressTitle');
  if (taskKind === 'localUpload') return t('msg.local.progressTitle');
  if (taskKind === 'download') return t('msg.download.progressTitle');
  return fallback;
}

/// 任务详情优先按文案键实时解析，原始错误文本保持原样
export function taskDetailText(state: TaskProgressState) {
  return state.detailKey ? t(state.detailKey, state.detailParams) : state.detail;
}

/// 将错误转换为任务详情：Error 保留原文，其他情况回退到指定文案键
export function taskFailureDetail(error: unknown, fallbackKey = 'msg.retryHint') {
  return error instanceof Error && error.message ? { detail: error.message } : { detailKey: fallbackKey };
}
