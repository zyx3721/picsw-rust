<script setup lang="ts">
import { ChevronDown, ChevronUp, DownloadCloud, FileSearch, FolderOpen, Search, Trash2, UploadCloud, X } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import AppTooltip from '../AppTooltip.vue';
import { useWorkspaceContext } from '../../composables/useWorkspaceContext';
import { useQueueSearch } from '../../composables/workspace/queueSearch';
import type { DownloadDocument } from '../../composables/workspace/types';
import { t } from '../../i18n';
import { localizeError } from '../../i18n/errorText';

const {
  loading,
  downloadDragActive,
  downloadDocuments,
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
  typeLabel,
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
} = useWorkspaceContext();

const clearConfirmOpen = ref(false);
const clearTargetIds = ref<string[] | null>(null);
const clearTargetStatusLabel = ref('');
const {
  queueSearch,
  queueStatusFilter,
  queueStatusDropdownOpen,
  queueStatusOptions,
  queueStatusFilterLabel,
  filteredQueueItems,
  currentMatchIndex,
  normalizedQueueQuery,
  queueMatchIds,
  currentMatchId,
  filenameSegments,
  setQueueListRef,
  setQueueRowRef,
  stepQueueMatch,
  clearQueueSearch,
  toggleQueueStatusDropdown,
  selectQueueStatusFilter,
  clearQueueStatusFilter,
} = useQueueSearch(downloadDocuments);
const clearButtonLabel = computed(() =>
  queueStatusFilter.value
    ? t('queue.clearFilteredLabel', { status: queueStatusFilterLabel.value })
    : t('download.clearAllTitle')
);
const clearDialogTitle = computed(() =>
  clearTargetIds.value ? t('queue.clearFilteredTitle') : t('download.clearAllTitle')
);
const clearDialogDesc = computed(() =>
  clearTargetIds.value
    ? t('queue.clearFilteredDesc', { status: clearTargetStatusLabel.value, count: clearTargetIds.value.length })
    : t('download.clearAllDesc', { count: downloadDocuments.value.length })
);
const clearDialogConfirm = computed(() =>
  clearTargetIds.value
    ? t('queue.clearFilteredConfirm', { count: clearTargetIds.value.length })
    : t('download.clearAllConfirm')
);
const downloadListSummary = computed(() => {
  let images = 0;
  let duplicates = 0;
  for (const document of downloadDocuments.value) {
    images += document.images.length;
    const uniqueImages = new Set(document.images.map(image => image.url.trim())).size;
    duplicates += Math.max(0, document.images.length - uniqueImages);
  }
  return t('download.listSummary', {
    documents: downloadDocuments.value.length,
    images,
    duplicateSuffix: duplicates > 0 ? t('download.duplicateSuffix', { count: duplicates }) : '',
  });
});

function remoteImagesLabel(item: DownloadDocument) {
  const uniqueImages = new Set(item.images.map(image => image.url.trim())).size;
  const duplicates = Math.max(0, item.images.length - uniqueImages);
  return `${t('download.remoteImages', { count: item.images.length })}${duplicates > 0 ? t('download.duplicateSuffix', { count: duplicates }) : ''}`;
}

function openClearConfirm() {
  clearTargetIds.value = queueStatusFilter.value ? filteredQueueItems.value.map(item => item.id) : null;
  clearTargetStatusLabel.value = queueStatusFilter.value ? queueStatusFilterLabel.value : '';
  clearConfirmOpen.value = true;
}

/// 确认后按当前筛选清空网络图片文档与识别结果
function confirmClearDocuments() {
  clearConfirmOpen.value = false;
  if (clearTargetIds.value) removeDownloadDocuments(clearTargetIds.value);
  else clearDownloadDocuments();
  clearTargetIds.value = null;
  clearTargetStatusLabel.value = '';
}

function closeDownloadFolderScope() {
  pendingDownloadFolder.value = null;
}
</script>

