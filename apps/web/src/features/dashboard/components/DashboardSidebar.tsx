"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRightLeft,
  BarChart2,
  Box,
  Calendar,
  Check,
  ChevronDown,
  ChevronsUpDown,
  FilePlus2,
  GraduationCap,
  LayoutGrid,
  Lock,
  Plus,
  Search,
  Settings,
  Users,
} from "lucide-react";
import {
  CANONICAL_MODULES,
  CANONICAL_PROCESSES,
  isTenantAdminRole,
  normalizeModuleCodesToCanonical,
  type CanonicalModuleCode,
  type ProcessKey,
} from "@vittkly/shared";
import { CompanyAvatar } from "@/components/brand/CompanyAvatar";
import { VittklyLogo } from "@/components/brand/VittklyLogo";
import { logoutAction } from "@/features/auth/actions/auth.actions";
import { selectOrganizationAction } from "@/features/tenants/actions/tenants.actions";
import { CompanySwitchOverlay } from "@/features/tenants/components/CompanySwitchOverlay";
import type { UserOrganization } from "@/features/tenants/types/tenants.types";
import { saveMenuPreferencesAction } from "../actions/menu-preferences.actions";
import type {
  EnrichedModule,
  PlanLockedModule,
} from "../services/modules.service";
import { hasOpenModalDialog, isEditableTarget } from "./keyboard-shortcuts";
import { DashboardModuleIcon } from "./module-icons";

const SIDEBAR_STORAGE_KEY = "vittkly_sidebar_collapsed";
const OPEN_GROUPS_STORAGE_KEY = "vittkly_sidebar_open_groups";
const emptySubscribe = () => () => {};

type ProcessGroupKey = Exclude<ProcessKey, "root">;
type OpenGroupsMap = Record<ProcessGroupKey, boolean>;

const DEFAULT_OPEN_GROUPS: OpenGroupsMap = {
  ventas: false,
  operacion: false,
  finanzas: false,
  equipo: false,
  crecimiento: false,
};

function getActiveProcessForPath(pathname: string): ProcessGroupKey | null {
  for (const mod of CANONICAL_MODULES) {
    if (mod.process === "root") continue;
    if (pathname === mod.href || pathname.startsWith(`${mod.href}/`)) {
      return mod.process;
    }
  }
  return null;
}

export interface DashboardSidebarProps {
  basePath?: string;
  homePath?: string;
  organizations?: UserOrganization[];
  activeOrganizationId?: string;
  allowedModules?: CanonicalModuleCode[];
  planLockedModules?: PlanLockedModule[];
  modules?: EnrichedModule[];
  canAccessConfig?: boolean;
  portalLabel?: string;
  subtitleLabel?: string;
  user?: { nombre: string; correo: string };
  activeProfile?: {
    nombre: string;
    codigo: string;
    esPropietario?: boolean;
  };
  initialCollapsed?: boolean;
  initialOpenGroups?: Partial<Record<ProcessGroupKey, boolean>>;
  moduleCounters?: Partial<Record<CanonicalModuleCode, number>>;
  pendingInvitationsCount?: number;
  logoUrl?: string | null;
  menuIconUrl?: string | null;
  brandColor?: string | null;
  menuAcordeon?: boolean;
}

