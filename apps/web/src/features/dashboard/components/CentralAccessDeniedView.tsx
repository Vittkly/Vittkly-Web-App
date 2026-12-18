import React from "react";
import Link from "next/link";
import { ArrowLeft, Building2, ShieldAlert } from "lucide-react";
import { DashboardHeader } from "./DashboardHeader";

export interface CentralAccessDeniedViewProps {
  title?: string;
  message?: string;
  backHref?: string;
  backLabel?: string;
  userName?: string;
  userRole?: string;
  canAccessConfig?: boolean;
  canAccessAcademy?: boolean;
  includeHeader?: boolean;
}

export function CentralAccessDeniedView({
  title = "No tienes permiso para ver esta página",
  message = "Tu perfil actual no cuenta con los permisos necesarios para acceder a este recurso. Si necesitas acceso, comunícate con el administrador de tu empresa.",
  backHref = "/dashboard",
  backLabel = "Volver al Inicio",
  userName,
  userRole,
  canAccessConfig,
  canAccessAcademy,
  includeHeader = true,
}: CentralAccessDeniedViewProps) {
  return (
    <div className="flex min-h-full flex-1 flex-col transition-colors">
      {includeHeader && (
        <DashboardHeader
          title="Sin permiso"
          subtitle=""
          userName={userName}
          userRole={userRole}
          canAccessConfig={canAccessConfig}
          canAccessAcademy={canAccessAcademy}
        />
      )}

      <div className="flex w-full flex-1 flex-col gap-6 p-4 transition-colors sm:p-6 lg:p-8">
        <section
          aria-labelledby="access-denied-heading"
          className="border-line bg-surface-raised flex w-full flex-col gap-5 rounded-2xl border p-6 shadow-xs sm:p-8"
        >
          <div className="border-line flex flex-col gap-3.5 border-b pb-5 sm:flex-row sm:items-start sm:gap-4">
            <div className="bg-warning-soft text-warning-ink border-warning/30 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border">
              <ShieldAlert
                className="h-5 w-5"
                strokeWidth={1.85}
                aria-hidden="true"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <h2
                id="access-denied-heading"
                className="text-ink font-sans text-lg font-extrabold tracking-tight sm:text-xl"
              >
                {title}
              </h2>
              <p className="text-ink-muted text-xs leading-relaxed sm:text-sm">
                {message}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <Link
              href={backHref}
              className="bg-primary hover:bg-primary-hover text-on-primary focus-visible:outline-focus inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{backLabel}</span>
            </Link>
            <Link
              href="/accesos"
              className="border-line bg-surface-sunken hover:bg-surface text-ink focus-visible:outline-focus inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto"
            >
              <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Cambiar de empresa</span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

export default CentralAccessDeniedView;
