import type { ModulePageResolution } from "@/features/dashboard/services/module-route.service";
import type { ModulePlanLockedViewProps } from "@/features/dashboard/components/ModulePlanLockedView";

export function toLockedModuleProps(
  resolution: Extract<ModulePageResolution, { kind: "locked" }>,
): ModulePlanLockedViewProps {
  const { context } = resolution;
  return {
    moduleCode: resolution.moduleCode,
    moduleName: resolution.moduleName,
    moduleShortHeaderCode: resolution.moduleShortHeaderCode,
    moduleDescription: resolution.moduleDescription,
    breadcrumb: resolution.breadcrumb,
    requiredPlanCode: resolution.requiredPlanCode,
    requiredPlanName: resolution.requiredPlanName,
    currentPlanCode: context.activePlan.codigo,
    currentPlanName: context.activePlan.nombre,
    canEditConfig: context.globalCapabilities.canEditConfig,
    canManagePlan: context.globalCapabilities.canManagePlan,
    canAccessConfig: context.canAccessConfig,
    canAccessAcademy: context.allowedModules.includes("biblioteca_academia"),
    userName: context.user.nombre,
    userRole: context.activeProfile.nombre,
    backHref: resolution.backHref,
  };
}