export function DashboardSidebar(props: DashboardSidebarProps) {
  const {
    homePath = "/dashboard",
    organizations = [],
    activeOrganizationId,
    allowedModules,
    planLockedModules = [],
    modules,
    canAccessConfig: explicitCanAccessConfig,
    portalLabel,
    subtitleLabel,
    activeProfile,
    initialCollapsed = false,
    initialOpenGroups,
    moduleCounters = {},
    pendingInvitationsCount = 0,
    logoUrl = null,
    menuIconUrl = null,
    brandColor = null,
    menuAcordeon = false,
  } = props;
  const pathname = usePathname() ?? "";

  const activeProcessForPath = getActiveProcessForPath(pathname);

  const [groupState, setGroupState] = useState<{
    path: string;
    open: OpenGroupsMap;
    userModified?: boolean;
  }>(() => {
    const base: OpenGroupsMap = {
      ...DEFAULT_OPEN_GROUPS,
      ...(initialOpenGroups ?? {}),
    };
    if (
      activeProcessForPath &&
      typeof initialOpenGroups?.[activeProcessForPath] !== "boolean"
    ) {
      base[activeProcessForPath] = true;
    }
    return {
      path: pathname,
      open: base,
      userModified: false,
    };
  });

  const storedOpenGroupsRaw = useSyncExternalStore(
    emptySubscribe,
    () => {
      try {
        return window.localStorage.getItem(OPEN_GROUPS_STORAGE_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );

  const openGroups: OpenGroupsMap = useMemo(() => {
    let base: OpenGroupsMap = groupState.open;
    if (
      !groupState.userModified &&
      initialOpenGroups === undefined &&
      storedOpenGroupsRaw
    ) {
      try {
        const parsed = JSON.parse(storedOpenGroupsRaw) as Record<
          string,
          unknown
        >;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          base = { ...base };
          for (const key of Object.keys(
            DEFAULT_OPEN_GROUPS,
          ) as ProcessGroupKey[]) {
            if (typeof parsed[key] === "boolean") {
              base[key] = parsed[key] as boolean;
            }
          }
        }
      } catch {
        // Ignorar JSON inválido en localStorage
      }
    }
    if (activeProcessForPath && groupState.path !== pathname) {
      return { ...base, [activeProcessForPath]: true };
    }
    return base;
  }, [
    groupState,
    initialOpenGroups,
    storedOpenGroupsRaw,
    activeProcessForPath,
    pathname,
  ]);

  const [isCollapsed, setIsCollapsed] = useState<boolean>(initialCollapsed);
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [isFocused, setIsFocused] = useState<boolean>(false);
  const [showOrgMenu, setShowOrgMenu] = useState<boolean>(false);
  const [orgSearchQuery, setOrgSearchQuery] = useState<string>("");
  const [showCrearMenu, setShowCrearMenu] = useState<boolean>(false);
  const [showGrupoModal, setShowGrupoModal] = useState<boolean>(false);

  const orgMenuRef = useRef<HTMLDivElement>(null);
  const orgButtonRef = useRef<HTMLButtonElement>(null);
  const crearMenuRef = useRef<HTMLDivElement>(null);
  const crearButtonRef = useRef<HTMLButtonElement>(null);
  const grupoButtonRef = useRef<HTMLButtonElement>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPrefsRef = useRef<{
    menuContraido?: boolean;
    gruposAbiertos?: OpenGroupsMap;
  }>({});

  const queueSavePreferences = useCallback(
    (patch: { menuContraido?: boolean; gruposAbiertos?: OpenGroupsMap }) => {
      pendingPrefsRef.current = { ...pendingPrefsRef.current, ...patch };
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = setTimeout(() => {
        const payload = pendingPrefsRef.current;
        pendingPrefsRef.current = {};
        void saveMenuPreferencesAction(payload).catch(() => {});
      }, 300);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const isExpanded = !isCollapsed || isHovered || isFocused || showGrupoModal;
  const itemHoverBg =
    isCollapsed && isExpanded
      ? "hover:bg-surface-sunken"
      : "hover:bg-surface-raised";

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isCollapsed));
      document.cookie = `${SIDEBAR_STORAGE_KEY}=${String(isCollapsed)}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {
      // Ignorar errores en modo privado restringido
    }
  }, [isCollapsed]);

  useEffect(() => {
    if (!showOrgMenu && !showCrearMenu && !showGrupoModal) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        showOrgMenu &&
        orgMenuRef.current &&
        !orgMenuRef.current.contains(target)
      ) {
        setShowOrgMenu(false);
      }
      if (
        showCrearMenu &&
        crearMenuRef.current &&
        !crearMenuRef.current.contains(target)
      ) {
        setShowCrearMenu(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showGrupoModal) {
        setShowGrupoModal(false);
        grupoButtonRef.current?.focus();
        return;
      }
      if (showOrgMenu) {
        setShowOrgMenu(false);
        orgButtonRef.current?.focus();
      }
      if (showCrearMenu) {
        setShowCrearMenu(false);
        crearButtonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showOrgMenu, showCrearMenu, showGrupoModal]);

  const persistOpenGroups = useCallback(
    (nextOpen: OpenGroupsMap) => {
      try {
        window.localStorage.setItem(
          OPEN_GROUPS_STORAGE_KEY,
          JSON.stringify(nextOpen),
        );
      } catch {
        // Ignorar errores en modo privado restringido
      }
      queueSavePreferences({ gruposAbiertos: nextOpen });
    },
    [queueSavePreferences],
  );

  const [isSwitchingOrg, startOrgSwitch] = useTransition();
  const [isNavigatingToAccesos, setIsNavigatingToAccesos] = useState(false);

  const handleSelectOrganization = (orgId: string) => {
    setShowOrgMenu(false);
    if (orgId === activeOrganizationId || isSwitchingOrg) return;
    const formData = new FormData();
    formData.set("organizationId", orgId);
    startOrgSwitch(async () => {
      await selectOrganizationAction(formData);
    });
  };

  const handleToggleCollapse = () => {
    const nextCollapsed = !isCollapsed;
    setIsCollapsed(nextCollapsed);
    setIsHovered(false);
    setIsFocused(false);
    setShowOrgMenu(false);
    setShowCrearMenu(false);
    queueSavePreferences({ menuContraido: nextCollapsed });
  };

  const toggleGroup = (key: ProcessGroupKey) => {
    const nextOpenValue = !openGroups[key];
    const nextOpen: OpenGroupsMap =
      menuAcordeon && nextOpenValue
        ? {
            ventas: false,
            operacion: false,
            finanzas: false,
            equipo: false,
            crecimiento: false,
            [key]: true,
          }
        : { ...openGroups, [key]: nextOpenValue };
    setGroupState({
      path: pathname,
      open: nextOpen,
      userModified: true,
    });
    persistOpenGroups(nextOpen);
  };

  const expandAll = () => {
    const nextOpen: OpenGroupsMap = {
      ventas: true,
      operacion: true,
      finanzas: true,
      equipo: true,
      crecimiento: true,
    };
    setGroupState({
      path: pathname,
      open: nextOpen,
      userModified: true,
    });
    persistOpenGroups(nextOpen);
  };

  const collapseAll = () => {
    const nextOpen: OpenGroupsMap = { ...DEFAULT_OPEN_GROUPS };
    setGroupState({
      path: pathname,
      open: nextOpen,
      userModified: true,
    });
    persistOpenGroups(nextOpen);
  };

  const activeOrg =
    organizations.find((o) => o.id === activeOrganizationId) ||
    organizations[0];
  const companyName = portalLabel || activeOrg?.name || "Vitta Kleanly";
  const roleName =
    subtitleLabel ||
    activeProfile?.nombre ||
    activeOrg?.roleName ||
    "Personalizado";

  // Calcular conjunto exacto de módulos permitidos
  const allowedSet = useMemo(() => {
    if (allowedModules) {
      return new Set<CanonicalModuleCode>(allowedModules);
    }
    if (modules) {
      return new Set<CanonicalModuleCode>(
        normalizeModuleCodesToCanonical(modules.map((m) => m.codigo)),
      );
    }
    return new Set<CanonicalModuleCode>();
  }, [allowedModules, modules]);

  const hasModule = (code: CanonicalModuleCode) => allowedSet.has(code);

  const lockedMap = useMemo(() => {
    const map = new Map<CanonicalModuleCode, PlanLockedModule>();
    for (const item of planLockedModules) {
      if (!allowedSet.has(item.codigo)) {
        map.set(item.codigo, item);
      }
    }
    return map;
  }, [planLockedModules, allowedSet]);

  const canAccessConfig =
    explicitCanAccessConfig ??
    isTenantAdminRole(
      activeProfile?.esPropietario || activeOrg?.isOwner,
      activeProfile?.codigo,
    );

  // Construir procesos visibles: únicamente los que tienen >= 1 módulo hijo habilitado o bloqueado por plan
  const visibleProcessSections = useMemo(() => {
    return CANONICAL_PROCESSES.map((proc) => ({
      ...proc,
      children: CANONICAL_MODULES.filter(
        (m) =>
          m.process === proc.key &&
          (allowedSet.has(m.code) || lockedMap.has(m.code)),
      ),
    })).filter((proc) => proc.children.length > 0);
  }, [allowedSet, lockedMap]);

  const lockedDashboard = lockedMap.get("dashboard");
  const lockedCalendario = lockedMap.get("calendario");
  const lockedReportes = lockedMap.get("reportes");
  const hasDashboard = hasModule("dashboard") || Boolean(lockedDashboard);
  const hasCalendario = hasModule("calendario") || Boolean(lockedCalendario);
  const hasReportes = hasModule("reportes") || Boolean(lockedReportes);

  const hasAnyCrear =
    hasModule("cotizaciones") ||
    hasModule("clientes") ||
    hasModule("inventario") ||
    hasModule("biblioteca_academia");

  useEffect(() => {
    if (!hasAnyCrear) return;

    const handleCrearShortcut = (e: KeyboardEvent) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        e.key.toLowerCase() !== "c"
      ) {
        return;
      }
      if (isEditableTarget(e.target) || hasOpenModalDialog()) return;
      e.preventDefault();
      setIsFocused(true);
      setShowOrgMenu(false);
      setShowCrearMenu((prev) => !prev);
    };

    document.addEventListener("keydown", handleCrearShortcut);
    return () => document.removeEventListener("keydown", handleCrearShortcut);
  }, [hasAnyCrear]);

  const filteredOrganizations = useMemo(() => {
    if (organizations.length <= 5 || !orgSearchQuery.trim()) {
      return organizations;
    }
    const q = orgSearchQuery.trim().toLowerCase();
    return organizations.filter(
      (org) =>
        org.name.toLowerCase().includes(q) ||
        (org.roleName && org.roleName.toLowerCase().includes(q)),
    );
  }, [organizations, orgSearchQuery]);

  const isCurrent = (path: string) => {
    if (path === "/dashboard") {
      return pathname === "/dashboard" || pathname === "/dashboard/";
    }
    return pathname === path || pathname.startsWith(`${path}/`);
  };

  const isProcessActive = (processKey: Exclude<ProcessKey, "root">) => {
    const children = CANONICAL_MODULES.filter((m) => m.process === processKey);
    return children.some((child) => isCurrent(child.href));
  };

  const dashboardMeta = CANONICAL_MODULES.find((m) => m.code === "dashboard")!;
  const calendarioMeta = CANONICAL_MODULES.find(
    (m) => m.code === "calendario",
  )!;
  const reportesMeta = CANONICAL_MODULES.find((m) => m.code === "reportes")!;

  return (
    <>
      {/* Espaciador en flujo para reservar el ancho fijo sin modificar <main> en hover */}
      <div
        aria-hidden="true"
        className={`hidden shrink-0 transition-all duration-200 min-[900px]:block ${
          isCollapsed ? "w-[64px]" : "w-[240px]"
        }`}
      />

      <aside
        aria-label="Menú principal de la empresa"
        onMouseEnter={() => {
          if (isCollapsed) setIsHovered(true);
        }}
        onMouseLeave={() => {
          setIsHovered(false);
          setShowCrearMenu(false);
          if (isCollapsed) setShowOrgMenu(false);
        }}
        onFocus={() => {
          if (isCollapsed) setIsFocused(true);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setIsFocused(false);
            setShowCrearMenu(false);
            if (isCollapsed) setShowOrgMenu(false);
          }
        }}
        className={`side border-line fixed inset-y-0 left-0 z-40 hidden h-screen flex-col border-r transition-all duration-200 min-[900px]:flex ${
          isExpanded ? "w-[240px] p-3" : "w-[64px] px-2 py-3"
        } ${isCollapsed && isExpanded ? "bg-surface-raised shadow-2" : "bg-surface-sunken"}`}
      >
        {/* 1. Header fijo (shrink-0) */}
        <div className="flex shrink-0 flex-col gap-2">
          <div ref={orgMenuRef} className="relative">
            <button
              ref={orgButtonRef}
              type="button"
              onClick={() => {
                setShowOrgMenu((prev) => {
                  if (!prev) setOrgSearchQuery("");
                  return !prev;
                });
                setShowCrearMenu(false);
              }}
              aria-expanded={showOrgMenu}
              title="Cambiar de empresa"
              aria-label="Cambiar de empresa"
              className={`group ${itemHoverBg} flex min-h-[46px] w-full cursor-pointer items-center rounded-xl text-left transition-colors ${
                isExpanded ? "gap-2.5 p-1.5" : "justify-center p-1"
              }`}
            >
              <CompanyAvatar
                name={companyName}
                menuIconUrl={menuIconUrl || activeOrg?.menuIconUrl}
                logoUrl={logoUrl || activeOrg?.logoUrl}
                brandColor={brandColor || activeOrg?.brandColor}
                size="md"
                shape="circle"
                className="group-hover:border-primary"
              >
                {pendingInvitationsCount > 0 && !isExpanded && (
                  <span className="bg-primary border-surface absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2" />
                )}
              </CompanyAvatar>
              <span
                className={
                  isExpanded
                    ? "flex min-w-0 flex-1 flex-col leading-tight"
                    : "hidden"
                }
              >
                <b className="text-ink truncate text-xs font-bold">
                  {companyName}
                </b>
                <small className="text-ink-muted truncate text-[11px] font-semibold">
                  Perfil: {roleName}
                </small>
              </span>
              <ChevronsUpDown
                className={
                  isExpanded
                    ? "text-ink-muted group-hover:text-ink h-4 w-4 shrink-0 transition-colors"
                    : "hidden"
                }
              />
            </button>

            {showOrgMenu && isExpanded && (
              <div className="bg-surface-raised border-line absolute top-full right-0 left-0 z-50 mt-1.5 rounded-xl border p-1.5 shadow-xl">
                <p className="text-ink-muted px-2 pt-1 pb-1 text-[10px] font-bold tracking-wider uppercase">
                  TUS EMPRESAS
                </p>

                {organizations.length > 5 && (
                  <div className="px-1 pb-1.5">
                    <div className="border-line bg-surface-sunken flex items-center gap-1.5 rounded-lg border px-2 py-1">
                      <Search className="text-ink-muted h-3.5 w-3.5 shrink-0" />
                      <input
                        type="search"
                        value={orgSearchQuery}
                        onChange={(e) => setOrgSearchQuery(e.target.value)}
                        placeholder="Buscar empresa..."
                        aria-label="Buscar empresa"
                        className="text-ink placeholder:text-ink-muted min-w-0 flex-1 bg-transparent text-xs outline-none"
                      />
                    </div>
                  </div>
                )}

                {filteredOrganizations.length > 0 && (
                  <div className="max-h-48 space-y-0.5 overflow-y-auto">
                    {filteredOrganizations.map((org) => {
                      const isCurrentOrg = org.id === activeOrganizationId;
                      return (
                        <button
                          key={org.id}
                          type="button"
                          disabled={isSwitchingOrg}
                          onClick={() => handleSelectOrganization(org.id)}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors disabled:opacity-60 ${
                            isCurrentOrg
                              ? "bg-primary-soft/60 text-ink font-semibold"
                              : "text-ink hover:bg-surface-sunken"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <CompanyAvatar
                              name={org.name}
                              menuIconUrl={org.menuIconUrl}
                              logoUrl={org.logoUrl}
                              brandColor={org.brandColor}
                              size="xs"
                              shape="circle"
                            />
                            <span className="min-w-0 flex-1 leading-tight">
                              <span className="block truncate font-semibold">
                                {org.name}
                              </span>
                              {org.roleName && (
                                <span className="text-ink-muted block truncate text-[11px] font-normal">
                                  {org.roleName}
                                </span>
                              )}
                            </span>
                          </span>
                          {isCurrentOrg && (
                            <Check className="text-primary h-3.5 w-3.5 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {organizations.length > 5 &&
                  filteredOrganizations.length === 0 && (
                    <p className="text-ink-muted px-2 py-2 text-center text-[11px]">
                      Sin coincidencias
                    </p>
                  )}

                <div className="border-line my-1 border-t" />

                {organizations.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowOrgMenu(false);
                      setShowGrupoModal(true);
                    }}
                    className="text-ink hover:bg-surface-sunken flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors"
                  >
                    <LayoutGrid className="text-ink-muted h-3.5 w-3.5 shrink-0" />
                    <span>Resumen del grupo</span>
                  </button>
                )}

                <Link
                  href="/accesos?stay=1"
                  prefetch={false}
                  onClick={() => {
                    setShowOrgMenu(false);
                    setIsNavigatingToAccesos(true);
                  }}
                  className="text-ink hover:bg-surface-sunken flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <ArrowRightLeft className="text-ink-muted h-3.5 w-3.5 shrink-0" />
                    <span className="min-w-0 leading-tight">
                      <span className="block truncate">Accesos a empresa</span>
                      <span className="text-ink-muted block truncate text-[10px] font-normal">
                        Invitaciones, salir de una empresa, crear o...
                      </span>
                    </span>
                  </span>
                  {pendingInvitationsCount > 0 && (
                    <span className="bg-primary text-on-primary shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums">
                      {pendingInvitationsCount}
                    </span>
                  )}
                </Link>
              </div>
            )}
          </div>

          {/* Botón "+ Crear" con Menú Dropdown Rápido (filtrado por módulos reales) */}
          {hasAnyCrear && (
            <div ref={crearMenuRef} className="relative flex justify-center">
              <button
                ref={crearButtonRef}
                type="button"
                onClick={() => {
                  setShowCrearMenu((prev) => !prev);
                  setShowOrgMenu(false);
                }}
                aria-expanded={showCrearMenu}
                aria-label="Crear"
                title="Crear"
                className={`bg-primary text-on-primary hover:bg-primary-hover flex h-9 cursor-pointer items-center justify-center rounded-xl text-xs font-bold shadow-xs transition-colors ${
                  isExpanded ? "w-full gap-1.5 px-3" : "w-9"
                }`}
              >
                <Plus className="h-4 w-4 shrink-0 stroke-[2.5]" />
                <span className={isExpanded ? "inline" : "hidden"}>Crear</span>
              </button>

              {showCrearMenu && isExpanded && (
                <div className="border-line bg-surface-raised shadow-2 animate-sc-in absolute top-11 right-0 left-0 z-40 flex flex-col gap-0.5 rounded-xl border p-1.5">
                  {hasModule("cotizaciones") && (
                    <Link
                      href="/dashboard/cotizaciones"
                      onClick={() => setShowCrearMenu(false)}
                      className="text-ink hover:bg-surface-sunken flex min-h-8 items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <FilePlus2
                          className="text-primary-ink h-3.5 w-3.5 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span className="truncate">Cotización</span>
                      </span>
                      <span className="border-line bg-surface-raised text-ink-muted shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold">
                        Pronto
                      </span>
                    </Link>
                  )}
                  {hasModule("clientes") && (
                    <Link
                      href="/dashboard/clientes"
                      onClick={() => setShowCrearMenu(false)}
                      className="text-ink hover:bg-surface-sunken flex min-h-8 items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Users
                          className="text-primary-ink h-3.5 w-3.5 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span className="truncate">Cliente</span>
                      </span>
                      <span className="border-line bg-surface-raised text-ink-muted shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold">
                        Pronto
                      </span>
                    </Link>
                  )}
                  {hasModule("inventario") && (
                    <Link
                      href="/dashboard/inventario"
                      onClick={() => setShowCrearMenu(false)}
                      className="text-ink hover:bg-surface-sunken flex min-h-8 items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Box
                          className="text-primary-ink h-3.5 w-3.5 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span className="truncate">
                          Movimiento de inventario
                        </span>
                      </span>
                      <span className="border-line bg-surface-raised text-ink-muted shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold">
                        Pronto
                      </span>
                    </Link>
                  )}
                  {hasModule("biblioteca_academia") && (
                    <Link
                      href="/dashboard/academia"
                      onClick={() => setShowCrearMenu(false)}
                      className="text-ink hover:bg-surface-sunken flex min-h-8 items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <GraduationCap
                          className="text-primary-ink h-3.5 w-3.5 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span className="truncate">
                          Artículo de la Biblioteca
                        </span>
                      </span>
                      <span className="border-line bg-surface-raised text-ink-muted shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold">
                        Pronto
                      </span>
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Acciones Expandir todo / Plegar todo (solo si hay al menos 1 proceso visible) */}
          {visibleProcessSections.length > 0 && (
            <div
              className={
                isExpanded ? "flex justify-end gap-1 px-1 pt-0.5" : "hidden"
              }
            >
              <button
                type="button"
                onClick={expandAll}
                className="text-primary-ink cursor-pointer rounded-sm p-1 text-[10px] font-bold hover:underline"
              >
                Expandir todo
              </button>
              <span className="text-line-strong text-[10px] select-none">
                •
              </span>
              <button
                type="button"
                onClick={collapseAll}
                className="text-primary-ink cursor-pointer rounded-sm p-1 text-[10px] font-bold hover:underline"
              >
                Plegar todo
              </button>
            </div>
          )}
        </div>

        {/* 2. Navegación (Procesos contenedores + 19 módulos canónicos filtrados) */}
        <nav
          className="my-2 flex flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto px-0.5 py-1"
          role="navigation"
          aria-label="Secciones"
        >
          {/* Raíz superior: Inicio */}
          {hasDashboard && (
            <Link
              href={lockedDashboard?.href ?? homePath}
              title={lockedDashboard?.tooltip ?? dashboardMeta.label}
              aria-label={
                lockedDashboard
                  ? `${dashboardMeta.label} — ${lockedDashboard.tooltip}`
                  : undefined
              }
              className={`flex h-9 items-center rounded-lg text-xs font-semibold transition-colors ${
                isExpanded
                  ? "justify-between gap-2.5 px-2.5"
                  : "justify-center px-0"
              } ${
                isCurrent(homePath)
                  ? "bg-primary-soft text-primary-ink font-bold"
                  : lockedDashboard
                    ? `text-ink-muted hover:text-ink ${itemHoverBg}`
                    : `text-ink ${itemHoverBg}`
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <LayoutGrid className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span className={isExpanded ? "truncate" : "hidden"}>
                  {dashboardMeta.label}
                </span>
              </span>
              {isExpanded && lockedDashboard ? (
                <span
                  aria-hidden="true"
                  className="bg-warning-soft text-warning-ink border-warning/30 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
                >
                  <Lock className="h-3 w-3" strokeWidth={2} />
                </span>
              ) : (
                isExpanded &&
                (moduleCounters.dashboard ?? 0) > 0 && (
                  <span className="bg-primary text-on-primary inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold tabular-nums">
                    {moduleCounters.dashboard! > 99
                      ? "99+"
                      : moduleCounters.dashboard}
                    <span className="sr-only"> pendientes</span>
                  </span>
                )
              )}
            </Link>
          )}

          {/* Raíz superior: Calendario */}
          {hasCalendario && (
            <Link
              href={lockedCalendario?.href ?? calendarioMeta.href}
              title={lockedCalendario?.tooltip ?? calendarioMeta.label}
              aria-label={
                lockedCalendario
                  ? `${calendarioMeta.label} — ${lockedCalendario.tooltip}`
                  : undefined
              }
              className={`flex h-9 items-center rounded-lg text-xs font-semibold transition-colors ${
                isExpanded
                  ? "justify-between gap-2.5 px-2.5"
                  : "justify-center px-0"
              } ${
                isCurrent(calendarioMeta.href)
                  ? "bg-primary-soft text-primary-ink font-bold"
                  : lockedCalendario
                    ? `text-ink-muted hover:text-ink ${itemHoverBg}`
                    : `text-ink ${itemHoverBg}`
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Calendar className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span className={isExpanded ? "truncate" : "hidden"}>
                  {calendarioMeta.label}
                </span>
              </span>
              {isExpanded && lockedCalendario ? (
                <span
                  aria-hidden="true"
                  className="bg-warning-soft text-warning-ink border-warning/30 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
                >
                  <Lock className="h-3 w-3" strokeWidth={2} />
                </span>
              ) : (
                isExpanded &&
                (moduleCounters.calendario ?? 0) > 0 && (
                  <span className="bg-primary text-on-primary inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold tabular-nums">
                    {moduleCounters.calendario! > 99
                      ? "99+"
                      : moduleCounters.calendario}
                    <span className="sr-only"> pendientes</span>
                  </span>
                )
              )}
            </Link>
          )}

          {/* Contenedores de Proceso (ocultos automáticamente si visibleChildren === 0) */}
          {visibleProcessSections.map((section) => {
            const isOpen = openGroups[section.key];
            const active = isProcessActive(section.key);
            const groupCounterSum = section.children.reduce((acc, child) => {
              if (lockedMap.has(child.code)) return acc;
              const c = moduleCounters[child.code] ?? 0;
              return acc + (c > 0 ? c : 0);
            }, 0);
            const showGroupBadge =
              groupCounterSum > 0 && (!isOpen || !isExpanded);

            return (
              <div key={section.key} className="flex flex-col">
                <button
                  type="button"
                  onClick={() => toggleGroup(section.key)}
                  aria-expanded={isOpen}
                  title={section.label}
                  className={`focus-visible:ring-primary relative flex h-9 cursor-pointer items-center rounded-lg text-left text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                    isExpanded ? "gap-2.5 px-2.5" : "justify-center px-0"
                  } ${
                    active
                      ? isOpen
                        ? "bg-primary-soft text-primary-ink"
                        : "bg-primary-soft text-primary-ink ring-primary/25 ring-1"
                      : isOpen
                        ? `text-ink ${itemHoverBg}`
                        : `text-ink-muted hover:text-ink ${itemHoverBg}`
                  }`}
                >
                  <DashboardModuleIcon
                    iconKey={section.iconKey}
                    className="text-primary-ink h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                  />
                  <span className={isExpanded ? "flex-1 truncate" : "hidden"}>
                    {section.label}
                  </span>
                  {showGroupBadge && (
                    <span
                      className={`bg-primary text-on-primary inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold tabular-nums ${
                        isExpanded
                          ? ""
                          : "border-surface-sunken absolute top-0.5 right-0.5 border"
                      }`}
                    >
                      {groupCounterSum > 99 ? "99+" : groupCounterSum}
                      <span className="sr-only"> pendientes</span>
                    </span>
                  )}
                  <ChevronDown
                    className={
                      isExpanded
                        ? `h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                            isOpen ? "" : "-rotate-90"
                          }`
                        : "hidden"
                    }
                  />
                </button>

                {isExpanded && isOpen && (
                  <div className="border-line animate-sc-in my-0.5 ml-4 flex flex-col gap-0.5 border-l pl-2.5">
                    {section.children.map((mod) => {
                      const modActive = isCurrent(mod.href);
                      const lockedInfo = lockedMap.get(mod.code);
                      const modCount = moduleCounters[mod.code] ?? 0;
                      return (
                        <Link
                          key={mod.code}
                          href={lockedInfo?.href ?? mod.href}
                          title={lockedInfo?.tooltip}
                          aria-label={
                            lockedInfo
                              ? `${mod.label} — ${lockedInfo.tooltip}`
                              : undefined
                          }
                          className={`focus-visible:ring-primary flex h-7 items-center justify-between gap-2 rounded-md px-2 text-xs transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                            modActive
                              ? "bg-primary-soft text-primary-ink font-bold"
                              : `text-ink-muted hover:text-ink ${itemHoverBg}`
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <DashboardModuleIcon
                              iconKey={mod.iconKey}
                              className="h-3.5 w-3.5 shrink-0"
                              strokeWidth={1.75}
                            />
                            <span className="truncate">{mod.label}</span>
                          </span>
                          {lockedInfo ? (
                            <span
                              aria-hidden="true"
                              className="bg-warning-soft text-warning-ink border-warning/30 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border"
                            >
                              <Lock className="h-2.5 w-2.5" strokeWidth={2} />
                            </span>
                          ) : modCount > 0 ? (
                            <span className="bg-primary text-on-primary inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold tabular-nums">
                              {modCount > 99 ? "99+" : modCount}
                              <span className="sr-only"> pendientes</span>
                            </span>
                          ) : (
                            mod.isPronto && (
                              <span className="border-line bg-surface-raised text-ink-muted shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold">
                                Pronto
                              </span>
                            )
                          )}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Separador */}
          {(hasReportes || canAccessConfig) && (
            <div className="bg-line my-1.5 h-px shrink-0" />
          )}

          {/* Raíz inferior: Reportes */}
          {hasReportes && (
            <Link
              href={lockedReportes?.href ?? reportesMeta.href}
              title={lockedReportes?.tooltip ?? reportesMeta.label}
              aria-label={
                lockedReportes
                  ? `${reportesMeta.label} — ${lockedReportes.tooltip}`
                  : undefined
              }
              className={`flex h-9 items-center rounded-lg text-xs font-semibold transition-colors ${
                isExpanded
                  ? "justify-between gap-2.5 px-2.5"
                  : "justify-center px-0"
              } ${
                isCurrent(reportesMeta.href)
                  ? "bg-primary-soft text-primary-ink font-bold"
                  : lockedReportes
                    ? `text-ink-muted hover:text-ink ${itemHoverBg}`
                    : `text-ink ${itemHoverBg}`
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <BarChart2
                  className={`h-4 w-4 shrink-0 ${
                    isCurrent(reportesMeta.href)
                      ? "text-primary-ink"
                      : "text-ink-muted"
                  }`}
                  strokeWidth={1.75}
                />
                <span className={isExpanded ? "truncate" : "hidden"}>
                  {reportesMeta.label}
                </span>
              </span>
              {isExpanded && lockedReportes && (
                <span
                  aria-hidden="true"
                  className="bg-warning-soft text-warning-ink border-warning/30 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
                >
                  <Lock className="h-3 w-3" strokeWidth={2} />
                </span>
              )}
            </Link>
          )}

          {/* Configuraciones (admins ven todo; otros roles ven solo Seguridad) */}
          <Link
            href={
              canAccessConfig
                ? "/dashboard/configuraciones"
                : "/dashboard/configuraciones/seguridad"
            }
            title="Configuraciones"
            className={`flex h-9 items-center rounded-lg text-xs font-semibold transition-colors ${
              isExpanded ? "gap-2.5 px-2.5" : "justify-center px-0"
            } ${
              isCurrent("/dashboard/configuraciones")
                ? "bg-primary-soft text-primary-ink font-bold"
                : `text-ink ${itemHoverBg}`
            }`}
          >
            <Settings
              className={`h-4 w-4 shrink-0 ${
                isCurrent("/dashboard/configuraciones")
                  ? "text-primary-ink"
                  : "text-ink-muted"
              }`}
              strokeWidth={1.75}
            />
            <span className={isExpanded ? "truncate" : "hidden"}>
              Configuraciones
            </span>
          </Link>
        </nav>

        {/* 3. Footer fijo en la parte inferior (shrink-0 mt-auto) */}
        <div className="side-foot border-line mt-auto flex shrink-0 flex-col gap-2 border-t pt-2.5">
          <div
            className={
              isExpanded
                ? "flex items-center justify-between px-1 text-xs"
                : "hidden"
            }
          >
            <span className="text-ink-muted truncate text-[11px] font-semibold">
              Perfil: <b className="text-ink font-bold">{roleName}</b>
            </span>
            <form action={logoutAction} className="shrink-0">
              <button
                type="submit"
                className="text-primary-ink cursor-pointer text-[11px] font-bold hover:underline"
                title="Cerrar sesión en Vittkly"
              >
                Cerrar sesión
              </button>
            </form>
          </div>

          <button
            ref={grupoButtonRef}
            type="button"
            onClick={() => setShowGrupoModal(true)}
            className={
              isExpanded
                ? "border-line bg-surface-raised hover:bg-surface-sunken text-ink flex w-full cursor-pointer items-center justify-center rounded-xl border px-2 py-1.5 text-xs font-semibold shadow-2xs transition-colors"
                : "hidden"
            }
          >
            <span>Resumen del grupo</span>
          </button>

          <div className="text-ink-muted flex items-center justify-center gap-1.5 py-1 text-[11px] font-semibold">
            <span className={isExpanded ? "inline" : "hidden"}>
              Con tecnología
            </span>
            {isExpanded ? (
              <VittklyLogo variant="wordmark" height={16} />
            ) : (
              <VittklyLogo variant="monogram" height={18} />
            )}
          </div>

          <button
            type="button"
            onClick={handleToggleCollapse}
            title={isCollapsed ? "Fijar menú" : "Contraer menú"}
            aria-label={isCollapsed ? "Fijar menú" : "Contraer menú"}
            className={`${itemHoverBg} text-ink-muted hover:text-ink flex h-8 w-full cursor-pointer items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors`}
          >
            {isExpanded ? (
              <span>{isCollapsed ? "» Fijar menú" : "« Contraer menú"}</span>
            ) : (
              <span className="font-bold">»</span>
            )}
          </button>
        </div>
      </aside>

      {/* Modal Resumen del Grupo */}
      {showGrupoModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="grupo-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGrupoModal(false);
          }}
          className="animate-sc-in bg-ink/45 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
        >
          <div className="bg-surface-raised border-line shadow-2 relative flex w-full max-w-md flex-col gap-4 rounded-2xl border p-6">
            <div className="border-line flex items-center justify-between border-b pb-3">
              <div>
                <h3
                  id="grupo-modal-title"
                  className="text-ink text-base font-bold"
                >
                  Resumen del grupo
                </h3>
                <p className="text-ink-muted text-xs">
                  Empresas vinculadas a tu cuenta de usuario
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGrupoModal(false)}
                className="text-ink-muted hover:text-ink hover:bg-surface-sunken cursor-pointer rounded-lg p-1 text-sm font-bold"
                aria-label="Cerrar modal"
              >
                ✕
              </button>
            </div>

            <div className="flex max-h-60 flex-col gap-2 overflow-y-auto">
              {organizations.map((org) => {
                const isAct = org.id === activeOrganizationId;
                return (
                  <Link
                    key={org.id}
                    href="/accesos?stay=1"
                    prefetch={false}
                    onClick={() => {
                      setShowGrupoModal(false);
                      setIsNavigatingToAccesos(true);
                    }}
                    className={`flex items-center justify-between rounded-xl border p-3 transition-colors ${
                      isAct
                        ? "border-primary bg-primary-soft/50 text-ink"
                        : "border-line bg-surface hover:bg-surface-sunken text-ink"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <CompanyAvatar
                        name={org.name}
                        menuIconUrl={org.menuIconUrl}
                        logoUrl={org.logoUrl}
                        brandColor={org.brandColor}
                        size="sm"
                        shape="circle"
                      />
                      <div className="flex flex-col">
                        <b className="text-xs font-bold">{org.name}</b>
                        <small className="text-ink-muted text-[11px]">
                          Rol: {org.roleName || "Colaborador"}
                        </small>
                      </div>
                    </div>
                    {isAct ? (
                      <span className="bg-primary text-on-primary rounded-full px-2 py-0.5 text-[10px] font-bold">
                        Activa
                      </span>
                    ) : (
                      <span className="text-primary-ink text-xs font-semibold hover:underline">
                        Conmutar ›
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowGrupoModal(false)}
              className="bg-primary text-on-primary hover:bg-primary-hover min-h-[36px] cursor-pointer rounded-xl text-xs font-bold transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      <CompanySwitchOverlay visible={isSwitchingOrg || isNavigatingToAccesos} />
    </>
  );
}

export default DashboardSidebar;
