import React from "react";
import { notFound, redirect } from "next/navigation";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { resolveDynamicModulePage } from "@/features/dashboard/services/module-route.service";
import { DashboardHeader } from "@/features/dashboard/components/DashboardHeader";
import { ModulePlanLockedView } from "@/features/dashboard/components/ModulePlanLockedView";
import {
  ClientDirectorySegmentsView,
  listClientsWithSegments,
} from "@/features/clients";
import {
  canUserEditClients,
  getClientsConfig,
} from "@/features/clients/services/clients.repository";
import { toLockedModuleProps } from "@/features/clients/utils/client-route-props";

export default async function ClientsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ nuevo?: string }>;
}) {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId) redirect("/login");
  if (!active) redirect("/accesos");

  const resolution = await resolveDynamicModulePage(active.id, "clientes");
  if (resolution.kind === "not_found") notFound();
  if (resolution.kind === "redirect") redirect(resolution.href);
  if (resolution.kind === "locked") {
    return <ModulePlanLockedView {...toLockedModuleProps(resolution)} />;
  }

  const { context } = resolution;
  const [{ nuevo }, bundle, config, canEdit] = await Promise.all([
    searchParams,
    listClientsWithSegments(active.id),
    getClientsConfig(active.id),
    canUserEditClients(active.id),
  ]);

  return (
    <div className="flex min-h-full flex-1 flex-col transition-colors">
      <DashboardHeader
        title={resolution.moduleName}
        subtitle={resolution.moduleDescription}
        breadcrumb={resolution.breadcrumb}
        moduleCode={resolution.moduleShortHeaderCode}
        userName={context.user.nombre}
        userRole={context.activeProfile.nombre}
        canAccessConfig={context.canAccessConfig}
        canAccessAcademy={context.allowedModules.includes(
          "biblioteca_academia",
        )}
      />

      <ClientDirectorySegmentsView
        bundle={bundle}
        canAccessConfig={context.canAccessConfig}
        empresaId={active.id}
        config={config}
        canEdit={canEdit}
        openNewOnMount={nuevo === "1"}
      />
    </div>
  );
}
