import { computed, reactive, ref } from 'vue';
import { t } from '../../i18n';
import type { TaskKind, TaskProgressState, TaskProgressStatus } from './types';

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

export function useTaskProgress() {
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
  }

  function attachTaskId(taskId: number) {
    if (taskId <= 0 || !activeSessionId.value) return;
    const previous = sessionTaskIds.get(taskId);
    if (previous && previous !== activeSessionId.value) {
      delete taskSessions[previous];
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
    else taskSessions[target.id].updatedAt = Date.now();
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
    if (!session || session.state.status === 'running') return;
    delete taskSessions[sessionId];
    if (session.state.taskId > 0 && sessionTaskIds.get(session.state.taskId) === sessionId) {
      sessionTaskIds.delete(session.state.taskId);
    }
    if (activeSessionId.value === sessionId) {
      activeSessionId.value = '';
      Object.assign(taskProgress, emptyTaskState());
    }
  }

  function clearFinishedTaskProgress() {
    for (const [sessionId, session] of Object.entries(taskSessions)) {
      if (session.state.status === 'running' || session.state.status === 'interrupted') continue;
      delete taskSessions[sessionId];
      if (session.state.taskId > 0 && sessionTaskIds.get(session.state.taskId) === sessionId) {
        sessionTaskIds.delete(session.state.taskId);
      }
      if (activeSessionId.value === sessionId) {
        activeSessionId.value = '';
        Object.assign(taskProgress, emptyTaskState());
      }
    }
  }

  function closeTaskProgress() {
    if (!taskProgress.open || !taskProgress.closable) return;
    const sessionId = activeSessionId.value;
    if (sessionId) {
      const taskId = taskProgress.taskId;
      delete taskSessions[sessionId];
      if (taskId > 0 && sessionTaskIds.get(taskId) === sessionId) {
        sessionTaskIds.delete(taskId);
      }
    }
    activeSessionId.value = '';
    Object.assign(taskProgress, emptyTaskState());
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
