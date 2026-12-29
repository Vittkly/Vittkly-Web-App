import React from "react";
import { redirect } from "next/navigation";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import { CentralAccessDeniedView } from "@/features/dashboard/components/CentralAccessDeniedView";
import { SecuritySettingsCard } from "@/features/auth/components/SecuritySettingsCard";
import {
  ClientSettingsView,
  CompanySettingsForm,
  getClientSettingsBundle,
  getCompanySettingsBundle,
  getPlanSubscriptionBundle,
  getUsersProfilesBundle,
  parseUsersProfilesTab,
  PlanSubscriptionView,
  UsersProfilesView,
  SettingsPlaceholderCanvas,
  SETTINGS_SUBMODULES,
  type SettingsSubmodule,
} from "@/features/settings";

interface SettingsSectionPageProps {
  params: Promise<{
    section: string;
  }>;
  searchParams?: Promise<{
    tab?: string;
  }>;
}

export default async function SettingsSectionPage({
  params,
  searchParams,
}: SettingsSectionPageProps) {
  const { section: sectionSlug } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const { userId, active } = await resolveActiveOrganization();

  if (!userId) redirect("/login");
  if (!active) redirect("/accesos");

  const context = await getDashboardContext(active.id);
  const isAdmin = Boolean(context?.canAccessConfig);
  const isClientSettingsSection =
    sectionSlug === "crm-clientes" || sectionSlug === "clientes";

  // VIT-105 AC #3: roles no administradores ven «Sin permiso» explícito al intentar entrar
  if (!isAdmin && isClientSettingsSection) {
    return (
      <CentralAccessDeniedView
        includeHeader={false}
        title="Sin permiso"
        message="Tu perfil actual no cuenta con permisos de administrador para ver o modificar la configuración de clientes. Si necesitas acceso, comunícate con el administrador de tu empresa."
        backHref="/dashboard"
        backLabel="Volver al Inicio"
      />
    );
  }

  // Roles no administradores solo pueden acceder a Seguridad dentro de Configuraciones
  if (!isAdmin && sectionSlug !== "seguridad") {
    redirect("/dashboard/configuraciones/seguridad");
  }

  // 1. MÓDULO ACTIVO: Empresa (CFG-EMP)
  if (sectionSlug === "empresa") {
    const companySettings = await getCompanySettingsBundle(active.id);
    if (!companySettings) redirect("/accesos");
    return (
      <div className="flex flex-1 flex-col p-5 sm:p-7">
        <CompanySettingsForm initialData={companySettings} />
      </div>
    );
  }

  // 2. MÓDULO ACTIVO: CRM & Clientes (CFG-CRM / VIT-105)
  if (isClientSettingsSection) {
    const clientSettingsBundle = await getClientSettingsBundle(active.id);
    return (
      <div className="flex w-full flex-1 flex-col p-4 sm:p-5 lg:p-6">
        <ClientSettingsView
          initialBundle={clientSettingsBundle}
          companyName={active.name}
        />
      </div>
    );
  }

  // 2. MÓDULO ACTIVO: Usuarios y perfiles (CFG-USR)
  if (sectionSlug === "usuarios-perfiles") {
    const bundle = await getUsersProfilesBundle(active.id);
    return (
      <UsersProfilesView
        bundle={bundle}
        companyName={active.name}
        initialTab={parseUsersProfilesTab(resolvedSearchParams?.tab)}
      />
    );
  }

  // 3. MÓDULO ACTIVO: Mi plan y consumo (CFG-PLN)
  if (sectionSlug === "plan" || sectionSlug === "mi-plan") {
    const planBundle = await getPlanSubscriptionBundle(active.id);
    if (!planBundle) redirect("/accesos");
    return (
      <PlanSubscriptionView bundle={planBundle} companyName={active.name} />
    );
  }

  // 4. MÓDULO ACTIVO: Seguridad (2FA y cierre de sesiones)
  if (sectionSlug === "seguridad") {
    return (
      <div className="flex flex-1 flex-col gap-6 p-5 sm:p-7">
        <div className="space-y-1">
          <h1 className="text-ink text-xl font-bold">Seguridad</h1>
          <p className="text-ink-muted text-sm">
            Verificación en 2 pasos y cierre de sesiones abiertas
          </p>
        </div>
        <SecuritySettingsCard empresaId={active.id} isAdmin={isAdmin} />
      </div>
    );
  }

  // 5. RESTO DE MÓDULOS: Cascarones limpios "Próximamente disponible"
  const submodule: SettingsSubmodule = SETTINGS_SUBMODULES.find(
    (s) => s.slug === sectionSlug,
  ) || {
    slug: sectionSlug,
    name:
      sectionSlug.charAt(0).toUpperCase() +
      sectionSlug.slice(1).replace(/-/g, " "),
    code: `CFG-${sectionSlug.toUpperCase().slice(0, 3)}`,
    category: "negocio",
    categoryLabel: "CONFIGURACIÓN",
    description: "Parámetros y reglas de configuración de la plataforma.",
  };

  return <SettingsPlaceholderCanvas submodule={submodule} />;
}
