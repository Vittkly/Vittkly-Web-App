"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, SearchX, Upload, Users } from "lucide-react";
import {
  CLIENTS_PAGE_SIZE,
  type ClientDirectoryFilters,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import {
  createClientSavedViewAction,
  deleteClientSavedViewAction,
  listClientSavedViewsAction,
} from "../actions/client-saved-views.actions";
import { useClientsCrud } from "../hooks/useClientsCrud";
import { useClientsFiltering } from "../hooks/useClientsFiltering";
import { useClientsSelection } from "../hooks/useClientsSelection";
import type {
  ClientDirectoryBundle,
  ClientSavedView,
} from "../types/client-directory.types";
import { downloadClientsExcel } from "../utils/client-format.utils";
import { buildClientsKpiSummary } from "../utils/client-kpi.calculator";
import { ClientBulkWhatsAppModal } from "./ClientBulkWhatsAppModal";
import {
  ClientDuplicatesModal,
  findDuplicateGroups,
} from "./ClientDuplicatesModal";
import { ClientFormModal } from "./ClientFormModal";
import { ClientImportModal } from "./ClientImportModal";
import { ClientsActionBar } from "./ClientsActionBar";
import { ClientsBulkActionBar } from "./ClientsBulkActionBar";
import { ClientsFilterToolbar } from "./ClientsFilterToolbar";
import { ClientsKpiGrid } from "./ClientsKpiGrid";
import { ClientsMobileList } from "./ClientsMobileList";
import { ClientsSegmentChips } from "./ClientsSegmentChips";
import { ClientsTable } from "./ClientsTable";
import { ClientsViewTabs } from "./ClientsViewTabs";

export interface ClientsModulePageProps {
  empresaId: string;
  bundle: ClientDirectoryBundle;
  canAccessConfig: boolean;
  openNewOnMount?: boolean;
  initialClientId?: string | null;
  initialFilters?: Partial<ClientDirectoryFilters>;
  referenceNowIso: string;
}

export function ClientsModulePage({
  empresaId,
  bundle,
  canAccessConfig,
  openNewOnMount = false,
  initialClientId = null,
  initialFilters,
  referenceNowIso,
}: ClientsModulePageProps) {
  const router = useRouter();
  const [bulkWhatsAppOpen, setBulkWhatsAppOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [duplicatesModalOpen, setDuplicatesModalOpen] = useState(false);
  const [savedViews, setSavedViews] = useState<ClientSavedView[]>([]);
  const [isSavingView, setIsSavingView] = useState(false);
  const [deletingViewId, setDeletingViewId] = useState<string | null>(null);
  const [savedViewsError, setSavedViewsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void listClientSavedViewsAction()
      .then((result) => {
        if (!active) return;
        if (result.ok) {
          setSavedViews(result.data);
        }
      })
      .catch(() => {
        // Silencioso al montar si la tabla aún no está disponible
      });
    return () => {
      active = false;
    };
  }, []);

  const referenceDate = useMemo(
    () => new Date(referenceNowIso),
    [referenceNowIso],
  );
  const riskThresholdDays = bundle.thresholds.en_riesgo.dias_sin_servicio;

  const crud = useClientsCrud({
    canEdit: bundle.canEdit,
    openNewOnMount,
    initialClientId,
  });

  const { openFichaById } = crud;
  const handleOpenFicha = useCallback(
    (id: string) => {
      void openFichaById(id);
    },
    [openFichaById],
  );

  const filtering = useClientsFiltering(bundle.clients, initialFilters);
  const { currentViewFilters, applySavedViewFilters } = filtering;

  const handleSaveView = useCallback(
    async (nombre: string): Promise<boolean> => {
      setIsSavingView(true);
      setSavedViewsError(null);
      try {
        const result = await createClientSavedViewAction({
          nombre,
          filtros: currentViewFilters,
        });
        if (!result.ok) {
          setSavedViewsError(result.error);
          return false;
        }
        setSavedViews((prev) => [result.data, ...prev]);
        return true;
      } catch {
        setSavedViewsError("No se pudo guardar la vista. Intenta nuevamente.");
        return false;
      } finally {
        setIsSavingView(false);
      }
    },
    [currentViewFilters],
  );

  const handleApplyView = useCallback(
    (view: ClientSavedView) => {
      setSavedViewsError(null);
      applySavedViewFilters(view.filtros);
    },
    [applySavedViewFilters],
  );

  const handleDeleteView = useCallback(async (viewId: string) => {
    setDeletingViewId(viewId);
    setSavedViewsError(null);
    try {
      const result = await deleteClientSavedViewAction(viewId);
      if (!result.ok) {
        setSavedViewsError(result.error);
        return;
      }
      setSavedViews((prev) => prev.filter((view) => view.id !== viewId));
    } catch {
      setSavedViewsError("No se pudo eliminar la vista. Intenta nuevamente.");
    } finally {
      setDeletingViewId(null);
    }
  }, []);

  const filterResetKey = JSON.stringify({
    s: filtering.searchInput,
    c: filtering.chipFilter,
    a: filtering.advancedFilters,
    q: filtering.quickView,
    d: filtering.onlyDuplicates,
    o: filtering.sortPresetValue,
  });

  const [pagination, setPagination] = useState<{
    key: string;
    count: number;
  }>({ key: filterResetKey, count: CLIENTS_PAGE_SIZE });

  const visibleCount =
    pagination.key === filterResetKey ? pagination.count : CLIENTS_PAGE_SIZE;

  const displayedClients = useMemo(
    () => filtering.filteredClients.slice(0, visibleCount),
    [filtering.filteredClients, visibleCount],
  );

  const remainingCount = Math.max(
    0,
    filtering.filteredClients.length - visibleCount,
  );

  const visibleIds = useMemo(
    () => displayedClients.map((c) => c.id),
    [displayedClients],
  );

  const selection = useClientsSelection(visibleIds);

  const kpiSummary = useMemo(
    () =>
      buildClientsKpiSummary(bundle.clients, referenceDate, riskThresholdDays),
    [bundle.clients, referenceDate, riskThresholdDays],
  );

  const duplicateClientsCount = useMemo(
    () =>
      findDuplicateGroups(bundle.clients).reduce(
        (sum, group) => sum + group.items.length,
        0,
      ),
    [bundle.clients],
  );

  const selectedClients = useMemo(
    () =>
      filtering.filteredClients.filter((c) =>
        selection.visibleSelectedIds.has(c.id),
      ),
    [filtering.filteredClients, selection.visibleSelectedIds],
  );

  return (
    <div className="w-full max-w-none space-y-4 px-3.5 py-4 pb-24 sm:space-y-5 sm:px-6 sm:py-5 lg:pb-12">
      {/* Sub-navegación de vistas */}
      <ClientsViewTabs totalClients={bundle.clients.length} />

      {/* 6 Tarjetas KPI dinámicas */}
      <ClientsKpiGrid
        summary={kpiSummary}
        riskThresholdDays={riskThresholdDays}
      />

      {bundle.loadError && (
        <FeedbackBanner variant="danger" message={bundle.loadError} />
      )}

      {crud.actionError && (
        <FeedbackBanner
          variant="danger"
          message={crud.actionError}
          onClose={crud.clearActionError}
        />
      )}

      {/* Tarjeta principal del directorio (full-width real) */}
      <section
        aria-label="Directorio de clientes"
        className="border-line bg-surface-raised shadow-1 w-full space-y-3.5 rounded-[14px] border p-4 sm:px-[18px] sm:pt-[18px] sm:pb-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-ink text-base font-bold tracking-[0.01em]">
              Directorio de clientes
            </h2>
            <p className="text-ink-muted mt-0.5 max-w-4xl text-[13px] leading-relaxed">
              Registra a tus clientes una vez y úsalos al armar cada cotización.
              Se agregan solos al guardar una cotización o importar una
              activación. Cada cliente se clasifica en un segmento según sus
              compras.
            </p>
          </div>
          {crud.isLoadingFicha && (
            <span
              role="status"
              className="text-primary-ink inline-flex items-center gap-1.5 text-xs font-semibold"
            >
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
              Abriendo ficha...
            </span>
          )}
        </div>

        <ClientsActionBar
          canEdit={bundle.canEdit}
          canAccessConfig={canAccessConfig}
          duplicatesCount={duplicateClientsCount}
          onCreateClient={crud.openCreateModal}
          onOpenImport={() => setImportModalOpen(true)}
          onOpenDuplicates={() => setDuplicatesModalOpen(true)}
        />

        <ClientsFilterToolbar
          searchInput={filtering.searchInput}
          onSearchChange={filtering.setSearchInput}
          sortPresetValue={filtering.sortPresetValue}
          onSortPresetChange={filtering.handleSortPresetChange}
          advancedFilters={filtering.advancedFilters}
          onAdvancedFiltersChange={filtering.setAdvancedFilters}
          hasAdvancedFilters={filtering.hasAdvancedFilters}
          availableOrigins={filtering.availableOrigins}
          availableDistricts={filtering.availableDistricts}
          savedViews={savedViews}
          isSavingView={isSavingView}
          deletingViewId={deletingViewId}
          savedViewsError={savedViewsError}
          onClearSavedViewsError={() => setSavedViewsError(null)}
          onSaveView={handleSaveView}
          onApplyView={handleApplyView}
          onDeleteView={handleDeleteView}
          onExportCsv={() =>
            downloadClientsExcel(filtering.filteredClients, bundle.config)
          }
          resultsCount={filtering.filteredClients.length}
        />

        <ClientsSegmentChips
          counts={bundle.segmentCounts}
          thresholds={bundle.thresholds}
          quickCounts={filtering.quickChipCounts}
          selected={filtering.chipFilter}
          onSelect={filtering.setChipFilter}
          hasActiveFilters={filtering.hasActiveFilters}
          onClearAll={filtering.resetAllFilters}
        />

        <ClientsBulkActionBar
          selectedCount={selection.selectedCount}
          onOpenWhatsApp={() => setBulkWhatsAppOpen(true)}
          onClearSelection={selection.clearSelection}
        />

        {bundle.clients.length === 0 ? (
          <div className="border-line bg-surface flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-12 text-center">
            <Users className="text-ink-muted h-8 w-8" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-ink text-sm font-bold">
                Aún no tienes clientes registrados
              </p>
              <p className="text-ink-muted max-w-md text-xs leading-relaxed">
                Agrega el primero con <strong>Nuevo cliente</strong> para
                empezar a gestionar tus contactos, ubicaciones y segmentos.
              </p>
            </div>
            {bundle.canEdit && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="min-h-11 rounded-[10px] px-4 text-sm font-bold sm:min-h-10"
                  onClick={crud.openCreateModal}
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Nuevo cliente</span>
                </Button>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="border-line bg-surface-raised text-ink hover:bg-surface-sunken hover:border-primary/40 focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:min-h-10"
                >
                  <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Importar clientes</span>
                </button>
              </div>
            )}
          </div>
        ) : filtering.filteredClients.length === 0 ? (
          <div className="border-line bg-surface flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center">
            <SearchX className="text-ink-muted h-8 w-8" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-ink text-sm font-bold">
                No se encontraron clientes con los filtros actuales
              </p>
              <p className="text-ink-muted text-xs">
                Prueba ajustando la búsqueda o limpia los filtros activos.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 rounded-xl sm:min-h-10"
              onClick={filtering.resetAllFilters}
            >
              Limpiar filtros
            </Button>
          </div>
        ) : (
          <>
            <ClientsTable
              clients={displayedClients}
              sortState={filtering.sortState}
              onSortByColumn={filtering.handleSortByColumn}
              selectedIds={selection.visibleSelectedIds}
              isAllSelected={selection.isAllVisibleSelected}
              isPartiallySelected={selection.isPartiallySelected}
              onToggleSelect={selection.toggleSelect}
              onToggleSelectAll={selection.toggleSelectAllVisible}
              onOpenFicha={handleOpenFicha}
              referenceDate={referenceDate}
            />

            <ClientsMobileList
              clients={displayedClients}
              selectedIds={selection.visibleSelectedIds}
              onToggleSelect={selection.toggleSelect}
              onOpenFicha={handleOpenFicha}
              referenceDate={referenceDate}
            />

            {remainingCount > 0 && (
              <div className="flex justify-center pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 rounded-xl px-5 tabular-nums sm:min-h-10"
                  onClick={() =>
                    setPagination({
                      key: filterResetKey,
                      count: visibleCount + CLIENTS_PAGE_SIZE,
                    })
                  }
                >
                  Ver más ({Math.min(CLIENTS_PAGE_SIZE, remainingCount)})
                </Button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Modal unificado de registro y ficha del cliente (VIT-106) */}
      <ClientFormModal
        isOpen={crud.isFormOpen}
        onClose={crud.closeFormModal}
        empresaId={empresaId}
        config={bundle.config}
        client={crud.editingClient}
        segmentThresholds={bundle.thresholds}
        initialSegment={crud.editingSegment}
        orders={crud.editingOrders}
        quotes={crud.editingQuotes}
        auditEvents={crud.editingAuditEvents}
        readOnly={!bundle.canEdit}
        onSaved={crud.handleSaved}
      />

      {/* Modal de WhatsApp masivo para seleccionados */}
      <ClientBulkWhatsAppModal
        isOpen={bulkWhatsAppOpen}
        onClose={() => setBulkWhatsAppOpen(false)}
        selectedClients={selectedClients}
      />

      {/* Modal de importación masiva desde Excel / CSV (VIT-109) */}
      <ClientImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        config={bundle.config}
        onImported={() => router.refresh()}
      />

      {/* Modal de revisión y fusión de clientes duplicados */}
      <ClientDuplicatesModal
        isOpen={duplicatesModalOpen}
        onClose={() => setDuplicatesModalOpen(false)}
        clients={bundle.clients}
        canEdit={bundle.canEdit}
        onMerged={() => router.refresh()}
      />
    </div>
  );
}
