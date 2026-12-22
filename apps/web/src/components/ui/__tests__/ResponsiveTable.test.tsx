import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import {
  ResponsiveTable,
  type ResponsiveTableColumn,
} from "../ResponsiveTable";

interface SampleRow {
  id: string;
  name: string;
  role: string;
  access: string;
  status: string;
}

const sampleRows: SampleRow[] = [
  {
    id: "1",
    name: "Ana García",
    role: "Supervisora",
    access: "Web y app",
    status: "Activa",
  },
];

const fourColumns: ResponsiveTableColumn<SampleRow>[] = [
  {
    key: "name",
    header: "Nombre",
    hideInMobileCard: true,
    cell: (row) => row.name,
  },
  {
    key: "role",
    header: "Perfil",
    cell: (row) => row.role,
  },
  {
    key: "access",
    header: "Acceso",
    cell: (row) => row.access,
  },
  {
    key: "status",
    header: "Estado",
    cell: (row) => row.status,
  },
];

describe("ResponsiveTable — VIT-48", () => {
  it("renderiza emptyState cuando no hay filas", () => {
    render(
      <ResponsiveTable
        columns={fourColumns}
        rows={[]}
        getRowKey={(r) => r.id}
        cardTitle={(r) => r.name}
        emptyState={<p>Sin resultados</p>}
      />,
    );

    expect(screen.getByText("Sin resultados")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("cuando columns.length > 3 renderiza tarjetas móviles (<900px) y tabla de escritorio (>=900px)", () => {
    render(
      <ResponsiveTable
        columns={fourColumns}
        rows={sampleRows}
        getRowKey={(r) => r.id}
        cardTitle={(r) => r.name}
        cardSubtitle={(r) => r.role}
        cardActions={() => <button type="button">Editar</button>}
        emptyState={<p>Vacío</p>}
      />,
    );

    const cardsContainer = screen.getByTestId("responsive-table-cards");
    expect(cardsContainer).toHaveClass("min-[900px]:hidden");
    expect(within(cardsContainer).getByText("Ana García")).toBeInTheDocument();
    expect(
      within(cardsContainer).getByRole("button", { name: "Editar" }),
    ).toBeInTheDocument();
    // hideInMobileCard oculta la etiqueta "Nombre" en el dl móvil
    expect(
      within(cardsContainer).queryByText("Nombre"),
    ).not.toBeInTheDocument();
    expect(within(cardsContainer).getByText("Estado")).toBeInTheDocument();

    const desktopContainer = screen.getByTestId("responsive-table-desktop");
    expect(desktopContainer).toHaveClass("hidden", "min-[900px]:block");
    expect(within(desktopContainer).getByRole("table")).toBeInTheDocument();
    expect(
      within(desktopContainer).getByText("Ana García"),
    ).toBeInTheDocument();
  });

  it("cuando columns.length <= 3 renderiza tabla compacta en todos los viewports", () => {
    const threeColumns = fourColumns.slice(0, 3);
    render(
      <ResponsiveTable
        columns={threeColumns}
        rows={sampleRows}
        getRowKey={(r) => r.id}
        cardTitle={(r) => r.name}
        emptyState={<p>Vacío</p>}
      />,
    );

    expect(
      screen.queryByTestId("responsive-table-cards"),
    ).not.toBeInTheDocument();
    const compact = screen.getByTestId("responsive-table-compact");
    expect(within(compact).getByRole("table")).toBeInTheDocument();
    expect(within(compact).getByText("Ana García")).toBeInTheDocument();
  });
});
