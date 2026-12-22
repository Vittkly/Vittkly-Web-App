"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Lock, Plus, Search, Settings } from "lucide-react";
import {
  CANONICAL_MODULES,
  type CanonicalModuleCode,
  type ModuleIconKey,
} from "@vittkly/shared";
import { SETTINGS_SUBMODULES } from "@/features/settings/types/settings.types";
import type { PlanLockedModule } from "../services/modules.service";
import { DashboardModuleIcon } from "./module-icons";

export type SearchFilterKey =
  "todo" | "clientes" | "cotizaciones" | "trabajos" | "modulos";

interface SearchResultItem {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  kind: "recent" | "quick" | "module" | "setting";
  iconKey?: ModuleIconKey;
  isLocked?: boolean;
  lockedTooltip?: string;
  categories: SearchFilterKey[];
  keywords: string;
}

interface StoredRecentItem {
  id: string;
  label: string;
  subtitle: string;
  href: string;
}

export interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string;
  empresaId?: string;
  allowedModules: CanonicalModuleCode[];
  planLockedModules?: PlanLockedModule[];
  canAccessConfig: boolean;
}

const FILTER_PILLS: Array<{ key: SearchFilterKey; label: string }> = [
  { key: "todo", label: "Todo" },
  { key: "clientes", label: "Clientes" },
  { key: "cotizaciones", label: "Cotizaciones" },
  { key: "trabajos", label: "Trabajos" },
  { key: "modulos", label: "Módulos y ajustes" },
];

const QUICK_ACTIONS: Array<{
  id: string;
  label: string;
  subtitle: string;
  href: string;
  requiredModule: CanonicalModuleCode;
  iconType: "plus" | ModuleIconKey;
  categories: SearchFilterKey[];
  keywords: string;
}> = [
  {
    id: "quick-cotizacion",
    label: "Crear cotización",
    subtitle: "Acción rápida",
    href: "/dashboard/cotizaciones",
    requiredModule: "cotizaciones",
    iconType: "plus",
    categories: ["todo", "cotizaciones"],
    keywords: "cotizacion propuesta presupuesto venta",
  },
  {
    id: "quick-cliente",
    label: "Crear cliente",
    subtitle: "Acción rápida",
    href: "/dashboard/clientes",
    requiredModule: "clientes",
    iconType: "plus",
    categories: ["todo", "clientes"],
    keywords: "cliente dni ruc contacto telefono",
  },
  {
    id: "quick-inventario",
    label: "Crear movimiento de inventario",
    subtitle: "Acción rápida",
    href: "/dashboard/inventario",
    requiredModule: "inventario",
    iconType: "plus",
    categories: ["todo", "trabajos"],
    keywords: "inventario stock insumo producto almacen",
  },
  {
    id: "quick-biblioteca",
    label: "Crear artículo de la biblioteca",
    subtitle: "Acción rápida",
    href: "/dashboard/academia",
    requiredModule: "biblioteca_academia",
    iconType: "plus",
    categories: ["todo", "modulos"],
    keywords: "biblioteca academia manual articulo guia",
  },
  {
    id: "quick-agenda-hoy",
    label: "Ver la agenda de hoy",
    subtitle: "Calendario",
    href: "/dashboard/calendario",
    requiredModule: "calendario",
    iconType: "Calendar",
    categories: ["todo", "trabajos"],
    keywords: "agenda calendario visitas hoy programacion",
  },
  {
    id: "quick-servicios-programar",
    label: "Servicios por programar",
    subtitle: "Trabajos",
    href: "/dashboard/trabajos",
    requiredModule: "trabajos",
    iconType: "Briefcase" as ModuleIconKey,
    categories: ["todo", "trabajos"],
    keywords: "trabajos ordenes servicio programar pendiente",
  },
  {
    id: "quick-trabajos-realizados",
    label: "Trabajos realizados",
    subtitle: "Trabajos",
    href: "/dashboard/trabajos",
    requiredModule: "trabajos",
    iconType: "ClipboardCheck",
    categories: ["todo", "trabajos"],
    keywords: "trabajos realizados completados historial",
  },
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function getRecentsStorageKey(userId?: string, empresaId?: string): string {
  return `vittkly_search_recents_${userId || "anon"}_${empresaId || "default"}`;
}

function readStoredRecents(key: string): StoredRecentItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is StoredRecentItem =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as StoredRecentItem).id === "string" &&
          typeof (item as StoredRecentItem).label === "string" &&
          typeof (item as StoredRecentItem).href === "string",
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}

