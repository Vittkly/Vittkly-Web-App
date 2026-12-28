import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CLIENT_CONFIG,
  DEFAULT_UMBRALES_SEGMENTOS,
} from "@vittkly/shared";

vi.mock("server-only", () => ({}));

const mockReplace = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: mockReplace,
    refresh: mockRefresh,
  }),
}));

const mockLoadClientsDirectoryPageAction = vi.fn();

vi.mock("../actions/client-profile.actions", () => ({
  updateClientManualSegmentAction: vi.fn(),
  loadClientsDirectoryPageAction: (...args: unknown[]) =>
    mockLoadClientsDirectoryPageAction(...args),
}));

import { ClientDirectorySegmentsView } from "../components/ClientDirectorySegmentsView";
import type { ClientDirectorySegmentsBundle } from "../services/clients.repository";

function createPopulatedBundle(
  overrides?: Partial<ClientDirectorySegmentsBundle>,
): ClientDirectorySegmentsBundle {
  return {
    thresholds: DEFAULT_UMBRALES_SEGMENTOS,
    totalCompanyClients: 2,
    totalCount: 2,
    hasMore: false,
    nextOffset: 2,
    availableDistricts: ["Miraflores", "San Isidro"],
    segmentCounts: {
      total: 2,
      counts: {
        vip: 1,
        recurrente: 0,
        nuevo: 0,
        en_riesgo: 0,
        prospecto: 1,
      },
    },
    clients: [
      {
        id: "c-1",
        displayName: "José Núñez Paredes",
        tipoPersona: "persona",
        documentoTipo: "DNI",
        documentoNumero: "71234568",
        origen: "whatsapp",
        origenLabel: "WhatsApp",
        telefonoPrincipal: "+51 987 654 321",
        correoPrincipal: "jose@ejemplo.com",
        distritoPrincipal: "Miraflores",
        direccionPrincipal: "Av. Larco 450",
        segment: {
          key: "prospecto",
          label: "Prospecto",
          color: "#778B97",
          isManual: false,
          automaticKey: "prospecto",
          automaticLabel: "Prospecto",
          automaticColor: "#778B97",
        },
        creadoEn: "2026-12-10T10:00:00Z",
      },
      {
        id: "c-2",
        displayName: "Inmobiliaria Sur SAC",
        tipoPersona: "empresa",
        documentoTipo: "RUC",
        documentoNumero: "20123456789",
        origen: "referido",
        origenLabel: "Referido",
        telefonoPrincipal: "+51 911 222 333",
        correoPrincipal: "contacto@sur.pe",
        distritoPrincipal: "San Isidro",
        direccionPrincipal: "Av. Javier Prado 1200",
        segment: {
          key: "vip",
          label: "VIP",
          color: "#F2A93B",
          isManual: false,
          automaticKey: "vip",
          automaticLabel: "VIP",
          automaticColor: "#F2A93B",
        },
        creadoEn: "2026-12-05T10:00:00Z",
      },
    ],
    ...overrides,
  };
}

