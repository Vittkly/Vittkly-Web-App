import React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import { getUserMenuPreferences } from "@/features/dashboard/services/menu-preferences.service";
import { getModuleCounters } from "@/features/dashboard/services/module-counters.service";
import { DashboardSidebar } from "@/features/dashboard/components/DashboardSidebar";
import { NoModulesAssignedView } from "@/features/dashboard/components/NoModulesAssignedView";
import { PendingInvitationsBanner } from "@/features/dashboard/components/PendingInvitationsBanner";
import { WebMobileTabBar } from "@/features/dashboard/components/WebMobileTabBar";
import { resolveUserOnboardingState } from "@/features/auth/services/oauth-onboarding.service";
import {
  getPendingInvitationsCount,
  resolveActiveOrganization,
} from "@/features/tenants/services/tenants.service";

export default async function TenantDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [{ userId, organizations, active }, onboarding] = await Promise.all([
    resolveActiveOrganization(),
    resolveUserOnboardingState({ markExpired: true }),
  ]);

  if (!userId || onboarding.kind === "unauthenticated") redirect("/login");
  if (onboarding.kind === "pending_oauth_invitation") {
    redirect(
      `/activar-invitacion?invitacion=${encodeURIComponent(onboarding.primaryInvitationId)}`,
    );
  }
  if (onboarding.kind === "incomplete_profile" || onboarding.kind === "staff") {
    redirect("/completar-datos");
  }
  if (!active) redirect("/accesos");

  const [context, pendingInvitationsCount, cookieStore, menuPrefs] =
    await Promise.all([
      getDashboardContext(active.id),
      getPendingInvitationsCount(),
      cookies(),
      getUserMenuPreferences(userId),
    ]);
  if (!context) redirect("/login");

  // Caso borde (0 módulos habilitados y sin acceso a Configuraciones): vista bloqueada limpia sin bucle
  if (context.allowedModules.length === 0 && !context.canAccessConfig) {
    return (
      <NoModulesAssignedView
        companyName={
          context.activeOrganization.nombreComercial ||
          context.activeOrganization.razonSocial ||
          active.name
        }
        userName={context.user.nombre}
        profileName={context.activeProfile.nombre}
        logoUrl={context.activeOrganization.logoRuta}
        menuIconUrl={context.activeOrganization.iconoMenuRuta}
        brandColor={context.activeOrganization.colorMarca}
      />
    );
  }

  const moduleCounters = await getModuleCounters(
    active.id,
    context.allowedModules,
  );

  const cookieCollapsed =
    cookieStore.get("vittkly_sidebar_collapsed")?.value === "true";
  const initialCollapsed = menuPrefs
    ? menuPrefs.menuContraido
    : cookieCollapsed;
  const initialOpenGroups = menuPrefs?.gruposAbiertos;

  return (
    <div
      id="appShell"
      className="bg-surface flex min-h-dvh flex-col transition-colors lg:flex-row"
    >
      <DashboardSidebar
        homePath="/dashboard"
        organizations={organizations}
        activeOrganizationId={active.id}
        pendingInvitationsCount={pendingInvitationsCount}
        allowedModules={context.allowedModules}
        planLockedModules={context.planLockedModules}
        canAccessConfig={context.canAccessConfig}
        modules={context.enabledModules}
        moduleCounters={moduleCounters}
        user={context.user}
        activeProfile={context.activeProfile}
        initialCollapsed={initialCollapsed}
        initialOpenGroups={initialOpenGroups}
        logoUrl={context.activeOrganization.logoRuta}
        menuIconUrl={context.activeOrganization.iconoMenuRuta}
        brandColor={context.activeOrganization.colorMarca}
        menuAcordeon={context.activeOrganization.menuAcordeon}
      />

      <main className="bg-surface flex min-w-0 flex-1 flex-col overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <PendingInvitationsBanner count={pendingInvitationsCount} />
        {children}
      </main>

      <WebMobileTabBar
        allowedModules={context.allowedModules}
        planLockedModules={context.planLockedModules}
        moduleCounters={moduleCounters}
        canAccessConfig={context.canAccessConfig}
        organizations={organizations}
        activeOrganizationId={active.id}
        pendingInvitationsCount={pendingInvitationsCount}
        activeProfile={context.activeProfile}
      />
    </div>
  );
}
