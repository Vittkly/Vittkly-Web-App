import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ModulePlaceholderCanvas } from "../components/ModulePlaceholderCanvas";

describe("ModulePlaceholderCanvas — VIT-46", () => {
  it("oculta h2 duplicado cuando hideTitle es true pero mantiene el badge Pronto", () => {
    render(
      <ModulePlaceholderCanvas
        moduleName="Liquidaciones"
        description="Liquidaciones de convenios"
        hideTitle
      />,
    );

    expect(
      screen.queryByRole("heading", { level: 2, name: "Liquidaciones" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Pronto")).toBeInTheDocument();
    expect(
      screen.getByText("Módulo en preparación • Próximamente disponible"),
    ).toBeInTheDocument();
  });

  it("muestra h2 con moduleName cuando hideTitle es false o se omite", () => {
    render(
      <ModulePlaceholderCanvas
        moduleName="Contratos"
        description="Gestión de contratos"
      />,
    );

    expect(
      screen.getByRole("heading", { level: 2, name: "Contratos" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Pronto")).toBeInTheDocument();
  });
});
