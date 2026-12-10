"use client";

import React, { useState } from "react";
import { Check } from "lucide-react";
import {
  CANONICAL_MODULES,
  getPlanModuleCodes,
  type PlanCode,
} from "@vittkly/shared";
import type {
  BillingPeriod,
  PlanSubscriptionBundle,
} from "../services/plan-subscription.repository";
import { ChangePlanModal } from "./ChangePlanModal";

export interface PlanSubscriptionViewProps {
  bundle: PlanSubscriptionBundle;
  companyName?: string;
}

function formatSubscriptionStatus(
  estado: string,
  isActiveTrial: boolean,
): { label: string; className: string } {
  if (isActiveTrial) {
    return {
      label: "Prueba gratuita (todos los módulos)",
      className: "bg-warning-soft text-warning-ink border-warning/30",
    };
  }
  const clean = estado.trim().toLowerCase();
  if (clean === "activa") {
    return {
      label: "Plan activo",
      className: "bg-success-soft text-success-ink border-success/30",
    };
  }
  if (clean === "suspendida" || clean === "cancelada") {
    return {
      label: clean === "suspendida" ? "Suspendida" : "Cancelada",
      className: "bg-danger-soft text-danger-ink border-danger/30",
    };
  }
  return {
    label: estado,
    className: "border-line bg-surface-sunken text-ink-muted",
  };
}

