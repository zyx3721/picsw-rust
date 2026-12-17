<script setup lang="ts">
import { computed, ref } from 'vue';
import { ListChecks, Trash2, X } from 'lucide-vue-next';
import { useWorkspaceContext } from '../../composables/useWorkspaceContext';
import type { TaskProgressSession } from '../../composables/workspace/taskProgress';
import { t } from '../../i18n';

const { taskProgress, taskProgressSessions, activeTaskCount, activeSessionId, openTaskProgress, clearFinishedTaskProgress } =
  useWorkspaceContext();
const panelOpen = ref(false);

const finishedCount = computed(
  () =>
    taskProgressSessions.value.filter(
      session => session.state.status !== 'running' && session.state.status !== 'interrupted'
    ).length
);

const visible = computed(
  () =>
    taskProgressSessions.value.length > 0 &&
    (!taskProgress.open ||
      taskProgressSessions.value.some(session => session.id !== activeSessionId.value))
);

function kindLabel(session: TaskProgressSession) {
  const kind = session.state.taskKind;
  if (kind === 'convert') return t('dlg.task.kindConvert');
  if (kind === 'localUpload') return t('dlg.task.kindLocalUpload');
  if (kind === 'download') return t('dlg.task.kindDownload');
  return session.state.title;
}

function statusLabel(session: TaskProgressSession) {
  const status = session.state.status;
  if (status === 'running') return t('dlg.task.sessionRunning');
  if (status === 'interrupted') return t('dlg.task.sessionInterrupted');
  if (status === 'success') return t('dlg.task.sessionSuccess');
  if (status === 'failed') return t('dlg.task.sessionFailed');
  if (status === 'cancelled') return t('dlg.task.sessionCancelled');
  return status;
}

function selectSession(session: TaskProgressSession) {
  panelOpen.value = false;
  openTaskProgress(session.id);
}

function togglePanel() {
  panelOpen.value = !panelOpen.value;
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="task-bubble-root">
      <div v-if="panelOpen" class="task-bubble-backdrop" role="presentation" @click.stop="panelOpen = false"></div>
      <section
        v-if="panelOpen"
        class="task-bubble-panel"
        role="dialog"
        :aria-label="t('dlg.task.bubbleTitle')"
        @click.stop
      >
        <div class="task-bubble-panel-head">
          <strong>{{ t('dlg.task.bubbleTitle') }}</strong>
          <div class="task-bubble-panel-actions">
            <button
              class="ghost task-bubble-clear"
              type="button"
              :disabled="finishedCount === 0"
              @click="clearFinishedTaskProgress"
            >
              <Trash2 :size="14" />{{ t('dlg.task.clearFinished') }}
            </button>
            <button
              class="ghost icon-only"
              type="button"
              :aria-label="t('common.close')"
              @click="panelOpen = false"
            >
              <X :size="16" />
            </button>
          </div>
        </div>
        <div class="task-bubble-list">
          <button
            v-for="session in taskProgressSessions"
            :key="session.id"
            class="task-bubble-item"
            type="button"
            :data-status="session.state.status"
            @click="selectSession(session)"
          >
            <span class="task-bubble-item-main">
              <strong>{{ session.state.title }}</strong>
              <small>{{ kindLabel(session) }} · {{ statusLabel(session) }}</small>
            </span>
            <span class="task-bubble-item-count">{{ session.state.current }} / {{ session.state.total }}</span>
          </button>
          <p v-if="!taskProgressSessions.length" class="task-bubble-empty">{{ t('dlg.task.bubbleEmpty') }}</p>
        </div>
        <p class="task-bubble-hint">{{ t('dlg.task.bubbleHint') }}</p>
      </section>
      <button
        class="task-bubble"
        type="button"
        :aria-label="t('dlg.task.bubbleAria')"
        @click.stop="togglePanel"
      >
        <ListChecks :size="24" />
        <span v-if="activeTaskCount > 0" class="task-bubble-badge">{{ activeTaskCount }}</span>
      </button>
    </div>
  </Teleport>
</template>
