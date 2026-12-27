import React from "react";
import { notFound, redirect } from "next/navigation";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { resolveDynamicModulePage } from "@/features/dashboard/services/module-route.service";
import { DashboardHeader } from "@/features/dashboard/components/DashboardHeader";
import { ModulePlanLockedView } from "@/features/dashboard/components/ModulePlanLockedView";
import {
  canUserEditClients,
  getClientDetail,
  getClientsConfig,
} from "@/features/clients/services/clients.repository";
import { ClientDetailView } from "@/features/clients/components/ClientDetailView";
import { toLockedModuleProps } from "@/features/clients/utils/client-route-props";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ClienteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!UUID_REGEX.test(id)) notFound();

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
  const [client, config, canEdit] = await Promise.all([
    getClientDetail(active.id, id),
    getClientsConfig(active.id),
    canUserEditClients(active.id),
  ]);
  if (!client) notFound();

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
      <ClientDetailView
        empresaId={active.id}
        client={client}
        config={config}
        canEdit={canEdit}
      />
    </div>
  );
}
