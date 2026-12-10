import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PLANS_CATALOG } from "@vittkly/shared";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    push: vi.fn(),
  }),
}));

vi.mock("../actions/plan-subscription.actions", () => ({
  changeCompanyPlanAction: vi.fn(),
}));

import { PlanSubscriptionView } from "../components/PlanSubscriptionView";
import type { PlanSubscriptionBundle } from "../services/plan-subscription.repository";

function makeBundle(
  overrides: Partial<PlanSubscriptionBundle["subscription"]> = {},
  canManagePlan = true,
): PlanSubscriptionBundle {
  return {
    empresaId: "emp-1",
    canManagePlan,
    activeMemberCount: 2,
    plans: PLANS_CATALOG.map((p) => ({ ...p, moneda: "PEN" })),
    subscription: {
      plan_codigo: "inicia",
      plan_nombre: "Inicia",
      estado: "activa",
      periodo: "mensual",
      prueba_hasta: null,
      usuarios_incluidos: 3,
      is_active_trial: false,
      ...overrides,
    },
  };
}

describe("PlanSubscriptionView — VIT-43", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("muestra el consumo de usuarios, estado del plan y abre ChangePlanModal al pulsar 'Cambiar de plan'", () => {
    render(<PlanSubscriptionView bundle={makeBundle()} companyName="Vitta" />);

    expect(screen.getByText("Plan Inicia")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();

    const changeBtn = screen.getByRole("button", { name: /Cambiar de plan/i });
    fireEvent.click(changeBtn);

    expect(
      screen.getByRole("dialog", { name: /Elige tu plan/i }),
    ).toBeInTheDocument();
  });

  it("muestra estado de prueba gratuita cuando is_active_trial es true", () => {
    render(
      <PlanSubscriptionView
        bundle={makeBundle({
          estado: "prueba",
          is_active_trial: true,
          prueba_hasta: new Date(
            Date.now() + 10 * 24 * 60 * 60 * 1000,
          ).toISOString(),
        })}
      />,
    );

    expect(
      screen.getByText("Prueba gratuita (todos los módulos)"),
    ).toBeInTheDocument();
  });

  it("oculta los botones de cambio de plan cuando canManagePlan es false", () => {
    render(<PlanSubscriptionView bundle={makeBundle({}, false)} />);

    expect(
      screen.queryByRole("button", { name: /Cambiar de plan/i }),
    ).not.toBeInTheDocument();
  });
});