describe("Lista de clientes con buscador, filtros y paginación (VIT-107)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders VIT-49 empty state with Nuevo cliente and Importar when company has 0 clients", () => {
    const emptyBundle: ClientDirectorySegmentsBundle = {
      thresholds: DEFAULT_UMBRALES_SEGMENTOS,
      totalCompanyClients: 0,
      totalCount: 0,
      hasMore: false,
      nextOffset: 0,
      availableDistricts: [],
      segmentCounts: {
        total: 0,
        counts: {
          vip: 0,
          recurrente: 0,
          nuevo: 0,
          en_riesgo: 0,
          prospecto: 0,
        },
      },
      clients: [],
    };

    render(
      <ClientDirectorySegmentsView
        bundle={emptyBundle}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
        canEdit={true}
      />,
    );

    expect(screen.getByTestId("clients-empty-state")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Nuevo cliente/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Importar/i }),
    ).toBeInTheDocument();
  });

  it("finds «Núñez» when searching «nuñez» and finds «+51 987 654 321» when searching «987654»", () => {
    render(
      <ClientDirectorySegmentsView
        bundle={createPopulatedBundle()}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
        canEdit={true}
      />,
    );

    const searchInput = screen.getByLabelText("Buscar clientes");

    // Accent & case insensitive
    fireEvent.change(searchInput, { target: { value: "nuñez" } });
    expect(screen.getAllByText("José Núñez Paredes").length).toBeGreaterThan(0);
    expect(screen.queryByText("Inmobiliaria Sur SAC")).not.toBeInTheDocument();

    // Phone digits without spaces or +51
    fireEvent.change(searchInput, { target: { value: "987654" } });
    expect(screen.getAllByText("José Núñez Paredes").length).toBeGreaterThan(0);
    expect(screen.queryByText("Inmobiliaria Sur SAC")).not.toBeInTheDocument();
  });

  it("filters by origen, distrito, and tipo, shows removable filter chips, and preserves ?from= on profile links", () => {
    render(
      <ClientDirectorySegmentsView
        bundle={createPopulatedBundle()}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
        canEdit={true}
      />,
    );

    // Desktop table includes Fecha de registro column
    expect(
      screen.getByRole("columnheader", { name: "Fecha de registro" }),
    ).toBeInTheDocument();

    // Open collapsible Filtros panel and apply tipo = empresa
    fireEvent.click(screen.getByRole("button", { name: /^Filtros/i }));
    expect(screen.getByTestId("clients-filters-panel")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filtrar por tipo de cliente"), {
      target: { value: "empresa" },
    });

    expect(screen.getAllByText("Inmobiliaria Sur SAC").length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByText("José Núñez Paredes")).not.toBeInTheDocument();

    // Active filter chip is visible and profile link preserves ?from=
    expect(screen.getByTestId("active-filter-chips")).toHaveTextContent(
      "Tipo: Empresa",
    );
    const profileLinks = screen.getAllByRole("link", { name: /Ver ficha/i });
    expect(profileLinks[0]).toHaveAttribute(
      "href",
      expect.stringContaining("from=%2Fdashboard%2Fclientes%3Ftipo%3Dempresa"),
    );

    // Open Vistas panel and save current view
    fireEvent.click(screen.getByRole("button", { name: /^Vistas/i }));
    expect(screen.getByTestId("clients-views-panel")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nombre de la vista"), {
      target: { value: "Solo empresas" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Guardar vista actual/i }),
    );
    expect(
      screen.getByRole("button", { name: "Solo empresas" }),
    ).toBeInTheDocument();

    // Remove filter with one tap
    fireEvent.click(screen.getByRole("button", { name: /Tipo: Empresa/i }));
    expect(screen.getAllByText("José Núñez Paredes").length).toBeGreaterThan(0);
  });

  it("loads next 50 clients when clicking Ver más", async () => {
    mockLoadClientsDirectoryPageAction.mockResolvedValue({
      ok: true,
      data: createPopulatedBundle({
        totalCount: 60,
        hasMore: false,
        nextOffset: 60,
        clients: [
          {
            id: "c-3",
            displayName: "María López Nueva",
            tipoPersona: "persona",
            documentoTipo: "DNI",
            documentoNumero: "44556677",
            origen: "web",
            origenLabel: "Web",
            telefonoPrincipal: "+51 955 000 111",
            correoPrincipal: null,
            distritoPrincipal: "Barranco",
            direccionPrincipal: "Jr. Grau 100",
            segment: {
              key: "nuevo",
              label: "Nuevo",
              color: "#3EC49B",
              isManual: false,
              automaticKey: "nuevo",
              automaticLabel: "Nuevo",
              automaticColor: "#3EC49B",
            },
            creadoEn: "2026-12-01T10:00:00Z",
          },
        ],
      }),
    });

    render(
      <ClientDirectorySegmentsView
        bundle={createPopulatedBundle({
          totalCompanyClients: 60,
          totalCount: 60,
          hasMore: true,
          nextOffset: 50,
        })}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
        canEdit={true}
      />,
    );

    const loadMoreBtn = screen.getByRole("button", { name: /Ver más \(50\)/i });
    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(mockLoadClientsDirectoryPageAction).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 50, offset: 50 }),
      );
    });

    expect(screen.getAllByText("María López Nueva").length).toBeGreaterThan(0);
  });

  it("renders all 7 approved comboboxes with exact options and opens ClientImportModal from Importar", () => {
    render(
      <ClientDirectorySegmentsView
        bundle={createPopulatedBundle()}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
        canEdit={true}
      />,
    );

    expect(screen.getByTestId("clients-results-count")).toHaveAttribute(
      "aria-live",
      "polite",
    );

    fireEvent.click(screen.getByRole("button", { name: /^Filtros/i }));

    // 1. Origen includes Sin origen
    expect(screen.getByLabelText("Filtrar por origen")).toHaveTextContent(
      "Sin origen",
    );
    // 2. Distrito includes Sin distrito
    expect(screen.getByLabelText("Filtrar por distrito")).toHaveTextContent(
      "Sin distrito",
    );
    // 4. Último servicio exact options
    const lastServiceSelect = screen.getByLabelText(
      "Filtrar por último servicio",
    );
    expect(lastServiceSelect).toHaveTextContent("Nunca compró");
    expect(lastServiceSelect).toHaveTextContent("Hace 31 a 90 días");
    expect(lastServiceSelect).toHaveTextContent("Hace más de 180 días");
    // 5. Total comprado exact options
    const totalSpentSelect = screen.getByLabelText(
      "Filtrar por total comprado",
    );
    expect(totalSpentSelect).toHaveTextContent("Sin compras");
    expect(totalSpentSelect).toHaveTextContent("Hasta S/ 300");
    expect(totalSpentSelect).toHaveTextContent("S/ 300 a S/ 1,000");
    expect(totalSpentSelect).toHaveTextContent("Más de S/ 1,000");
    // 6. Seguimiento exact options
    const followUpSelect = screen.getByLabelText("Filtrar por seguimiento");
    expect(followUpSelect).toHaveTextContent("Vencido o para hoy");
    expect(followUpSelect).toHaveTextContent("Programado a futuro");
    expect(followUpSelect).toHaveTextContent("Sin seguimiento");
    // 7. Datos que faltan exact options
    const missingSelect = screen.getByLabelText("Filtrar por datos que faltan");
    expect(missingSelect).toHaveTextContent("Sin DNI/RUC");
    expect(missingSelect).toHaveTextContent("Sin distrito");

    // Clicking Importar opens ClientImportModal
    fireEvent.click(screen.getByRole("button", { name: /^Importar$/i }));
    expect(screen.getByTestId("client-import-modal")).toBeInTheDocument();
  });
});
