import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
    push: vi.fn(),
  }),
  usePathname: () => "/dashboard/cotizaciones",
}));

vi.mock("@/features/settings/actions/plan-subscription.actions", () => ({
  changeCompanyPlanAction: vi.fn(),
}));

vi.mock("@/features/auth/actions/auth.actions", () => ({
  logoutAction: vi.fn(),
}));

vi.mock("@/features/clients/actions/client-avisos.actions", () => ({
  loadCrmAvisoQuickFixAction: vi.fn(),
  quickFixClientPhoneAction: vi.fn(),
  quickFixClientOriginAction: vi.fn(),
  quickFixObsoleteCatalogValueAction: vi.fn(),
}));

import { ModulePlanLockedView } from "../components/ModulePlanLockedView";

const baseProps = {
  moduleCode: "cotizaciones" as const,
  moduleName: "Cotizaciones",
  moduleShortHeaderCode: "COT",
  moduleDescription:
    "Gestiona propuestas comerciales y seguimiento de clientes.",
  requiredPlanCode: "crece" as const,
  requiredPlanName: "Crece",
  currentPlanCode: "inicia" as const,
  currentPlanName: "Inicia",
};

describe("ModulePlanLockedView — VIT-43", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("muestra el botón 'Cambiar al plan Crece' y abre el modal cuando el usuario es administrador", () => {
    render(<ModulePlanLockedView {...baseProps} canEditConfig />);

    expect(
      screen.getByText("Disponible desde el plan Crece"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Cotizaciones no está incluido en tu plan Inicia"),
    ).toBeInTheDocument();

    const upgradeBtn = screen.getByRole("button", {
      name: /Cambiar al plan Crece/i,
    });
    expect(upgradeBtn).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ver mi plan y consumo" }),
    ).toHaveAttribute("href", "/dashboard/configuraciones/plan");
    expect(
      screen.queryByText(
        "Pídele a tu administrador que cambie la empresa a ese plan",
      ),
    ).not.toBeInTheDocument();

    fireEvent.click(upgradeBtn);
    expect(
      screen.getByRole("dialog", { name: /Elige tu plan/i }),
    ).toBeInTheDocument();
  });

  it("muestra el mensaje para pedir al administrador y oculta el botón de cambio de plan cuando no es administrador", () => {
    render(<ModulePlanLockedView {...baseProps} canEditConfig={false} />);

    expect(
      screen.getByText(
        "Pídele a tu administrador que cambie la empresa a ese plan",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Cambiar al plan/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Ver mi plan y consumo" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Volver al Inicio/i }),
    ).toHaveAttribute("href", "/dashboard");
  });

  it("muestra comparativa de los 3 planes con 'Incluye Post venta' vs 'No incluido' y preselecciona requiredPlanCode en el modal", () => {
    render(
      <ModulePlanLockedView
        {...baseProps}
        moduleCode="post_venta"
        moduleName="Post venta"
        canEditConfig={false}
        canManagePlan
      />,
    );

    expect(screen.getAllByText("Incluye Post venta")).toHaveLength(2); // Crece y Empresa
    expect(screen.getByText("No incluido")).toBeInTheDocument(); // Inicia

    fireEvent.click(
      screen.getByRole("button", { name: /Cambiar al plan Crece/i }),
    );
    const dialog = screen.getByRole("dialog", { name: /Elige tu plan/i });
    expect(dialog).toBeInTheDocument();
    const creceRadio = screen.getByRole("radio", { name: /Crece/i });
    expect(creceRadio).toBeChecked();
  });
});