export function PlanSubscriptionView({
  bundle,
  companyName,
}: PlanSubscriptionViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [preselectedPlan, setPreselectedPlan] = useState<PlanCode>(
    bundle.subscription.plan_codigo,
  );
  const [preselectedPeriod, setPreselectedPeriod] = useState<BillingPeriod>(
    bundle.subscription.periodo,
  );

  const { subscription, activeMemberCount, canManagePlan, plans } = bundle;
  const statusBadge = formatSubscriptionStatus(
    subscription.estado,
    subscription.is_active_trial,
  );

  const currentPlanOption =
    plans.find((p) => p.codigo === subscription.plan_codigo) ?? plans[0];

  const currentPrice = currentPlanOption
    ? subscription.periodo === "anual"
      ? currentPlanOption.precioAnual
      : currentPlanOption.precioMensual
    : 0;

  const includedUsers = Math.max(1, subscription.usuarios_incluidos);
  const usagePercent = Math.min(
    100,
    Math.round((activeMemberCount / includedUsers) * 100),
  );
  const isNearUserLimit = activeMemberCount >= includedUsers;

  const activeModuleCodes = subscription.is_active_trial
    ? new Set(CANONICAL_MODULES.map((m) => m.code))
    : new Set(getPlanModuleCodes(subscription.plan_codigo));

  const activePlanModules = CANONICAL_MODULES.filter((m) =>
    activeModuleCodes.has(m.code),
  );

  const openModalForPlan = (
    code: PlanCode,
    period: BillingPeriod = subscription.periodo,
  ) => {
    setPreselectedPlan(code);
    setPreselectedPeriod(period);
    setModalOpen(true);
  };

  const trialEndLabel =
    subscription.is_active_trial && subscription.prueba_hasta
      ? new Intl.DateTimeFormat("es-PE", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }).format(new Date(subscription.prueba_hasta))
      : null;

  return (
    <div className="flex flex-1 flex-col gap-5 p-5 sm:p-7">
      {/* 1. Tarjeta de encabezado (Mi plan y consumo) */}
      <div className="border-line bg-surface-raised flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5 shadow-2xs">
        <div className="flex flex-col gap-1">
          <h1 className="text-ink font-sans text-lg font-extrabold tracking-tight sm:text-xl">
            Mi plan y consumo
          </h1>
          <p className="text-ink-muted text-xs">
            {companyName
              ? `Tu suscripción, lo que usas este mes y los módulos activos de ${companyName}.`
              : "Tu suscripción, lo que usas este mes y los módulos activos de tu cuenta."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-success-soft text-success-ink border-success/30 rounded-full border px-3 py-1 text-xs font-bold">
            Plan {subscription.plan_nombre}
          </span>
          {subscription.is_active_trial && (
            <span
              className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>
          )}
        </div>
      </div>

      {/* 2. Tarjeta principal: TU PLAN */}
      <section className="border-line bg-surface-raised flex flex-col gap-5 rounded-2xl border p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
              TU PLAN
            </span>
            <h2 className="text-ink text-xl font-extrabold tracking-tight">
              {subscription.plan_nombre}
            </h2>
            {currentPlanOption?.bajada && (
              <p className="text-ink-muted max-w-xl text-xs leading-relaxed">
                {currentPlanOption.bajada}
              </p>
            )}
            <div className="text-ink-muted mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span>
                Facturación:{" "}
                <strong className="text-ink capitalize">
                  {subscription.periodo}
                </strong>
              </span>
              {trialEndLabel && (
                <span className="text-warning-ink font-semibold">
                  Prueba gratuita vigente hasta el {trialEndLabel}
                </span>
              )}
              {!subscription.is_active_trial &&
                subscription.estado !== "activa" && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${statusBadge.className}`}
                  >
                    {statusBadge.label}
                  </span>
                )}
            </div>
          </div>

          <div className="flex flex-col items-end text-right">
            <span className="text-ink font-mono text-2xl font-extrabold tracking-tight tabular-nums sm:text-3xl">
              S/ {currentPrice}
            </span>
            <span className="text-ink-muted text-xs">
              {subscription.periodo === "anual"
                ? "al año con IGV"
                : "al mes con IGV"}
            </span>
          </div>
        </div>

        {canManagePlan ? (
          <div className="border-line flex flex-wrap items-center gap-2.5 border-t pt-4">
            <button
              type="button"
              onClick={() =>
                openModalForPlan(subscription.plan_codigo, subscription.periodo)
              }
              className="bg-primary hover:bg-primary-hover text-on-primary inline-flex cursor-pointer items-center justify-center rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition-colors"
            >
              Cambiar de plan
            </button>

            <button
              type="button"
              onClick={() =>
                openModalForPlan(
                  subscription.plan_codigo,
                  subscription.periodo === "mensual" ? "anual" : "mensual",
                )
              }
              className="border-line bg-surface hover:bg-surface-sunken text-ink inline-flex cursor-pointer items-center rounded-xl border px-4 py-2 text-xs font-semibold transition-colors"
            >
              {subscription.periodo === "mensual"
                ? "Pasar a pago anual (paga 10 meses)"
                : "Pasar a pago mensual"}
            </button>
          </div>
        ) : (
          <div className="border-line bg-surface-sunken text-ink-muted rounded-xl border px-4 py-3 text-xs font-medium">
            Solo los administradores o propietarios pueden cambiar el plan de la
            empresa. Pídele a tu administrador si necesitas ampliar módulos o
            usuarios.
          </div>
        )}
      </section>

      {/* 3. Cuadrícula de Consumo + Qué incluye tu plan */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Consumo de este mes */}
        <section className="border-line bg-surface-raised flex flex-col justify-between gap-4 rounded-2xl border p-5 shadow-2xs">
          <div className="flex flex-col gap-1">
            <h3 className="text-ink text-sm font-extrabold">
              Consumo de este mes
            </h3>
            <p className="text-ink-muted text-xs">
              Licencias activas frente al límite incluido en tu plan.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-ink font-semibold">Usuarios</span>
              <span className="text-ink font-mono font-bold tabular-nums">
                {activeMemberCount} / {subscription.usuarios_incluidos}
              </span>
            </div>
            <div className="bg-surface-sunken h-2 w-full overflow-hidden rounded-full">
              <div
                className={`h-full rounded-full transition-all ${
                  isNearUserLimit ? "bg-warning" : "bg-primary"
                }`}
                style={{ width: `${usagePercent}%` }}
              />
            </div>
            <p className="text-ink-muted text-[11px]">
              {isNearUserLimit
                ? "Alcanzaste el límite de usuarios incluidos en tu plan actual."
                : `Tienes ${Math.max(0, includedUsers - activeMemberCount)} cupos disponibles en tu plan.`}
            </p>
          </div>
        </section>

        {/* Qué incluye tu plan */}
        <section className="border-line bg-surface-raised flex flex-col gap-3 rounded-2xl border p-5 shadow-2xs">
          <div className="flex flex-col gap-1">
            <h3 className="text-ink text-sm font-extrabold">
              Qué incluye tu plan
            </h3>
            <p className="text-ink-muted text-xs">
              Módulos activos en tu cuenta ({activePlanModules.length} de{" "}
              {CANONICAL_MODULES.length})
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {activePlanModules.map((mod) => (
              <span
                key={mod.code}
                className="bg-success-soft text-success-ink border-success/20 rounded-md border px-2.5 py-1 text-[11px] font-semibold"
              >
                {mod.label}
              </span>
            ))}
          </div>
        </section>
      </div>

      {/* 4. Comparativa de los 3 planes */}
      <section className="flex flex-col gap-3">
        <h3 className="text-ink text-sm font-bold">Planes disponibles</h3>
        <div className="grid gap-4 md:grid-cols-3">
          {plans.map((plan) => {
            const isCurrent = plan.codigo === subscription.plan_codigo;
            const displayPrice =
              subscription.periodo === "anual"
                ? plan.precioAnual
                : plan.precioMensual;
            const periodLabel =
              subscription.periodo === "anual" ? "al año" : "al mes";

            return (
              <div
                key={plan.codigo}
                className={`flex flex-col justify-between gap-4 rounded-2xl border p-5 transition-colors ${
                  isCurrent
                    ? "border-primary bg-primary-soft/25"
                    : "border-line bg-surface-raised"
                }`}
              >
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-ink text-base font-extrabold">
                      {plan.nombre}
                    </h4>
                    <div className="flex items-center gap-1.5">
                      {isCurrent && (
                        <span className="bg-primary text-on-primary rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                          Tu plan
                        </span>
                      )}
                      {plan.recomendado && (
                        <span className="bg-warning-soft text-warning-ink border-warning/30 rounded-full border px-2.5 py-0.5 text-[10px] font-bold">
                          Recomendado
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-baseline gap-1">
                    <span className="text-ink font-mono text-2xl font-extrabold tabular-nums">
                      S/ {displayPrice}
                    </span>
                    <span className="text-ink-muted text-xs font-medium">
                      {periodLabel}
                    </span>
                  </div>

                  <p className="text-ink-muted text-xs leading-relaxed">
                    {plan.bajada}
                  </p>

                  <ul className="border-line flex flex-col gap-2 border-t pt-3">
                    {plan.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="text-ink flex items-start gap-2 text-xs"
                      >
                        <Check className="text-primary-ink mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {canManagePlan && (
                  <button
                    type="button"
                    disabled={isCurrent}
                    onClick={() => openModalForPlan(plan.codigo)}
                    className={`mt-1 w-full rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                      isCurrent
                        ? "border-line bg-surface-sunken text-ink-muted cursor-default border"
                        : "bg-primary hover:bg-primary-hover text-on-primary cursor-pointer shadow-xs"
                    }`}
                  >
                    {isCurrent
                      ? "Plan actual"
                      : `Cambiar al plan ${plan.nombre}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <p className="text-ink-muted text-[11px]">
          Precios con IGV. Puedes cambiar de plan cuando quieras desde
          Configuración → Mi plan y consumo.
        </p>
      </section>

      <ChangePlanModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        currentPlanCode={subscription.plan_codigo}
        initialPlanCode={preselectedPlan}
        initialPeriodo={preselectedPeriod}
        plans={plans}
      />
    </div>
  );
}
