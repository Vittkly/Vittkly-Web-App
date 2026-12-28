import React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import { getUserMenuPreferences } from "@/features/dashboard/services/menu-preferences.service";
import { getModuleCounters } from "@/features/dashboard/services/module-counters.service";
import { getDashboardAvisos } from "@/features/dashboard/services/avisos.service";
import { DashboardShellProvider } from "@/features/dashboard/components/DashboardShellContext";
import { DashboardSidebar } from "@/features/dashboard/components/DashboardSidebar";
import { MobileCompanyTopBar } from "@/features/dashboard/components/MobileCompanyTopBar";
import { NoModulesAssignedView } from "@/features/dashboard/components/NoModulesAssignedView";
import { PendingInvitationsBanner } from "@/features/dashboard/components/PendingInvitationsBanner";
import { TwoFactorRequiredModal } from "@/features/auth/components/TwoFactorRequiredModal";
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

  const [moduleCounters, avisos] = await Promise.all([
    getModuleCounters(active.id, context.allowedModules),
    getDashboardAvisos(active.id, context.allowedModules),
  ]);

  const activeCompanyName =
    context.activeOrganization.nombreComercial ||
    context.activeOrganization.razonSocial ||
    active.name;

  const cookieCollapsed =
    cookieStore.get("vittkly_sidebar_collapsed")?.value === "true";
  const initialCollapsed = menuPrefs
    ? menuPrefs.menuContraido
    : cookieCollapsed;
  const initialOpenGroups = menuPrefs?.gruposAbiertos;

  return (
    <div
      id="appShell"
      className="bg-surface flex min-h-dvh flex-col overflow-x-clip transition-colors min-[900px]:flex-row"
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

      <MobileCompanyTopBar
        companyName={activeCompanyName}
        roleName={context.activeProfile.nombre}
        organizations={organizations}
        activeOrganizationId={active.id}
        pendingInvitationsCount={pendingInvitationsCount}
        logoUrl={context.activeOrganization.logoRuta}
        menuIconUrl={context.activeOrganization.iconoMenuRuta}
        brandColor={context.activeOrganization.colorMarca}
      />

      <DashboardShellProvider
        value={{
          avisos,
          user: context.user,
          userRole: context.activeProfile.nombre,
          activeOrganizationId: active.id,
          activeOrganizationName: activeCompanyName,
          organizations,
          allowedModules: context.allowedModules,
          planLockedModules: context.planLockedModules,
          canAccessConfig: context.canAccessConfig,
          canAccessAcademy: context.allowedModules.includes(
            "biblioteca_academia",
          ),
        }}
      >
        <main className="bg-surface flex min-w-0 flex-1 flex-col overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))] min-[900px]:pb-0">
          <PendingInvitationsBanner count={pendingInvitationsCount} />
          <TwoFactorRequiredModal key={active.id} empresaId={active.id} />
          {children}
        </main>
      </DashboardShellProvider>

      <WebMobileTabBar
        allowedModules={context.allowedModules}
        planLockedModules={context.planLockedModules}
        moduleCounters={moduleCounters}
        canAccessConfig={context.canAccessConfig}
        canAccessAcademy={context.allowedModules.includes(
          "biblioteca_academia",
        )}
        organizations={organizations}
        activeOrganizationId={active.id}
        pendingInvitationsCount={pendingInvitationsCount}
        user={context.user}
        activeProfile={context.activeProfile}
      />
    </div>
  );
}
