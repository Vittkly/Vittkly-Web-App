"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  Check,
  ChevronRight,
  HelpCircle,
  Lightbulb,
  Search,
  Settings,
  X,
  ExternalLink,
} from "lucide-react";
import type { CanonicalModuleCode } from "@vittkly/shared";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import {
  ClientAvisoQuickFixModal,
  adjustAvisosForNoPhoneClients,
  useNoPhoneClientIds,
} from "@/features/clients/components/ClientAvisoQuickFixModal";
import type { UserOrganization } from "@/features/tenants/types/tenants.types";
import type { AvisoItem } from "../services/avisos.service";
import type { PlanLockedModule } from "../services/modules.service";
import { AccountMenuPopover } from "./AccountMenuPopover";
import {
  type DashboardShellUser,
  useDashboardShell,
} from "./DashboardShellContext";
import { GlobalSearchModal } from "./GlobalSearchModal";
import { hasOpenModalDialog, isEditableTarget } from "./keyboard-shortcuts";
import { KeyboardShortcutsModal } from "./KeyboardShortcutsModal";
import { MyProfileModal } from "./MyProfileModal";

const emptySubscribe = () => () => {};

function getDismissedAvisosKey(userId?: string, empresaId?: string): string {
  return `vittkly_dismissed_avisos_${userId || "anon"}_${empresaId || "default"}`;
}

