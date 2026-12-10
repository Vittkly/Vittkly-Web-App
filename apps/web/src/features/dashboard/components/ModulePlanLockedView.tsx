"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Lock } from "lucide-react";
import {
  isModuleIncludedInPlan,
  PLANS_CATALOG,
  type CanonicalModuleCode,
  type PlanCode,
} from "@vittkly/shared";
import { ChangePlanModal } from "@/features/settings/components/ChangePlanModal";
import { DashboardHeader } from "./DashboardHeader";

export interface ModulePlanLockedViewProps {
  moduleCode: CanonicalModuleCode;
  moduleName: string;
  moduleShortHeaderCode?: string;
  moduleDescription: string;
  breadcrumb?: string;
  requiredPlanCode: PlanCode;
  requiredPlanName: string;
  currentPlanCode: PlanCode;
  currentPlanName: string;
  canEditConfig: boolean;
  canManagePlan?: boolean;
  canAccessConfig?: boolean;
  canAccessAcademy?: boolean;
  userName?: string;
  userRole?: string;
  backHref?: string;
}

export function ModulePlanLockedView({
  moduleCode,
  moduleName,
  moduleShortHeaderCode,
  moduleDescription,
  breadcrumb,
  requiredPlanCode,
  requiredPlanName,
  currentPlanCode,
  currentPlanName,
  canEditConfig,
  canManagePlan,
  canAccessConfig = false,
  canAccessAcademy = false,
  userName,
  userRole,
  backHref = "/dashboard",
}: ModulePlanLockedViewProps) {
  const [showChangePlanModal, setShowChangePlanModal] = useState(false);
  const canManage = canManagePlan ?? canEditConfig;

  return (
    <div className="flex min-h-full flex-1 flex-col transition-colors">
      <DashboardHeader
        title={moduleName}
        subtitle={`Disponible desde el plan ${requiredPlanName}`}
        breadcrumb={breadcrumb}
        moduleCode={moduleShortHeaderCode}
        userName={userName}
        userRole={userRole}
        canAccessConfig={canAccessConfig}
        canAccessAcademy={canAccessAcademy}
      />

      <div className="flex max-w-5xl flex-1 flex-col gap-6 p-4 sm:p-6 lg:p-8">
        <section className="border-line bg-surface-raised flex flex-col gap-6 rounded-2xl border p-5 shadow-xs sm:p-7">
          {/* Lock Header */}
          <div className="border-line flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-start sm:gap-4">
            <div className="bg-warning-soft text-warning-ink border-warning/30 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border">
              <Lock className="h-5 w-5" strokeWidth={2} />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-ink font-sans text-lg font-extrabold tracking-tight sm:text-xl">
                  {moduleName} no está incluido en tu plan {currentPlanName}
                </h2>
                <span className="bg-warning-soft text-warning-ink border-warning/30 rounded-full border px-2.5 py-0.5 text-[11px] font-bold">
                  Plan {requiredPlanName}
                </span>
              </div>
              <p className="text-ink-muted text-xs leading-relaxed sm:text-sm">
                {moduleDescription}
              </p>
            </div>
          </div>

          {/* 3-Column Plan Comparison */}
          <div className="grid gap-4 md:grid-cols-3">
            {PLANS_CATALOG.map((plan) => {
              const isCurrent = plan.codigo === currentPlanCode;
              const isRequired = plan.codigo === requiredPlanCode;
              const includesModule = isModuleIncludedInPlan(
                moduleCode,
                plan.codigo,
              );

              return (
                <div
                  key={plan.codigo}
                  className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 transition-colors ${
                    isRequired
                      ? "border-primary bg-primary-soft/25"
                      : isCurrent
                        ? "border-line-strong bg-surface-sunken/70"
                        : "border-line bg-surface"
                  }`}
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-ink text-sm font-extrabold">
                        {plan.nombre}
                      </span>
                      <div className="flex items-center gap-1">
                        {isCurrent && (
                          <span className="border-line bg-surface-raised text-ink-muted rounded-full border px-2 py-0.5 text-[10px] font-bold">
                            Tu plan
                          </span>
                        )}
                        {plan.recomendado && (
                          <span className="bg-primary-soft text-primary-ink border-primary/20 rounded-full border px-2 py-0.5 text-[10px] font-bold">
                            Recomendado
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-baseline gap-1">
                      <span className="text-ink font-mono text-xl font-extrabold tabular-nums">
                        S/ {plan.precioMensual}
                      </span>
                      <span className="text-ink-muted text-[11px] font-medium">
                        / mes
                      </span>
                    </div>

                    {/* Estado del módulo en este plan */}
                    <div
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                        includesModule
                          ? "border-primary/20 bg-primary-soft text-primary-ink"
                          : "border-warning/30 bg-warning-soft/60 text-warning-ink"
                      }`}
                    >
                      {includesModule ? (
                        <Check className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>
                        {includesModule
                          ? `Incluye ${moduleName}`
                          : "No incluido"}
                      </span>
                    </div>

                    <ul className="flex flex-col gap-1.5">
                      {plan.bullets.map((bullet) => (
                        <li
                          key={bullet}
                          className="text-ink-muted flex items-start gap-2 text-[11px] leading-snug"
                        >
                          <Check className="text-primary-ink mt-0.5 h-3 w-3 shrink-0" />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border-line border-t pt-2.5 text-[11px] font-semibold">
                    <span className="text-ink">
                      {plan.usuariosIncluidos} usuarios incluidos
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-ink-muted text-[11px]">
            Precios con IGV. Puedes cambiar de plan cuando quieras desde
            Configuración → Mi plan y consumo.
          </p>

          {/* Role-based Actions */}
          <div className="border-line flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            {canManage ? (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowChangePlanModal(true)}
                  className="bg-primary hover:bg-primary-hover text-on-primary inline-flex cursor-pointer items-center justify-center rounded-xl px-4 py-2.5 text-xs font-bold shadow-xs transition-colors"
                >
                  Cambiar al plan {requiredPlanName}
                </button>
                <Link
                  href="/dashboard/configuraciones/plan"
                  className="border-line bg-surface-sunken hover:bg-surface-raised text-ink rounded-xl border px-4 py-2.5 text-xs font-bold transition-colors"
                >
                  Ver mi plan y consumo
                </Link>
              </div>
            ) : (
              <p className="border-warning/30 bg-warning-soft/60 text-warning-ink rounded-xl border px-3.5 py-2 text-xs font-semibold">
                Pídele a tu administrador que cambie la empresa a ese plan
              </p>
            )}

            <Link
              href={backHref}
              className="border-line bg-surface-sunken hover:bg-surface-raised text-ink inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver al Inicio</span>
            </Link>
          </div>
        </section>
      </div>

      {canManage && (
        <ChangePlanModal
          isOpen={showChangePlanModal}
          onClose={() => setShowChangePlanModal(false)}
          currentPlanCode={currentPlanCode}
          initialPlanCode={requiredPlanCode}
        />
      )}
    </div>
  );
}

export default ModulePlanLockedView;
