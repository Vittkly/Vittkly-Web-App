import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CLIENT_CONFIG } from "@vittkly/shared";
import { ClientsDirectoryView } from "../components/ClientsDirectoryView";
import type { ClientListItem } from "../types/client.types";

const mockReplace = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
    refresh: mockRefresh,
  }),
}));

vi.mock("../actions/clients.actions", () => ({
  saveClientAction: vi.fn(),
  checkClientDuplicatesAction: vi.fn().mockResolvedValue({
    duplicateDocument: null,
    phoneWarnings: [],
  }),
}));

const sampleClient: ClientListItem = {
  id: "11111111-1111-4111-8111-111111111111",
  tipo_persona: "persona",
  nombre_completo: "Ana María Pérez Quispe",
  nombres: "Ana María",
  apellidos: "Pérez Quispe",
  razon_social: null,
  nombre_comercial: null,
  documento_tipo: "DNI",
  documento_numero: "12345678",
  origen: "whatsapp",
  notas: null,
  campos_personalizados: {},
  telefono_principal: { numero: "+51 987 654 321", tipo: "Móvil" },
  telefonos_extra_count: 1,
  correo_principal: "ana@ejemplo.pe",
  direccion_principal: {
    direccion: "Av. Arequipa 1234",
    distrito: "Miraflores",
    provincia: "Lima",
    departamento: "Lima",
    latitud: -12.1219,
    longitud: -77.0297,
  },
  direcciones_extra_count: 1,
  creado_en: "2026-12-26T15:00:00Z",
  actualizado_en: "2026-12-26T15:00:00Z",
  registrado_fecha_corta: "26 dic 2026",
  telefonos: [],
  correos: [],
  direcciones: [],
  creado_por_nombre: "Wilmer Abanto",
  actualizado_por_nombre: null,
  creado_en_formatted: "26 dic 2026, 10:00 a. m.",
  actualizado_en_formatted: "26 dic 2026, 10:00 a. m.",
  fue_editado: false,
};

describe("ClientsDirectoryView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
  });

  it("renders literal empty state and hides Nuevo cliente when read-only", () => {
    render(
      <ClientsDirectoryView
        empresaId="emp-1"
        clients={[]}
        config={DEFAULT_CLIENT_CONFIG}
        canEdit={false}
      />,
    );

    expect(
      screen.getByText(/Aún no hay clientes registrados\./i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Nuevo cliente/i }),
    ).not.toBeInTheDocument();
  });

  it("renders client rows with tel:, mailto:, Maps, and opens modal on ?nuevo=1", () => {
    render(
      <ClientsDirectoryView
        empresaId="emp-1"
        clients={[sampleClient]}
        config={DEFAULT_CLIENT_CONFIG}
        canEdit
        openNewOnMount
      />,
    );

    expect(mockReplace).toHaveBeenCalledWith("/dashboard/clientes", {
      scroll: false,
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    expect(
      screen.getAllByText("Ana María Pérez Quispe").length,
    ).toBeGreaterThanOrEqual(1);
    const telLinks = screen.getAllByRole("link", { name: /\+51 987 654 321/i });
    expect(telLinks[0]).toHaveAttribute("href", "tel:+51987654321");

    const mapLinks = screen.getAllByRole("link", {
      name: /Abrir en Google Maps: Av\. Arequipa 1234/i,
    });
    expect(mapLinks[0]).toHaveAttribute("target", "_blank");
    expect(mapLinks[0]).toHaveAttribute("rel", "noopener noreferrer");

    fireEvent.click(screen.getByRole("button", { name: "Cerrar modal" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens modal when openNewOnMount transitions false -> true without remounting", () => {
    const { rerender } = render(
      <ClientsDirectoryView
        empresaId="emp-1"
        clients={[sampleClient]}
        config={DEFAULT_CLIENT_CONFIG}
        canEdit
        openNewOnMount={false}
      />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    rerender(
      <ClientsDirectoryView
        empresaId="emp-1"
        clients={[sampleClient]}
        config={DEFAULT_CLIENT_CONFIG}
        canEdit
        openNewOnMount
      />,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mockReplace).toHaveBeenCalledWith("/dashboard/clientes", {
      scroll: false,
    });
  });
});
