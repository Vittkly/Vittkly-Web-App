"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildClientDirectoryQueryString,
  CLIENT_FILTER_NO_ORIGIN,
  type ClientDirectoryFilters,
} from "@vittkly/shared";
import {
  DEFAULT_CLIENT_ADVANCED_FILTERS,
  DEFAULT_CLIENT_SORT,
} from "../constants/client-directory.constants";
import type {
  ClientAdvancedFilters,
  ClientDirectoryRow,
  ClientMissingDataFilterOption,
  ClientQuickViewPreset,
  ClientSavedViewFilters,
  ClientSegmentChipFilter,
  ClientSortField,
  ClientSortState,
} from "../types/client-directory.types";
import {
  computeQuickChipCounts,
  filterClients,
  findDuplicateClientIds,
} from "../utils/client-filter.utils";
import {
  getDefaultSortDirection,
  parseSortState,
  serializeSortState,
  sortClients,
} from "../utils/client-sort.utils";

function buildInitialAdvancedFilters(
  initial?: Partial<ClientDirectoryFilters>,
): ClientAdvancedFilters {
  if (!initial) return DEFAULT_CLIENT_ADVANCED_FILTERS;
  const originCode =
    initial.origen && initial.origen !== CLIENT_FILTER_NO_ORIGIN
      ? initial.origen
      : "all";
  const phoneFilter =
    initial.faltantes === "sin_telefono" ? "without_phone" : "all";
  const personTypeFilter = initial.tipo ?? "all";
  const districtFilter = initial.distrito ? initial.distrito : "all";
  const missingDataFilter: ClientMissingDataFilterOption =
    initial.faltantes ?? "all";

  return {
    originCode,
    phoneFilter,
    serviceFilter: "all",
    personTypeFilter,
    districtFilter,
    missingDataFilter,
  };
}

