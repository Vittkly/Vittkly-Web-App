import React from "react";
import { redirect } from "next/navigation";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import { DashboardHeader } from "@/features/dashboard/components/DashboardHeader";
import { SecuritySettingsCard } from "@/features/auth/components/SecuritySettingsCard";

export default async function PersonalSecurityPage() {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId) redirect("/login");
  if (!active) redirect("/accesos");

  const context = await getDashboardContext(active.id);
  if (!context) redirect("/login");

  return (
    <div className="flex min-h-full flex-1 flex-col transition-colors">
      <DashboardHeader
        title="Seguridad"
        subtitle="Verificación en 2 pasos y cierre de sesiones abiertas"
        moduleCode="SEG-01"
        userName={context.user.nombre}
        userRole={context.activeProfile.nombre}
        canAccessConfig={context.canAccessConfig}
        canAccessAcademy={context.allowedModules.includes(
          "biblioteca_academia",
        )}
      />
      <div className="flex flex-1 flex-col gap-6 p-5 sm:p-7">
        <SecuritySettingsCard
          empresaId={active.id}
          isAdmin={context.canAccessConfig}
        />
      </div>
    </div>
  );
}
