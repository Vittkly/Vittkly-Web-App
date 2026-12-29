"use client";

import React, { useEffect, useId, useState } from "react";
import {
  ChevronDown,
  FileSpreadsheet,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import {
  CLIENT_SORT_PRESET_OPTIONS,
  DEFAULT_CLIENT_SORT,
} from "../constants/client-directory.constants";
import type {
  ClientAdvancedFilters,
  ClientMissingDataFilterOption,
  ClientPersonTypeFilter,
  ClientPhoneFilter,
  ClientSavedView,
  ClientSavedViewFilters,
  ClientSegmentChipFilter,
  ClientServiceFilter,
} from "../types/client-directory.types";

const MISSING_DATA_LABELS: Record<string, string> = {
  sin_telefono: "Sin teléfono",
  sin_documento: "Sin documento",
  sin_correo: "Sin correo",
  sin_distrito: "Sin distrito",
};

const SEGMENT_TAB_LABELS: Record<ClientSegmentChipFilter, string> = {
  all: "Todos",
  vip: "VIP",
  recurrente: "Recurrentes",
  nuevo: "Nuevos",
  en_riesgo: "En riesgo",
  prospecto: "Prospectos",
  with_services: "Con servicios",
  direct: "Directo",
};

const DEFAULT_SORT_PRESET = `${DEFAULT_CLIENT_SORT.field}:${DEFAULT_CLIENT_SORT.direction}`;

function formatSavedViewSummary(
  filters: ClientSavedViewFilters,
  availableOrigins: ReadonlyArray<{ code: string; label: string }>,
): string {
  const parts: string[] = [];

  const trimmedSearch = filters.search.trim();
  if (trimmedSearch) {
    parts.push(`“${trimmedSearch}”`);
  }

  if (filters.segmentTab && filters.segmentTab !== "all") {
    parts.push(
      `Segmento: ${SEGMENT_TAB_LABELS[filters.segmentTab] ?? filters.segmentTab}`,
    );
  }

  const adv = filters.advancedFilters;
  if (adv.districtFilter && adv.districtFilter !== "all") {
    parts.push(
      `Distrito: ${
        adv.districtFilter === "sin_distrito"
          ? "Sin distrito"
          : adv.districtFilter
      }`,
    );
  }

  if (adv.originCode && adv.originCode !== "all") {
    const originLabel =
      availableOrigins.find((o) => o.code === adv.originCode)?.label ??
      adv.originCode;
    parts.push(`Origen: ${originLabel}`);
  }

  if (adv.personTypeFilter && adv.personTypeFilter !== "all") {
    parts.push(
      `Tipo: ${adv.personTypeFilter === "empresa" ? "Empresa" : "Persona natural"}`,
    );
  }

  if (adv.phoneFilter && adv.phoneFilter !== "all") {
    parts.push(
      `Teléfono: ${adv.phoneFilter === "with_phone" ? "Con teléfono" : "Sin teléfono"}`,
    );
  }

  if (adv.serviceFilter && adv.serviceFilter !== "all") {
    parts.push(
      `Servicios: ${adv.serviceFilter === "with_services" ? "Con servicios" : "Sin servicios"}`,
    );
  }

  if (adv.missingDataFilter && adv.missingDataFilter !== "all") {
    parts.push(
      `Faltante: ${MISSING_DATA_LABELS[adv.missingDataFilter] ?? adv.missingDataFilter}`,
    );
  }

  if (filters.sortPreset && filters.sortPreset !== DEFAULT_SORT_PRESET) {
    const sortLabel = CLIENT_SORT_PRESET_OPTIONS.find(
      (o) => o.value === filters.sortPreset,
    )?.label;
    if (sortLabel) {
      parts.push(`Orden: ${sortLabel}`);
    }
  }

  return parts.length > 0 ? parts.join(" · ") : "Sin filtros";
}

export interface ClientsFilterToolbarProps {
  searchInput: string;
  onSearchChange: (next: string) => void;
  sortPresetValue: string;
  onSortPresetChange: (next: string) => void;
  advancedFilters: ClientAdvancedFilters;
  onAdvancedFiltersChange: (next: ClientAdvancedFilters) => void;
  hasAdvancedFilters: boolean;
  availableOrigins: ReadonlyArray<{ code: string; label: string }>;
  availableDistricts?: ReadonlyArray<string>;
  savedViews: ReadonlyArray<ClientSavedView>;
  isSavingView: boolean;
  deletingViewId: string | null;
  savedViewsError: string | null;
  onClearSavedViewsError: () => void;
  onSaveView: (nombre: string) => Promise<boolean>;
  onApplyView: (view: ClientSavedView) => void;
  onDeleteView: (viewId: string) => Promise<void>;
  onExportCsv: () => void;
  resultsCount: number;
}

export function ClientsFilterToolbar({
  searchInput,
  onSearchChange,
  sortPresetValue,
  onSortPresetChange,
  advancedFilters,
  onAdvancedFiltersChange,
  hasAdvancedFilters,
  availableOrigins,
  availableDistricts = [],
  savedViews,
  isSavingView,
  deletingViewId,
  savedViewsError,
  onClearSavedViewsError,
  onSaveView,
  onApplyView,
  onDeleteView,
  onExportCsv,
  resultsCount,
}: ClientsFilterToolbarProps) {
  const baseId = useId();
  const originFilterId = `${baseId}-filter-origin`;
  const typeFilterId = `${baseId}-filter-type`;
  const districtFilterId = `${baseId}-filter-district`;
  const missingFilterId = `${baseId}-filter-missing`;
  const phoneFilterId = `${baseId}-filter-phone`;
  const serviceFilterId = `${baseId}-filter-service`;
  const sortSelectId = `${baseId}-sort-select`;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [newViewName, setNewViewName] = useState("");

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFiltersOpen(false);
        setViewsOpen(false);
      }
    };
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const handleSaveView = async () => {
    const trimmed = newViewName.trim();
    if (!trimmed || isSavingView) return;
    const saved = await onSaveView(trimmed);
    if (saved) {
      setNewViewName("");
    }
  };

  const currentSortIsPreset = CLIENT_SORT_PRESET_OPTIONS.some(
    (opt) => opt.value === sortPresetValue,
  );

  const activePills: Array<{
    key: string;
    label: string;
    ariaLabel: string;
    onRemove: () => void;
  }> = [];

  const trimmedSearch = searchInput.trim();
  if (trimmedSearch) {
    activePills.push({
      key: "search",
      label: `Búsqueda: "${trimmedSearch}"`,
      ariaLabel: "Quitar filtro búsqueda",
      onRemove: () => onSearchChange(""),
    });
  }

  if (advancedFilters.originCode !== "all") {
    const originLabel =
      availableOrigins.find((o) => o.code === advancedFilters.originCode)
        ?.label ?? advancedFilters.originCode;
    activePills.push({
      key: "origin",
      label: `Origen: ${originLabel}`,
      ariaLabel: "Quitar filtro origen",
      onRemove: () =>
        onAdvancedFiltersChange({ ...advancedFilters, originCode: "all" }),
    });
  }

  if (
    advancedFilters.districtFilter &&
    advancedFilters.districtFilter !== "all"
  ) {
    const districtLabel =
      advancedFilters.districtFilter === "sin_distrito"
        ? "Sin distrito"
        : advancedFilters.districtFilter;
    activePills.push({
      key: "district",
      label: `Distrito: ${districtLabel}`,
      ariaLabel: "Quitar filtro distrito",
      onRemove: () =>
        onAdvancedFiltersChange({ ...advancedFilters, districtFilter: "all" }),
    });
  }

  if (
    advancedFilters.personTypeFilter &&
    advancedFilters.personTypeFilter !== "all"
  ) {
    const typeLabel =
      advancedFilters.personTypeFilter === "empresa"
        ? "Empresa"
        : "Persona natural";
    activePills.push({
      key: "personType",
      label: `Tipo: ${typeLabel}`,
      ariaLabel: "Quitar filtro tipo",
      onRemove: () =>
        onAdvancedFiltersChange({
          ...advancedFilters,
          personTypeFilter: "all",
        }),
    });
  }

  if (advancedFilters.phoneFilter !== "all") {
    const phoneLabel =
      advancedFilters.phoneFilter === "with_phone"
        ? "Con teléfono"
        : "Sin teléfono";
    activePills.push({
      key: "phone",
      label: `Teléfono: ${phoneLabel}`,
      ariaLabel: "Quitar filtro teléfono",
      onRemove: () =>
        onAdvancedFiltersChange({ ...advancedFilters, phoneFilter: "all" }),
    });
  }

  if (advancedFilters.serviceFilter !== "all") {
    const serviceLabel =
      advancedFilters.serviceFilter === "with_services"
        ? "Con servicios"
        : "Sin servicios";
    activePills.push({
      key: "service",
      label: `Servicios: ${serviceLabel}`,
      ariaLabel: "Quitar filtro servicios",
      onRemove: () =>
        onAdvancedFiltersChange({ ...advancedFilters, serviceFilter: "all" }),
    });
  }

  if (
    advancedFilters.missingDataFilter &&
    advancedFilters.missingDataFilter !== "all"
  ) {
    const missingLabel =
      MISSING_DATA_LABELS[advancedFilters.missingDataFilter] ??
      advancedFilters.missingDataFilter;
    activePills.push({
      key: "missingData",
      label: `Faltante: ${missingLabel}`,
      ariaLabel: "Quitar filtro faltante",
      onRemove: () =>
        onAdvancedFiltersChange({
          ...advancedFilters,
          missingDataFilter: "all",
        }),
    });
  }

  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Buscador */}
          <div className="relative w-full sm:w-72 lg:w-80">
            <Search
              className="text-ink-muted pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Buscar: nombre, empresa, celular, DNI/RUC, correo..."
              aria-label="Buscar clientes"
              className="border-line bg-surface-raised text-ink placeholder:text-ink-muted hover:border-primary/40 focus:border-primary focus-visible:outline-focus h-11 w-full rounded-[10px] border pr-9 pl-9 text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 sm:h-10 sm:text-sm"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Limpiar búsqueda"
                className="text-ink-muted hover:text-ink absolute top-1/2 right-1 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Controles compactos en una sola fila en móvil */}
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:gap-2.5">
            {/* Botón Filtros (despliega panel horizontal full-width abajo) */}
            <button
              type="button"
              aria-expanded={filtersOpen}
              onClick={() => {
                setFiltersOpen((prev) => !prev);
                setViewsOpen(false);
              }}
              className={`focus-visible:outline-focus inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:h-10 sm:gap-2 sm:px-3.5 ${
                hasAdvancedFilters || filtersOpen
                  ? "border-primary bg-primary-soft text-primary-ink"
                  : "border-line bg-surface-raised text-ink hover:border-primary/40 hover:bg-surface-sunken"
              }`}
            >
              <SlidersHorizontal
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>Filtros</span>
              {hasAdvancedFilters && (
                <span
                  aria-hidden="true"
                  className="bg-primary h-2 w-2 rounded-full"
                />
              )}
            </button>

            {/* Select de Ordenamiento */}
            <div className="relative min-w-0 flex-1 sm:flex-none">
              <label htmlFor={sortSelectId} className="sr-only">
                Ordenar clientes
              </label>
              <select
                id={sortSelectId}
                value={currentSortIsPreset ? sortPresetValue : "custom"}
                onChange={(e) => {
                  if (e.target.value !== "custom") {
                    onSortPresetChange(e.target.value);
                  }
                }}
                className="border-line bg-surface-raised text-ink hover:border-primary/40 focus:border-primary focus-visible:outline-focus h-11 w-full appearance-none truncate rounded-[10px] border pr-8 pl-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 sm:h-10 sm:w-auto sm:text-[13px]"
              >
                {!currentSortIsPreset && (
                  <option value="custom">Orden personalizado</option>
                )}
                {CLIENT_SORT_PRESET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden="true"
                className="text-ink-muted pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2"
              />
            </div>

            {/* Botón Vistas (solo ícono en móvil, texto en sm+) */}
            <button
              type="button"
              aria-expanded={viewsOpen}
              aria-label={
                savedViews.length > 0
                  ? `Vistas (${savedViews.length})`
                  : "Vistas"
              }
              onClick={() => {
                setViewsOpen((prev) => !prev);
                setFiltersOpen(false);
                onClearSavedViewsError();
              }}
              className={`focus-visible:outline-focus inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:h-10 sm:min-w-0 ${
                viewsOpen || savedViews.length > 0
                  ? "border-primary bg-primary-soft text-primary-ink"
                  : "border-line bg-surface-raised text-ink hover:border-primary/40 hover:bg-surface-sunken"
              }`}
            >
              <Star className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Vistas</span>
              {savedViews.length > 0 && (
                <span className="bg-primary text-on-primary inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] leading-none font-bold tabular-nums">
                  {savedViews.length}
                </span>
              )}
            </button>

            {/* Botón Descargar clientes (solo ícono en móvil, texto en sm+) */}
            <button
              type="button"
              onClick={onExportCsv}
              disabled={resultsCount === 0}
              aria-label="Descargar clientes en Excel"
              title="Descargar clientes en Excel (.xlsx)"
              className="border-line bg-surface-raised text-ink hover:border-primary/40 hover:bg-surface-sunken focus-visible:outline-focus inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:min-w-0"
            >
              <FileSpreadsheet
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Descargar clientes</span>
            </button>
          </div>
        </div>

        {/* Contador de resultados */}
        <p
          aria-live="polite"
          className="text-ink-muted w-full text-right text-xs font-medium whitespace-nowrap tabular-nums sm:w-auto"
        >
          {resultsCount} cliente(s)
        </p>
      </div>

      {/* Panel horizontal full-width de filtros (fiel al artefacto) */}
      {filtersOpen && (
        <div
          role="region"
          aria-label="Filtros avanzados de clientes"
          className="border-line bg-surface-sunken w-full space-y-3 rounded-xl border p-3 sm:p-3.5"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
            <div>
              <label
                htmlFor={originFilterId}
                className="text-ink-muted mb-1.5 block text-xs font-semibold tracking-wider uppercase"
              >
                Origen
              </label>
              <select
                id={originFilterId}
                value={advancedFilters.originCode}
                onChange={(e) =>
                  onAdvancedFiltersChange({
                    ...advancedFilters,
                    originCode: e.target.value,
                  })
                }
                className="border-line bg-surface-raised text-ink hover:border-primary/40 focus:border-primary focus-visible:outline-focus h-11 w-full rounded-[10px] border px-3 text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 sm:h-10 sm:text-sm"
              >
                <option value="all">Todos</option>
                {availableOrigins.map((origin) => (
                  <option key={origin.code} value={origin.code}>
                    {origin.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={districtFilterId}
                className="text-ink-muted mb-1.5 block text-xs font-semibold tracking-wider uppercase"
              >
                Distrito
              </label>
              <select
                id={districtFilterId}
                value={advancedFilters.districtFilter ?? "all"}
                onChange={(e) =>
                  onAdvancedFiltersChange({
                    ...advancedFilters,
                    districtFilter: e.target.value,
                  })
                }
                className="border-line bg-surface-raised text-ink hover:border-primary/40 focus:border-primary focus-visible:outline-focus h-11 w-full rounded-[10px] border px-3 text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 sm:h-10 sm:text-sm"
              >
                <option value="all">Todos</option>
                <option value="sin_distrito">Sin distrito</option>
                {availableDistricts.map((district) => (
                  <option key={district} value={district}>
                    {district}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={typeFilterId}
                className="text-ink-muted mb-1.5 block text-xs font-semibold tracking-wider uppercase"
              >
                Tipo de cliente
              </label>
              <select
                id={typeFilterId}
                value={advancedFilters.personTypeFilter ?? "all"}
                onChange={(e) =>
                  onAdvancedFiltersChange({
                    ...advancedFilters,
                    personTypeFilter: e.target.value as ClientPersonTypeFilter,
                  })
                }
                className="border-line bg-surface-raised text-ink hover:border-primary/40 focus:border-primary focus-visible:outline-focus h-11 w-full rounded-[10px] border px-3 text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 sm:h-10 sm:text-sm"
              >
                <option value="all">Todos</option>
                <option value="persona">Persona natural</option>
                <option value="empresa">Empresa</option>
              </select>
            </div>

            <div>
              <label
                htmlFor={phoneFilterId}
                className="text-ink-muted mb-1.5 block text-xs font-semibold tracking-wider uppercase"
              >
                Teléfono
              </label>
              <select
                id={phoneFilterId}
                value={advancedFilters.phoneFilter}
                onChange={(e) =>
                  onAdvancedFiltersChange({
                    ...advancedFilters,
                    phoneFilter: e.target.value as ClientPhoneFilter,
                  })
                }
                className="border-line bg-surface-raised text-ink hover:border-primary/40 focus:border-primary focus-visible:outline-focus h-11 w-full rounded-[10px] border px-3 text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 sm:h-10 sm:text-sm"
              >
                <option value="all">Todos</option>
                <option value="with_phone">Con teléfono</option>
                <option value="without_phone">Sin teléfono</option>
              </select>
            </div>

            <div>
              <label
                htmlFor={serviceFilterId}
                className="text-ink-muted mb-1.5 block text-xs font-semibold tracking-wider uppercase"
              >
                Servicios
              </label>
              <select
                id={serviceFilterId}
                value={advancedFilters.serviceFilter}
                onChange={(e) =>
                  onAdvancedFiltersChange({
                    ...advancedFilters,
                    serviceFilter: e.target.value as ClientServiceFilter,
                  })
                }
                className="border-line bg-surface-raised text-ink hover:border-primary/40 focus:border-primary focus-visible:outline-focus h-11 w-full rounded-[10px] border px-3 text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 sm:h-10 sm:text-sm"
              >
                <option value="all">Todos</option>
                <option value="with_services">Con servicios</option>
                <option value="without_services">Sin servicios</option>
              </select>
            </div>

            <div>
              <label
                htmlFor={missingFilterId}
                className="text-ink-muted mb-1.5 block text-xs font-semibold tracking-wider uppercase"
              >
                Datos que faltan
              </label>
              <select
                id={missingFilterId}
                value={advancedFilters.missingDataFilter ?? "all"}
                onChange={(e) =>
                  onAdvancedFiltersChange({
                    ...advancedFilters,
                    missingDataFilter: e.target
                      .value as ClientMissingDataFilterOption,
                  })
                }
                className="border-line bg-surface-raised text-ink hover:border-primary/40 focus:border-primary focus-visible:outline-focus h-11 w-full rounded-[10px] border px-3 text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 sm:h-10 sm:text-sm"
              >
                <option value="all">Ninguno</option>
                <option value="sin_telefono">Sin teléfono</option>
                <option value="sin_documento">Sin documento</option>
                <option value="sin_correo">Sin correo</option>
                <option value="sin_distrito">Sin distrito</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setFiltersOpen(false)}
              className="border-line bg-surface-raised text-ink hover:border-primary/40 hover:bg-surface-sunken focus-visible:outline-focus inline-flex h-10 cursor-pointer items-center justify-center rounded-[10px] border px-4 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Listo
            </button>
          </div>
        </div>
      )}

      {/* Panel colapsable full-width de Vistas guardadas (fiel al artefacto) */}
      {viewsOpen && (
        <div
          role="region"
          aria-label="Vistas guardadas"
          className="border-line bg-surface-sunken w-full space-y-3 rounded-xl border p-3 sm:p-3.5"
        >
          <p className="text-ink-muted text-xs leading-relaxed">
            Guarda la combinación actual de búsqueda, filtros y orden para
            volver a ella con un clic.
          </p>

          {savedViews.length === 0 ? (
            <p className="text-ink-muted text-xs">
              Aún no hay vistas guardadas en esta lista.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {savedViews.map((view) => (
                <div key={view.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onApplyView(view);
                      setViewsOpen(false);
                    }}
                    className="border-line bg-surface-raised hover:border-primary/40 focus-visible:outline-focus min-h-11 min-w-0 flex-1 cursor-pointer rounded-[10px] border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <div className="text-ink truncate text-sm font-bold">
                      {view.nombre}
                    </div>
                    <div className="text-ink-muted truncate text-xs">
                      {formatSavedViewSummary(view.filtros, availableOrigins)}
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Eliminar vista ${view.nombre}`}
                    disabled={deletingViewId === view.id}
                    onClick={() => void onDeleteView(view.id)}
                    className="border-line bg-surface-raised text-ink-muted hover:text-danger-ink hover:border-danger/40 focus-visible:outline-focus inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:min-w-10"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              maxLength={40}
              value={newViewName}
              onChange={(e) => {
                setNewViewName(e.target.value);
                if (savedViewsError) onClearSavedViewsError();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSaveView();
                }
              }}
              placeholder="Nombre de la vista (ej. Surco sin cobrar)"
              aria-label="Nombre de la vista"
              disabled={isSavingView}
              className="border-line bg-surface-raised text-ink placeholder:text-ink-muted hover:border-primary/40 focus:border-primary focus-visible:outline-focus h-11 w-full min-w-0 flex-1 rounded-[10px] border px-3 text-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 disabled:opacity-60 sm:h-10 sm:text-sm"
            />
            <button
              type="button"
              onClick={() => void handleSaveView()}
              disabled={!newViewName.trim() || isSavingView}
              className="bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline-focus inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] px-4 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:h-10"
            >
              {isSavingView ? "Guardando..." : "Guardar vista actual"}
            </button>
          </div>

          {savedViewsError && (
            <p role="alert" className="text-danger-ink text-xs font-medium">
              {savedViewsError}
            </p>
          )}
        </div>
      )}

      {activePills.length > 0 && (
        <div
          aria-label="Filtros activos"
          className="flex flex-wrap items-center gap-2"
        >
          {activePills.map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={pill.onRemove}
              aria-label={pill.ariaLabel}
              className="border-primary/30 bg-primary-soft text-primary-ink hover:border-primary/60 focus-visible:outline-focus inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <span className="max-w-56 truncate">{pill.label}</span>
              <X className="h-3 w-3 shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
