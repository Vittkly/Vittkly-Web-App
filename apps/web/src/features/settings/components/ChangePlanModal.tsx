"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import {
  PLANS_CATALOG,
  type PlanCatalogItem,
  type PlanCode,
} from "@vittkly/shared";
import { changeCompanyPlanAction } from "../actions/plan-subscription.actions";
import type { BillingPeriod } from "../services/plan-subscription.repository";

export interface ChangePlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentPlanCode: PlanCode;
  initialPlanCode?: PlanCode;
  initialPeriodo?: BillingPeriod;
  plans?: readonly PlanCatalogItem[];
}

export function ChangePlanModal(props: ChangePlanModalProps) {
  if (!props.isOpen) return null;
  const resetKey = `${props.initialPlanCode ?? props.currentPlanCode}-${props.initialPeriodo ?? "mensual"}`;
  return <ChangePlanModalContent key={resetKey} {...props} />;
}

function ChangePlanModalContent({
  onClose,
  currentPlanCode,
  initialPlanCode,
  initialPeriodo = "mensual",
  plans = PLANS_CATALOG,
}: ChangePlanModalProps) {
  const router = useRouter();
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>(
    initialPlanCode ?? currentPlanCode,
  );
  const [periodo, setPeriodo] = useState<BillingPeriod>(initialPeriodo);
  const [cupon, setCupon] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await changeCompanyPlanAction({
        planCodigo: selectedPlan,
        periodo,
        cupon: cupon.trim() || undefined,
      });

      if (!result.ok) {
        setErrorMessage(result.error);
        setIsSubmitting(false);
        return;
      }

      router.refresh();
      onClose();
    } catch {
      setErrorMessage(
        "Ocurrió un error inesperado al actualizar el plan. Inténtalo nuevamente.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-plan-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose();
      }}
      className="animate-sc-in bg-ink/45 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
    >
      <div className="bg-surface-raised border-line shadow-2 relative flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border">
        {/* Header */}
        <div className="border-line flex items-start justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2
              id="change-plan-modal-title"
              className="text-ink font-sans text-base font-extrabold tracking-tight"
            >
              Elige tu plan
            </h2>
            <p className="text-ink-muted text-xs">
              Precios con IGV. Puedes cambiar cuando quieras; la diferencia se
              prorratea.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Cerrar modal"
            className="text-ink-muted hover:text-ink hover:bg-surface-sunken flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg transition-colors disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-5 overflow-y-auto p-5"
        >
          {errorMessage && (
            <div
              role="alert"
              className="border-danger/30 bg-danger-soft text-danger-ink rounded-xl border px-3.5 py-2.5 text-xs font-semibold"
            >
              {errorMessage}
            </div>
          )}

          {/* 3 Radio Plan Cards */}
          <div
            role="radiogroup"
            aria-label="Planes disponibles"
            className="flex flex-col gap-2.5"
          >
            {plans.map((plan) => {
              const isSelected = selectedPlan === plan.codigo;
              const isCurrent = currentPlanCode === plan.codigo;
              const price =
                periodo === "anual" ? plan.precioAnual : plan.precioMensual;
              const periodSuffix = periodo === "anual" ? "al año" : "al mes";

              return (
                <label
                  key={plan.codigo}
                  className={`flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3.5 transition-all ${
                    isSelected
                      ? "border-primary bg-primary-soft/40 ring-primary/20 ring-2"
                      : "border-line bg-surface hover:bg-surface-sunken"
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <input
                      type="radio"
                      name="planCodigo"
                      value={plan.codigo}
                      checked={isSelected}
                      onChange={() => setSelectedPlan(plan.codigo)}
                      className="accent-primary mt-1 h-4 w-4 shrink-0 cursor-pointer"
                    />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-ink text-sm font-bold">
                          {plan.nombre} -{" "}
                          <span className="font-mono tabular-nums">
                            S/ {price}
                          </span>{" "}
                          {periodSuffix}
                        </span>
                        {isCurrent && (
                          <span className="border-line bg-surface-raised text-ink-muted rounded-full border px-2 py-0.5 text-[10px] font-bold">
                            Tu plan
                          </span>
                        )}
                        {plan.recomendado && !isCurrent && (
                          <span className="bg-primary-soft text-primary-ink border-primary/20 rounded-full border px-2 py-0.5 text-[10px] font-bold">
                            Recomendado
                          </span>
                        )}
                      </div>
                      <p className="text-ink-muted text-xs">{plan.bajada}</p>
                      <span className="text-ink-muted mt-0.5 text-[11px] font-semibold">
                        {plan.usuariosIncluidos} usuarios incluidos
                      </span>
                    </div>
                  </div>
                  {isSelected && (
                    <span className="bg-primary text-on-primary mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full">
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                    </span>
                  )}
                </label>
              );
            })}
          </div>

          {/* PAGO: Mensual / Anual */}
          <div className="flex flex-col gap-2">
            <span className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
              PAGO
            </span>
            <div className="border-line bg-surface-sunken grid grid-cols-2 gap-1.5 rounded-xl border p-1">
              <button
                type="button"
                onClick={() => setPeriodo("mensual")}
                className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                  periodo === "mensual"
                    ? "bg-surface-raised text-ink shadow-2xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Mensual
              </button>
              <button
                type="button"
                onClick={() => setPeriodo("anual")}
                className={`cursor-pointer rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                  periodo === "anual"
                    ? "bg-surface-raised text-ink shadow-2xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                Anual (2 meses gratis)
              </button>
            </div>
          </div>

          {/* CUPÓN (OPCIONAL) */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="plan-cupon-input"
              className="text-ink-muted text-[11px] font-bold tracking-wider uppercase"
            >
              CUPÓN (OPCIONAL)
            </label>
            <input
              id="plan-cupon-input"
              type="text"
              value={cupon}
              onChange={(e) => setCupon(e.target.value)}
              placeholder="Ingresa tu código promocional"
              maxLength={64}
              className="border-line bg-surface text-ink placeholder:text-ink-muted focus:border-primary rounded-xl border px-3.5 py-2.5 text-xs font-medium transition-colors outline-none"
            />
          </div>

          <p className="text-ink-muted text-[11px]">
            Precios con IGV. Puedes cambiar cuando quieras; la diferencia se
            prorratea.
          </p>

          {/* Footer Actions */}
          <div className="border-line flex items-center justify-end gap-2.5 border-t pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="border-line bg-surface-sunken hover:bg-surface-raised text-ink cursor-pointer rounded-xl border px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="bg-primary hover:bg-primary-hover text-on-primary inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition-colors disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Confirmar</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ChangePlanModal;
