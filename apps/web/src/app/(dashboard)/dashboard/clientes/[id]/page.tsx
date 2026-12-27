import React from "react";
import { notFound, redirect } from "next/navigation";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { resolveDynamicModulePage } from "@/features/dashboard/services/module-route.service";
import { DashboardHeader } from "@/features/dashboard/components/DashboardHeader";
import { ModulePlanLockedView } from "@/features/dashboard/components/ModulePlanLockedView";
import { ClientProfileView, getClientProfileById } from "@/features/clients";

interface ClientDetailPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function ClientDetailPage({
  params,
}: ClientDetailPageProps) {
  const { id } = await params;
  const { userId, active } = await resolveActiveOrganization();
  if (!userId) redirect("/login");
  if (!active) redirect("/accesos");

  const resolution = await resolveDynamicModulePage(active.id, "clientes");
  if (resolution.kind === "not_found") {
    notFound();
  }
  if (resolution.kind === "redirect") {
    redirect(resolution.href);
  }

  const { context } = resolution;

  if (resolution.kind === "locked") {
    return (
      <ModulePlanLockedView
        moduleCode={resolution.moduleCode}
        moduleName={resolution.moduleName}
        moduleShortHeaderCode={resolution.moduleShortHeaderCode}
        moduleDescription={resolution.moduleDescription}
        breadcrumb={resolution.breadcrumb}
        requiredPlanCode={resolution.requiredPlanCode}
        requiredPlanName={resolution.requiredPlanName}
        currentPlanCode={context.activePlan.codigo}
        currentPlanName={context.activePlan.nombre}
        canEditConfig={context.globalCapabilities.canEditConfig}
        canManagePlan={context.globalCapabilities.canManagePlan}
        canAccessConfig={context.canAccessConfig}
        canAccessAcademy={context.allowedModules.includes(
          "biblioteca_academia",
        )}
        userName={context.user.nombre}
        userRole={context.activeProfile.nombre}
        backHref={resolution.backHref}
      />
    );
  }

  const profile = await getClientProfileById(active.id, id);
  if (!profile) {
    notFound();
  }

  return (
    <div className="flex min-h-full flex-1 flex-col transition-colors">
      <DashboardHeader
        title={profile.displayName}
        subtitle="Ficha del cliente, contactos, historial y segmento"
        breadcrumb={`Ventas › Clientes › ${profile.displayName}`}
        moduleCode={resolution.moduleShortHeaderCode}
        userName={context.user.nombre}
        userRole={context.activeProfile.nombre}
        canAccessConfig={context.canAccessConfig}
        canAccessAcademy={context.allowedModules.includes(
          "biblioteca_academia",
        )}
      />

      <ClientProfileView
        profile={profile}
        canAccessConfig={context.canAccessConfig}
      />
    </div>
  );
}
