<script setup lang="ts">
import { ChevronDown, ChevronUp, Download, FileCheck2, FileSearch, FolderOpen, ImagePlus, Search, Trash2, UploadCloud, Wand2, X } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import AppTooltip from '../AppTooltip.vue';
import { useWorkspaceContext } from '../../composables/useWorkspaceContext';
import { useQueueSearch } from '../../composables/workspace/queueSearch';
import type { ConversionRecordDetail, LocalDocument, ScannedLocalImage } from '../../composables/workspace/types';
import { t } from '../../i18n';
import { localizeError, localizeImageError } from '../../i18n/errorText';

const {
  loading,
  showMessage,
  localTargetConfigId,
  localTargetDropdownOpen,
  localDocumentDragActive,
  localImageDragActive,
  localDocuments,
  localImages,
  localImageFilter,
  localFilteredImages,
  localMissingReferences,
  localTargetConfigs,
  selectedLocalTargetConfig,
  localMatchedCount,
  localMissingCount,
  localConvertedCount,
  localReplaceableCount,
  localReplaceSkippedCount,
  canUploadLocalBatch,
  pendingLocalFolder,
  localReplaceConfirmOpen,
  localReplaceBackup,
  replacingLocal,
  localTargetConfigLabel,
  selectLocalTargetConfig,
  setLocalImageFilter,
  localStatusLabel,
  typeLabel,
  handleLocalDocumentFiles,
  handleLocalDocumentDrop,
  chooseLocalDocumentFolder,
  confirmLocalFolderScope,
  revealLocalDocument,
  handleLocalImageFiles,
  handleLocalImageDrop,
  scanLocalImageDirectory,
  addScannedLocalImages,
  removeLocalDocument,
  removeLocalDocuments,
  removeLocalImage,
  clearLocalDocuments,
  clearLocalImages,
  analyzeLocalBatch,
  uploadLocalBatch,
  downloadLocalFile,
  downloadAllLocalFiles,
  openLocalReplaceConfirm,
  replaceAllLocal,
} = useWorkspaceContext();

type ClearTarget = 'documents' | 'images';

const clearTarget = ref<ClearTarget | null>(null);
const clearFilterIds = ref<string[] | null>(null);
const clearFilterStatusLabel = ref('');
const pendingScan = ref<ScannedLocalImage[] | null>(null);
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
} = useQueueSearch(localDocuments);
const localListSummary = computed(() => {
  let references = 0;
  let duplicates = 0;
  for (const document of localDocuments.value) {
    references += document.references.length;
    duplicates += Math.max(0, document.references.length - (document.matched + document.missing.length));
  }
  return t('local.listSummary', {
    documents: localDocuments.value.length,
    references,
    duplicateSuffix: duplicates > 0 ? t('local.duplicateSuffix', { count: duplicates }) : '',
  });
});
const clearButtonLabel = computed(() =>
  queueStatusFilter.value
    ? t('queue.clearFilteredLabel', { status: queueStatusFilterLabel.value })
    : t('local.clearDocsTitle')
);
const clearCount = computed(() =>
  clearTarget.value === 'images'
    ? localImages.value.length
    : clearFilterIds.value
      ? clearFilterIds.value.length
      : localDocuments.value.length
);
const clearTitle = computed(() => {
  if (clearTarget.value === 'images') return t('local.clearImagesTitle');
  return clearFilterIds.value ? t('queue.clearFilteredTitle') : t('local.clearDocsTitle');
});
const clearDesc = computed(() => {
  if (clearTarget.value === 'images') return t('local.clearImagesDesc', { count: clearCount.value });
  return clearFilterIds.value
    ? t('queue.clearFilteredDesc', { status: clearFilterStatusLabel.value, count: clearCount.value })
    : t('local.clearDocsDesc', { count: clearCount.value });
});
const clearConfirmLabel = computed(() => {
  if (clearTarget.value === 'images') return t('local.clearImagesConfirm');
  return clearFilterIds.value
    ? t('queue.clearFilteredConfirm', { count: clearCount.value })
    : t('local.clearDocsConfirm');
});

function openClearDocuments() {
  clearFilterIds.value = queueStatusFilter.value ? filteredQueueItems.value.map(item => item.id) : null;
  clearFilterStatusLabel.value = queueStatusFilter.value ? queueStatusFilterLabel.value : '';
  clearTarget.value = 'documents';
}

