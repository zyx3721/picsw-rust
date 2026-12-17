import { computed, nextTick, ref, watch, type ComponentPublicInstance, type Ref } from 'vue';

type QueueSearchItem = { id: string; filename: string };
export type FilenameSegment = { text: string; matched: boolean };

/// 队列文件名搜索、高亮切分与定位滚动
export function useQueueSearch<T extends QueueSearchItem>(items: Ref<T[]>) {
  const queueSearch = ref('');
  const queueListRef = ref<HTMLElement | null>(null);
  const queueRowRefs = new Map<string, HTMLElement>();
  const currentMatchIndex = ref(0);
  const normalizedQueueQuery = computed(() => queueSearch.value.trim().toLowerCase());
  const queueMatchIds = computed(() =>
    normalizedQueueQuery.value
      ? items.value
          .filter(item => item.filename.toLowerCase().includes(normalizedQueueQuery.value))
          .map(item => item.id)
      : []
  );
  const currentMatchId = computed(() => queueMatchIds.value[currentMatchIndex.value] ?? null);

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

  return {
    queueSearch,
    currentMatchIndex,
    normalizedQueueQuery,
    queueMatchIds,
    currentMatchId,
    filenameSegments,
    setQueueListRef,
    setQueueRowRef,
    stepQueueMatch,
    clearQueueSearch,
  };
}