export function GlobalSearchModal(props: GlobalSearchModalProps) {
  if (!props.isOpen) return null;
  return <GlobalSearchModalInner {...props} />;
}

function GlobalSearchModalInner({
  isOpen,
  onClose,
  userId,
  empresaId,
  allowedModules,
  planLockedModules = [],
  canAccessConfig,
}: GlobalSearchModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<SearchFilterKey>("todo");
  const [activeIndex, setActiveIndex] = useState(0);

  const storageKey = getRecentsStorageKey(userId, empresaId);
  const [recents, setRecents] = useState<StoredRecentItem[]>(() =>
    readStoredRecents(storageKey),
  );

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const allowedSet = useMemo(
    () => new Set<CanonicalModuleCode>(allowedModules),
    [allowedModules],
  );

  const lockedMap = useMemo(() => {
    const map = new Map<CanonicalModuleCode, PlanLockedModule>();
    for (const item of planLockedModules) {
      if (!allowedSet.has(item.codigo)) {
        map.set(item.codigo, item);
      }
    }
    return map;
  }, [planLockedModules, allowedSet]);

  const quickItems: SearchResultItem[] = useMemo(() => {
    return QUICK_ACTIONS.filter((a) => allowedSet.has(a.requiredModule)).map(
      (a) => ({
        id: a.id,
        label: a.label,
        subtitle: a.subtitle,
        href: a.href,
        kind: "quick",
        iconKey: a.iconType === "plus" ? undefined : a.iconType,
        categories: a.categories,
        keywords: `${a.label} ${a.subtitle} ${a.keywords}`,
      }),
    );
  }, [allowedSet]);

  const searchableItems: SearchResultItem[] = useMemo(() => {
    const moduleItems: SearchResultItem[] = [];
    for (const mod of CANONICAL_MODULES) {
      const isAllowed = allowedSet.has(mod.code);
      const locked = lockedMap.get(mod.code);
      if (!isAllowed && !locked) continue;

      const cats: SearchFilterKey[] = ["todo", "modulos"];
      if (mod.code === "clientes") cats.push("clientes");
      if (mod.code === "cotizaciones") cats.push("cotizaciones");
      if (mod.code === "trabajos" || mod.code === "calendario") {
        cats.push("trabajos");
      }

      moduleItems.push({
        id: `mod-${mod.code}`,
        label: mod.label,
        subtitle: locked
          ? `${mod.processLabel} · ${locked.requiredPlan}`
          : mod.processLabel,
        href: locked?.href ?? mod.href,
        kind: "module",
        iconKey: mod.iconKey,
        isLocked: Boolean(locked),
        lockedTooltip: locked?.tooltip,
        categories: cats,
        keywords: `${mod.label} ${mod.description} ${mod.processLabel} ${mod.slug}`,
      });
    }

    const settingItems: SearchResultItem[] = canAccessConfig
      ? SETTINGS_SUBMODULES.map((sub) => ({
          id: `cfg-${sub.slug}`,
          label: sub.name,
          subtitle: `Configuraciones · ${sub.categoryLabel}`,
          href: `/dashboard/configuraciones/${sub.slug}`,
          kind: "setting",
          categories: ["todo", "modulos"],
          keywords: `${sub.name} ${sub.description} ${sub.categoryLabel} ${sub.code} configuracion ajustes`,
        }))
      : [];

    return [...quickItems, ...moduleItems, ...settingItems];
  }, [allowedSet, lockedMap, quickItems, canAccessConfig]);

  const trimmedQuery = query.trim();

  const recentItems: SearchResultItem[] = useMemo(() => {
    return recents.map((r) => ({
      id: `recent-${r.id}`,
      label: r.label,
      subtitle: r.subtitle,
      href: r.href,
      kind: "recent",
      categories: ["todo"],
      keywords: r.label,
    }));
  }, [recents]);

  const filteredQuickItems = useMemo(() => {
    if (activeFilter === "todo") return quickItems;
    return quickItems.filter((item) => item.categories.includes(activeFilter));
  }, [quickItems, activeFilter]);

  const searchResults = useMemo(() => {
    if (!trimmedQuery && activeFilter === "todo") return [];
    const normQuery = normalizeText(trimmedQuery);
    return searchableItems.filter((item) => {
      if (activeFilter !== "todo" && !item.categories.includes(activeFilter)) {
        return false;
      }
      if (!normQuery) return true;
      return normalizeText(item.keywords).includes(normQuery);
    });
  }, [trimmedQuery, activeFilter, searchableItems]);

  const isDefaultEmptyView = !trimmedQuery && activeFilter === "todo";

  const flatItems: SearchResultItem[] = useMemo(() => {
    if (isDefaultEmptyView) {
      return [...recentItems, ...filteredQuickItems];
    }
    return searchResults;
  }, [isDefaultEmptyView, recentItems, filteredQuickItems, searchResults]);

  const safeActiveIndex =
    flatItems.length === 0 ? -1 : Math.min(activeIndex, flatItems.length - 1);

  const saveRecent = (item: SearchResultItem) => {
    const entry: StoredRecentItem = {
      id: item.id.replace(/^recent-/, ""),
      label: item.label,
      subtitle: item.subtitle,
      href: item.href,
    };
    const next = [
      entry,
      ...recents.filter(
        (r) => r.href !== entry.href || r.label !== entry.label,
      ),
    ].slice(0, 5);
    setRecents(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignorar errores en modo privado restringido
    }
  };

  const handleSelectItem = (item: SearchResultItem) => {
    saveRecent(item);
    onClose();
  };

  useEffect(() => {
    if (safeActiveIndex >= 0) {
      itemRefs.current[safeActiveIndex]?.scrollIntoView?.({
        block: "nearest",
      });
    }
  }, [safeActiveIndex]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
        return;
      }

      if (flatItems.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex(
          (prev) => (prev - 1 + flatItems.length) % flatItems.length,
        );
      } else if (e.key === "Enter") {
        const selected = flatItems[safeActiveIndex];
        if (selected) {
          e.preventDefault();
          saveRecent(selected);
          onClose();
          router.push(selected.href);
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  if (!isOpen) return null;

  const renderItemRow = (item: SearchResultItem, idx: number) => {
    const isHighlighted = idx === safeActiveIndex;
    return (
      <Link
        key={item.id}
        ref={(el) => {
          itemRefs.current[idx] = el;
        }}
        href={item.href}
        onClick={() => handleSelectItem(item)}
        onMouseEnter={() => setActiveIndex(idx)}
        className={`flex min-h-[44px] items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
          isHighlighted
            ? "bg-primary-soft/60 text-ink"
            : "text-ink hover:bg-surface-sunken"
        }`}
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="text-ink-muted flex h-6 w-6 shrink-0 items-center justify-center">
            {item.kind === "recent" ? (
              <Clock className="h-4 w-4" strokeWidth={1.75} />
            ) : item.kind === "setting" ? (
              <Settings className="h-4 w-4" strokeWidth={1.75} />
            ) : item.iconKey ? (
              <DashboardModuleIcon
                iconKey={item.iconKey}
                className="h-4 w-4"
                strokeWidth={1.75}
              />
            ) : (
              <Plus className="h-4 w-4" strokeWidth={2} />
            )}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-xs font-bold">
              {item.label}
            </span>
            <span className="text-ink-muted block truncate text-[11px]">
              {item.subtitle}
            </span>
          </span>
        </span>
        {item.isLocked && (
          <span
            title={item.lockedTooltip}
            aria-label={item.lockedTooltip || "Bloqueado por plan"}
            className="bg-warning-soft text-warning-ink border-warning/30 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
          >
            <Lock className="h-3 w-3" strokeWidth={2} />
          </span>
        )}
      </Link>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buscador global"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-sc-in bg-ink/45 fixed inset-0 z-50 flex items-start justify-center p-3 pt-12 backdrop-blur-xs min-[900px]:p-4 min-[900px]:pt-20"
    >
      <div className="border-line bg-surface-raised shadow-2 flex max-h-[82dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border">
        {/* Barra de búsqueda */}
        <div className="border-line flex items-center gap-3 border-b px-4 py-3">
          <Search className="text-ink-muted h-4 w-4 shrink-0" strokeWidth={2} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Busca un cliente, celular, DNI, N.º de cotización, distrito o módulo..."
            aria-label="Buscar en toda la Central"
            className="text-ink placeholder:text-ink-muted min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador"
            className="border-line bg-surface-sunken text-ink-muted hover:text-ink cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors"
          >
            Esc
          </button>
        </div>

        {/* Píldoras de filtro */}
        <div className="border-line flex flex-wrap items-center gap-1.5 border-b px-4 py-2.5">
          {FILTER_PILLS.map((pill) => {
            const active = activeFilter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => {
                  setActiveFilter(pill.key);
                  setActiveIndex(0);
                }}
                aria-pressed={active}
                className={`min-h-[30px] cursor-pointer rounded-full px-3 text-xs font-bold transition-colors ${
                  active
                    ? "bg-primary text-on-primary"
                    : "border-line bg-surface-sunken text-ink-muted hover:text-ink border"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {/* Resultados */}
        <div className="flex-1 overflow-y-auto p-3">
          {isDefaultEmptyView ? (
            <div className="flex flex-col gap-3">
              {recentItems.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-ink-muted px-3 py-1 text-[10px] font-bold tracking-wider uppercase">
                    RECIENTES
                  </p>
                  {recentItems.map((item, idx) => renderItemRow(item, idx))}
                </div>
              )}

              {filteredQuickItems.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-ink-muted px-3 py-1 text-[10px] font-bold tracking-wider uppercase">
                    ACCIONES RÁPIDAS
                  </p>
                  {filteredQuickItems.map((item, idx) =>
                    renderItemRow(item, recentItems.length + idx),
                  )}
                </div>
              )}
            </div>
          ) : searchResults.length > 0 ? (
            <div className="flex flex-col gap-1">
              {searchResults.map((item, idx) => renderItemRow(item, idx))}
            </div>
          ) : (
            <div className="px-4 py-8 text-center">
              <p className="text-ink text-xs font-bold">
                No se encontraron resultados
                {trimmedQuery ? ` para "${trimmedQuery}"` : ""}
              </p>
              <p className="text-ink-muted mt-1 text-[11px]">
                Prueba con el nombre de un módulo, una acción rápida o un
                ajuste.
              </p>
            </div>
          )}
        </div>

        {/* Footer de atajos */}
        <div className="border-line bg-surface-sunken/60 text-ink-muted flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-[11px]">
          <span>↑ ↓ moverte · Enter abrir · Esc cerrar</span>
          <span className="hidden items-center gap-1 sm:inline-flex">
            <kbd className="border-line bg-surface-raised text-ink rounded border px-1 py-0.5 font-mono text-[10px] font-semibold">
              Ctrl
            </kbd>
            <kbd className="border-line bg-surface-raised text-ink rounded border px-1 py-0.5 font-mono text-[10px] font-semibold">
              K
            </kbd>
            <span>abrir el buscador desde cualquier pantalla</span>
          </span>
        </div>
      </div>
    </div>
  );
}