<template>
<section class="grid convert-layout">
  <div class="panel stack">
    <div class="section-title">
      <div>
        <p class="section-kicker">Remote</p>
        <h2>{{ t('download.docTitle') }}</h2>
      </div>
      <div class="upload-actions">
        <button
          class="upload-control folder-control"
          type="button"
          :disabled="loading"
          @click="chooseDownloadDocumentFolder"
        >
          <FolderOpen :size="18" /><span>{{ t('convert.chooseFolder') }}</span>
        </button>
        <label
          class="upload-control"
          :class="{ dragging: downloadDragActive }"
          @dragenter.prevent="downloadDragActive = true"
          @dragover.prevent="downloadDragActive = true"
          @dragleave.prevent="downloadDragActive = false"
          @drop.prevent="handleDownloadDocumentDrop"
          ><UploadCloud :size="18" /><span>{{ t('convert.uploadHint') }}</span
          ><input type="file" multiple accept=".md,text/markdown" @change="handleDownloadDocumentFiles"
        /></label>
      </div>
    </div>
    <div v-if="downloadDocuments.length" class="batch-list-head">
      <span>{{ downloadListSummary }}</span>
      <div class="batch-list-tools">
        <div class="record-filter status-filter custom-select queue-status-filter" :class="{ open: queueStatusDropdownOpen }">
          <button
            class="select-trigger"
            :class="{ 'has-clear': queueStatusFilter }"
            type="button"
            :aria-expanded="queueStatusDropdownOpen"
            :aria-label="t('queue.statusFilterAria')"
            @click="toggleQueueStatusDropdown"
          >
            <span :class="{ placeholder: !queueStatusFilter }">{{ queueStatusFilterLabel }}</span>
            <ChevronDown v-if="!queueStatusFilter" :size="16" class="select-chevron" />
          </button>
          <button v-if="queueStatusFilter" class="record-filter-clear" type="button" :aria-label="t('queue.clearFilter')" @click="clearQueueStatusFilter">
            <X :size="14" />
          </button>
          <div v-if="queueStatusDropdownOpen" class="select-menu">
            <button
              v-for="option in queueStatusOptions"
              :key="option.value"
              class="select-option"
              :class="{ selected: queueStatusFilter === option.value }"
              type="button"
              @click="selectQueueStatusFilter(option.value)"
            >{{ option.label }}</button>
          </div>
        </div>
        <div
          class="queue-search"
          role="search"
          @keydown.up.prevent="stepQueueMatch(-1)"
          @keydown.down.prevent="stepQueueMatch(1)"
        >
          <Search :size="15" />
          <input
            v-model="queueSearch"
            type="search"
            :placeholder="t('convert.searchPlaceholder')"
            :aria-label="t('convert.searchPlaceholder')"
          />
          <span v-if="normalizedQueueQuery && queueMatchIds.length" class="queue-search-count">
            {{ t('convert.searchMatchCount', { current: currentMatchIndex + 1, total: queueMatchIds.length }) }}
          </span>
          <AppTooltip :label="t('convert.searchPrev')" wrap center>
            <button
              class="queue-search-nav"
              type="button"
              :disabled="!queueMatchIds.length"
              :aria-label="t('convert.searchPrev')"
              @click="stepQueueMatch(-1)"
            >
              <ChevronUp :size="15" />
            </button>
          </AppTooltip>
          <AppTooltip :label="t('convert.searchNext')" wrap center>
            <button
              class="queue-search-nav"
              type="button"
              :disabled="!queueMatchIds.length"
              :aria-label="t('convert.searchNext')"
              @click="stepQueueMatch(1)"
            >
              <ChevronDown :size="15" />
            </button>
          </AppTooltip>
          <AppTooltip v-if="queueSearch" :label="t('convert.searchClear')" wrap center>
            <button
              class="queue-search-clear"
              type="button"
              :aria-label="t('convert.searchClear')"
              @click="clearQueueSearch"
            >
              <X :size="14" />
            </button>
          </AppTooltip>
        </div>
        <AppTooltip :label="clearButtonLabel" wrap center>
          <button
            class="ghost danger-text queue-clear-button"
            type="button"
            :disabled="loading || downloadActive || filteredQueueItems.length === 0"
            :aria-label="clearButtonLabel"
            @click="openClearConfirm"
          >
            <Trash2 :size="15" />
          </button>
        </AppTooltip>
      </div>
    </div>
    <div :ref="setQueueListRef" class="batch-list local-list">
      <div
        v-for="item in filteredQueueItems"
        :key="item.id"
        :ref="element => setQueueRowRef(item.id, element)"
        class="batch-row"
        :class="{ 'queue-search-current': item.id === currentMatchId }"
        :data-status="item.status"
      >
        <div class="row-info">
          <strong><template v-for="(segment, index) in filenameSegments(item.filename)" :key="index"><mark v-if="segment.matched" class="queue-search-hit" :class="{ current: item.id === currentMatchId }">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template></strong>
          <AppTooltip
            v-if="item.displayPath && item.displayPath !== item.filename"
            :label="item.sourcePath || item.displayPath"
            wrap
          >
            <small class="batch-source-path">{{ item.displayPath }}</small>
          </AppTooltip>
          <span>{{ downloadStatusLabel(item.status) }} · {{ remoteImagesLabel(item) }}</span
          ><AppTooltip v-if="item.error" :label="localizeError(item.error)" wrap>
            <small class="error-tip-text">{{ localizeError(item.error) }}</small>
          </AppTooltip>
        </div>
        <div class="row-actions">
          <button class="danger icon-only" type="button" @click="removeDownloadDocument(item.id)">
            <Trash2 :size="17" />
          </button>
        </div>
      </div>
      <p v-if="downloadDocuments.length === 0" class="empty">{{ t('download.docEmpty') }}</p>
      <p v-else-if="filteredQueueItems.length === 0" class="empty">{{ t('queue.filterEmpty') }}</p>
    </div>
  </div>
  <div class="panel stack">
    <div class="section-title">
      <div>
        <p class="section-kicker">Images</p>
        <h2>{{ t('download.imagesTitle') }}</h2>
      </div>
    </div>
    <div class="local-summary summary-filters download-summary" role="group" :aria-label="t('download.filterGroup')">
      <button
        class="summary-filter"
        :class="{ active: downloadFilter === 'all' }"
        type="button"
        :aria-pressed="downloadFilter === 'all'"
        @click="setDownloadFilter('all')"
      >
        {{ t('download.imagesCount', { count: downloadTotalCount }) }}
      </button>
      <button
        class="summary-filter"
        :class="{ active: downloadFilter === 'success' }"
        type="button"
        :aria-pressed="downloadFilter === 'success'"
        @click="setDownloadFilter('success')"
      >
        {{ t('download.successCount', { count: downloadSuccessCount }) }}
      </button>
      <button
        class="summary-filter"
        :class="{ active: downloadFilter === 'failed' }"
        type="button"
        :aria-pressed="downloadFilter === 'failed'"
        @click="setDownloadFilter('failed')"
      >
        {{ t('download.failedCount', { count: downloadFailedCount }) }}
      </button>
      <button
        class="summary-filter"
        :class="{ active: downloadFilter === 'skipped' }"
        type="button"
        :aria-pressed="downloadFilter === 'skipped'"
        @click="setDownloadFilter('skipped')"
      >
        {{ t('download.skippedCount', { count: downloadSkippedCount }) }}
      </button>
    </div>
    <div class="batch-list local-image-list">
      <div
        v-for="image in downloadFilteredItems"
        :key="image.key"
        class="batch-row local-image-row"
        :data-status="image.status"
      >
        <div>
          <AppTooltip class="local-image-name" :label="image.name" wrap>
            <strong>{{ image.name }}</strong>
          </AppTooltip>
          <AppTooltip class="local-image-path" :label="image.url" wrap>
            <span>{{ image.url }}</span>
          </AppTooltip>
          <AppTooltip v-if="image.error" :label="localizeError(image.error)" wrap>
            <small class="error-tip-text">{{ localizeError(image.error) }}</small>
          </AppTooltip>
        </div>
        <small>
          {{ typeLabel(image.picbed) }}<template v-if="image.status === 'skipped'"> · {{ t('download.skippedBadge') }}</template>
        </small>
      </div>
      <p v-if="downloadFilteredItems.length === 0" class="empty">
        {{ downloadItems.length ? t('download.filterEmpty') : t('download.listEmpty') }}
      </p>
    </div>
  </div>
  <div class="panel stack local-action-panel">
    <div class="section-title">
      <div>
        <p class="section-kicker">Target</p>
        <h2>{{ t('download.settingsTitle') }}</h2>
      </div>
    </div>
    <div class="conversion-controls local-controls">
      <label class="select-field local-target-field">
        <span>{{ t('download.dirLabel') }}</span>
        <div class="download-dir-field">
          <input
            v-model="downloadTargetDir"
            type="text"
            :placeholder="t('download.dirPlaceholder')"
            spellcheck="false"
          /><AppTooltip class="download-dir-tooltip" :label="t('common.chooseDir')" center>
            <button class="ghost icon-only" type="button" :aria-label="t('common.chooseDir')" @click="selectDownloadDir">
              <FolderOpen :size="17" />
            </button>
          </AppTooltip>
        </div>
      </label>
      <div class="actions compact-actions">
        <button class="secondary" type="button" :disabled="loading || downloadDocuments.length === 0" @click="analyzeDownloadDocuments(true)">
          <FileSearch :size="18" />{{ t('download.analyzeDocs') }}</button
        ><button class="primary" type="button" :disabled="!canDownloadBatch" @click="downloadAllImages">
          <DownloadCloud :size="18" />{{ downloadActive ? t('download.downloading') : t('download.start') }}
        </button>
      </div>
    </div>
  </div>
  <Teleport to="body">
    <div v-if="pendingDownloadFolder" class="modal-backdrop" role="presentation" @click.self="closeDownloadFolderScope">
      <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="download-folder-scope-title">
        <div class="sync-dialog-head">
          <h2 id="download-folder-scope-title"><FolderOpen :size="20" />{{ t('convert.folderScopeTitle') }}</h2>
        </div>
        <div class="dialog-copy">
          <p>{{ t('convert.folderScopeDesc', { name: pendingDownloadFolder.name }) }}</p>
          <AppTooltip :label="pendingDownloadFolder.path" wrap>
            <small class="dialog-path">{{ pendingDownloadFolder.path }}</small>
          </AppTooltip>
        </div>
        <div class="dialog-actions">
          <button class="ghost" type="button" :disabled="loading" @click="closeDownloadFolderScope">
            {{ t('common.cancel') }}
          </button>
          <button class="secondary" type="button" :disabled="loading" @click="confirmDownloadFolderScope(false)">
            {{ t('convert.folderCurrentOnly') }}
          </button>
          <button class="primary" type="button" :disabled="loading" @click="confirmDownloadFolderScope(true)">
            <FolderOpen :size="17" />{{ t('convert.folderRecursive') }}
          </button>
        </div>
      </section>
    </div>
    <div v-if="clearConfirmOpen" class="modal-backdrop" role="presentation" @click.self="clearConfirmOpen = false">
      <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="clear-download-title">
        <div class="dialog-head">
          <div class="dialog-icon"><Trash2 :size="22" /></div>
          <h2 id="clear-download-title">{{ clearDialogTitle }}</h2>
        </div>
        <div class="dialog-copy">
          <p>{{ clearDialogDesc }}</p>
        </div>
        <div class="dialog-actions">
          <button class="ghost" type="button" @click="clearConfirmOpen = false">{{ t('common.cancel') }}</button>
          <button class="danger" type="button" @click="confirmClearDocuments">
            <Trash2 :size="17" />{{ clearDialogConfirm }}
          </button>
        </div>
      </section>
    </div>
  </Teleport>
</section>
</template>
