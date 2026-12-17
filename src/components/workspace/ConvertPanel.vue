<script setup lang="ts">
import { ChevronDown, ChevronUp, Download, Eye, FileCheck2, FileSearch, FolderOpen, Plus, Search, Trash2, UploadCloud, Wand2, X } from 'lucide-vue-next';
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from 'vue';
import AppTooltip from '../AppTooltip.vue';
import { useWorkspaceContext } from '../../composables/useWorkspaceContext';
import type { BatchFile, ConversionRecordDetail } from '../../composables/workspace/types';
import { t } from '../../i18n';
import { localizeError, localizeImageError } from '../../i18n/errorText';

const {
  loading,
  pasteForm,
  batchFiles,
  targetDropdownOpen,
  uploadDragActive,
  selectedTargetConfig,
  targetConfigs,
  convertForm,
  downloadableCount,
  replaceableCount,
  replaceSkippedCount,
  pendingFolder,
  replaceConfirmOpen,
  replaceBackup,
  replacing,
  canConvertBatch,
  targetConfigLabel,
  selectTargetConfig,
  typeLabel,
  handleFiles,
  handleFileDrop,
  chooseMarkdownFolder,
  confirmFolderScope,
  addPastedDocument,
  removeBatchFile,
  clearBatchFiles,
  statusLabel,
  revealSourceFile,
  downloadFile,
  togglePreview,
  changedLines,
  analyzeBatch,
  convertBatch,
  downloadAll,
  openReplaceConfirm,
  replaceAll,
} = useWorkspaceContext();

const clearConfirmOpen = ref(false);
const queueSearch = ref('');
const batchListRef = ref<HTMLElement | null>(null);
const batchRowRefs = new Map<string, HTMLElement>();
const currentMatchIndex = ref(0);
const normalizedQueueQuery = computed(() => queueSearch.value.trim().toLowerCase());
const queueMatchIds = computed(() =>
  normalizedQueueQuery.value
    ? batchFiles.value
        .filter(file => file.filename.toLowerCase().includes(normalizedQueueQuery.value))
        .map(file => file.id)
    : []
);
const currentMatchId = computed(() => queueMatchIds.value[currentMatchIndex.value] ?? null);

function failedDetails(file: BatchFile): ConversionRecordDetail[] {
  return (file.details || []).filter(detail => detail.status === 'failed');
}

function skippedDetails(file: BatchFile): ConversionRecordDetail[] {
  return (file.details || []).filter(detail => detail.status === 'skipped');
}

/// 确认后清空队列并关闭弹窗
function confirmClearQueue() {
  clearConfirmOpen.value = false;
  clearBatchFiles();
}

function closeFolderScope() {
  pendingFolder.value = null;
}

function closeReplaceConfirm() {
  if (!replacing.value) replaceConfirmOpen.value = false;
}

type FilenameSegment = { text: string; matched: boolean };

function filenameSegments(filename: string): FilenameSegment[] {
  const query = normalizedQueueQuery.value;
  if (!query) return [{ text: filename, matched: false }];
  const lower = filename.toLowerCase();
  const segments: FilenameSegment[] = [];
  let start = 0;
  let index = lower.indexOf(query, start);
  while (index !== -1) {
    if (index > start) segments.push({ text: filename.slice(start, index), matched: false });
    segments.push({ text: filename.slice(index, index + query.length), matched: true });
    start = index + query.length;
    index = lower.indexOf(query, start);
  }
  if (start < filename.length) segments.push({ text: filename.slice(start), matched: false });
  return segments;
}

function setBatchRowRef(id: string, element: Element | ComponentPublicInstance | null) {
  if (element instanceof HTMLElement) batchRowRefs.set(id, element);
  else batchRowRefs.delete(id);
}

