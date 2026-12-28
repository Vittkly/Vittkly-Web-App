import React from "react";
import { notFound, redirect } from "next/navigation";
import { parseClientDirectorySearchParams } from "@vittkly/shared";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { resolveDynamicModulePage } from "@/features/dashboard/services/module-route.service";
import { DashboardHeader } from "@/features/dashboard/components/DashboardHeader";
import { ModulePlanLockedView } from "@/features/dashboard/components/ModulePlanLockedView";
import { ClientsModulePage } from "@/features/clients/components/ClientsModulePage";
import { listClientsDirectoryBundle } from "@/features/clients/services/clients-directory.repository";
import { toLockedModuleProps } from "@/features/clients/utils/client-route-props";

export default async function ClientsDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    nuevo?: string;
    cliente?: string;
    q?: string;
    origen?: string;
    distrito?: string;
    tipo?: string;
    segmento?: string;
    orden?: string;
    ultimo_servicio?: string;
    total_comprado?: string;
    seguimiento?: string;
    faltantes?: string;
  }>;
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
  const referenceNowIso = new Date().toISOString();
  const [resolvedSearchParams, bundle] = await Promise.all([
    searchParams,
    listClientsDirectoryBundle(active.id),
  ]);
  const initialFilters = parseClientDirectorySearchParams(resolvedSearchParams);

  return (
    <div className="flex min-h-full w-full flex-1 flex-col transition-colors">
      <DashboardHeader
        title={resolution.moduleName}
        subtitle="Directorio, segmentos, seguimiento y pipeline comercial de tus clientes"
        breadcrumb={resolution.breadcrumb}
        moduleCode={resolution.moduleShortHeaderCode}
        userName={context.user.nombre}
        userRole={context.activeProfile.nombre}
        canAccessConfig={context.canAccessConfig}
        canAccessAcademy={context.allowedModules.includes(
          "biblioteca_academia",
        )}
      />

      <ClientsModulePage
        empresaId={active.id}
        bundle={bundle}
        canAccessConfig={context.canAccessConfig}
        openNewOnMount={resolvedSearchParams.nuevo === "1"}
        initialClientId={resolvedSearchParams.cliente ?? null}
        initialFilters={initialFilters}
        referenceNowIso={referenceNowIso}
      />
    </div>
  );
}