function readDismissedIds(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export interface DashboardHeaderProps {
  title?: string;
  subtitle?: string;
  breadcrumb?: string;
  userName?: string;
  userRole?: string;
  moduleCode?: string;
  notificationCount?: number;
  avisos?: AvisoItem[];
  user?: DashboardShellUser;
  organizations?: UserOrganization[];
  activeOrganizationId?: string;
  activeOrganizationName?: string;
  allowedModules?: CanonicalModuleCode[];
  planLockedModules?: PlanLockedModule[];
  canAccessConfig?: boolean;
  canAccessAcademy?: boolean;
}

export function DashboardHeader({
  title = "Inicio",
  subtitle = "Resumen del negocio: ventas, servicios, distritos y cobros",
  breadcrumb,
  userName: propUserName,
  userRole: propUserRole,
  notificationCount = 0,
  avisos: propAvisos,
  user: propUser,
  organizations: propOrganizations,
  activeOrganizationId: propActiveOrgId,
  activeOrganizationName: propActiveOrgName,
  allowedModules: propAllowedModules,
  planLockedModules: propPlanLockedModules,
  canAccessConfig: propCanAccessConfig,
  canAccessAcademy: propCanAccessAcademy,
}: DashboardHeaderProps) {
  const router = useRouter();
  const shell = useDashboardShell();

  const resolvedUser: DashboardShellUser = propUser ??
    shell?.user ?? {
      id: "anon",
      nombre: propUserName || "Andree",
      correo: "",
      documento: null,
    };
  const userName = propUserName ?? resolvedUser.nombre ?? "Andree";
  const userRole = propUserRole ?? shell?.userRole ?? "Administrador";
  const resolvedOrgs = propOrganizations ?? shell?.organizations ?? [];
  const resolvedOrgId =
    propActiveOrgId ?? shell?.activeOrganizationId ?? "default";
  const noPhoneIds = useNoPhoneClientIds(resolvedOrgId);
  const resolvedAvisos = useMemo(
    () =>
      adjustAvisosForNoPhoneClients(
        propAvisos ?? shell?.avisos ?? [],
        noPhoneIds,
      ),
    [propAvisos, shell?.avisos, noPhoneIds],
  );
  const resolvedOrgName =
    propActiveOrgName ??
    shell?.activeOrganizationName ??
    resolvedOrgs.find((o) => o.id === resolvedOrgId)?.name ??
    "Mi empresa";
  const resolvedAllowedModules =
    propAllowedModules ?? shell?.allowedModules ?? [];
  const resolvedPlanLockedModules =
    propPlanLockedModules ?? shell?.planLockedModules ?? [];
  const canAccessConfig = propCanAccessConfig ?? shell?.canAccessConfig ?? true;
  const canAccessAcademy =
    propCanAccessAcademy ?? shell?.canAccessAcademy ?? true;

  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showAvisosPop, setShowAvisosPop] = useState(false);
  const [showAccountPop, setShowAccountPop] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [activeQuickFixAviso, setActiveQuickFixAviso] =
    useState<AvisoItem | null>(null);

  const dismissedKey = getDismissedAvisosKey(resolvedUser.id, resolvedOrgId);
  const [dismissedState, setDismissedState] = useState<{
    key: string;
    ids: string[];
  }>(() => ({
    key: dismissedKey,
    ids: readDismissedIds(dismissedKey),
  }));

  const dismissedIds = useMemo(
    () =>
      dismissedState.key === dismissedKey
        ? dismissedState.ids
        : readDismissedIds(dismissedKey),
    [dismissedState, dismissedKey],
  );

  const avisosRef = useRef<HTMLDivElement>(null);
  const bellButtonRef = useRef<HTMLButtonElement>(null);
  const helpButtonRef = useRef<HTMLButtonElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);

  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const effectiveDismissedIds = useMemo(
    () => (mounted ? dismissedIds : []),
    [mounted, dismissedIds],
  );

  const visibleAvisos = useMemo(
    () =>
      resolvedAvisos.filter((item) => !effectiveDismissedIds.includes(item.id)),
    [resolvedAvisos, effectiveDismissedIds],
  );
  const dismissedCount = resolvedAvisos.length - visibleAvisos.length;

  const groupedAvisos = useMemo(() => {
    const groups = new Map<string, AvisoItem[]>();
    for (const aviso of visibleAvisos) {
      const list = groups.get(aviso.moduleLabel) ?? [];
      list.push(aviso);
      groups.set(aviso.moduleLabel, list);
    }
    return Array.from(groups.entries());
  }, [visibleAvisos]);

  const fallbackCount = Math.max(
    0,
    Math.floor(Number.isFinite(notificationCount) ? notificationCount : 0),
  );
  const safeCount =
    resolvedAvisos.length > 0 ? visibleAvisos.length : fallbackCount;

  const persistDismissed = (nextIds: string[]) => {
    setDismissedState({ key: dismissedKey, ids: nextIds });
    try {
      window.localStorage.setItem(dismissedKey, JSON.stringify(nextIds));
    } catch {
      // Ignorar errores en modo privado restringido
    }
  };

  const handleDismissAviso = (id: string) => {
    if (dismissedIds.includes(id)) return;
    persistDismissed([...dismissedIds, id]);
  };

  const handleDismissAll = () => {
    const allIds = Array.from(
      new Set([...dismissedIds, ...resolvedAvisos.map((a) => a.id)]),
    );
    persistDismissed(allIds);
  };

  const handleRestoreDismissed = () => {
    persistDismissed([]);
  };

  // Atajos globales para Buscador (Ctrl/⌘ + K y /)
  useEffect(() => {
    const handleGlobalSearchShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        if (
          !showSearchModal &&
          (isEditableTarget(e.target) || hasOpenModalDialog())
        ) {
          return;
        }
        e.preventDefault();
        setShowAvisosPop(false);
        setShowAccountPop(false);
        setShowSearchModal((prev) => !prev);
        return;
      }

      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey
      ) {
        if (isEditableTarget(e.target) || hasOpenModalDialog()) return;
        e.preventDefault();
        setShowAvisosPop(false);
        setShowAccountPop(false);
        setShowSearchModal(true);
      }
    };

    document.addEventListener("keydown", handleGlobalSearchShortcut);
    return () =>
      document.removeEventListener("keydown", handleGlobalSearchShortcut);
  }, [showSearchModal]);

  // Cerrar popovers / ayuda con clic fuera o Escape
  useEffect(() => {
    if (!showAvisosPop && !showHelpModal && !showAccountPop) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        showAvisosPop &&
        avisosRef.current &&
        !avisosRef.current.contains(target)
      ) {
        setShowAvisosPop(false);
      }
      if (
        showAccountPop &&
        accountRef.current &&
        !accountRef.current.contains(target)
      ) {
        setShowAccountPop(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showHelpModal) {
        setShowHelpModal(false);
        helpButtonRef.current?.focus();
        return;
      }
      if (showAccountPop) {
        setShowAccountPop(false);
        accountButtonRef.current?.focus();
        return;
      }
      if (showAvisosPop) {
        setShowAvisosPop(false);
        bellButtonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showAvisosPop, showHelpModal, showAccountPop]);

  const firstName = userName.trim().split(" ")[0] || userName;

  let greetingText = "\u00A0";
  let dateFormatted = "\u00A0";

  if (mounted) {
    const now = new Date();
    const hour = now.getHours();
    const greeting =
      hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
    greetingText = `${greeting}, ${firstName}`;

    const weekday = new Intl.DateTimeFormat("es-PE", {
      weekday: "long",
    }).format(now);
    const day = now.getDate();
    const month = new Intl.DateTimeFormat("es-PE", { month: "long" }).format(
      now,
    );
    const capitalizedWeekday =
      weekday.charAt(0).toUpperCase() + weekday.slice(1);
    dateFormatted = `${capitalizedWeekday}, ${day} de ${month.toLowerCase()}`;
  }

  const breadcrumbParts = breadcrumb
    ? breadcrumb
        .split("›")
        .map((part) => part.trim())
        .filter(Boolean)
    : [];

  const appEnv = process.env.NEXT_PUBLIC_APP_ENV;
  const isPreviewOrStaging = appEnv === "staging" || appEnv === "preview";

  return (
    <>
      <header className="page-head border-line bg-surface-raised flex flex-nowrap items-center justify-between gap-3 border-b px-4 py-3 transition-colors min-[900px]:flex-wrap min-[900px]:gap-4 min-[900px]:px-6 min-[900px]:py-4">
        {/* Lado Izquierdo: Breadcrumb opcional, Título y Subtítulo Limpios */}
        <div className="flex min-w-0 flex-1 flex-col gap-1 min-[900px]:flex-initial">
          {breadcrumbParts.length > 0 && (
            <nav aria-label="Breadcrumb">
              <ol className="text-ink-muted flex flex-wrap items-center gap-1.5 text-[11px] font-semibold tracking-wide">
                {breadcrumbParts.map((part, idx) => {
                  const isLast = idx === breadcrumbParts.length - 1;
                  return (
                    <React.Fragment key={`${part}-${idx}`}>
                      {idx > 0 && <li aria-hidden="true">›</li>}
                      <li aria-current={isLast ? "page" : undefined}>{part}</li>
                    </React.Fragment>
                  );
                })}
              </ol>
            </nav>
          )}
          <div className="flex items-center gap-2">
            <h1 className="text-ink font-sans text-xl font-bold tracking-tight min-[900px]:text-2xl">
              {title}
            </h1>
            {isPreviewOrStaging && (
              <span className="bg-warning-soft text-warning-ink border-warning/30 rounded-full border px-2 py-0.5 font-mono text-[10px] font-extrabold tracking-wider uppercase">
                PRUEBAS
              </span>
            )}
          </div>
          <p className="text-ink-muted hidden max-w-xl text-xs leading-relaxed min-[900px]:block sm:text-sm">
            {subtitle}
          </p>
        </div>

        {/* Centro: Barra de búsqueda global */}
        <div className="hidden flex-1 justify-center min-[900px]:flex">
          <button
            type="button"
            onClick={() => setShowSearchModal(true)}
            aria-label="Buscar"
            title="Buscar en toda la Central (Ctrl + K)"
            className="border-line bg-surface-sunken text-ink-muted hover:border-primary hover:text-ink flex h-9 w-full max-w-xs cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 text-xs transition-colors"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Buscar...</span>
            </span>
            <kbd className="border-line bg-surface-raised text-ink-muted rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Lado Derecho: Saludo (Mi cuenta), Fecha y Grupo de Íconos */}
        <div className="ml-auto flex shrink-0 items-center gap-3">
          {/* Bloque de saludo con menú Mi cuenta */}
          <div ref={accountRef} className="relative hidden min-[900px]:block">
            <button
              ref={accountButtonRef}
              type="button"
              onClick={() => {
                setShowAvisosPop(false);
                setShowAccountPop((prev) => !prev);
              }}
              aria-expanded={showAccountPop}
              aria-haspopup="dialog"
              aria-label="Mi cuenta"
              title="Mi cuenta"
              className="hover:bg-surface-sunken mr-1 flex cursor-pointer flex-col items-end rounded-xl px-2 py-1 text-right leading-tight transition-colors"
            >
              <b className="text-ink text-xs font-bold">{greetingText}</b>
              <span className="text-ink-muted text-[11px] font-semibold whitespace-nowrap">
                {dateFormatted}
              </span>
            </button>

            {showAccountPop && (
              <AccountMenuPopover
                user={resolvedUser}
                userRole={userRole}
                companyName={resolvedOrgName}
                canAccessConfig={canAccessConfig}
                onClose={() => setShowAccountPop(false)}
                onOpenProfile={() => setShowProfileModal(true)}
                onOpenShortcuts={() => setShowShortcutsModal(true)}
              />
            )}
          </div>

          {/* Grupo de íconos */}
          <div className="flex flex-nowrap items-center gap-2">
            {/* 0. Botón Buscar en móvil (< 900px) */}
            <button
              type="button"
              onClick={() => setShowSearchModal(true)}
              aria-label="Buscar"
              title="Buscar en toda la Central"
              className="border-line bg-surface-raised text-ink hover:border-primary hover:bg-primary-soft hover:text-primary-ink flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border shadow-2xs transition-colors min-[900px]:hidden"
            >
              <Search className="h-4 w-4" strokeWidth={1.75} />
            </button>

            {/* 1. Ícono de ayuda "?" */}
            <button
              ref={helpButtonRef}
              type="button"
              onClick={() => {
                setShowAvisosPop(false);
                setShowAccountPop(false);
                setShowHelpModal(true);
              }}
              className="border-line bg-surface-raised text-ink hover:border-primary hover:bg-primary-soft hover:text-primary-ink relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border text-sm font-extrabold shadow-2xs transition-colors min-[900px]:h-9 min-[900px]:w-9 min-[900px]:rounded-full"
              title="Centro de ayuda"
              aria-label="Centro de ayuda"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            {/* 2. Ícono de campana con contador real */}
            <div ref={avisosRef} className="relative shrink-0">
              <button
                ref={bellButtonRef}
                type="button"
                onClick={() => {
                  setShowAccountPop(false);
                  setShowAvisosPop((prev) => !prev);
                }}
                aria-expanded={showAvisosPop}
                className="border-line bg-surface-raised text-ink hover:border-primary hover:bg-primary-soft hover:text-primary-ink relative flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border shadow-2xs transition-colors min-[900px]:h-9 min-[900px]:w-9 min-[900px]:rounded-full"
                title="Avisos y notificaciones"
                aria-label={
                  safeCount > 0 ? `Avisos: ${safeCount} por atender` : "Avisos"
                }
              >
                <Bell className="h-4 w-4" />
                {safeCount > 0 && (
                  <span className="bg-danger border-surface text-on-danger absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full border-2 px-1 text-[10px] font-extrabold tabular-nums">
                    {safeCount > 99 ? "99+" : String(safeCount)}
                  </span>
                )}
              </button>

              {/* Popover de Avisos */}
              {showAvisosPop && (
                <div
                  role="dialog"
                  aria-label="Avisos"
                  className="border-line bg-surface-raised shadow-2 animate-sc-in fixed inset-x-3 top-16 z-50 flex max-h-[80dvh] max-w-[calc(100vw-24px)] flex-col gap-3 rounded-2xl border p-4 sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-96"
                >
                  <div className="border-line flex items-center justify-between gap-2 border-b pb-2.5">
                    <div className="flex flex-col">
                      <b className="text-ink text-xs font-bold">Avisos</b>
                      <span className="text-ink-muted text-[11px] tabular-nums">
                        {safeCount > 0
                          ? `${safeCount} por atender`
                          : "Todo en orden"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {visibleAvisos.length > 0 && (
                        <button
                          type="button"
                          onClick={handleDismissAll}
                          className="text-primary-ink cursor-pointer text-[11px] font-bold hover:underline"
                        >
                          Marcar todos como listos
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowAvisosPop(false)}
                        className="text-ink-muted hover:text-ink hover:bg-surface-sunken cursor-pointer rounded-lg p-1"
                        aria-label="Cerrar avisos"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex max-h-80 flex-col gap-3 overflow-y-auto pr-0.5">
                    {groupedAvisos.length > 0 ? (
                      groupedAvisos.map(([moduleLabel, items]) => (
                        <div
                          key={moduleLabel}
                          className="flex flex-col gap-1.5"
                        >
                          <p className="text-ink-muted text-[10px] font-bold tracking-wider uppercase">
                            {moduleLabel}
                          </p>
                          {items.map((aviso) => {
                            const borderClass =
                              aviso.severity === "urgent"
                                ? "border-l-danger"
                                : aviso.severity === "warning"
                                  ? "border-l-warning"
                                  : "border-l-primary";
                            const badgeClass =
                              aviso.severity === "urgent"
                                ? "bg-danger-soft text-danger-ink"
                                : aviso.severity === "warning"
                                  ? "bg-warning-soft text-warning-ink"
                                  : "bg-primary-soft text-primary-ink";

                            return (
                              <div
                                key={aviso.id}
                                className={`border-line bg-surface flex items-stretch gap-2 rounded-xl border border-l-4 ${borderClass} p-2.5 transition-colors`}
                              >
                                {aviso.actionKind ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowAvisosPop(false);
                                      setActiveQuickFixAviso(aviso);
                                    }}
                                    className="hover:bg-surface-sunken/60 flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg p-0.5 text-left transition-colors"
                                  >
                                    <span
                                      className={`flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-extrabold tabular-nums ${badgeClass}`}
                                    >
                                      {aviso.count}
                                    </span>
                                    <span className="min-w-0 flex-1 leading-snug">
                                      <b className="text-ink block text-xs font-bold">
                                        {aviso.title}
                                      </b>
                                      <span className="text-ink-muted line-clamp-2 block text-[11px]">
                                        {aviso.description}
                                      </span>
                                    </span>
                                    <ChevronRight className="text-ink-muted h-3.5 w-3.5 shrink-0" />
                                  </button>
                                ) : (
                                  <Link
                                    href={aviso.href}
                                    onClick={() => setShowAvisosPop(false)}
                                    className="hover:bg-surface-sunken/60 flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-0.5 transition-colors"
                                  >
                                    <span
                                      className={`flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-extrabold tabular-nums ${badgeClass}`}
                                    >
                                      {aviso.count}
                                    </span>
                                    <span className="min-w-0 flex-1 leading-snug">
                                      <b className="text-ink block text-xs font-bold">
                                        {aviso.title}
                                      </b>
                                      <span className="text-ink-muted line-clamp-2 block text-[11px]">
                                        {aviso.description}
                                      </span>
                                    </span>
                                    <ChevronRight className="text-ink-muted h-3.5 w-3.5 shrink-0" />
                                  </Link>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDismissAviso(aviso.id)}
                                  aria-label={`Marcar como listo: ${aviso.title}`}
                                  title="Marcar como listo"
                                  className="border-line text-ink-muted hover:text-ink hover:bg-surface-sunken flex w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ))
                    ) : safeCount === 0 ? (
                      <div className="bg-surface-sunken/60 border-line rounded-xl border p-3 text-center">
                        <b className="text-ink block text-xs font-bold">
                          No tienes avisos pendientes
                        </b>
                        <p className="text-ink-muted mt-1 text-[11px] leading-relaxed">
                          Cuando haya servicios vencidos, por programar o
                          agendados para hoy, aparecerán aquí.
                        </p>
                      </div>
                    ) : (
                      <div className="border-l-primary bg-primary-soft/40 border-line rounded-xl border border-l-4 p-2.5 text-xs">
                        <b className="text-ink block">
                          Tienes {safeCount}{" "}
                          {safeCount === 1
                            ? "aviso por atender"
                            : "avisos por atender"}
                        </b>
                        <span className="text-ink-muted text-[11px]">
                          Revisa las alertas desde tu panel principal.
                        </span>
                      </div>
                    )}
                  </div>

                  {dismissedCount > 0 && (
                    <button
                      type="button"
                      onClick={handleRestoreDismissed}
                      className="text-primary-ink cursor-pointer text-center text-[11px] font-bold hover:underline"
                    >
                      Mostrar avisos ocultos ({dismissedCount})
                    </button>
                  )}

                  <div className="border-line flex flex-col gap-1.5 border-t pt-2">
                    <p className="text-ink-muted text-[10px] leading-relaxed">
                      Toca ✓ para ocultar un aviso ya atendido. Rojo: urgente ·
                      Ámbar: por atender · Azul: informativo.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAvisosPop(false)}
                      className="text-primary-ink cursor-pointer pt-0.5 text-center text-[11px] font-bold hover:underline"
                    >
                      Cerrar avisos
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Ícono de Comunidad (foco) */}
            <Link
              href="/dashboard/comunidad"
              className="border-line bg-surface-raised text-ink hover:border-primary hover:bg-primary-soft hover:text-primary-ink relative hidden h-9 w-9 cursor-pointer items-center justify-center rounded-full border shadow-2xs transition-colors min-[900px]:flex"
              title="Comunidad"
              aria-label="Comunidad"
            >
              <Lightbulb className="h-4 w-4" />
            </Link>

            {/* 4. Selector de tema claro / oscuro */}
            <div className="hidden min-[900px]:inline-flex">
              <ThemeToggle className="hover:border-primary! hover:bg-primary-soft! h-9! w-9! shadow-2xs" />
            </div>

            {/* 5. Ícono de engranaje (configuraciones — solo dueño/admin en escritorio) */}
            {canAccessConfig && (
              <Link
                href="/dashboard/configuraciones"
                className="border-line bg-surface-raised text-ink hover:border-primary hover:bg-primary-soft hover:text-primary-ink hidden h-9 w-9 cursor-pointer items-center justify-center rounded-full border shadow-2xs transition-colors min-[900px]:inline-flex"
                title="Configuraciones"
                aria-label="Configuraciones"
              >
                <Settings className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Modal Centro de Ayuda */}
      {showHelpModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="help-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowHelpModal(false);
          }}
          className="animate-sc-in bg-ink/45 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
        >
          <div className="bg-surface-raised border-line shadow-2 relative flex w-full max-w-md flex-col gap-4 rounded-2xl border p-6">
            <div className="border-line flex items-center justify-between border-b pb-3">
              <div className="text-primary-ink flex items-center gap-2">
                <HelpCircle className="h-5 w-5" />
                <h3
                  id="help-modal-title"
                  className="text-ink text-base font-bold"
                >
                  Centro de Ayuda Vittkly
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="text-ink-muted hover:text-ink hover:bg-surface-sunken cursor-pointer rounded-lg p-1"
                aria-label="Cerrar modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-ink-muted text-xs leading-relaxed">
              Consulta las guías de uso de tu perfil (<b>{userRole}</b>),
              aprende a configurar tarifarios y resuelve dudas operativas.
            </p>
            {canAccessAcademy && (
              <div className="flex flex-col gap-2">
                <Link
                  href="/dashboard/academia"
                  onClick={() => setShowHelpModal(false)}
                  className="border-line bg-surface hover:bg-primary-soft hover:border-primary text-ink group flex items-center justify-between rounded-xl border p-3 text-xs font-semibold transition-colors"
                >
                  <span>Manuales del perfil y Academy</span>
                  <ExternalLink className="text-primary-ink h-3.5 w-3.5" />
                </Link>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="bg-primary text-on-primary hover:bg-primary-hover mt-2 min-h-[36px] cursor-pointer rounded-xl text-xs font-bold transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      <GlobalSearchModal
        isOpen={showSearchModal}
        onClose={() => setShowSearchModal(false)}
        userId={resolvedUser.id}
        empresaId={resolvedOrgId}
        allowedModules={resolvedAllowedModules}
        planLockedModules={resolvedPlanLockedModules}
        canAccessConfig={canAccessConfig}
      />

      <MyProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        user={resolvedUser}
        userRole={userRole}
        companyName={resolvedOrgName}
        organizations={resolvedOrgs}
      />

      <KeyboardShortcutsModal
        isOpen={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
      />

      <ClientAvisoQuickFixModal
        aviso={activeQuickFixAviso}
        empresaId={resolvedOrgId}
        onClose={() => setActiveQuickFixAviso(null)}
        onUpdated={() => router.refresh()}
      />
    </>
  );
}

export default DashboardHeader;
