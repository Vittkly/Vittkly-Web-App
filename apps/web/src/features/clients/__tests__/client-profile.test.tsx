import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CLIENT_SETTINGS,
  DEFAULT_UMBRALES_SEGMENTOS,
} from "@vittkly/shared";

const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: mockRefresh,
  }),
}));

const mockUpdateClientManualSegmentAction = vi.fn();

vi.mock("../actions/client-profile.actions", () => ({
  updateClientManualSegmentAction: (...args: unknown[]) =>
    mockUpdateClientManualSegmentAction(...args),
}));

vi.mock("../actions/clients.actions", () => ({
  saveClientAction: vi.fn(),
  checkClientDuplicatesAction: vi.fn(),
}));

vi.mock("../actions/client-import.actions", () => ({
  previewClientImportAction: vi.fn(),
  confirmClientImportAction: vi.fn(),
}));

import { ClientProfileView } from "../components/ClientProfileView";
import { ClientDirectorySegmentsView } from "../components/ClientDirectorySegmentsView";
import type {
  ClientDirectorySegmentsBundle,
  ClientProfileData,
} from "../services/clients.repository";

function createTestProfile(
  overrides?: Partial<ClientProfileData>,
): ClientProfileData {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    empresaId: "emp-1",
    tipoPersona: "persona",
    displayName: "Ana María Pérez Quispe",
    nombres: "Ana María",
    apellidos: "Pérez Quispe",
    razonSocial: null,
    nombreComercial: null,
    documentoTipo: "DNI",
    documentoTipoLabel: "DNI",
    documentoNumero: "71234568",
    origen: "whatsapp",
    origenLabel: "WhatsApp",
    notas: "Prefiere atención en la mañana.",
    creadoEn: "2026-12-01T10:00:00Z",
    actualizadoEn: "2026-12-20T10:00:00Z",
    segment: {
      key: "prospecto",
      label: "Prospecto",
      color: "#778B97",
      isManual: false,
      automaticKey: "prospecto",
      automaticLabel: "Prospecto",
      automaticColor: "#778B97",
    },
    metrics: {
      comprasCount: 0,
      montoTotal: 0,
      cotizacionesCount: 0,
      ultimoServicioEn: null,
      diasSinServicio: null,
    },
    telefonos: [
      {
        id: "tel-1",
        numero: "+51 987 654 321",
        tipo: "movil",
        tipoLabel: "Móvil",
        esPrincipal: true,
        etiquetaContacto: null,
        usos: [],
      },
    ],
    correos: [
      {
        id: "mail-1",
        correo: "ana@ejemplo.com",
        tipo: "personal",
        tipoLabel: "Personal",
        esPrincipal: true,
        etiquetaContacto: null,
        usos: [],
      },
    ],
    direcciones: [
      {
        id: "dir-1",
        tipo: "casa",
        tipoLabel: "Casa",
        direccion: "Av. Larco 450",
        distrito: "Miraflores",
        provincia: "Lima",
        departamento: "Lima",
        referencia: "Frente al parque",
        esPrincipal: true,
      },
    ],
    camposPersonalizados: [
      {
        codigo: "metraje",
        nombre: "Metraje",
        tipo: "medida",
        unidad: "m²",
        valor: "85",
        archivado: false,
      },
    ],
    ordenes: [],
    cotizaciones: [],
    settings: DEFAULT_CLIENT_SETTINGS,
    ...overrides,
  };
}

describe("Ficha del cliente y chips de segmentos (VIT-108)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders profile details, contacts, addresses, custom fields, and clear empty history state", () => {
    render(<ClientProfileView profile={createTestProfile()} />);

    expect(
      screen.getByRole("heading", { name: "Ana María Pérez Quispe" }),
    ).toBeInTheDocument();
    expect(screen.getByText("71234568")).toBeInTheDocument();
    expect(screen.getByText("+51 987 654 321")).toBeInTheDocument();
    expect(screen.getByText("ana@ejemplo.com")).toBeInTheDocument();
    expect(screen.getByText("Av. Larco 450")).toBeInTheDocument();
    expect(screen.getByText("85 m²")).toBeInTheDocument();
    expect(screen.getByTestId("client-segment-badge")).toHaveTextContent(
      "Prospecto",
    );
    expect(
      screen.queryByTestId("client-segment-manual-mark"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("client-history-empty")).toHaveTextContent(
      /Todavía no hay órdenes ni trabajos registrados/i,
    );
  });

  it("allows assigning a manual segment and displays a clear Manual mark distinguishing it from automatic", async () => {
    mockUpdateClientManualSegmentAction.mockResolvedValue({
      ok: true,
      segment: {
        key: "vip",
        label: "VIP",
        color: "#F2A93B",
        isManual: true,
        automaticKey: "prospecto",
        automaticLabel: "Prospecto",
        automaticColor: "#778B97",
      },
    });

    render(<ClientProfileView profile={createTestProfile()} />);

    const select = screen.getByLabelText(/Segmento del cliente/i);
    fireEvent.change(select, { target: { value: "vip" } });

    await waitFor(() => {
      expect(mockUpdateClientManualSegmentAction).toHaveBeenCalledWith({
        clientId: "11111111-1111-4111-8111-111111111111",
        segmentoManual: "vip",
      });
    });

    expect(screen.getByTestId("client-segment-badge")).toHaveTextContent("VIP");
    expect(screen.getByTestId("client-segment-manual-mark")).toHaveTextContent(
      "Manual",
    );
    expect(screen.getByTestId("client-segment-feedback")).toHaveTextContent(
      /Segmento fijado manualmente/i,
    );
  });

  it("renders segment chips with counts in directory and filters clients by segment", () => {
    const bundle: ClientDirectorySegmentsBundle = {
      thresholds: DEFAULT_UMBRALES_SEGMENTOS,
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
          displayName: "Cliente VIP SAC",
          tipoPersona: "empresa",
          documentoTipo: "RUC",
          documentoNumero: "20123456789",
          origenLabel: "Referido",
          telefonoPrincipal: "+51 999 111 222",
          correoPrincipal: null,
          distritoPrincipal: "San Isidro",
          segment: {
            key: "vip",
            label: "VIP",
            color: "#F2A93B",
            isManual: true,
            automaticKey: "nuevo",
            automaticLabel: "Nuevo",
            automaticColor: "#3EC49B",
          },
          creadoEn: "2026-12-01T00:00:00Z",
        },
        {
          id: "c-2",
          displayName: "Carlos Prospecto",
          tipoPersona: "persona",
          documentoTipo: null,
          documentoNumero: null,
          origenLabel: "WhatsApp",
          telefonoPrincipal: null,
          correoPrincipal: "carlos@ejemplo.com",
          distritoPrincipal: "Surco",
          segment: {
            key: "prospecto",
            label: "Prospecto",
            color: "#778B97",
            isManual: false,
            automaticKey: "prospecto",
            automaticLabel: "Prospecto",
            automaticColor: "#778B97",
          },
          creadoEn: "2026-12-10T00:00:00Z",
        },
      ],
    };

    render(<ClientDirectorySegmentsView bundle={bundle} />);

    expect(
      screen.getByRole("tab", { name: /Todos \(2\)/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /VIP \(1\)/i })).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: /Prospecto \(1\)/i }),
    ).toBeInTheDocument();

    // Filter to VIP only
    fireEvent.click(screen.getByRole("tab", { name: /VIP \(1\)/i }));
    expect(screen.getAllByText("Cliente VIP SAC").length).toBeGreaterThan(0);
    expect(screen.queryByText("Carlos Prospecto")).not.toBeInTheDocument();
  });
});