function openClearImages() {
  clearFilterIds.value = null;
  clearFilterStatusLabel.value = '';
  clearTarget.value = 'images';
}

/// 确认后按当前目标清空文档或本地图片
function confirmClear() {
  if (clearTarget.value === 'images') clearLocalImages();
  else if (clearTarget.value === 'documents') {
    if (clearFilterIds.value) removeLocalDocuments(clearFilterIds.value);
    else clearLocalDocuments();
  }
  clearTarget.value = null;
  clearFilterIds.value = null;
  clearFilterStatusLabel.value = '';
}

function failedDetails(item: LocalDocument): ConversionRecordDetail[] {
  return (item.details || []).filter(detail => detail.status === 'failed');
}

function skippedDetails(item: LocalDocument): ConversionRecordDetail[] {
  return (item.details || []).filter(detail => detail.status === 'skipped');
}

function referenceSummary(item: LocalDocument) {
  const uniqueReferences = item.matched + item.missing.length;
  const duplicates = Math.max(0, item.references.length - uniqueReferences);
  return t('local.refsMatched', {
    refs: uniqueReferences,
    matched: item.matched,
    missing: item.missing.length,
    duplicateSuffix: duplicates > 0 ? t('local.duplicateSuffix', { count: duplicates }) : '',
  });
}

async function chooseImageDirectory() {
  const images = await scanLocalImageDirectory();
  if (!images) return;
  if (!images.length) {
    showMessage(t('msg.local.scanEmpty'));
    return;
  }
  pendingScan.value = images;
}

function confirmScan() {
  if (pendingScan.value) addScannedLocalImages(pendingScan.value);
  pendingScan.value = null;
}

function closeLocalFolderScope() {
  pendingLocalFolder.value = null;
}

function closeLocalReplaceConfirm() {
  if (!replacingLocal.value) localReplaceConfirmOpen.value = false;
}
</script>

