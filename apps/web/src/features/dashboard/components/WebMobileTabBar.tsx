"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRightLeft,
  ExternalLink,
  HelpCircle,
  Keyboard,
  LayoutGrid,
  Lightbulb,
  Lock,
  LogOut,
  Settings,
  User,
  Users,
  X,
} from "lucide-react";
import {
  CANONICAL_MODULES,
  CANONICAL_PROCESSES,
  type CanonicalModuleCode,
  type CanonicalModuleMeta,
  type ProcessKey,
} from "@vittkly/shared";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { logoutAction } from "@/features/auth/actions/auth.actions";
import type { UserOrganization } from "@/features/tenants/types/tenants.types";
import type { PlanLockedModule } from "../services/modules.service";
import { KeyboardShortcutsModal } from "./KeyboardShortcutsModal";
import { DashboardModuleIcon } from "./module-icons";
import { MyProfileModal } from "./MyProfileModal";

export interface WebMobileTabBarProps {
  allowedModules?: CanonicalModuleCode[];
  planLockedModules?: PlanLockedModule[];
  moduleCounters?: Partial<Record<CanonicalModuleCode, number>>;
  canAccessConfig?: boolean;
  canAccessAcademy?: boolean;
  organizations?: UserOrganization[];
  activeOrganizationId?: string;
  pendingInvitationsCount?: number;
  user?: {
    nombre: string;
    correo: string;
    documento?: string | null;
  };
  activeProfile?: {
    nombre: string;
    codigo: string;
    esPropietario?: boolean;
  };
}

const DEFAULT_MOBILE_ORDER: CanonicalModuleCode[] = [
  "dashboard",
  "calendario",
  "trabajos",
  "clientes",
];

const TECNICO_MOBILE_ORDER: CanonicalModuleCode[] = [
  "tiempo",
  "calendario",
  "trabajos",
  "inventario",
  "clientes",
  "dashboard",
];

const NON_KEYBOARD_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "submit",
  "button",
  "hidden",
  "file",
  "reset",
  "image",
]);

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (target as HTMLInputElement).type?.toLowerCase() || "text";
    return !NON_KEYBOARD_INPUT_TYPES.has(type);
  }
  return false;
}

