import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
  }),
}));

import { GlobalSearchModal } from "../components/GlobalSearchModal";

describe("GlobalSearchModal — VIT-47", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("muestra ACCIONES RÁPIDAS filtradas por allowedModules cuando la búsqueda está vacía", () => {
    render(
      <GlobalSearchModal
        isOpen
        onClose={vi.fn()}
        userId="usr-1"
        empresaId="emp-1"
        allowedModules={["dashboard", "clientes"]}
        canAccessConfig={false}
      />,
    );

    expect(screen.getByText("ACCIONES RÁPIDAS")).toBeInTheDocument();
    expect(screen.getByText("Crear cliente")).toBeInTheDocument();
    expect(screen.queryByText("Crear cotización")).not.toBeInTheDocument();
  });

  it("filtra módulos canónicos, muestra candado en planLockedModules y oculta ajustes si !canAccessConfig", () => {
    const { rerender } = render(
      <GlobalSearchModal
        isOpen
        onClose={vi.fn()}
        userId="usr-1"
        empresaId="emp-1"
        allowedModules={["dashboard", "clientes"]}
        planLockedModules={[
          {
            codigo: "liquidaciones",
            nombre: "Liquidaciones",
            grupo: "finanzas",
            minPlan: "crece",
            requiredPlan: "Plan Crece",
            tooltip: "Disponible desde Plan Crece",
            description: "Control de liquidaciones",
            href: "/dashboard/liquidaciones",
          },
        ]}
        canAccessConfig={false}
      />,
    );

    const input = screen.getByRole("searchbox", {
      name: /Buscar en toda la Central/i,
    });
    fireEvent.change(input, { target: { value: "Liquidaciones" } });
    expect(screen.getByText("Liquidaciones")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Disponible desde Plan Crece"),
    ).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "Seguridad" } });
    expect(screen.queryByText("Seguridad")).not.toBeInTheDocument();

    rerender(
      <GlobalSearchModal
        isOpen
        onClose={vi.fn()}
        userId="usr-1"
        empresaId="emp-1"
        allowedModules={["dashboard", "clientes"]}
        planLockedModules={[]}
        canAccessConfig
      />,
    );

    expect(screen.getByText("Seguridad")).toBeInTheDocument();
  });

  it("navega con ArrowDown/Enter, guarda en RECIENTES en localStorage y cierra con Esc", () => {
    const onClose = vi.fn();
    render(
      <GlobalSearchModal
        isOpen
        onClose={onClose}
        userId="usr-1"
        empresaId="emp-1"
        allowedModules={["dashboard", "clientes", "cotizaciones"]}
        canAccessConfig={false}
      />,
    );

    fireEvent.keyDown(document, { key: "ArrowDown" });
    fireEvent.keyDown(document, { key: "Enter" });

    expect(mockPush).toHaveBeenCalledWith("/dashboard/clientes");
    expect(onClose).toHaveBeenCalled();

    const stored = window.localStorage.getItem(
      "vittkly_search_recents_usr-1_emp-1",
    );
    expect(stored).toContain("Crear cliente");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
