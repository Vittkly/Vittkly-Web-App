import React from "react";
import { redirect } from "next/navigation";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import { CentralAccessDeniedView } from "@/features/dashboard/components/CentralAccessDeniedView";

export default async function SinPermisoPage() {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId) redirect("/login");
  if (!active) redirect("/accesos");

  const context = await getDashboardContext(active.id);
  if (!context) redirect("/login");

  return (
    <CentralAccessDeniedView
      userName={context.user.nombre}
      userRole={context.activeProfile.nombre}
      canAccessConfig={context.canAccessConfig}
      canAccessAcademy={context.allowedModules.includes("biblioteca_academia")}
    />
  );
}