export function WebMobileTabBar({
  allowedModules = [],
  planLockedModules = [],
  moduleCounters = {},
  canAccessConfig = false,
  canAccessAcademy = true,
  organizations = [],
  activeOrganizationId,
  pendingInvitationsCount = 0,
  user,
  activeProfile,
}: WebMobileTabBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [prevPathname, setPrevPathname] = useState(pathname);
  const [showMore, setShowMore] = useState(false);
  const [showAccountPanel, setShowAccountPanel] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setShowMore(false);
    setShowAccountPanel(false);
    setDragOffsetY(0);
    setIsKeyboardOpen(false);
  }

  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const pushedHistoryRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);
  const touchDeltaYRef = useRef(0);

  const openMoreDrawer = useCallback(() => {
    setShowAccountPanel(false);
    setShowMore(true);
    if (typeof window !== "undefined" && !pushedHistoryRef.current) {
      window.history.pushState({ mobileMoreOpen: true }, "");
      pushedHistoryRef.current = true;
    }
  }, []);

  const closeMoreDrawer = useCallback(
    (restoreFocus = false, skipHistoryBack = false) => {
      setShowMore(false);
      setShowAccountPanel(false);
      setDragOffsetY(0);
      if (!skipHistoryBack && pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        window.history.back();
      } else if (skipHistoryBack) {
        pushedHistoryRef.current = false;
      }
      if (restoreFocus) {
        moreButtonRef.current?.focus();
      }
    },
    [],
  );

  // Cerrar con Escape (ayuda o cajón Más) y soportar botón Atrás del navegador (popstate)
  useEffect(() => {
    if (!showMore && !showHelpModal) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showHelpModal) {
        setShowHelpModal(false);
        return;
      }
      if (showMore) {
        closeMoreDrawer(true);
      }
    };

    const handlePopState = () => {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        setShowMore(false);
        setShowAccountPanel(false);
        setDragOffsetY(0);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("popstate", handlePopState);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("popstate", handlePopState);
    };
  }, [showMore, showHelpModal, closeMoreDrawer]);

  // Ocultar barra inferior cuando se abre el teclado virtual (focusin/focusout + visualViewport)
  useEffect(() => {
    let inputFocused = false;
    let viewportShrunk = false;

    const syncKeyboardState = () => {
      setIsKeyboardOpen(inputFocused || viewportShrunk);
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (isEditableElement(e.target)) {
        inputFocused = true;
        syncKeyboardState();
      }
    };

    const handleFocusOut = (e: FocusEvent) => {
      if (isEditableElement(e.relatedTarget)) {
        inputFocused = true;
      } else {
        inputFocused = false;
      }
      syncKeyboardState();
    };

    const handleViewportResize = () => {
      inputFocused = isEditableElement(document.activeElement);
      const vv = window.visualViewport;
      viewportShrunk = vv ? vv.height < window.innerHeight * 0.78 : false;
      syncKeyboardState();
    };

    const handleWindowReset = () => {
      inputFocused = false;
      viewportShrunk = false;
      syncKeyboardState();
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    window.visualViewport?.addEventListener("resize", handleViewportResize);
    window.addEventListener("blur", handleWindowReset);
    window.addEventListener("pagehide", handleWindowReset);

    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      window.visualViewport?.removeEventListener(
        "resize",
        handleViewportResize,
      );
      window.removeEventListener("blur", handleWindowReset);
      window.removeEventListener("pagehide", handleWindowReset);
    };
  }, []);

  // Limpiar ref de historial al cambiar de ruta (pathname)
  useEffect(() => {
    pushedHistoryRef.current = false;
  }, [pathname]);

  const handleDrawerLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
      setShowMore(false);
      setShowAccountPanel(false);
      setDragOffsetY(0);
      if (pushedHistoryRef.current) {
        e.preventDefault();
        pushedHistoryRef.current = false;
        router.replace(href);
      }
    },
    [router],
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    const clientY = e.touches[0]?.clientY;
    if (typeof clientY !== "number") return;
    touchStartYRef.current = clientY;
    touchDeltaYRef.current = 0;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const clientY = e.touches[0]?.clientY;
    if (typeof clientY !== "number") return;
    const delta = Math.max(0, clientY - touchStartYRef.current);
    touchDeltaYRef.current = delta;
    setDragOffsetY(delta);
  };

  const handleTouchEnd = () => {
    const delta = touchDeltaYRef.current;
    touchStartYRef.current = null;
    touchDeltaYRef.current = 0;
    if (delta >= 80) {
      closeMoreDrawer(false);
    } else {
      setDragOffsetY(0);
    }
  };

  const allowedSet = new Set(allowedModules);
  const lockedMap = new Map<CanonicalModuleCode, PlanLockedModule>();
  for (const item of planLockedModules) {
    if (!allowedSet.has(item.codigo)) {
      lockedMap.set(item.codigo, item);
    }
  }

  const isTecnico =
    activeProfile?.codigo?.toLowerCase().includes("tecnico") ?? false;
  const preferredOrder = isTecnico
    ? TECNICO_MOBILE_ORDER
    : DEFAULT_MOBILE_ORDER;

  const selectedModules = CANONICAL_MODULES.filter((m) =>
    allowedSet.has(m.code),
  ).sort((a, b) => {
    const idxA = preferredOrder.indexOf(a.code);
    const idxB = preferredOrder.indexOf(b.code);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.orden - b.orden;
  });

  if (
    selectedModules.length === 0 &&
    lockedMap.size === 0 &&
    !canAccessConfig
  ) {
    return null;
  }

  const primaryModules = selectedModules.slice(0, 4);
  const primaryCodeSet = new Set(primaryModules.map((m) => m.code));
  const remainingModules = CANONICAL_MODULES.filter(
    (m) =>
      (allowedSet.has(m.code) && !primaryCodeSet.has(m.code)) ||
      lockedMap.has(m.code),
  );

  const isModuleActive = (mod: CanonicalModuleMeta) => {
    if (mod.href === "/dashboard") {
      return pathname === "/dashboard" || pathname === "/dashboard/";
    }
    return pathname === mod.href || pathname.startsWith(`${mod.href}/`);
  };

  const isConfigActive = pathname.startsWith("/dashboard/configuraciones");
  const isComunidadActive = pathname.startsWith("/dashboard/comunidad");
  const isAnyPrimaryActive = primaryModules.some((m) => isModuleActive(m));
  const isMoreActive =
    showMore ||
    (!isAnyPrimaryActive &&
      (isConfigActive ||
        isComunidadActive ||
        remainingModules.some((m) => isModuleActive(m))));

  const remainingRootModules = remainingModules.filter(
    (m) => m.process === "root",
  );
  const remainingProcessGroups: Array<{
    key: Exclude<ProcessKey, "root"> | "general";
    label: string;
    items: CanonicalModuleMeta[];
  }> = CANONICAL_PROCESSES.map((proc) => ({
    key: proc.key,
    label: proc.label,
    items: remainingModules.filter((m) => m.process === proc.key),
  })).filter((g) => g.items.length > 0);

  if (remainingRootModules.length > 0) {
    remainingProcessGroups.push({
      key: "general",
      label: "General",
      items: remainingRootModules,
    });
  }

  const activeOrg =
    organizations.find((o) => o.id === activeOrganizationId) ||
    organizations[0];
  const activeCompanyName = activeOrg?.name || "Mi empresa";
  const activeRoleName =
    activeProfile?.nombre || activeOrg?.roleName || "Colaborador";
  const userName = user?.nombre?.trim() || "Usuario";
  const userInitial = userName.charAt(0).toUpperCase() || "U";

  return (
    <>
      {!isKeyboardOpen && (
        <nav
          aria-label="Navegación móvil"
          className="border-line bg-surface-raised/95 fixed right-0 bottom-0 left-0 z-40 flex min-h-16 w-full items-center justify-around border-t pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-lg transition-colors min-[900px]:hidden"
        >
          {primaryModules.map((mod) => {
            const active = isModuleActive(mod) && !showMore;
            const count = moduleCounters[mod.code] ?? 0;
            const displayLabel =
              isTecnico && mod.code === "tiempo" ? "Mi jornada" : mod.label;

            return (
              <Link
                key={mod.code}
                href={mod.href}
                onClick={(e) => handleDrawerLinkClick(e, mod.href)}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[44px] min-w-0 flex-1 flex-col items-center justify-center gap-1 py-1 text-center transition-all ${
                  active
                    ? "text-primary-ink font-bold"
                    : "text-ink-muted hover:text-ink font-medium"
                }`}
              >
                <div
                  className={`relative flex h-8 w-8 items-center justify-center rounded-xl transition-all ${
                    active
                      ? "bg-primary-soft text-primary-ink"
                      : "text-ink-muted"
                  }`}
                >
                  <DashboardModuleIcon
                    iconKey={mod.iconKey}
                    className="h-4 w-4"
                    strokeWidth={1.75}
                  />
                  {count > 0 && (
                    <span className="bg-primary text-on-primary border-surface-raised absolute -top-1 -right-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full border px-1 font-mono text-[9px] font-extrabold tabular-nums">
                      {count > 99 ? "99+" : count}
                      <span className="sr-only"> pendientes</span>
                    </span>
                  )}
                </div>
                <span className="max-w-[64px] truncate text-[10px] leading-none tracking-tight">
                  {displayLabel}
                </span>
              </Link>
            );
          })}

          <button
            ref={moreButtonRef}
            type="button"
            onClick={() => {
              if (showMore) {
                closeMoreDrawer(true);
              } else {
                openMoreDrawer();
              }
            }}
            aria-expanded={showMore}
            aria-controls="mobile-more-drawer"
            aria-current={isMoreActive ? "page" : undefined}
            className={`flex min-h-[44px] min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 py-1 text-center transition-all ${
              isMoreActive
                ? "text-primary-ink font-bold"
                : "text-ink-muted hover:text-ink font-medium"
            }`}
          >
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-xl transition-all ${
                isMoreActive
                  ? "bg-primary-soft text-primary-ink"
                  : "text-ink-muted"
              }`}
            >
              <LayoutGrid className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <span className="max-w-[64px] truncate text-[10px] leading-none tracking-tight">
              Más
            </span>
          </button>
        </nav>
      )}

      {showMore && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) closeMoreDrawer(true);
          }}
          className="nv-mas bg-ink/45 fixed inset-0 z-50 flex flex-col justify-end backdrop-blur-xs min-[900px]:hidden"
        >
          <div
            id="mobile-more-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={showAccountPanel ? "Mi cuenta" : "Más módulos"}
            style={
              dragOffsetY > 0
                ? { transform: `translateY(${dragOffsetY}px)` }
                : undefined
            }
            className="nv-mas-c border-line bg-surface-raised shadow-2 flex max-h-[82dvh] flex-col gap-4 overflow-y-auto overscroll-contain rounded-t-3xl border-t px-4 pt-3 pb-[calc(2rem+env(safe-area-inset-bottom))] transition-transform"
          >
            {/* Drag handle con gesto swipe-down */}
            <div
              data-testid="mobile-more-drag-handle"
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="flex cursor-grab touch-none items-center justify-center py-1.5"
            >
              <div
                aria-hidden="true"
                className="bg-line-strong/40 h-1 w-10 shrink-0 rounded-full"
              />
            </div>

            {showAccountPanel ? (
              <div className="flex flex-col gap-4">
                <div className="border-line flex items-center justify-between gap-2 border-b pb-2.5">
                  <button
                    type="button"
                    onClick={() => setShowAccountPanel(false)}
                    className="text-ink hover:bg-surface-sunken flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Volver</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => closeMoreDrawer(true)}
                    aria-label="Cerrar menú Más"
                    className="text-ink-muted hover:bg-surface-sunken hover:text-ink flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Tarjeta de usuario */}
                <div className="border-line bg-surface flex items-center gap-3 rounded-2xl border p-3.5">
                  <div className="bg-primary text-on-primary flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-base font-extrabold">
                    {userInitial}
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <b className="text-ink block truncate text-sm font-bold">
                      {userName}
                    </b>
                    {user?.correo && (
                      <span className="text-ink-muted block truncate text-xs">
                        {user.correo}
                      </span>
                    )}
                    <span className="text-ink-muted mt-0.5 block truncate text-xs font-medium">
                      {activeRoleName} en {activeCompanyName}
                    </span>
                  </div>
                </div>

                {/* Acciones de cuenta */}
                <div className="border-line bg-surface divide-line flex flex-col divide-y overflow-hidden rounded-2xl border">
                  <button
                    type="button"
                    onClick={() => {
                      closeMoreDrawer(false, true);
                      setShowProfileModal(true);
                    }}
                    className="text-ink hover:bg-surface-sunken flex min-h-[44px] w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-xs font-semibold transition-colors"
                  >
                    <User
                      className="text-ink-muted h-4 w-4 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span className="min-w-0 leading-tight">
                      <span className="block font-bold">Mi perfil</span>
                      <span className="text-ink-muted block text-[11px] font-normal">
                        Tus datos y tus empresas
                      </span>
                    </span>
                  </button>

                  {canAccessConfig && (
                    <Link
                      href="/dashboard/configuraciones/seguridad"
                      onClick={(e) =>
                        handleDrawerLinkClick(
                          e,
                          "/dashboard/configuraciones/seguridad",
                        )
                      }
                      className="text-ink hover:bg-surface-sunken flex min-h-[44px] items-center gap-3 px-4 py-3 text-xs font-semibold transition-colors"
                    >
                      <Lock
                        className="text-ink-muted h-4 w-4 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span className="min-w-0 leading-tight">
                        <span className="block font-bold">Seguridad</span>
                        <span className="text-ink-muted block text-[11px] font-normal">
                          Verificación en 2 pasos y sesiones
                        </span>
                      </span>
                    </Link>
                  )}

                  <Link
                    href="/accesos?stay=1"
                    prefetch={false}
                    onClick={(e) => handleDrawerLinkClick(e, "/accesos?stay=1")}
                    className="text-ink hover:bg-surface-sunken flex min-h-[44px] items-center justify-between gap-3 px-4 py-3 text-xs font-semibold transition-colors"
                  >
                    <span className="flex items-center gap-3">
                      <ArrowRightLeft
                        className="text-ink-muted h-4 w-4 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span>Cambiar de empresa</span>
                    </span>
                    {pendingInvitationsCount > 0 && (
                      <span className="bg-primary text-on-primary rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums">
                        {pendingInvitationsCount}
                      </span>
                    )}
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      closeMoreDrawer(false, true);
                      setShowShortcutsModal(true);
                    }}
                    className="text-ink hover:bg-surface-sunken flex min-h-[44px] w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-xs font-semibold transition-colors"
                  >
                    <Keyboard
                      className="text-ink-muted h-4 w-4 shrink-0"
                      strokeWidth={1.75}
                    />
                    <span>Atajos de teclado</span>
                  </button>

                  <div className="flex min-h-[44px] items-center justify-between gap-3 px-4 py-2">
                    <span className="text-ink text-xs font-semibold">
                      Tema claro / oscuro
                    </span>
                    <ThemeToggle className="h-9! w-9!" />
                  </div>

                  <form action={logoutAction}>
                    <button
                      type="submit"
                      className="text-danger-ink hover:bg-danger-soft/40 flex min-h-[44px] w-full cursor-pointer items-center gap-3 px-4 py-3 text-left text-xs font-semibold transition-colors"
                    >
                      <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span>Cerrar sesión</span>
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              <>
                {/* Header */}
                <div className="border-line flex items-center justify-between gap-3 border-b pb-2.5">
                  <div className="min-w-0">
                    <b className="text-ink block truncate text-sm font-bold">
                      {activeCompanyName}
                    </b>
                    <span className="text-ink-muted block truncate text-[11px] font-semibold">
                      Perfil: {activeRoleName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => closeMoreDrawer(true)}
                    aria-label="Cerrar menú Más"
                    className="text-ink-muted hover:bg-surface-sunken hover:text-ink flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Módulos restantes agrupados por proceso */}
                {remainingProcessGroups.map((group) => (
                  <div key={group.label} className="flex flex-col gap-2">
                    <p className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
                      {group.label}
                    </p>
                    <div className="nv-mas-grid grid grid-cols-3 gap-2">
                      {group.items.map((mod) => {
                        const active = isModuleActive(mod);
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
                            onClick={(e) =>
                              handleDrawerLinkClick(
                                e,
                                lockedInfo?.href ?? mod.href,
                              )
                            }
                            className={`relative flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-2 text-center text-xs leading-tight font-semibold transition-colors ${
                              active
                                ? "border-primary bg-primary-soft text-primary-ink font-bold"
                                : lockedInfo
                                  ? "border-line bg-surface text-ink-muted hover:text-ink hover:bg-surface-sunken"
                                  : "border-line bg-surface text-ink hover:bg-surface-sunken"
                            }`}
                          >
                            {lockedInfo ? (
                              <span
                                aria-hidden="true"
                                className="bg-warning-soft text-warning-ink border-warning/30 absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full border"
                              >
                                <Lock className="h-2.5 w-2.5" strokeWidth={2} />
                              </span>
                            ) : (
                              modCount > 0 && (
                                <span className="bg-primary text-on-primary absolute top-1.5 right-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold tabular-nums">
                                  {modCount > 99 ? "99+" : modCount}
                                  <span className="sr-only"> pendientes</span>
                                </span>
                              )
                            )}
                            <DashboardModuleIcon
                              iconKey={mod.iconKey}
                              className="h-5 w-5 shrink-0"
                              strokeWidth={1.75}
                            />
                            <span className="line-clamp-2 wrap-break-word">
                              {mod.label}
                            </span>
                            {!lockedInfo && mod.isPronto && (
                              <span className="border-line bg-surface-raised text-ink-muted rounded-full border px-1.5 py-0.5 text-[10px] font-bold">
                                Pronto
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {/* CUENTA Y AYUDA */}
                <div className="flex flex-col gap-2">
                  <p className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
                    CUENTA Y AYUDA
                  </p>

                  <div className="nv-mas-grid grid grid-cols-3 gap-2">
                    {canAccessConfig && (
                      <Link
                        href="/dashboard/configuraciones"
                        onClick={(e) =>
                          handleDrawerLinkClick(e, "/dashboard/configuraciones")
                        }
                        className={`flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-2 text-center text-xs leading-tight font-semibold transition-colors ${
                          isConfigActive
                            ? "border-primary bg-primary-soft text-primary-ink font-bold"
                            : "border-line bg-surface text-ink hover:bg-surface-sunken"
                        }`}
                      >
                        <Settings
                          className="h-5 w-5 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span className="line-clamp-2 wrap-break-word">
                          Configuraciones
                        </span>
                      </Link>
                    )}

                    <Link
                      href="/dashboard/comunidad"
                      onClick={(e) =>
                        handleDrawerLinkClick(e, "/dashboard/comunidad")
                      }
                      className={`flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-2 text-center text-xs leading-tight font-semibold transition-colors ${
                        isComunidadActive
                          ? "border-primary bg-primary-soft text-primary-ink font-bold"
                          : "border-line bg-surface text-ink hover:bg-surface-sunken"
                      }`}
                    >
                      <Lightbulb
                        className="h-5 w-5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span className="line-clamp-2 wrap-break-word">
                        Comunidad
                      </span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => setShowHelpModal(true)}
                      className="border-line bg-surface text-ink hover:bg-surface-sunken flex min-h-[76px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-2 text-center text-xs leading-tight font-semibold transition-colors"
                    >
                      <HelpCircle
                        className="h-5 w-5 shrink-0"
                        strokeWidth={1.75}
                      />
                      <span className="line-clamp-2 wrap-break-word">
                        Ayuda
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowAccountPanel(true)}
                      className="border-line bg-surface text-ink hover:bg-surface-sunken relative flex min-h-[76px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border px-1.5 py-2 text-center text-xs leading-tight font-semibold transition-colors"
                    >
                      <Users className="h-5 w-5 shrink-0" strokeWidth={1.75} />
                      <span className="line-clamp-2 wrap-break-word">
                        Mi cuenta
                      </span>
                      {pendingInvitationsCount > 0 && (
                        <span className="bg-primary text-on-primary absolute top-1.5 right-1.5 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold tabular-nums">
                          {pendingInvitationsCount}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Modal Centro de Ayuda (abierto desde Ayuda en Más) */}
      {showHelpModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-help-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowHelpModal(false);
          }}
          className="animate-sc-in bg-ink/45 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs min-[900px]:hidden"
        >
          <div className="bg-surface-raised border-line shadow-2 relative flex w-full max-w-md flex-col gap-4 rounded-2xl border p-6">
            <div className="border-line flex items-center justify-between border-b pb-3">
              <div className="text-primary-ink flex items-center gap-2">
                <HelpCircle className="h-5 w-5" />
                <h3
                  id="mobile-help-modal-title"
                  className="text-ink text-base font-bold"
                >
                  Centro de Ayuda Vittkly
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="text-ink-muted hover:text-ink hover:bg-surface-sunken flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg p-1"
                aria-label="Cerrar modal de ayuda"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-ink-muted text-xs leading-relaxed">
              Consulta las guías de uso de tu perfil (<b>{activeRoleName}</b>),
              aprende a configurar tarifarios y resuelve dudas operativas.
            </p>
            {canAccessAcademy && (
              <div className="flex flex-col gap-2">
                <Link
                  href="/dashboard/academia"
                  onClick={(e) => {
                    setShowHelpModal(false);
                    handleDrawerLinkClick(e, "/dashboard/academia");
                  }}
                  className="border-line bg-surface hover:bg-primary-soft hover:border-primary text-ink flex min-h-[44px] items-center justify-between rounded-xl border p-3 text-xs font-semibold transition-colors"
                >
                  <span>Manuales del perfil y Academy</span>
                  <ExternalLink className="text-primary-ink h-3.5 w-3.5" />
                </Link>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="bg-primary text-on-primary hover:bg-primary-hover mt-2 min-h-[44px] cursor-pointer rounded-xl text-xs font-bold transition-colors"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      <MyProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        user={{
          nombre: userName,
          correo: user?.correo ?? "",
          documento: user?.documento ?? null,
        }}
        userRole={activeRoleName}
        companyName={activeCompanyName}
        organizations={organizations}
      />

      <KeyboardShortcutsModal
        isOpen={showShortcutsModal}
        onClose={() => setShowShortcutsModal(false)}
      />
    </>
  );
}

export default WebMobileTabBar;
