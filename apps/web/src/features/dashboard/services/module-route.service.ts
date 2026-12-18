import "server-only";

import { after } from "next/server";
import {
  getFirstAllowedDashboardPath,
  PLANS_CATALOG,
  resolveModuleBySlug,
  type CanonicalModuleCode,
  type PlanCode,
} from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";
import {
  getDashboardContext,
  logModuleLockView,
  type DashboardContextResult,
} from "./modules.service";

export type ModulePageResolution =
  | { kind: "redirect"; href: string }
  | { kind: "not_found" }
  | {
      kind: "locked";
      context: DashboardContextResult;
      moduleCode: CanonicalModuleCode;
      moduleName: string;
      moduleShortHeaderCode: string;
      moduleDescription: string;
      breadcrumb?: string;
      requiredPlanCode: PlanCode;
      requiredPlanName: string;
      backHref: string;
    }
  | {
      kind: "allowed";
      context: DashboardContextResult;
      moduleName: string;
      moduleDescription: string;
      moduleShortHeaderCode: string;
      breadcrumb?: string;
      groupName: string;
      backHref: string;
    };

export async function scheduleModuleLockLog(
  empresaId: string,
  moduloCodigo: string,
): Promise<void> {
  try {
    const supabase = await createServerClient();
    after(async () => {
      try {
        await logModuleLockView(empresaId, moduloCodigo, supabase);
      } catch (err) {
        console.warn(
          "[Vittkly Dashboard] Error en after() al registrar bloqueo:",
          err,
        );
      }
    });
  } catch (err) {
    console.warn(
      "[Vittkly Dashboard] No se pudo programar registro de bloqueo:",
      err,
    );
  }
}

export async function resolveDynamicModulePage(
  empresaId: string,
  rawSlug: string,
): Promise<ModulePageResolution> {
  const context = await getDashboardContext(empresaId);
  if (!context) {
    return { kind: "redirect", href: "/login" };
  }

  const firstAllowed =
    getFirstAllowedDashboardPath(
      context.allowedModules,
      context.canAccessConfig,
    ) ?? "/dashboard";

  const cleanSlug = rawSlug.trim().toLowerCase();

  if (cleanSlug === "config" || cleanSlug === "configuraciones") {
    return {
      kind: "redirect",
      href: context.canAccessConfig
        ? "/dashboard/configuraciones"
        : firstAllowed,
    };
  }

  const moduleMeta = resolveModuleBySlug(cleanSlug);
  if (!moduleMeta) {
    return { kind: "not_found" };
  }

  const lockedModule = context.planLockedModules.find(
    (m) => m.codigo === moduleMeta.code,
  );
  const isAllowed = context.allowedModules.includes(moduleMeta.code);

  if (!isAllowed && !lockedModule) {
    return { kind: "redirect", href: firstAllowed };
  }

  if (moduleMeta.code === "dashboard" && isAllowed) {
    return { kind: "redirect", href: "/dashboard" };
  }
  if (cleanSlug !== moduleMeta.slug) {
    return { kind: "redirect", href: moduleMeta.href };
  }

  const backHref = context.allowedModules.includes("dashboard")
    ? "/dashboard"
    : firstAllowed;
  const breadcrumb =
    moduleMeta.process === "root"
      ? undefined
      : `${moduleMeta.processLabel} › ${moduleMeta.label}`;

  if (lockedModule && !isAllowed) {
    await scheduleModuleLockLog(empresaId, moduleMeta.code);

    const requiredPlanCatalog = PLANS_CATALOG.find(
      (p) => p.codigo === lockedModule.minPlan,
    );
    const requiredPlanName =
      requiredPlanCatalog?.nombre ??
      (lockedModule.minPlan === "empresa"
        ? "Empresa"
        : lockedModule.minPlan === "crece"
          ? "Crece"
          : "Inicia");

    return {
      kind: "locked",
      context,
      moduleCode: moduleMeta.code,
      moduleName: moduleMeta.label,
      moduleShortHeaderCode: moduleMeta.shortHeaderCode,
      moduleDescription: lockedModule.description || moduleMeta.description,
      breadcrumb,
      requiredPlanCode: lockedModule.minPlan,
      requiredPlanName,
      backHref,
    };
  }

  return {
    kind: "allowed",
    context,
    moduleName: moduleMeta.label,
    moduleDescription: moduleMeta.description,
    moduleShortHeaderCode: moduleMeta.shortHeaderCode,
    breadcrumb,
    groupName: moduleMeta.processLabel,
    backHref,
  };
}
