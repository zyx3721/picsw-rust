<script setup lang="ts">
import { Ban, CheckCircle2, CircleAlert, LoaderCircle, Minimize2, XCircle } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import AppTooltip from '../AppTooltip.vue';
import { useWorkspaceContext } from '../../composables/useWorkspaceContext';
import { taskDetailText, taskTitleText } from '../../composables/workspace/taskProgress';
import type { TaskDocumentProgress } from '../../composables/workspace/types';
import { t } from '../../i18n';

const { taskProgress, closeTaskProgress, minimizeTaskProgress, resumeTaskProgress, cancelTaskProgress } = useWorkspaceContext();
const taskTitle = computed(() => taskTitleText(taskProgress.taskKind, taskProgress.title));
const taskDetail = computed(() => taskDetailText(taskProgress));

const imageProgress = computed(() => ({
  current: taskProgress.documents.reduce((sum, document) => sum + document.processed_images, 0),
  total: taskProgress.documents.reduce((sum, document) => sum + document.total_images, 0),
}));
const imageTotalReferences = computed(() => Math.max(taskProgress.imageTotal, imageProgress.value.total));
const progressPercent = computed(() => {
  if (imageProgress.value.total > 0) {
    return Math.min(100, Math.round((imageProgress.value.current / imageProgress.value.total) * 100));
  }
  if (!taskProgress.total) return 0;
  return Math.min(100, Math.round((taskProgress.current / taskProgress.total) * 100));
});
const isRunning = computed(() => taskProgress.status === 'running');
const showCloseButton = computed(() => !isRunning.value && taskProgress.status !== 'interrupted');
const supportsTaskActions = computed(
  () => taskProgress.taskKind === 'convert' || taskProgress.taskKind === 'localUpload' || taskProgress.taskKind === 'download'
);
const cancellable = computed(
  () => supportsTaskActions.value && (taskProgress.status === 'running' || taskProgress.status === 'interrupted')
);
const showFooter = computed(() => supportsTaskActions.value || !isRunning.value);
const resumeLabel = computed(() => {
  if (taskProgress.taskKind === 'convert') return t('dlg.task.resumeConvert');
  if (taskProgress.taskKind === 'localUpload') return t('dlg.task.resumeUpload');
  if (taskProgress.taskKind === 'download') return t('dlg.task.resumeDownload');
  return t('dlg.task.resume');
});
const cancelLabel = computed(() => {
  if (taskProgress.taskKind === 'convert') return t('dlg.task.cancelConvert');
  if (taskProgress.taskKind === 'localUpload') return t('dlg.task.cancelUpload');
  if (taskProgress.taskKind === 'download') return t('dlg.task.cancelDownload');
  return t('dlg.task.cancel');
});
type DocumentFilter = 'all' | 'success' | 'partial' | 'failed' | 'skipped';

const documentFilter = ref<DocumentFilter>('all');
const visibleDocuments = computed(() =>
  documentFilter.value === 'all'
    ? taskProgress.documents
    : taskProgress.documents.filter(document => document.status === documentFilter.value)
);
const runningDocumentCount = computed(
  () => visibleDocuments.value.filter(document => document.status === 'running').length
);

watch(
  () => taskProgress.taskId,
  () => {
    documentFilter.value = 'all';
  }
);

function toggleDocumentFilter(filter: Exclude<DocumentFilter, 'all'>) {
  documentFilter.value = documentFilter.value === filter ? 'all' : filter;
}

function documentPercent(document: TaskDocumentProgress) {
  if (document.status === 'success' || document.status === 'skipped') return 100;
  if (document.status === 'queued') return 0;
  if (!document.total_images) return 0;
  return Math.min(100, Math.round((document.processed_images / document.total_images) * 100));
}

function documentStatusLabel(status: TaskDocumentProgress['status']) {
  return {
    queued: t('dlg.task.docQueued'),
    running: t('dlg.task.docRunning'),
    success: t('dlg.task.docSuccess'),
    partial: t('dlg.task.docPartial'),
    failed: t('dlg.task.docFailed'),
    skipped: t('dlg.task.docSkipped'),
    interrupted: t('dlg.task.docInterrupted'),
    cancelled: t('dlg.task.docCancelled'),
  }[status];
}

function documentCountLabel(document: TaskDocumentProgress) {
  return t('dlg.task.docImages', { done: document.processed_images, total: document.total_images });
}
</script>

