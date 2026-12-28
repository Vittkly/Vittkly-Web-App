"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Star,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  CLIENTS_PAGE_SIZE,
  CLIENT_FILTER_NO_DISTRICT,
  CLIENT_FILTER_NO_ORIGIN,
  buildClientDirectoryQueryString,
  extractPhoneSearchDigits,
  normalizeClientSearchText,
  type ClientConfigCatalog,
  type ClientDirectoryFilters,
  type ClientDirectorySort,
  type ClientDirectoryTypeFilter,
  type ClientFollowUpFilter,
  type ClientLastServiceFilter,
  type ClientMissingDataFilter,
  type ClientSegmentKey,
  type ClientTotalSpentFilter,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { loadClientsDirectoryPageAction } from "../actions/client-profile.actions";
import type {
  ClientDirectorySegmentsBundle,
  ClientDirectorySummaryRow,
} from "../services/clients.repository";
import { ClientFormModal } from "./ClientFormModal";
import { ClientImportModal } from "./ClientImportModal";
import { ClientSegmentBadge } from "./ClientSegmentBadge";
import {
  ClientSegmentChips,
  type ClientSegmentFilter,
} from "./ClientSegmentChips";

export interface ClientDirectorySegmentsViewProps {
  bundle: ClientDirectorySegmentsBundle;
  canAccessConfig?: boolean;
  empresaId?: string;
  config?: ClientConfigCatalog;
  canEdit?: boolean;
  openNewOnMount?: boolean;
}

interface SavedClientView {
  id: string;
  name: string;
  q: string;
  origen: string;
  distrito: string;
  tipo: ClientDirectoryTypeFilter | "";
  segmento: ClientSegmentFilter;
  orden: ClientDirectorySort;
  ultimo_servicio: ClientLastServiceFilter | "";
  total_comprado: ClientTotalSpentFilter | "";
  seguimiento?: ClientFollowUpFilter | "";
  faltantes: ClientMissingDataFilter | "";
}

const SORT_OPTIONS: Array<{ value: ClientDirectorySort; label: string }> = [
  { value: "recientes", label: "Registrados recién" },
  { value: "nombre_asc", label: "Nombre: A a Z" },
  { value: "nombre_desc", label: "Nombre: Z a A" },
  { value: "distrito_asc", label: "Distrito: A a Z" },
  { value: "mayor_valor", label: "Mayor valor comprado" },
  { value: "menor_valor", label: "Menor valor comprado" },
  { value: "mas_servicios", label: "Más servicios" },
  { value: "menos_servicios", label: "Menos servicios" },
  { value: "servicio_reciente", label: "Servicio más reciente" },
  { value: "sin_servicio", label: "Más tiempo sin servicio" },
];

const LAST_SERVICE_LABELS: Record<ClientLastServiceFilter, string> = {
  nunca_compro: "Nunca compró",
  ultimos_30d: "Últimos 30 días",
  "31_a_90d": "Hace 31 a 90 días",
  "91_a_180d": "Hace 91 a 180 días",
  mas_180d: "Hace más de 180 días",
};

const TOTAL_SPENT_LABELS: Record<ClientTotalSpentFilter, string> = {
  sin_compras: "Sin compras",
  hasta_300: "Hasta S/ 300",
  "300_a_1000": "S/ 300 a S/ 1,000",
  mas_1000: "Más de S/ 1,000",
};

const FOLLOW_UP_LABELS: Record<ClientFollowUpFilter, string> = {
  vencido_o_hoy: "Vencido o para hoy",
  programado_futuro: "Programado a futuro",
  sin_seguimiento: "Sin seguimiento",
};

const MISSING_DATA_LABELS: Record<ClientMissingDataFilter, string> = {
  sin_telefono: "Sin teléfono",
  sin_documento: "Sin DNI/RUC",
  sin_correo: "Sin correo",
  sin_distrito: "Sin distrito",
};

function getFilterSelectClassName(isActive: boolean): string {
  return `min-h-11 w-full rounded-md border px-2.5 text-base font-medium outline-none sm:text-sm ${
    isActive
      ? "border-primary bg-primary-soft/50 text-primary-ink font-semibold"
      : "border-line bg-surface-raised text-ink focus:border-primary"
  }`;
}

