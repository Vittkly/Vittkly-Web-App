import React from "react";
import { notFound, redirect } from "next/navigation";
import { sanitizeClientsReturnHref } from "@vittkly/shared";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { resolveDynamicModulePage } from "@/features/dashboard/services/module-route.service";
import { DashboardHeader } from "@/features/dashboard/components/DashboardHeader";
import { ModulePlanLockedView } from "@/features/dashboard/components/ModulePlanLockedView";
import { ClientProfileView, getClientProfileById } from "@/features/clients";
import {
  canUserEditClients,
  getClientDetail,
  getClientsConfig,
} from "@/features/clients/services/clients.repository";
import { toLockedModuleProps } from "@/features/clients/utils/client-route-props";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ from?: string }>;
}) {
  const { id } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const backHref = sanitizeClientsReturnHref(resolvedSearchParams?.from);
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
  const [profile, clientDetail, config, canEdit] = await Promise.all([
    getClientProfileById(active.id, id),
    getClientDetail(active.id, id),
    getClientsConfig(active.id),
    canUserEditClients(active.id),
  ]);
  if (!profile) notFound();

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
        empresaId={active.id}
        config={config}
        clientDetail={clientDetail}
        canEdit={canEdit}
        backHref={backHref}
      />
    </div>
  );
}