<template>
<section class="grid convert-layout">
  <div class="panel stack">
    <div class="section-title">
      <div>
        <p class="section-kicker">Local</p>
        <h2>{{ t('local.docTitle') }}</h2>
      </div>
      <div class="upload-actions">
        <button
          class="upload-control folder-control"
          type="button"
          :disabled="loading"
          @click="chooseLocalDocumentFolder"
        >
          <FolderOpen :size="18" /><span>{{ t('convert.chooseFolder') }}</span>
        </button>
        <label
          class="upload-control"
          :class="{ dragging: localDocumentDragActive }"
          @dragenter.prevent="localDocumentDragActive = true"
          @dragover.prevent="localDocumentDragActive = true"
          @dragleave.prevent="localDocumentDragActive = false"
          @drop.prevent="handleLocalDocumentDrop"
          ><UploadCloud :size="18" /><span>{{ t('convert.uploadHint') }}</span
          ><input type="file" multiple accept=".md,text/markdown" @change="handleLocalDocumentFiles"
        /></label>
      </div>
    </div>
    <div v-if="localDocuments.length" class="batch-list-head">
      <span class="batch-list-count">{{ localListSummary }}</span>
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
            :disabled="loading || filteredQueueItems.length === 0"
            :aria-label="clearButtonLabel"
            @click="openClearDocuments"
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
          <span
            >{{ localStatusLabel(item.status) }} ·
            {{ referenceSummary(item) }}</span
          >
          <small v-if="item.replacedAt" class="replace-badge">{{ t('convert.replacedBadge') }}</small>
          <AppTooltip v-if="item.missing.length" :label="t('local.missingList', { list: item.missing.join(t('common.listSeparator')) })" wrap>
            <small class="error-tip-text">{{ t('local.missingList', { list: item.missing.join(t('common.listSeparator')) }) }}</small>
          </AppTooltip>
          <AppTooltip v-else-if="item.error" :label="localizeError(item.error)" wrap>
            <small class="error-tip-text">{{ localizeError(item.error) }}</small>
          </AppTooltip>
          <AppTooltip v-if="item.actionError" :label="item.actionError" wrap>
            <small class="error-tip-text">{{ item.actionError }}</small>
          </AppTooltip>
        </div>
        <div class="row-actions">
          <AppTooltip v-if="item.sourcePath" :label="t('convert.revealFile')" wrap center>
            <button class="ghost icon-only" type="button" @click="revealLocalDocument(item)">
              <FolderOpen :size="17" />
            </button>
          </AppTooltip>
          <button
            class="ghost icon-only"
            type="button"
            :disabled="!item.convertedContent"
            @click="downloadLocalFile(item)"
          >
            <Download :size="17" /></button
          ><button class="danger icon-only" type="button" @click="removeLocalDocument(item.id)">
            <Trash2 :size="17" />
          </button>
        </div>
        <div v-if="failedDetails(item).length" class="doc-issue-list">
          <p class="doc-issue-title">{{ t('convert.issueFailed') }} · {{ failedDetails(item).length }}</p>
          <div v-for="detail in failedDetails(item).slice(0, 4)" :key="detail.id" class="doc-issue-row">
            <AppTooltip class="doc-issue-url" :label="detail.original_url" wrap>
              <span>{{ detail.original_url }}</span>
            </AppTooltip>
            <AppTooltip v-if="detail.error" :label="localizeImageError(detail.error)" wrap>
              <span class="doc-issue-error">{{ localizeImageError(detail.error) }}</span>
            </AppTooltip>
          </div>
          <small v-if="failedDetails(item).length > 4" class="doc-issue-more">{{ t('convert.issueMore', { count: failedDetails(item).length - 4 }) }}</small>
        </div>
        <div v-if="skippedDetails(item).length" class="doc-skip-list">
          <p class="doc-skip-title">{{ t('convert.issueSkipped') }} · {{ skippedDetails(item).length }}</p>
          <div v-for="detail in skippedDetails(item).slice(0, 4)" :key="detail.id" class="doc-skip-row">
            <AppTooltip class="doc-skip-url" :label="detail.original_url" wrap>
              <span>{{ detail.original_url }}</span>
            </AppTooltip>
            <span class="doc-skip-reason">{{ t('convert.skipReason') }}</span>
          </div>
          <small v-if="skippedDetails(item).length > 4" class="doc-skip-more">{{ t('convert.skipMore', { count: skippedDetails(item).length - 4 }) }}</small>
        </div>
      </div>
      <p v-if="localDocuments.length === 0" class="empty">{{ t('local.docEmpty') }}</p>
      <p v-else-if="filteredQueueItems.length === 0" class="empty">{{ t('queue.filterEmpty') }}</p>
    </div>
  </div>
  <div class="panel stack">
    <div class="section-title local-images-title">
      <div>
        <p class="section-kicker">Images</p>
        <h2>{{ t('local.imagesTitle') }}</h2>
      </div>
      <div class="upload-controls">
        <label
          class="upload-control"
          :class="{ dragging: localImageDragActive }"
          @dragenter.prevent="localImageDragActive = true"
          @dragover.prevent="localImageDragActive = true"
          @dragleave.prevent="localImageDragActive = false"
          @drop.prevent="handleLocalImageDrop"
          ><ImagePlus :size="18" /><span>{{ t('local.uploadImages') }}</span
          ><input type="file" multiple accept="image/*" @change="handleLocalImageFiles"
        /></label>
        <button class="upload-control" type="button" :disabled="loading" @click="chooseImageDirectory">
          <FolderOpen :size="18" /><span>{{ t('common.chooseDir') }}</span>
        </button>
      </div>
    </div>
    <div class="local-summary summary-filters" role="group" :aria-label="t('local.filterGroup')">
      <button
        class="summary-filter"
        :class="{ active: localImageFilter === 'all' }"
        type="button"
        :aria-pressed="localImageFilter === 'all'"
        @click="setLocalImageFilter('all')"
      >
        {{ t('local.imagesCount', { count: localImages.length }) }}
      </button>
      <button
        class="summary-filter"
        :class="{ active: localImageFilter === 'matched' }"
        type="button"
        :aria-pressed="localImageFilter === 'matched'"
        @click="setLocalImageFilter('matched')"
      >
        {{ t('local.matchedCount', { count: localMatchedCount }) }}
      </button>
      <button
        class="summary-filter"
        :class="{ active: localImageFilter === 'missing' }"
        type="button"
        :aria-pressed="localImageFilter === 'missing'"
        @click="setLocalImageFilter('missing')"
      >
        {{ t('local.missingCount', { count: localMissingCount }) }}
      </button>
    </div>
    <div v-if="localImages.length" class="batch-list-head">
      <span>{{ t('local.imageCountLabel', { count: localImages.length }) }}</span>
      <AppTooltip :label="t('local.clearImagesTitle')" wrap center>
        <button
          class="ghost danger-text queue-clear-button"
          type="button"
          :disabled="loading || localImages.length === 0"
          :aria-label="t('local.clearImagesTitle')"
          @click="openClearImages"
        >
          <Trash2 :size="15" />
        </button>
      </AppTooltip>
    </div>
    <div v-if="localImageFilter !== 'missing'" class="batch-list local-image-list">
      <div v-for="image in localFilteredImages" :key="image.key" class="batch-row local-image-row" data-status="analyzed">
        <div>
          <AppTooltip class="local-image-name" :label="image.name" wrap>
            <strong>{{ image.name }}</strong>
          </AppTooltip>
          <AppTooltip class="local-image-path" :label="image.path" wrap>
            <span>{{ image.path }}</span>
          </AppTooltip>
        </div>
        <div class="row-actions">
          <button class="danger icon-only" type="button" @click="removeLocalImage(image.key)">
            <Trash2 :size="17" />
          </button>
        </div>
      </div>
      <p v-if="localFilteredImages.length === 0" class="empty">
        {{ localImages.length ? t('local.filterEmpty') : t('local.imageEmpty') }}
      </p>
    </div>
    <div v-else class="batch-list local-image-list">
      <div v-for="path in localMissingReferences" :key="path" class="batch-row local-image-row" data-status="failed">
        <div>
          <AppTooltip class="local-image-name" :label="path" wrap>
            <strong>{{ path }}</strong>
          </AppTooltip>
          <span>{{ t('local.missingBadge') }}</span>
        </div>
      </div>
      <p v-if="localMissingReferences.length === 0" class="empty">{{ t('local.filterEmpty') }}</p>
    </div>
  </div>
  <div class="panel stack local-action-panel">
    <div class="section-title">
      <div>
        <p class="section-kicker">Target</p>
        <h2>{{ t('local.settingsTitle') }}</h2>
      </div>
    </div>
    <div class="conversion-controls local-controls">
      <label class="select-field local-target-field">
        <span>{{ t('common.targetConfig') }}</span>
        <div class="custom-select" :class="{ open: localTargetDropdownOpen }">
          <button
            class="select-trigger"
            type="button"
            :aria-expanded="localTargetDropdownOpen"
            @click="localTargetDropdownOpen = !localTargetDropdownOpen"
          >
            <span :class="{ placeholder: !selectedLocalTargetConfig }">
              {{ localTargetConfigLabel(selectedLocalTargetConfig) }}
            </span>
            <ChevronDown :size="18" class="select-chevron" />
          </button>
          <div v-if="localTargetDropdownOpen" class="select-menu">
            <div v-if="!localTargetConfigs.length" class="select-empty">{{ t('config.empty') }}</div>
            <button
              v-for="item in localTargetConfigs"
              :key="item.id"
              class="select-option"
              type="button"
              :class="{ selected: item.id === localTargetConfigId }"
              @click="selectLocalTargetConfig(item.id)"
            >
              <span>{{ item.config_name }}</span>
              <small>{{ typeLabel(item.picbed_type) }}{{ item.is_default ? t('common.defaultSuffix') : '' }}</small>
            </button>
          </div>
        </div>
      </label>
      <div class="actions compact-actions">
        <button class="secondary" type="button" :disabled="loading" @click="analyzeLocalBatch">
          <FileSearch :size="18" />{{ t('local.matchImages') }}</button
        ><button
          class="primary"
          type="button"
          :disabled="loading || !canUploadLocalBatch"
          @click="uploadLocalBatch"
        >
          <Wand2 :size="18" />{{ t('local.uploadReplace') }}
        </button>
      </div>
    </div>
    <div class="local-export-actions">
      <button class="secondary" type="button" :disabled="!localConvertedCount" @click="downloadAllLocalFiles">
        <Download :size="18" />{{ t('common.downloadAll') }}
      </button>
      <AppTooltip class="replace-tooltip" :label="t('convert.replaceAllHint')" wrap center>
        <button
          class="secondary replace-button"
          type="button"
          :disabled="loading || replacingLocal || !localReplaceableCount"
          @click="openLocalReplaceConfirm"
        >
          <FileCheck2 :size="18" />{{ t('convert.replaceAll') }}
        </button>
      </AppTooltip>
    </div>
  </div>
  <Teleport to="body">
    <div v-if="pendingLocalFolder" class="modal-backdrop" role="presentation" @click.self="closeLocalFolderScope">
      <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="local-folder-scope-title">
        <div class="sync-dialog-head">
          <h2 id="local-folder-scope-title"><FolderOpen :size="20" />{{ t('convert.folderScopeTitle') }}</h2>
        </div>
        <div class="dialog-copy">
          <p>{{ t('convert.folderScopeDesc', { name: pendingLocalFolder.name }) }}</p>
          <AppTooltip :label="pendingLocalFolder.path" wrap>
            <small class="dialog-path">{{ pendingLocalFolder.path }}</small>
          </AppTooltip>
        </div>
        <div class="dialog-actions">
          <button class="ghost" type="button" :disabled="loading" @click="closeLocalFolderScope">
            {{ t('common.cancel') }}
          </button>
          <button class="secondary" type="button" :disabled="loading" @click="confirmLocalFolderScope(false)">
            {{ t('convert.folderCurrentOnly') }}
          </button>
          <button class="primary" type="button" :disabled="loading" @click="confirmLocalFolderScope(true)">
            <FolderOpen :size="17" />{{ t('convert.folderRecursive') }}
          </button>
        </div>
      </section>
    </div>
    <div v-if="localReplaceConfirmOpen" class="modal-backdrop" role="presentation" @click.self="closeLocalReplaceConfirm">
      <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="local-replace-title">
        <div class="sync-dialog-head">
          <h2 id="local-replace-title" class="danger"><FileCheck2 :size="20" />{{ t('convert.replaceTitle') }}</h2>
        </div>
        <div class="dialog-copy">
          <p>{{ t('convert.replaceDesc', { count: localReplaceableCount, skipped: localReplaceSkippedCount }) }}</p>
          <label class="checkbox">
            <input v-model="localReplaceBackup" type="checkbox" :disabled="replacingLocal" />
            <span>{{ t('convert.replaceBackup') }}</span>
          </label>
        </div>
        <div class="dialog-actions">
          <button class="ghost" type="button" :disabled="replacingLocal" @click="closeLocalReplaceConfirm">
            {{ t('common.cancel') }}
          </button>
          <button class="danger" type="button" :disabled="replacingLocal" @click="replaceAllLocal">
            <FileCheck2 :size="17" />{{ t('convert.replaceConfirm') }}
          </button>
        </div>
      </section>
    </div>
    <div v-if="clearTarget" class="modal-backdrop" role="presentation" @click.self="clearTarget = null">
      <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="clear-local-title">
        <div class="dialog-head">
          <div class="dialog-icon"><Trash2 :size="22" /></div>
          <h2 id="clear-local-title">{{ clearTitle }}</h2>
        </div>
        <div class="dialog-copy">
          <p>{{ clearDesc }}</p>
        </div>
        <div class="dialog-actions">
          <button class="ghost" type="button" @click="clearTarget = null">{{ t('common.cancel') }}</button>
          <button class="danger" type="button" @click="confirmClear">
            <Trash2 :size="17" />{{ clearConfirmLabel }}
          </button>
        </div>
      </section>
    </div>
    <div v-if="pendingScan" class="modal-backdrop" role="presentation" @click.self="pendingScan = null">
      <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="scan-local-title">
        <div class="dialog-head">
          <div class="dialog-icon"><FolderOpen :size="22" /></div>
          <h2 id="scan-local-title">{{ t('local.scanTitle') }}</h2>
        </div>
        <div class="dialog-copy">
          <p>{{ t('local.scanDesc', { count: pendingScan.length }) }}</p>
        </div>
        <div class="dialog-actions">
          <button class="ghost" type="button" @click="pendingScan = null">{{ t('common.cancel') }}</button>
          <button class="primary" type="button" @click="confirmScan">
            <ImagePlus :size="17" />{{ t('local.scanConfirm') }}
          </button>
        </div>
      </section>
    </div>
  </Teleport>
</section>
</template>