function scrollToCurrentMatch() {
  const id = currentMatchId.value;
  const container = batchListRef.value;
  const row = id ? batchRowRefs.get(id) : null;
  if (!id || !container || !row) return;
  const top = row.offsetTop - (container.clientHeight - row.offsetHeight) / 2;
  container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

function stepQueueMatch(delta: number) {
  const total = queueMatchIds.value.length;
  if (!total) return;
  currentMatchIndex.value = (currentMatchIndex.value + delta + total) % total;
  nextTick(scrollToCurrentMatch);
}

function clearQueueSearch() {
  queueSearch.value = '';
  currentMatchIndex.value = 0;
}

watch(normalizedQueueQuery, () => {
  currentMatchIndex.value = 0;
  if (!normalizedQueueQuery.value) return;
  nextTick(scrollToCurrentMatch);
});

watch(queueMatchIds, () => {
  if (!queueMatchIds.value.length) {
    currentMatchIndex.value = 0;
    return;
  }
  if (currentMatchIndex.value >= queueMatchIds.value.length) currentMatchIndex.value = 0;
});
</script>

<template>
<section class="grid convert-layout">
  <div class="panel stack">
    <div class="section-title">
      <div>
        <p class="section-kicker">Batch</p>
        <h2>{{ t('convert.title') }}</h2>
      </div>
      <div class="upload-actions">
        <button
          class="upload-control folder-control"
          type="button"
          :disabled="loading"
          @click="chooseMarkdownFolder"
        >
          <FolderOpen :size="18" /><span>{{ t('convert.chooseFolder') }}</span>
        </button>
        <label
          class="upload-control"
          :class="{ dragging: uploadDragActive }"
          @dragenter.prevent="uploadDragActive = true"
          @dragover.prevent="uploadDragActive = true"
          @dragleave.prevent="uploadDragActive = false"
          @drop.prevent="handleFileDrop"
          ><UploadCloud :size="18" /><span>{{ t('convert.uploadHint') }}</span
          ><input type="file" multiple accept=".md,text/markdown" @change="handleFiles"
        /></label>
      </div>
    </div>
    <div class="paste-box">
      <label
        >{{ t('convert.pasteName') }}<input v-model.trim="pasteForm.filename" placeholder="pasted.md" /></label
      ><label
        >{{ t('convert.pasteContent') }}<textarea
          v-model="pasteForm.content"
          class="editor small-editor"
          :placeholder="t('convert.pastePlaceholder')"
        ></textarea></label
      ><button class="secondary" type="button" @click="addPastedDocument">
        <Plus :size="18" />{{ t('convert.joinQueue') }}
      </button>
    </div>
    <div v-if="batchFiles.length" class="batch-list-head">
      <span class="batch-list-count">{{ t('convert.queueCount', { count: batchFiles.length }) }}</span>
      <div class="batch-list-tools">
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
          <span v-if="normalizedQueueQuery" class="queue-search-count" :class="{ 'no-match': !queueMatchIds.length }">
            {{
              queueMatchIds.length
                ? t('convert.searchMatchCount', { current: currentMatchIndex + 1, total: queueMatchIds.length })
                : t('convert.searchNoMatch')
            }}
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
        <button class="ghost danger-text" type="button" :disabled="loading" @click="clearConfirmOpen = true">
          <Trash2 :size="15" />{{ t('convert.clearAll') }}
        </button>
      </div>
    </div>
    <div ref="batchListRef" class="batch-list">
      <div
        v-for="file in batchFiles"
        :key="file.id"
        :ref="element => setBatchRowRef(file.id, element)"
        class="batch-row"
        :class="{ 'queue-search-current': file.id === currentMatchId }"
        :data-status="file.status"
      >
        <div class="row-info">
          <strong><template v-for="(segment, index) in filenameSegments(file.filename)" :key="index"><mark v-if="segment.matched" class="queue-search-hit" :class="{ current: file.id === currentMatchId }">{{ segment.text }}</mark><template v-else>{{ segment.text }}</template></template></strong>
          <AppTooltip
            v-if="file.displayPath && file.displayPath !== file.filename"
            :label="file.sourcePath || file.displayPath"
            wrap
          >
            <small class="batch-source-path">{{ file.displayPath }}</small>
          </AppTooltip>
          <span
            >{{ statusLabel(file.status) }} ·
            {{ t('convert.imagesReplaced', { images: file.images.length, changed: file.changed }) }}</span
          >
          <small v-if="file.replacedAt" class="replace-badge">{{ t('convert.replacedBadge') }}</small>
          <AppTooltip v-if="file.error" :label="localizeError(file.error)" wrap>
            <small class="error-tip-text">{{ localizeError(file.error) }}</small>
          </AppTooltip>
          <AppTooltip v-if="file.actionError" :label="file.actionError" wrap>
            <small class="error-tip-text">{{ file.actionError }}</small>
          </AppTooltip>
        </div>
        <div class="row-actions">
          <AppTooltip v-if="file.sourcePath" :label="t('convert.revealFile')" wrap center>
            <button class="ghost icon-only" type="button" @click="revealSourceFile(file)">
              <FolderOpen :size="17" />
            </button>
          </AppTooltip>
          <button
            class="ghost icon-only"
            type="button"
            :disabled="!file.convertedContent"
            @click="togglePreview(file)"
          >
            <Eye :size="17" /></button
          ><button
            class="ghost icon-only"
            type="button"
            :disabled="!file.convertedContent"
            @click="downloadFile(file)"
          >
            <Download :size="17" /></button
          ><button class="danger icon-only" type="button" :disabled="loading" @click="removeBatchFile(file.id)">
            <Trash2 :size="17" />
          </button>
        </div>
        <div v-if="failedDetails(file).length" class="doc-issue-list">
          <p class="doc-issue-title">{{ t('convert.issueFailed') }} · {{ failedDetails(file).length }}</p>
          <div v-for="detail in failedDetails(file).slice(0, 4)" :key="detail.id" class="doc-issue-row">
            <AppTooltip class="doc-issue-url" :label="detail.original_url" wrap>
              <span>{{ detail.original_url }}</span>
            </AppTooltip>
            <AppTooltip v-if="detail.error" :label="localizeImageError(detail.error)" wrap>
              <span class="doc-issue-error">{{ localizeImageError(detail.error) }}</span>
            </AppTooltip>
          </div>
          <small v-if="failedDetails(file).length > 4" class="doc-issue-more">{{ t('convert.issueMore', { count: failedDetails(file).length - 4 }) }}</small>
        </div>
        <div v-if="skippedDetails(file).length" class="doc-skip-list">
          <p class="doc-skip-title">{{ t('convert.issueSkipped') }} · {{ skippedDetails(file).length }}</p>
          <div v-for="detail in skippedDetails(file).slice(0, 4)" :key="detail.id" class="doc-skip-row">
            <AppTooltip class="doc-skip-url" :label="detail.original_url" wrap>
              <span>{{ detail.original_url }}</span>
            </AppTooltip>
            <span class="doc-skip-reason">{{ t('convert.skipReason') }}</span>
          </div>
          <small v-if="skippedDetails(file).length > 4" class="doc-skip-more">{{ t('convert.skipMore', { count: skippedDetails(file).length - 4 }) }}</small>
        </div>
        <div v-if="file.previewOpen" class="preview-diff">
          <div v-for="row in changedLines(file)" :key="row.line" class="diff-row">
            <span>#{{ row.line }}</span>
            <code>- {{ row.before }}</code>
            <code>+ {{ row.after }}</code>
          </div>
          <p v-if="changedLines(file).length === 0">{{ t('convert.noDiff') }}</p>
        </div>
      </div>
      <p v-if="batchFiles.length === 0" class="empty">{{ t('convert.empty') }}</p>
    </div>
  </div>
  <div class="panel stack">
    <div class="section-title">
      <div>
        <p class="section-kicker">Target</p>
        <h2>{{ t('convert.settingsTitle') }}</h2>
      </div>
    </div>
    <div class="conversion-controls batch-conversion-controls">
      <label class="select-field">
        <span>{{ t('common.targetConfig') }}</span>
        <div class="custom-select" :class="{ open: targetDropdownOpen }">
          <button
            class="select-trigger"
            type="button"
            :aria-expanded="targetDropdownOpen"
            @click="targetDropdownOpen = !targetDropdownOpen"
          >
            <span :class="{ placeholder: !selectedTargetConfig }">
              {{ targetConfigLabel(selectedTargetConfig) }}
            </span>
            <ChevronDown :size="18" class="select-chevron" />
          </button>
          <div v-if="targetDropdownOpen" class="select-menu">
            <div v-if="!targetConfigs.length" class="select-empty">{{ t('config.empty') }}</div>
            <button
              v-for="item in targetConfigs"
              :key="item.id"
              class="select-option"
              type="button"
              :class="{ selected: item.id === convertForm.target_config_id }"
              @click="selectTargetConfig(item.id)"
            >
              <span>{{ item.config_name }}</span>
              <small>{{ typeLabel(item.picbed_type) }}{{ item.is_default ? t('common.defaultSuffix') : '' }}</small>
            </button>
          </div>
        </div>
      </label>
      <label
        >{{ t('common.targetConfig') }}<select v-model.number="convertForm.target_config_id">
          <option v-for="item in targetConfigs" :key="item.id" :value="item.id">
            {{ item.config_name }} · {{ typeLabel(item.picbed_type) }}
          </option>
        </select></label
      >
      <div class="actions compact-actions">
        <button class="secondary" type="button" :disabled="loading" @click="analyzeBatch">
          <FileSearch :size="18" />{{ t('convert.analyze') }}</button
        ><button
          class="primary"
          type="button"
          :disabled="loading || !canConvertBatch"
          @click="convertBatch"
        >
          <Wand2 :size="18" />{{ t('convert.start') }}
        </button>
      </div>
    </div>
    <div class="stack convert-export-actions">
      <button class="secondary" type="button" :disabled="!downloadableCount || loading" @click="downloadAll">
        <Download :size="18" />{{ t('common.downloadAll') }}
      </button>
      <AppTooltip class="replace-tooltip" :label="t('convert.replaceAllHint')" wrap center>
        <button
          class="secondary replace-button"
          type="button"
          :disabled="loading || replacing || !replaceableCount"
          @click="openReplaceConfirm"
        >
          <FileCheck2 :size="18" />{{ t('convert.replaceAll') }}
        </button>
      </AppTooltip>
    </div>
  </div>
  <Teleport to="body">
    <div v-if="pendingFolder" class="modal-backdrop" role="presentation" @click.self="closeFolderScope">
      <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="folder-scope-title">
        <div class="sync-dialog-head">
          <h2 id="folder-scope-title"><FolderOpen :size="20" />{{ t('convert.folderScopeTitle') }}</h2>
        </div>
        <div class="dialog-copy">
          <p>{{ t('convert.folderScopeDesc', { name: pendingFolder.name }) }}</p>
          <AppTooltip :label="pendingFolder.path" wrap>
            <small class="dialog-path">{{ pendingFolder.path }}</small>
          </AppTooltip>
        </div>
        <div class="dialog-actions">
          <button class="ghost" type="button" :disabled="loading" @click="closeFolderScope">
            {{ t('common.cancel') }}
          </button>
          <button class="secondary" type="button" :disabled="loading" @click="confirmFolderScope(false)">
            {{ t('convert.folderCurrentOnly') }}
          </button>
          <button class="primary" type="button" :disabled="loading" @click="confirmFolderScope(true)">
            <FolderOpen :size="17" />{{ t('convert.folderRecursive') }}
          </button>
        </div>
      </section>
    </div>
    <div v-if="replaceConfirmOpen" class="modal-backdrop" role="presentation" @click.self="closeReplaceConfirm">
      <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="replace-title">
        <div class="sync-dialog-head">
          <h2 id="replace-title" class="danger"><FileCheck2 :size="20" />{{ t('convert.replaceTitle') }}</h2>
        </div>
        <div class="dialog-copy">
          <p>{{ t('convert.replaceDesc', { count: replaceableCount, skipped: replaceSkippedCount }) }}</p>
          <label class="checkbox">
            <input v-model="replaceBackup" type="checkbox" :disabled="replacing" />
            <span>{{ t('convert.replaceBackup') }}</span>
          </label>
        </div>
        <div class="dialog-actions">
          <button class="ghost" type="button" :disabled="replacing" @click="closeReplaceConfirm">
            {{ t('common.cancel') }}
          </button>
          <button class="danger" type="button" :disabled="replacing" @click="replaceAll">
            <FileCheck2 :size="17" />{{ t('convert.replaceConfirm') }}
          </button>
        </div>
      </section>
    </div>
    <div v-if="clearConfirmOpen" class="modal-backdrop" role="presentation" @click.self="clearConfirmOpen = false">
      <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="clear-queue-title">
        <div class="dialog-head">
          <div class="dialog-icon"><Trash2 :size="22" /></div>
          <h2 id="clear-queue-title">{{ t('convert.clearAllTitle') }}</h2>
        </div>
        <div class="dialog-copy">
          <p>{{ t('convert.clearAllDesc', { count: batchFiles.length }) }}</p>
        </div>
        <div class="dialog-actions">
          <button class="ghost" type="button" @click="clearConfirmOpen = false">{{ t('common.cancel') }}</button>
          <button class="danger" type="button" @click="confirmClearQueue">
            <Trash2 :size="17" />{{ t('convert.clearAllConfirm') }}
          </button>
        </div>
      </section>
    </div>
  </Teleport>
</section>
</template>
