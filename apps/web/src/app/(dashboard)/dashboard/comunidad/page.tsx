import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Lightbulb, ArrowLeft } from "lucide-react";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import { DashboardHeader } from "@/features/dashboard/components/DashboardHeader";

export default async function ComunidadPage() {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId) redirect("/login");
  if (!active) redirect("/accesos");

  const context = await getDashboardContext(active.id);
  if (!context) redirect("/login");

  return (
    <div className="flex min-h-full flex-1 flex-col transition-colors">
      <DashboardHeader
        title="Comunidad"
        subtitle="Preguntas entre negocios, casos de éxito, buenas prácticas, ideas y novedades de Vittkly"
        userName={context.user.nombre}
        userRole={context.activeProfile.nombre}
        canAccessConfig={context.canAccessConfig}
        canAccessAcademy={context.allowedModules.includes(
          "biblioteca_academia",
        )}
      />

      <div className="flex max-w-5xl flex-1 flex-col gap-6 p-4 transition-colors sm:p-6 lg:p-8">
        <div className="border-line bg-surface-raised flex max-w-3xl flex-col gap-4 rounded-2xl border p-6 shadow-xs sm:p-8">
          <div className="border-line flex items-start gap-3.5 border-b pb-4">
            <div className="bg-primary-soft text-primary-ink border-primary/20 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border">
              <Lightbulb className="h-5 w-5" />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-ink font-sans text-lg font-extrabold tracking-tight sm:text-xl">
                  Comunidad Vittkly
                </h2>
                <span className="bg-primary-soft text-primary-ink border-primary/20 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider uppercase">
                  En desarrollo
                </span>
              </div>
              <p className="text-ink-muted text-xs leading-relaxed sm:text-sm">
                Esta pantalla aún está en desarrollo. Pronto podrás hacer
                preguntas a otros negocios de servicios, compartir casos de
                éxito y votar por nuevas mejoras de la plataforma.
              </p>
            </div>
          </div>

          <div className="pt-1">
            <Link
              href="/dashboard"
              className="border-line bg-surface-sunken hover:bg-surface-raised text-ink inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold shadow-2xs transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver al Inicio</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