<template>
  <div v-if="taskProgress.open" class="modal-backdrop task-progress-backdrop" role="presentation">
    <section class="confirm-dialog task-progress-dialog" role="dialog" aria-modal="true" aria-labelledby="task-progress-title">
      <div class="dialog-head task-progress-head">
        <div class="dialog-icon task-progress-icon" :data-status="taskProgress.status">
          <LoaderCircle v-if="isRunning" :size="24" class="spin-icon" />
          <CheckCircle2 v-else-if="taskProgress.status === 'success'" :size="24" />
          <CircleAlert v-else-if="taskProgress.status === 'interrupted'" :size="24" />
          <Ban v-else-if="taskProgress.status === 'cancelled'" :size="24" />
          <XCircle v-else :size="24" />
        </div>
        <h2 id="task-progress-title">{{ taskTitle }}</h2>
        <div class="task-progress-counts">
          <span class="task-progress-total">{{ t('dlg.task.progress', { current: taskProgress.current, total: taskProgress.total }) }}</span>
          <span class="task-progress-total task-progress-image-stats">
            <span>{{ t('dlg.task.imageCounts') }}</span>
            <AppTooltip :label="t('dlg.task.imageProcessed')" wrap center>
              <span class="task-progress-image-value">{{ imageProgress.current }}</span>
            </AppTooltip>
            <span class="task-progress-image-sep">/</span>
            <AppTooltip :label="t('dlg.task.imageDeduped')" wrap center>
              <span class="task-progress-image-value">{{ imageProgress.total }}</span>
            </AppTooltip>
            <span class="task-progress-image-sep">/</span>
            <AppTooltip :label="t('dlg.task.imageTotal')" wrap center>
              <span class="task-progress-image-value">{{ imageTotalReferences }}</span>
            </AppTooltip>
          </span>
        </div>
      </div>
      <div class="dialog-copy">
        <p>{{ taskProgress.message }}</p>
        <p v-if="taskDetail">{{ taskDetail }}</p>
      </div>
      <div class="task-progress-meter" aria-hidden="true">
        <span :style="{ width: progressPercent + '%' }"></span>
      </div>
      <div class="task-progress-stats">
        <AppTooltip :label="t('dlg.task.filterHint')" wrap center>
          <button
            class="task-progress-stat"
            type="button"
            data-status="success"
            :class="{ active: documentFilter === 'success' }"
            :aria-pressed="documentFilter === 'success'"
            @click="toggleDocumentFilter('success')"
          >
            {{ t('dlg.task.successCount', { count: taskProgress.success }) }}
          </button>
        </AppTooltip>
        <AppTooltip :label="t('dlg.task.filterHint')" wrap center>
          <button
            class="task-progress-stat"
            type="button"
            data-status="partial"
            :class="{ active: documentFilter === 'partial' }"
            :aria-pressed="documentFilter === 'partial'"
            @click="toggleDocumentFilter('partial')"
          >
            {{ t('dlg.task.partialCount', { count: taskProgress.partial }) }}
          </button>
        </AppTooltip>
        <AppTooltip :label="t('dlg.task.filterHint')" wrap center>
          <button
            class="task-progress-stat"
            type="button"
            data-status="failed"
            :class="{ active: documentFilter === 'failed' }"
            :aria-pressed="documentFilter === 'failed'"
            @click="toggleDocumentFilter('failed')"
          >
            {{ t('dlg.task.failedCount', { count: taskProgress.failed }) }}
          </button>
        </AppTooltip>
        <AppTooltip :label="t('dlg.task.filterHint')" wrap center>
          <button
            class="task-progress-stat"
            type="button"
            data-status="skipped"
            :class="{ active: documentFilter === 'skipped' }"
            :aria-pressed="documentFilter === 'skipped'"
            @click="toggleDocumentFilter('skipped')"
          >
            {{ t('dlg.task.skippedCount', { count: taskProgress.skipped }) }}
          </button>
        </AppTooltip>
      </div>
      <div v-if="taskProgress.documents.length" class="task-progress-docs" aria-live="polite">
        <div class="task-progress-docs-head">
          <span>{{ t('dlg.task.docsTitle') }}</span>
          <span v-if="runningDocumentCount > 0" class="task-progress-docs-running">
            {{ t('dlg.task.docsRunning', { count: runningDocumentCount }) }}
          </span>
        </div>
        <div class="task-progress-doc-list">
          <div
            v-for="document in visibleDocuments"
            :key="document.id"
            class="task-progress-doc"
            :data-status="document.status"
          >
            <div class="task-progress-doc-head">
              <AppTooltip class="task-progress-doc-name" :label="document.filename" wrap>
                <span>{{ document.filename }}</span>
              </AppTooltip>
              <span class="task-progress-doc-status">{{ documentStatusLabel(document.status) }}</span>
              <span class="task-progress-doc-count">{{ documentCountLabel(document) }}</span>
            </div>
            <div class="task-progress-doc-meter" aria-hidden="true">
              <span :style="{ width: documentPercent(document) + '%' }"></span>
            </div>
          </div>
          <p v-if="!visibleDocuments.length" class="task-progress-doc-empty">{{ t('dlg.task.filterEmpty') }}</p>
        </div>
      </div>
      <p v-if="isRunning" class="task-progress-warning">{{ t('dlg.task.backgroundHint') }}</p>
      <div v-if="showFooter" class="dialog-actions task-progress-actions">
        <button class="ghost task-progress-minimize" type="button" @click="minimizeTaskProgress">
          <Minimize2 :size="17" />{{ t('dlg.task.minimize') }}
        </button>
        <template v-if="supportsTaskActions">
          <button class="success-action" type="button" :disabled="!taskProgress.resumable" @click="resumeTaskProgress">
            {{ resumeLabel }}
          </button>
          <button class="danger" type="button" :disabled="!cancellable" @click="cancelTaskProgress">
            {{ cancelLabel }}
          </button>
        </template>
        <button v-if="showCloseButton" class="primary" type="button" @click="closeTaskProgress">{{ t('common.close') }}</button>
      </div>
    </section>
  </div>
</template>