function formatRegistrationDate(iso: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function matchesClientLocally(
  client: ClientDirectorySummaryRow,
  filters: {
    q: string;
    origen: string;
    distrito: string;
    tipo?: ClientDirectoryTypeFilter;
    segmento?: ClientSegmentKey;
    faltantes?: ClientMissingDataFilter;
  },
): boolean {
  if (filters.segmento && client.segment.key !== filters.segmento) {
    return false;
  }

  if (filters.tipo === "empresa" && client.tipoPersona !== "empresa") {
    return false;
  }
  if (
    filters.tipo === "persona" &&
    client.tipoPersona !== "persona" &&
    client.tipoPersona !== "particular"
  ) {
    return false;
  }

  if (filters.origen === CLIENT_FILTER_NO_ORIGIN) {
    if (
      (client.origen && client.origen.trim()) ||
      (client.origenLabel && client.origenLabel.trim())
    ) {
      return false;
    }
  } else if (filters.origen) {
    const targetOrigen = filters.origen.trim().toLowerCase();
    const clientOrigen = (client.origen ?? "").trim().toLowerCase();
    const clientOrigenLabel = (client.origenLabel ?? "").trim().toLowerCase();
    if (clientOrigen !== targetOrigen && clientOrigenLabel !== targetOrigen) {
      return false;
    }
  }

  if (filters.distrito === CLIENT_FILTER_NO_DISTRICT) {
    if (client.distritoPrincipal && client.distritoPrincipal.trim()) {
      return false;
    }
  } else if (filters.distrito) {
    const targetDist = normalizeClientSearchText(filters.distrito);
    const clientDist = normalizeClientSearchText(
      client.distritoPrincipal ?? "",
    );
    if (clientDist !== targetDist) {
      return false;
    }
  }

  if (
    filters.faltantes === "sin_telefono" &&
    client.telefonoPrincipal &&
    client.telefonoPrincipal.trim()
  ) {
    return false;
  }
  if (
    filters.faltantes === "sin_correo" &&
    client.correoPrincipal &&
    client.correoPrincipal.trim()
  ) {
    return false;
  }
  if (
    filters.faltantes === "sin_documento" &&
    client.documentoNumero &&
    client.documentoNumero.trim()
  ) {
    return false;
  }
  if (
    filters.faltantes === "sin_distrito" &&
    client.distritoPrincipal &&
    client.distritoPrincipal.trim()
  ) {
    return false;
  }

  const trimmedQ = filters.q.trim();
  if (trimmedQ) {
    const normQ = normalizeClientSearchText(trimmedQ);
    const digitsQ = extractPhoneSearchDigits(trimmedQ);
    const haystack = normalizeClientSearchText(
      [
        client.displayName,
        client.documentoNumero ?? "",
        client.correoPrincipal ?? "",
        client.telefonoPrincipal ?? "",
        client.origenLabel ?? "",
      ].join(" "),
    );
    const phoneDigits = extractPhoneSearchDigits(
      client.telefonoPrincipal ?? "",
    );

    const textMatch = haystack.includes(normQ);
    const phoneMatch = digitsQ.length >= 3 && phoneDigits.includes(digitsQ);

    if (!textMatch && !phoneMatch) {
      return false;
    }
  }

  return true;
}

function sortClientsLocally(
  list: ClientDirectorySummaryRow[],
  sort: ClientDirectorySort,
): ClientDirectorySummaryRow[] {
  const copy = list.slice();
  if (sort === "nombre_asc") {
    return copy.sort((a, b) =>
      a.displayName.localeCompare(b.displayName, "es"),
    );
  }
  if (sort === "nombre_desc") {
    return copy.sort((a, b) =>
      b.displayName.localeCompare(a.displayName, "es"),
    );
  }
  if (sort === "distrito_asc") {
    return copy.sort((a, b) =>
      (a.distritoPrincipal ?? "zzz").localeCompare(
        b.distritoPrincipal ?? "zzz",
        "es",
      ),
    );
  }
  return copy;
}

export function ClientDirectorySegmentsView({
  bundle,
  canAccessConfig = false,
  empresaId,
  config,
  canEdit = false,
  openNewOnMount = false,
}: ClientDirectorySegmentsViewProps) {
  const router = useRouter();
  const headingId = useId();
  const initialFilters: ClientDirectoryFilters = bundle.appliedFilters ?? {
    q: "",
    origen: "",
    distrito: "",
    tipo: undefined,
    segmento: undefined,
    orden: "recientes",
    ultimo_servicio: undefined,
    total_comprado: undefined,
    seguimiento: undefined,
    faltantes: undefined,
    limit: CLIENTS_PAGE_SIZE,
    offset: 0,
  };

  const [clients, setClients] = useState<ClientDirectorySummaryRow[]>(
    bundle.clients,
  );
  const [totalCount, setTotalCount] = useState<number>(
    bundle.totalCount ?? bundle.clients.length,
  );
  const [hasMore, setHasMore] = useState<boolean>(bundle.hasMore ?? false);
  const [nextOffset, setNextOffset] = useState<number>(
    bundle.nextOffset ?? bundle.clients.length,
  );
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Paneles colapsables estilo Central (Filtros y Vistas)
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [showViewsPanel, setShowViewsPanel] = useState(false);
  const [viewNameInput, setViewNameInput] = useState("");
  const [savedViews, setSavedViews] = useState<SavedClientView[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const storageKey = `vittkly:clients:views:${empresaId ?? "default"}`;
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SavedClientView[]) : [];
    } catch {
      return [];
    }
  });

  // Filtros sincronizados con URL (VIT-107 AC #4)
  const [searchInput, setSearchInput] = useState(initialFilters.q);
  const [origenFilter, setOrigenFilter] = useState(initialFilters.origen);
  const [distritoFilter, setDistritoFilter] = useState(initialFilters.distrito);
  const [tipoFilter, setTipoFilter] = useState<ClientDirectoryTypeFilter | "">(
    initialFilters.tipo ?? "",
  );
  const [selectedSegment, setSelectedSegment] = useState<ClientSegmentFilter>(
    initialFilters.segmento ?? "all",
  );
  const [sortBy, setSortBy] = useState<ClientDirectorySort>(
    initialFilters.orden ?? "recientes",
  );
  const [lastServiceFilter, setLastServiceFilter] = useState<
    ClientLastServiceFilter | ""
  >(initialFilters.ultimo_servicio ?? "");
  const [totalSpentFilter, setTotalSpentFilter] = useState<
    ClientTotalSpentFilter | ""
  >(initialFilters.total_comprado ?? "");
  const [followUpFilter, setFollowUpFilter] = useState<
    ClientFollowUpFilter | ""
  >(initialFilters.seguimiento ?? "");
  const [missingDataFilter, setMissingDataFilter] = useState<
    ClientMissingDataFilter | ""
  >(initialFilters.faltantes ?? "");

  const [prevBundle, setPrevBundle] = useState(bundle);
  if (bundle !== prevBundle) {
    setPrevBundle(bundle);
    setClients(bundle.clients);
    setTotalCount(bundle.totalCount ?? bundle.clients.length);
    setHasMore(bundle.hasMore ?? false);
    setNextOffset(bundle.nextOffset ?? bundle.clients.length);
    setLoadMoreError(null);
  }

  const canCreate = Boolean(canEdit && empresaId && config);
  const [isFormOpen, setIsFormOpen] = useState(
    () => openNewOnMount && canCreate,
  );
  const [prevOpenNewOnMount, setPrevOpenNewOnMount] = useState(openNewOnMount);
  const handledNewParamRef = useRef(false);

  if (openNewOnMount !== prevOpenNewOnMount) {
    setPrevOpenNewOnMount(openNewOnMount);
    if (openNewOnMount && canCreate) {
      setIsFormOpen(true);
    }
  }

  useEffect(() => {
    if (!openNewOnMount) {
      handledNewParamRef.current = false;
      return;
    }
    if (handledNewParamRef.current) return;
    handledNewParamRef.current = true;
    const qs = buildClientDirectoryQueryString({
      q: initialFilters.q,
      origen: initialFilters.origen,
      distrito: initialFilters.distrito,
      tipo: initialFilters.tipo,
      segmento: initialFilters.segmento,
      orden: initialFilters.orden,
      ultimo_servicio: initialFilters.ultimo_servicio,
      total_comprado: initialFilters.total_comprado,
      seguimiento: initialFilters.seguimiento,
      faltantes: initialFilters.faltantes,
    });
    router.replace(qs ? `/dashboard/clientes?${qs}` : "/dashboard/clientes", {
      scroll: false,
    });
  }, [
    openNewOnMount,
    router,
    initialFilters.q,
    initialFilters.origen,
    initialFilters.distrito,
    initialFilters.tipo,
    initialFilters.segmento,
    initialFilters.orden,
    initialFilters.ultimo_servicio,
    initialFilters.total_comprado,
    initialFilters.seguimiento,
    initialFilters.faltantes,
  ]);

  const activeFiltersObject = useMemo(
    () => ({
      q: searchInput.trim(),
      origen: origenFilter,
      distrito: distritoFilter,
      tipo: tipoFilter || undefined,
      segmento: selectedSegment === "all" ? undefined : selectedSegment,
      orden: sortBy,
      ultimo_servicio: lastServiceFilter || undefined,
      total_comprado: totalSpentFilter || undefined,
      seguimiento: followUpFilter || undefined,
      faltantes: missingDataFilter || undefined,
    }),
    [
      searchInput,
      origenFilter,
      distritoFilter,
      tipoFilter,
      selectedSegment,
      sortBy,
      lastServiceFilter,
      totalSpentFilter,
      followUpFilter,
      missingDataFilter,
    ],
  );

  const currentQueryString = useMemo(
    () => buildClientDirectoryQueryString(activeFiltersObject),
    [activeFiltersObject],
  );

  const currentDirectoryHref = currentQueryString
    ? `/dashboard/clientes?${currentQueryString}`
    : "/dashboard/clientes";

  const appliedServerQueryString = buildClientDirectoryQueryString({
    q: initialFilters.q,
    origen: initialFilters.origen,
    distrito: initialFilters.distrito,
    tipo: initialFilters.tipo,
    segmento: initialFilters.segmento,
    orden: initialFilters.orden,
    ultimo_servicio: initialFilters.ultimo_servicio,
    total_comprado: initialFilters.total_comprado,
    seguimiento: initialFilters.seguimiento,
    faltantes: initialFilters.faltantes,
  });

  // Sincronización con URL (debounced para el buscador)
  const isFirstRenderRef = useRef(true);
  const lastPushedQsRef = useRef<string>(appliedServerQueryString);

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    if (currentQueryString === lastPushedQsRef.current) return;

    const timer = window.setTimeout(() => {
      lastPushedQsRef.current = currentQueryString;
      router.replace(
        currentQueryString
          ? `/dashboard/clientes?${currentQueryString}`
          : "/dashboard/clientes",
        { scroll: false },
      );
    }, 220);

    return () => window.clearTimeout(timer);
  }, [currentQueryString, router]);

  const totalCompanyClients =
    bundle.totalCompanyClients ?? bundle.segmentCounts.total;

  // Opciones disponibles para filtros
  const configuredOrigins = config?.origenes_cliente;
  const originOptions = useMemo(() => {
    if (configuredOrigins && configuredOrigins.length > 0) {
      return configuredOrigins
        .filter((o) => o.activo)
        .slice()
        .sort((a, b) => a.orden - b.orden)
        .map((o) => ({ value: o.codigo, label: o.nombre }));
    }
    const map = new Map<string, string>();
    for (const c of clients) {
      if (c.origen && c.origenLabel) {
        map.set(c.origen, c.origenLabel);
      } else if (c.origenLabel) {
        map.set(c.origenLabel, c.origenLabel);
      }
    }
    return Array.from(map.entries()).map(([value, label]) => ({
      value,
      label,
    }));
  }, [configuredOrigins, clients]);

  const districtOptions = useMemo(() => {
    if (bundle.availableDistricts && bundle.availableDistricts.length > 0) {
      return bundle.availableDistricts;
    }
    const set = new Set<string>();
    for (const c of clients) {
      if (c.distritoPrincipal && c.distritoPrincipal.trim()) {
        set.add(c.distritoPrincipal.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "es"));
  }, [bundle.availableDistricts, clients]);

  // Refinamiento y ordenamiento instantáneo
  const visibleClients = useMemo(() => {
    const filtered = clients.filter((c) =>
      matchesClientLocally(c, activeFiltersObject),
    );
    return sortClientsLocally(filtered, sortBy);
  }, [clients, activeFiltersObject, sortBy]);

  const panelActiveFiltersCount = [
    origenFilter,
    distritoFilter,
    tipoFilter,
    lastServiceFilter,
    totalSpentFilter,
    followUpFilter,
    missingDataFilter,
  ].filter(Boolean).length;

  const hasActiveFilters = Boolean(
    activeFiltersObject.q ||
    panelActiveFiltersCount > 0 ||
    activeFiltersObject.segmento,
  );

  const displayedTotal =
    currentQueryString === appliedServerQueryString
      ? totalCount
      : visibleClients.length;

  const clearAllFilters = () => {
    setSearchInput("");
    setOrigenFilter("");
    setDistritoFilter("");
    setTipoFilter("");
    setSelectedSegment("all");
    setLastServiceFilter("");
    setTotalSpentFilter("");
    setFollowUpFilter("");
    setMissingDataFilter("");
  };

  const persistSavedViews = (nextViews: SavedClientView[]) => {
    setSavedViews(nextViews);
    try {
      const storageKey = `vittkly:clients:views:${empresaId ?? "default"}`;
      window.localStorage.setItem(storageKey, JSON.stringify(nextViews));
    } catch {
      // ignore storage errors
    }
  };

  const handleSaveCurrentView = () => {
    const name = viewNameInput.trim();
    if (!name) return;
    const nextView: SavedClientView = {
      id: `view-${Date.now()}`,
      name,
      q: searchInput.trim(),
      origen: origenFilter,
      distrito: distritoFilter,
      tipo: tipoFilter,
      segmento: selectedSegment,
      orden: sortBy,
      ultimo_servicio: lastServiceFilter,
      total_comprado: totalSpentFilter,
      seguimiento: followUpFilter,
      faltantes: missingDataFilter,
    };
    persistSavedViews([nextView, ...savedViews]);
    setViewNameInput("");
  };

  const handleApplySavedView = (view: SavedClientView) => {
    setSearchInput(view.q);
    setOrigenFilter(view.origen);
    setDistritoFilter(view.distrito);
    setTipoFilter(view.tipo);
    setSelectedSegment(view.segmento);
    setSortBy(view.orden);
    setLastServiceFilter(view.ultimo_servicio);
    setTotalSpentFilter(view.total_comprado);
    setFollowUpFilter(view.seguimiento ?? "");
    setMissingDataFilter(view.faltantes);
    setShowViewsPanel(false);
  };

  const handleDeleteSavedView = (viewId: string) => {
    persistSavedViews(savedViews.filter((v) => v.id !== viewId));
  };

  const buildProfileHref = (clientId: string): string => {
    if (!currentQueryString) return `/dashboard/clientes/${clientId}`;
    return `/dashboard/clientes/${clientId}?from=${encodeURIComponent(currentDirectoryHref)}`;
  };

  const handleLoadMore = async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    setLoadMoreError(null);

    try {
      const result = await loadClientsDirectoryPageAction({
        ...activeFiltersObject,
        limit: CLIENTS_PAGE_SIZE,
        offset: nextOffset,
      });

      if (!result.ok) {
        setLoadMoreError(result.error);
        return;
      }

      setClients((prev) => {
        const existingIds = new Set(prev.map((c) => c.id));
        const appended = result.data.clients.filter(
          (c) => !existingIds.has(c.id),
        );
        return [...prev, ...appended];
      });
      setTotalCount(result.data.totalCount ?? totalCount);
      setHasMore(Boolean(result.data.hasMore));
      setNextOffset(result.data.nextOffset ?? nextOffset + CLIENTS_PAGE_SIZE);
    } finally {
      setIsLoadingMore(false);
    }
  };

  // Estado vacío estilo VIT-49 cuando la empresa no tiene ningún cliente registrado
  if (totalCompanyClients === 0 && !hasActiveFilters) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 pb-12 sm:p-6">
        <section
          aria-labelledby={headingId}
          data-testid="clients-empty-state"
          className="border-line bg-surface-raised flex w-full flex-col gap-5 rounded-lg border p-6 shadow-xs sm:p-8"
        >
          <div className="border-line flex flex-col gap-3.5 border-b pb-5 sm:flex-row sm:items-start sm:gap-4">
            <div className="bg-primary-soft text-primary-ink border-primary/20 flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
                Ventas · Clientes
              </span>
              <h2
                id={headingId}
                className="text-ink text-lg font-extrabold tracking-tight sm:text-xl"
              >
                Todavía no tienes clientes registrados
              </h2>
              <p className="text-ink-muted text-xs leading-relaxed sm:text-sm">
                Registra a tu primer cliente manualmente o importa tu base para
                empezar a cotizar, programar trabajos y seguir su segmento
                automático.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            {canCreate && (
              <Button
                type="button"
                variant="primary"
                className="min-h-11 w-full sm:w-auto"
                onClick={() => setIsFormOpen(true)}
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Nuevo cliente</span>
              </Button>
            )}
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="border-line bg-surface hover:bg-surface-sunken text-ink focus-visible:outline-focus inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md border px-4 py-2 text-xs font-bold transition-colors focus-visible:outline-2 sm:w-auto"
            >
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Importar</span>
            </button>
          </div>
        </section>

        {canCreate && empresaId && config && (
          <ClientFormModal
            isOpen={isFormOpen}
            onClose={() => setIsFormOpen(false)}
            empresaId={empresaId}
            config={config}
            onSaved={() => {
              setIsFormOpen(false);
              router.refresh();
            }}
          />
        )}

        <ClientImportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          onImported={() => {
            setIsImportModalOpen(false);
            router.refresh();
          }}
        />
      </div>
    );
  }

  const activeOriginLabel =
    origenFilter === CLIENT_FILTER_NO_ORIGIN
      ? "Sin origen"
      : (originOptions.find((o) => o.value === origenFilter)?.label ??
        origenFilter);

  const activeDistrictLabel =
    distritoFilter === CLIENT_FILTER_NO_DISTRICT
      ? "Sin distrito"
      : distritoFilter;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 pb-12 sm:p-6">
      <section className="border-line bg-surface-raised flex flex-col gap-4 rounded-lg border p-4 sm:p-5">
        {/* Cabecera y acciones principales */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h2 id={headingId} className="text-ink text-base font-bold">
              Directorio de clientes
            </h2>
            <p className="text-ink-muted mt-0.5 text-xs">
              Registra a tus clientes una vez y úsalos al armar cada cotización.
              Cada cliente se clasifica en un segmento según sus compras.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canCreate && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="min-h-11"
                onClick={() => setIsFormOpen(true)}
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Nuevo cliente</span>
              </Button>
            )}
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="border-line bg-surface hover:bg-surface-sunken text-ink focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-2"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Importar</span>
            </button>
            {canAccessConfig && (
              <Link
                href="/dashboard/configuraciones/crm-clientes"
                className="border-line bg-surface hover:bg-surface-sunken text-ink inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Configurar</span>
              </Link>
            )}
          </div>
        </div>

        {/* Barra estilo Central: Buscador + Filtros + Ordenar + Vistas + Contador */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {/* Buscador único */}
            <div className="relative min-w-0 flex-1 basis-full sm:basis-64">
              <Search
                className="text-ink-muted pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar: nombre, empresa, celular, documento, correo..."
                aria-label="Buscar clientes"
                className="border-line bg-surface text-ink focus:border-primary min-h-11 w-full rounded-md border py-2 pr-9 pl-9 text-base font-medium transition-colors outline-none sm:text-sm"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  aria-label="Limpiar búsqueda"
                  className="text-ink-muted hover:text-ink absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Botón Filtros */}
            <button
              type="button"
              onClick={() => {
                setShowFiltersPanel((prev) => !prev);
                setShowViewsPanel(false);
              }}
              aria-expanded={showFiltersPanel}
              className={`focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 ${
                showFiltersPanel || panelActiveFiltersCount > 0
                  ? "border-primary bg-primary-soft text-primary-ink font-bold"
                  : "border-line bg-surface hover:bg-surface-sunken text-ink"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Filtros</span>
              {panelActiveFiltersCount > 0 && (
                <span className="bg-primary text-on-primary rounded-sm px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                  {panelActiveFiltersCount}
                </span>
              )}
            </button>

            {/* Dropdown Ordenar */}
            <select
              aria-label="Ordenar clientes"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ClientDirectorySort)}
              className="border-line bg-surface text-ink focus:border-primary min-h-11 rounded-md border px-3 text-base font-medium outline-none sm:text-sm"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {/* Botón Vistas */}
            <button
              type="button"
              onClick={() => {
                setShowViewsPanel((prev) => !prev);
                setShowFiltersPanel(false);
              }}
              aria-expanded={showViewsPanel}
              className={`focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 ${
                showViewsPanel
                  ? "border-primary bg-primary-soft text-primary-ink font-bold"
                  : "border-line bg-surface hover:bg-surface-sunken text-ink"
              }`}
            >
              <Star className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Vistas</span>
              {savedViews.length > 0 && (
                <span className="text-ink-muted text-[11px] tabular-nums">
                  ({savedViews.length})
                </span>
              )}
            </button>
          </div>

          <p
            data-testid="clients-results-count"
            aria-live="polite"
            className="text-ink-muted shrink-0 text-xs font-semibold tabular-nums"
          >
            Mostrando {visibleClients.length} de {displayedTotal}{" "}
            {displayedTotal === 1 ? "cliente" : "clientes"}
          </p>
        </div>

        {/* Panel colapsable de Filtros (estilo Central + VIT-107) */}
        {showFiltersPanel && (
          <div
            data-testid="clients-filters-panel"
            className="border-line bg-surface flex flex-col gap-3 rounded-lg border p-4"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="filter-origen"
                  className="text-ink-muted mb-1 block text-[11px] font-bold tracking-wider uppercase"
                >
                  Origen
                </label>
                <select
                  id="filter-origen"
                  aria-label="Filtrar por origen"
                  value={origenFilter}
                  onChange={(e) => setOrigenFilter(e.target.value)}
                  className={getFilterSelectClassName(Boolean(origenFilter))}
                >
                  <option value="">Todos</option>
                  {originOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value={CLIENT_FILTER_NO_ORIGIN}>Sin origen</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-distrito"
                  className="text-ink-muted mb-1 block text-[11px] font-bold tracking-wider uppercase"
                >
                  Distrito
                </label>
                <select
                  id="filter-distrito"
                  aria-label="Filtrar por distrito"
                  value={distritoFilter}
                  onChange={(e) => setDistritoFilter(e.target.value)}
                  className={getFilterSelectClassName(Boolean(distritoFilter))}
                >
                  <option value="">Todos</option>
                  {districtOptions.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                  <option value={CLIENT_FILTER_NO_DISTRICT}>
                    Sin distrito
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-tipo"
                  className="text-ink-muted mb-1 block text-[11px] font-bold tracking-wider uppercase"
                >
                  Tipo
                </label>
                <select
                  id="filter-tipo"
                  aria-label="Filtrar por tipo de cliente"
                  value={tipoFilter}
                  onChange={(e) =>
                    setTipoFilter(
                      e.target.value as ClientDirectoryTypeFilter | "",
                    )
                  }
                  className={getFilterSelectClassName(Boolean(tipoFilter))}
                >
                  <option value="">Todos</option>
                  <option value="persona">Persona</option>
                  <option value="empresa">Empresa</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-ultimo-servicio"
                  className="text-ink-muted mb-1 block text-[11px] font-bold tracking-wider uppercase"
                >
                  Último servicio
                </label>
                <select
                  id="filter-ultimo-servicio"
                  aria-label="Filtrar por último servicio"
                  value={lastServiceFilter}
                  onChange={(e) =>
                    setLastServiceFilter(
                      e.target.value as ClientLastServiceFilter | "",
                    )
                  }
                  className={getFilterSelectClassName(
                    Boolean(lastServiceFilter),
                  )}
                >
                  <option value="">Cualquiera</option>
                  {Object.entries(LAST_SERVICE_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-total-comprado"
                  className="text-ink-muted mb-1 block text-[11px] font-bold tracking-wider uppercase"
                >
                  Total comprado
                </label>
                <select
                  id="filter-total-comprado"
                  aria-label="Filtrar por total comprado"
                  value={totalSpentFilter}
                  onChange={(e) =>
                    setTotalSpentFilter(
                      e.target.value as ClientTotalSpentFilter | "",
                    )
                  }
                  className={getFilterSelectClassName(
                    Boolean(totalSpentFilter),
                  )}
                >
                  <option value="">Cualquiera</option>
                  {Object.entries(TOTAL_SPENT_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-seguimiento"
                  className="text-ink-muted mb-1 block text-[11px] font-bold tracking-wider uppercase"
                >
                  Seguimiento
                </label>
                <select
                  id="filter-seguimiento"
                  aria-label="Filtrar por seguimiento"
                  value={followUpFilter}
                  onChange={(e) =>
                    setFollowUpFilter(
                      e.target.value as ClientFollowUpFilter | "",
                    )
                  }
                  className={getFilterSelectClassName(Boolean(followUpFilter))}
                >
                  <option value="">Todos</option>
                  {Object.entries(FOLLOW_UP_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="filter-faltantes"
                  className="text-ink-muted mb-1 block text-[11px] font-bold tracking-wider uppercase"
                >
                  Datos que faltan
                </label>
                <select
                  id="filter-faltantes"
                  aria-label="Filtrar por datos que faltan"
                  value={missingDataFilter}
                  onChange={(e) =>
                    setMissingDataFilter(
                      e.target.value as ClientMissingDataFilter | "",
                    )
                  }
                  className={getFilterSelectClassName(
                    Boolean(missingDataFilter),
                  )}
                >
                  <option value="">Ninguno</option>
                  {Object.entries(MISSING_DATA_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              {panelActiveFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-ink-muted hover:text-ink min-h-11 cursor-pointer px-3 text-xs font-semibold sm:min-h-9"
                >
                  Limpiar
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowFiltersPanel(false)}
                className="border-line bg-surface-raised hover:bg-surface-sunken text-ink min-h-11 cursor-pointer rounded-md border px-4 text-xs font-bold sm:min-h-9"
              >
                Listo
              </button>
            </div>
          </div>
        )}

        {/* Panel colapsable de Vistas guardadas (estilo Central) */}
        {showViewsPanel && (
          <div
            data-testid="clients-views-panel"
            className="border-line bg-surface flex flex-col gap-3 rounded-lg border p-4"
          >
            <p className="text-ink-muted text-xs">
              Guarda la combinación actual de búsqueda, filtros y orden para
              volver a ella con un clic.
            </p>

            {savedViews.length === 0 ? (
              <p className="text-ink-muted text-xs">
                Aún no hay vistas guardadas en esta lista.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {savedViews.map((view) => (
                  <div
                    key={view.id}
                    className="border-line bg-surface-raised inline-flex items-center gap-1 rounded-md border pl-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleApplySavedView(view)}
                      className="text-ink hover:text-primary-ink min-h-9 cursor-pointer text-xs font-semibold"
                    >
                      {view.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedView(view.id)}
                      aria-label={`Eliminar vista ${view.name}`}
                      className="text-ink-muted hover:text-danger-ink inline-flex h-9 w-8 cursor-pointer items-center justify-center rounded-r-md"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                value={viewNameInput}
                onChange={(e) => setViewNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSaveCurrentView();
                  }
                }}
                placeholder="Nombre de la vista (ej. Miraflores sin teléfono)"
                aria-label="Nombre de la vista"
                className="border-line bg-surface-raised text-ink focus:border-primary min-h-10 w-full rounded-md border px-3 text-base outline-none sm:w-80 sm:text-sm"
              />
              <button
                type="button"
                onClick={handleSaveCurrentView}
                disabled={!viewNameInput.trim()}
                className="border-line bg-surface-raised hover:bg-surface-sunken text-ink min-h-10 cursor-pointer rounded-md border px-4 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
              >
                Guardar vista actual
              </button>
            </div>
          </div>
        )}

        {/* Chips de filtros activos (se quitan con un toque) */}
        {hasActiveFilters && (
          <div
            data-testid="active-filter-chips"
            className="flex flex-wrap items-center gap-2"
          >
            {activeFiltersObject.q && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="border-primary/40 bg-primary-soft text-primary-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold"
              >
                <span>Búsqueda: «{activeFiltersObject.q}»</span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {origenFilter && (
              <button
                type="button"
                onClick={() => setOrigenFilter("")}
                className="border-primary/40 bg-primary-soft text-primary-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold"
              >
                <span>Origen: {activeOriginLabel}</span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {distritoFilter && (
              <button
                type="button"
                onClick={() => setDistritoFilter("")}
                className="border-primary/40 bg-primary-soft text-primary-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold"
              >
                <span>Distrito: {activeDistrictLabel}</span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {tipoFilter && (
              <button
                type="button"
                onClick={() => setTipoFilter("")}
                className="border-primary/40 bg-primary-soft text-primary-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold"
              >
                <span>
                  Tipo: {tipoFilter === "empresa" ? "Empresa" : "Persona"}
                </span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {lastServiceFilter && (
              <button
                type="button"
                onClick={() => setLastServiceFilter("")}
                className="border-primary/40 bg-primary-soft text-primary-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold"
              >
                <span>
                  Último servicio: {LAST_SERVICE_LABELS[lastServiceFilter]}
                </span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {totalSpentFilter && (
              <button
                type="button"
                onClick={() => setTotalSpentFilter("")}
                className="border-primary/40 bg-primary-soft text-primary-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold"
              >
                <span>
                  Total comprado: {TOTAL_SPENT_LABELS[totalSpentFilter]}
                </span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {followUpFilter && (
              <button
                type="button"
                onClick={() => setFollowUpFilter("")}
                className="border-primary/40 bg-primary-soft text-primary-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold"
              >
                <span>Seguimiento: {FOLLOW_UP_LABELS[followUpFilter]}</span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {missingDataFilter && (
              <button
                type="button"
                onClick={() => setMissingDataFilter("")}
                className="border-primary/40 bg-primary-soft text-primary-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold"
              >
                <span>Falta: {MISSING_DATA_LABELS[missingDataFilter]}</span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {selectedSegment !== "all" && (
              <button
                type="button"
                onClick={() => setSelectedSegment("all")}
                className="border-primary/40 bg-primary-soft text-primary-ink inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold"
              >
                <span>
                  Segmento: {bundle.thresholds[selectedSegment].nombre}
                </span>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={clearAllFilters}
              className="text-ink-muted hover:text-ink min-h-9 cursor-pointer px-2 text-xs font-semibold underline-offset-2 hover:underline"
            >
              Limpiar filtros
            </button>
          </div>
        )}

        {/* Chips por segmento con su cantidad (VIT-108) */}
        <ClientSegmentChips
          counts={bundle.segmentCounts}
          thresholds={bundle.thresholds}
          selected={selectedSegment}
          onSelect={setSelectedSegment}
        />

        {/* Resultados: Tabla en computadora (>= 900px), Tarjetas en celular (< 900px) */}
        {visibleClients.length === 0 ? (
          <div className="border-line bg-surface flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center">
            <Users className="text-ink-muted h-7 w-7" aria-hidden="true" />
            <p className="text-ink text-sm font-bold">
              No encontramos clientes con estos filtros
            </p>
            <p className="text-ink-muted max-w-sm text-xs leading-relaxed">
              Prueba ajustando el texto de búsqueda o quitando alguno de los
              filtros activos.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="border-line bg-surface-raised hover:bg-surface-sunken text-ink mt-1 min-h-10 cursor-pointer rounded-md border px-4 text-xs font-bold"
              >
                Ver todos los clientes
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Escritorio >= 900px: Tabla semántica */}
            <div className="border-line hidden overflow-hidden rounded-lg border min-[900px]:block">
              <table
                aria-labelledby={headingId}
                className="w-full border-collapse text-left text-sm"
              >
                <thead>
                  <tr className="bg-surface-sunken text-ink-muted text-xs font-bold tracking-wider uppercase">
                    <th scope="col" className="px-4 py-3">
                      Cliente
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Contacto principal
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Ubicación principal
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Fecha de registro
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {visibleClients.map((client) => (
                    <tr
                      key={client.id}
                      className="hover:bg-surface/40 transition-colors"
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={buildProfileHref(client.id)}
                            className="text-ink hover:text-primary-ink font-bold break-words hover:underline"
                          >
                            {client.displayName}
                          </Link>
                          <ClientSegmentBadge segment={client.segment} />
                        </div>
                        <p className="text-ink-muted mt-0.5 text-xs">
                          {client.documentoNumero
                            ? `${client.documentoTipo || "Documento"}: ${client.documentoNumero}`
                            : "Sin número de documento"}
                          {client.origenLabel ? ` · ${client.origenLabel}` : ""}
                        </p>
                      </td>

                      <td className="px-4 py-3 align-top text-xs">
                        {client.telefonoPrincipal ? (
                          <a
                            href={`tel:${client.telefonoPrincipal}`}
                            className="text-ink hover:text-primary-ink block font-mono font-medium tabular-nums hover:underline"
                          >
                            {client.telefonoPrincipal}
                          </a>
                        ) : (
                          <span className="text-ink-muted block">
                            Sin teléfono
                          </span>
                        )}
                        {client.correoPrincipal && (
                          <a
                            href={`mailto:${client.correoPrincipal}`}
                            className="text-ink-muted hover:text-primary-ink mt-0.5 block break-all hover:underline"
                          >
                            {client.correoPrincipal}
                          </a>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-xs">
                        <p className="text-ink font-medium">
                          {client.distritoPrincipal || "—"}
                        </p>
                        {client.direccionPrincipal && (
                          <p className="text-ink-muted mt-0.5 line-clamp-2">
                            {client.direccionPrincipal}
                          </p>
                        )}
                      </td>

                      <td className="text-ink-muted px-4 py-3 align-top text-xs whitespace-nowrap tabular-nums">
                        {formatRegistrationDate(client.creadoEn)}
                      </td>

                      <td className="px-4 py-3 text-right align-top">
                        <Link
                          href={buildProfileHref(client.id)}
                          className="border-line bg-surface hover:bg-primary-soft hover:text-primary-ink text-primary-ink inline-flex min-h-10 items-center justify-center gap-1 rounded-md border px-3 text-xs font-semibold transition-colors"
                        >
                          <span>Ver ficha</span>
                          <ChevronRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Celular < 900px (360px): Tarjetas verticales sin scroll lateral */}
            <ul className="flex flex-col gap-3 min-[900px]:hidden">
              {visibleClients.map((client) => (
                <li
                  key={client.id}
                  className="border-line bg-surface flex flex-col gap-2.5 rounded-lg border p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={buildProfileHref(client.id)}
                        className="text-ink hover:text-primary-ink text-sm font-bold break-words hover:underline"
                      >
                        {client.displayName}
                      </Link>
                      <ClientSegmentBadge segment={client.segment} />
                    </div>
                    <p className="text-ink-muted mt-0.5 text-xs">
                      {client.documentoNumero
                        ? `${client.documentoTipo || "Documento"}: ${client.documentoNumero}`
                        : "Sin número de documento"}
                      {client.origenLabel ? ` · ${client.origenLabel}` : ""}
                    </p>
                  </div>

                  <div className="text-ink-muted flex flex-col gap-1 text-xs">
                    {client.telefonoPrincipal && (
                      <a
                        href={`tel:${client.telefonoPrincipal}`}
                        className="text-ink hover:text-primary-ink inline-flex items-center gap-1.5 font-mono font-medium"
                      >
                        <Phone
                          className="text-ink-muted h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{client.telefonoPrincipal}</span>
                      </a>
                    )}
                    {client.correoPrincipal && (
                      <a
                        href={`mailto:${client.correoPrincipal}`}
                        className="text-ink-muted hover:text-primary-ink inline-flex items-center gap-1.5 break-all"
                      >
                        <Mail
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{client.correoPrincipal}</span>
                      </a>
                    )}
                    {(client.distritoPrincipal ||
                      client.direccionPrincipal) && (
                      <p className="inline-flex items-start gap-1.5">
                        <MapPin
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="break-words">
                          {[client.distritoPrincipal, client.direccionPrincipal]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </p>
                    )}
                    <p className="text-[11px] tabular-nums">
                      Registrado: {formatRegistrationDate(client.creadoEn)}
                    </p>
                  </div>

                  <Link
                    href={buildProfileHref(client.id)}
                    className="border-line bg-surface-raised hover:bg-primary-soft hover:text-primary-ink text-primary-ink inline-flex min-h-11 w-full items-center justify-center gap-1 rounded-md border px-3 text-xs font-semibold transition-colors"
                  >
                    <span>Ver ficha</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        {/* Paginación: «Ver más» de 50 en 50 */}
        {loadMoreError && (
          <p
            role="alert"
            className="text-danger-ink text-center text-xs font-semibold"
          >
            {loadMoreError}
          </p>
        )}

        {hasMore && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={isLoadingMore}
              className="border-line bg-surface hover:bg-surface-sunken text-ink focus-visible:outline-focus inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md border px-5 text-xs font-bold transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {isLoadingMore && (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>
                {isLoadingMore
                  ? "Cargando más clientes..."
                  : `Ver más (${Math.min(CLIENTS_PAGE_SIZE, Math.max(0, totalCount - clients.length))})`}
              </span>
            </button>
          </div>
        )}
      </section>

      {canCreate && empresaId && config && (
        <ClientFormModal
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          empresaId={empresaId}
          config={config}
          onSaved={() => {
            setIsFormOpen(false);
            router.refresh();
          }}
        />
      )}

      <ClientImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImported={() => {
          setIsImportModalOpen(false);
          router.refresh();
        }}
      />
    </div>
  );
}
