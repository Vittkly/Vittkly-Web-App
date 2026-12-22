import React from "react";
import Link from "next/link";
import { Building2, Compass, ShieldCheck, Users } from "lucide-react";

export interface EmptyDashboardWelcomeViewProps {
  companyName: string;
  userName: string;
  profileName: string;
  canAccessConfig: boolean;
}

export function EmptyDashboardWelcomeView({
  companyName,
  userName,
  profileName,
  canAccessConfig,
}: EmptyDashboardWelcomeViewProps) {
  return (
    <div className="flex w-full flex-1 flex-col gap-6 p-4 transition-colors sm:p-6 lg:p-8">
      <section
        aria-labelledby="empty-dashboard-heading"
        className="border-line bg-surface-raised flex w-full flex-col gap-5 rounded-2xl border p-6 shadow-xs sm:p-8"
      >
        <div className="border-line flex flex-col gap-3.5 border-b pb-5 sm:flex-row sm:items-start sm:gap-4">
          <div className="bg-primary-soft text-primary-ink border-primary/20 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border">
            <Compass
              className="h-5 w-5"
              strokeWidth={1.85}
              aria-hidden="true"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
              {companyName} · Perfil: {profileName}
            </span>
            <h2
              id="empty-dashboard-heading"
              className="text-ink font-sans text-lg font-extrabold tracking-tight sm:text-xl"
            >
              Bienvenido, {userName}
            </h2>
            <p className="text-ink-muted text-xs leading-relaxed sm:text-sm">
              {canAccessConfig
                ? "Tu Central de Servicios está lista. Mientras no tengas módulos operativos habilitados, este será tu punto de partida."
                : "Tu perfil aún no tiene módulos operativos habilitados. Contacta al administrador de tu empresa para solicitar acceso."}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          {canAccessConfig ? (
            <>
              <Link
                href="/dashboard/configuraciones/usuarios-perfiles"
                className="bg-primary hover:bg-primary-hover text-on-primary focus-visible:outline-focus inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto"
              >
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Usuarios y perfiles</span>
              </Link>
              <Link
                href="/dashboard/configuraciones/empresa"
                className="border-line bg-surface-sunken hover:bg-surface text-ink focus-visible:outline-focus inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto"
              >
                <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Configurar empresa</span>
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/accesos"
                className="bg-primary hover:bg-primary-hover text-on-primary focus-visible:outline-focus inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto"
              >
                <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Cambiar de empresa</span>
              </Link>
              <Link
                href="/dashboard/configuraciones/seguridad"
                className="border-line bg-surface-sunken hover:bg-surface text-ink focus-visible:outline-focus inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Seguridad de cuenta</span>
              </Link>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export default EmptyDashboardWelcomeView;