export function useClientsFiltering(
  clients: ReadonlyArray<ClientDirectoryRow>,
  initialFilters?: Partial<ClientDirectoryFilters>,
) {
  const [searchInput, setSearchInput] = useState(initialFilters?.q ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(
    initialFilters?.q ?? "",
  );
  const [chipFilter, setChipFilter] = useState<ClientSegmentChipFilter>(
    initialFilters?.segmento ?? "all",
  );
  const [advancedFilters, setAdvancedFilters] = useState<ClientAdvancedFilters>(
    () => buildInitialAdvancedFilters(initialFilters),
  );
  const [quickView, setQuickView] = useState<ClientQuickViewPreset>("all");
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [sortState, setSortState] =
    useState<ClientSortState>(DEFAULT_CLIENT_SORT);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.pathname !== "/dashboard/clientes") return;

    const query = buildClientDirectoryQueryString({
      q: debouncedSearch,
      origen:
        advancedFilters.originCode !== "all"
          ? advancedFilters.originCode
          : undefined,
      distrito:
        advancedFilters.districtFilter &&
        advancedFilters.districtFilter !== "all"
          ? advancedFilters.districtFilter
          : undefined,
      tipo:
        advancedFilters.personTypeFilter &&
        advancedFilters.personTypeFilter !== "all"
          ? advancedFilters.personTypeFilter
          : undefined,
      segmento:
        chipFilter !== "all" &&
        chipFilter !== "with_services" &&
        chipFilter !== "direct"
          ? chipFilter
          : undefined,
      faltantes:
        advancedFilters.missingDataFilter &&
        advancedFilters.missingDataFilter !== "all"
          ? advancedFilters.missingDataFilter
          : undefined,
    });

    const nextUrl = query
      ? `${window.location.pathname}?${query}`
      : window.location.pathname;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [debouncedSearch, chipFilter, advancedFilters]);

  const duplicateIds = useMemo(
    () => findDuplicateClientIds(clients),
    [clients],
  );

  const quickChipCounts = useMemo(
    () => computeQuickChipCounts(clients),
    [clients],
  );

  const availableOrigins = useMemo(() => {
    const map = new Map<string, string>();
    for (const client of clients) {
      if (client.originCode && client.originLabel) {
        map.set(client.originCode, client.originLabel);
      }
    }
    return Array.from(map.entries()).map(([code, label]) => ({ code, label }));
  }, [clients]);

  const availableDistricts = useMemo(() => {
    const set = new Set<string>();
    for (const client of clients) {
      const district = client.location.district?.trim();
      if (district) set.add(district);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "es"));
  }, [clients]);

  const filteredClients = useMemo(
    () =>
      filterClients(clients, {
        searchQuery: debouncedSearch,
        chipFilter,
        advancedFilters,
        quickView,
        onlyDuplicates,
        duplicateIds,
      }),
    [
      clients,
      debouncedSearch,
      chipFilter,
      advancedFilters,
      quickView,
      onlyDuplicates,
      duplicateIds,
    ],
  );

  const sortedClients = useMemo(
    () => sortClients(filteredClients, sortState),
    [filteredClients, sortState],
  );

  const hasAdvancedFilters =
    advancedFilters.originCode !== "all" ||
    advancedFilters.phoneFilter !== "all" ||
    advancedFilters.serviceFilter !== "all" ||
    Boolean(
      advancedFilters.personTypeFilter &&
      advancedFilters.personTypeFilter !== "all",
    ) ||
    Boolean(
      advancedFilters.districtFilter &&
      advancedFilters.districtFilter !== "all",
    ) ||
    Boolean(
      advancedFilters.missingDataFilter &&
      advancedFilters.missingDataFilter !== "all",
    );

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    chipFilter !== "all" ||
    hasAdvancedFilters ||
    quickView !== "all" ||
    onlyDuplicates;

  const handleSortByColumn = useCallback((field: ClientSortField) => {
    setSortState((prev) => {
      if (prev.field === field) {
        return { field, direction: prev.direction === "asc" ? "desc" : "asc" };
      }
      return { field, direction: getDefaultSortDirection(field) };
    });
  }, []);

  const handleSortPresetChange = useCallback((rawValue: string) => {
    const parsed = parseSortState(rawValue);
    if (parsed) setSortState(parsed);
  }, []);

  const sortPresetValue = serializeSortState(sortState);

  const currentViewFilters = useMemo<ClientSavedViewFilters>(
    () => ({
      search: searchInput.trim(),
      segmentTab: chipFilter,
      sortPreset: sortPresetValue,
      advancedFilters: {
        originCode: advancedFilters.originCode,
        phoneFilter: advancedFilters.phoneFilter,
        serviceFilter: advancedFilters.serviceFilter,
        personTypeFilter: advancedFilters.personTypeFilter ?? "all",
        districtFilter: advancedFilters.districtFilter ?? "all",
        missingDataFilter: advancedFilters.missingDataFilter ?? "all",
      },
    }),
    [searchInput, chipFilter, sortPresetValue, advancedFilters],
  );

  const applySavedViewFilters = useCallback(
    (filters: ClientSavedViewFilters) => {
      const nextSearch = filters.search ?? "";
      setSearchInput(nextSearch);
      setDebouncedSearch(nextSearch);
      setChipFilter(filters.segmentTab ?? "all");
      setAdvancedFilters({
        ...DEFAULT_CLIENT_ADVANCED_FILTERS,
        ...filters.advancedFilters,
      });
      setQuickView("all");
      setOnlyDuplicates(false);
      const parsedSort = parseSortState(filters.sortPreset);
      setSortState(parsedSort ?? DEFAULT_CLIENT_SORT);
    },
    [],
  );

  const resetAllFilters = useCallback(() => {
    setSearchInput("");
    setDebouncedSearch("");
    setChipFilter("all");
    setAdvancedFilters(DEFAULT_CLIENT_ADVANCED_FILTERS);
    setQuickView("all");
    setOnlyDuplicates(false);
  }, []);

  return {
    searchInput,
    setSearchInput,
    chipFilter,
    setChipFilter,
    advancedFilters,
    setAdvancedFilters,
    quickView,
    setQuickView,
    onlyDuplicates,
    setOnlyDuplicates,
    sortState,
    sortPresetValue,
    handleSortByColumn,
    handleSortPresetChange,
    currentViewFilters,
    applySavedViewFilters,
    duplicateIds,
    duplicatesCount: duplicateIds.size,
    quickChipCounts,
    availableOrigins,
    availableDistricts,
    filteredClients: sortedClients,
    hasAdvancedFilters,
    hasActiveFilters,
    resetAllFilters,
  };
}
