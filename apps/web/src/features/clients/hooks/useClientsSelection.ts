"use client";

import { useCallback, useMemo, useState } from "react";

export function useClientsSelection(visibleIds: ReadonlyArray<string>) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const visibleSelectedIds = useMemo(() => {
    const next = new Set<string>();
    if (selectedIds.size === 0 || visibleIds.length === 0) return next;
    for (const id of visibleIds) {
      if (selectedIds.has(id)) next.add(id);
    }
    return next;
  }, [visibleIds, selectedIds]);

  const visibleSelectedIdList = useMemo(
    () => Array.from(visibleSelectedIds),
    [visibleSelectedIds],
  );

  const visibleSelectedCount = visibleSelectedIds.size;

  const isAllVisibleSelected =
    visibleIds.length > 0 && visibleSelectedCount === visibleIds.length;
  const isPartiallySelected =
    visibleSelectedCount > 0 && visibleSelectedCount < visibleIds.length;

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const toggleSelectAllVisible = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const allSelected =
        visibleIds.length > 0 && visibleIds.every((id) => next.has(id));
      if (allSelected) {
        for (const id of visibleIds) next.delete(id);
      } else {
        for (const id of visibleIds) next.add(id);
      }
      return next;
    });
  }, [visibleIds]);

  const removeSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  return {
    selectedIds: visibleSelectedIds,
    visibleSelectedIds,
    selectedIdList: visibleSelectedIdList,
    selectedCount: visibleSelectedCount,
    isAllVisibleSelected,
    isPartiallySelected,
    toggleSelect,
    toggleSelectAllVisible,
    removeSelection,
    clearSelection,
  };
}
