"use client";

import React from "react";
import Link from "next/link";
import { ArrowRightLeft, Keyboard, Lock, Power, User } from "lucide-react";
import { logoutAction } from "@/features/auth/actions/auth.actions";
import type { DashboardShellUser } from "./DashboardShellContext";

export interface AccountMenuPopoverProps {
  user: Pick<DashboardShellUser, "nombre" | "correo">;
  userRole: string;
  companyName: string;
  canAccessConfig: boolean;
  onClose: () => void;
  onOpenProfile: () => void;
  onOpenShortcuts: () => void;
}

export function AccountMenuPopover({
  user,
  userRole,
  companyName,
  canAccessConfig,
  onClose,
  onOpenProfile,
  onOpenShortcuts,
}: AccountMenuPopoverProps) {
  const displayName = user.nombre?.trim() || "Usuario";
  const initial = displayName.charAt(0).toUpperCase() || "U";

  return (
    <div
      role="dialog"
      aria-label="Mi cuenta"
      className="border-line bg-surface-raised shadow-2 animate-sc-in absolute top-full right-0 z-50 mt-2 flex w-72 flex-col overflow-hidden rounded-2xl border p-2"
    >
      {/* Cabecera de cuenta */}
      <div className="border-line flex items-center gap-3 border-b px-2.5 pt-2 pb-3">
        <div className="bg-primary text-on-primary flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold">
          {initial}
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <b className="text-ink block truncate text-xs font-bold">
            {displayName}
          </b>
          {user.correo && (
            <span className="text-ink-muted block truncate text-[11px]">
              {user.correo}
            </span>
          )}
          <span className="text-ink-muted mt-0.5 block truncate text-[11px] font-medium">
            {userRole} en {companyName}
          </span>
        </div>
      </div>

      {/* Acciones */}
      <div className="flex flex-col gap-0.5 py-1.5">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenProfile();
          }}
          className="text-ink hover:bg-surface-sunken flex min-h-[40px] w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors"
        >
          <User
            className="text-ink-muted h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span className="min-w-0 leading-tight">
            <span className="block text-xs font-bold">Mi perfil</span>
            <span className="text-ink-muted block text-[11px]">
              Tus datos y tus empresas
            </span>
          </span>
        </button>

        {canAccessConfig && (
          <Link
            href="/dashboard/configuraciones/seguridad"
            onClick={onClose}
            className="text-ink hover:bg-surface-sunken flex min-h-[40px] w-full items-center gap-3 rounded-xl px-2.5 py-2 transition-colors"
          >
            <Lock
              className="text-ink-muted h-4 w-4 shrink-0"
              strokeWidth={1.75}
            />
            <span className="min-w-0 leading-tight">
              <span className="block text-xs font-bold">Seguridad</span>
              <span className="text-ink-muted block text-[11px]">
                Verificación en 2 pasos y sesiones
              </span>
            </span>
          </Link>
        )}

        <Link
          href="/accesos?stay=1"
          prefetch={false}
          onClick={onClose}
          className="text-ink hover:bg-surface-sunken flex min-h-[40px] w-full items-center gap-3 rounded-xl px-2.5 py-2 text-xs font-bold transition-colors"
        >
          <ArrowRightLeft
            className="text-ink-muted h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>Cambiar de empresa</span>
        </Link>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenShortcuts();
          }}
          className="text-ink hover:bg-surface-sunken flex min-h-[40px] w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition-colors"
        >
          <Keyboard
            className="text-ink-muted h-4 w-4 shrink-0"
            strokeWidth={1.75}
          />
          <span>Atajos de teclado</span>
        </button>
      </div>

      {/* Cerrar sesión */}
      <div className="border-line border-t pt-1.5">
        <form action={logoutAction}>
          <button
            type="submit"
            className="text-danger-ink hover:bg-danger-soft/40 flex min-h-[40px] w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition-colors"
          >
            <Power className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Cerrar sesión</span>
          </button>
        </form>
      </div>
    </div>
  );
}
