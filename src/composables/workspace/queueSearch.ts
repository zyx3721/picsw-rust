import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type ComponentPublicInstance, type Ref } from 'vue';
import { t } from '../../i18n';

type QueueSearchItem = { id: string; filename: string; status: string };
export type FilenameSegment = { text: string; matched: boolean };
export type QueueStatusFilter = '' | 'pending' | 'success' | 'partial' | 'failed';

export const QUEUE_STATUS_FILTERS = ['pending', 'success', 'partial', 'failed'] as const;

const queueStatusBuckets: Record<Exclude<QueueStatusFilter, ''>, readonly string[]> = {
  pending: ['ready', 'analyzed'],
  success: ['success', 'skipped'],
  partial: ['partial'],
  failed: ['failed'],
};

const queueStatusLabelKeys: Record<Exclude<QueueStatusFilter, ''>, string> = {
  pending: 'queue.statusPending',
  success: 'queue.statusSuccess',
  partial: 'queue.statusPartial',
  failed: 'queue.statusFailed',
};

/// 队列文件名搜索、状态筛选、高亮切分与定位滚动
export function useQueueSearch<T extends QueueSearchItem>(items: Ref<T[]>) {
  const queueSearch = ref('');
  const queueStatusFilter = ref<QueueStatusFilter>('');
  const queueStatusDropdownOpen = ref(false);
  const queueListRef = ref<HTMLElement | null>(null);
  const queueRowRefs = new Map<string, HTMLElement>();
  const currentMatchIndex = ref(0);
  const normalizedQueueQuery = computed(() => queueSearch.value.trim().toLowerCase());
  const queueStatusOptions = computed(() =>
    QUEUE_STATUS_FILTERS.map(value => ({ value, label: t(queueStatusLabelKeys[value]) }))
  );
  const queueStatusFilterLabel = computed(() =>
    queueStatusFilter.value ? t(queueStatusLabelKeys[queueStatusFilter.value]) : t('queue.allStatus')
  );
  const filteredQueueItems = computed(() => {
    const filter = queueStatusFilter.value;
    if (!filter) return items.value;
    const statuses = queueStatusBuckets[filter];
    return items.value.filter(item => statuses.includes(item.status));
  });
  const queueMatchIds = computed(() =>
    normalizedQueueQuery.value
      ? filteredQueueItems.value
          .filter(item => item.filename.toLowerCase().includes(normalizedQueueQuery.value))
          .map(item => item.id)
      : []
  );
  const currentMatchId = computed(() => queueMatchIds.value[currentMatchIndex.value] ?? null);

  function toggleQueueStatusDropdown() {
    queueStatusDropdownOpen.value = !queueStatusDropdownOpen.value;
  }

  function closeQueueStatusDropdown() {
    queueStatusDropdownOpen.value = false;
  }

  function selectQueueStatusFilter(value: Exclude<QueueStatusFilter, ''>) {
    queueStatusFilter.value = value;
    closeQueueStatusDropdown();
  }

  function clearQueueStatusFilter() {
    queueStatusFilter.value = '';
    closeQueueStatusDropdown();
  }

  function handleQueueStatusPointerDown(event: PointerEvent) {
    if (event.target instanceof Element && event.target.closest('.queue-status-filter')) return;
    closeQueueStatusDropdown();
  }

  onMounted(() => document.addEventListener('pointerdown', handleQueueStatusPointerDown));
  onBeforeUnmount(() => document.removeEventListener('pointerdown', handleQueueStatusPointerDown));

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

  function setQueueListRef(element: Element | ComponentPublicInstance | null) {
    queueListRef.value = element instanceof HTMLElement ? element : null;
  }

  function setQueueRowRef(id: string, element: Element | ComponentPublicInstance | null) {
    if (element instanceof HTMLElement) queueRowRefs.set(id, element);
    else queueRowRefs.delete(id);
  }

  function scrollToCurrentMatch() {
    const id = currentMatchId.value;
    const container = queueListRef.value;
    const row = id ? queueRowRefs.get(id) : null;
    if (!id || !container || !row) return;
    const top = row.offsetTop - (container.clientHeight - row.offsetHeight) / 2;
    container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  function scrollToTop() {
    const container = queueListRef.value;
    if (!container) return;
    container.scrollTo({ top: 0, behavior: 'smooth' });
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
    nextTick(scrollToTop);
  }

  watch(normalizedQueueQuery, () => {
    currentMatchIndex.value = 0;
    if (!normalizedQueueQuery.value) {
      nextTick(scrollToTop);
      return;
    }
    nextTick(scrollToCurrentMatch);
  });

  watch(queueMatchIds, () => {
    if (!queueMatchIds.value.length) {
      currentMatchIndex.value = 0;
      return;
    }
    if (currentMatchIndex.value >= queueMatchIds.value.length) currentMatchIndex.value = 0;
  });

  watch(queueStatusFilter, () => {
    currentMatchIndex.value = 0;
    nextTick(() => {
      if (queueMatchIds.value.length) scrollToCurrentMatch();
      else scrollToTop();
    });
  });

  return {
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
  };
}
