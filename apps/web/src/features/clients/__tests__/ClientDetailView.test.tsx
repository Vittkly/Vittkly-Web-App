import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_CLIENT_CONFIG } from "@vittkly/shared";
import { ClientDetailView } from "../components/ClientDetailView";
import type { ClientDetail } from "../types/client.types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock("../actions/clients.actions", () => ({
  saveClientAction: vi.fn(),
  checkClientDuplicatesAction: vi.fn().mockResolvedValue({
    duplicateDocument: null,
    phoneWarnings: [],
  }),
}));

const sampleDetail: ClientDetail = {
  id: "11111111-1111-4111-8111-111111111111",
  empresa_id: "emp-1",
  tipo_persona: "empresa",
  nombre_completo: "Servicios Andinos SAC",
  nombres: null,
  apellidos: null,
  razon_social: "Servicios Andinos SAC",
  nombre_comercial: "Andinos Clean",
  documento_tipo: "RUC",
  documento_numero: "20555666777",
  origen: "referido",
  notas: "Ingresar por puerta lateral.",
  campos_personalizados: {
    area_local: { valor: 120, unidad: "m²" },
  },
  telefonos: [
    {
      id: "tel-1",
      tipo: "Móvil",
      numero: "+51 987 654 321",
      numero_digitos: "51987654321",
      etiqueta_contacto: "Gerencia",
      es_principal: true,
      usos: ["cotizaciones", "cobros"],
    },
  ],
  correos: [
    {
      id: "mail-1",
      tipo: "Facturación",
      correo: "facturacion@andinos.pe",
      etiqueta_contacto: "Contabilidad",
      es_principal: true,
      usos: ["facturas_vencidas"],
    },
  ],
  direcciones: [
    {
      id: "dir-1",
      tipo: "Oficina",
      direccion: "Av. Javier Prado 456",
      departamento: "Lima",
      provincia: "Lima",
      distrito: "San Isidro",
      anillo_cobertura: "Anillo 1",
      referencia: "Piso 4",
      latitud: -12.091,
      longitud: -77.028,
      es_principal: true,
    },
  ],
  creado_por: { id: "u-1", nombre: "Wilmer Abanto" },
  actualizado_por: { id: "u-2", nombre: "María López" },
  creado_en: "2026-12-20T15:00:00Z",
  actualizado_en: "2026-12-26T18:00:00Z",
  creado_en_formatted: "20 dic 2026, 10:00 a. m.",
  actualizado_en_formatted: "26 dic 2026, 1:00 p. m.",
  registrado_fecha_corta: "20 dic 2026",
  fue_editado: true,
};

describe("ClientDetailView", () => {
  it("renders audit info, tel:, WhatsApp, mailto:, Maps, uses, custom fields, and notes", () => {
    render(
      <ClientDetailView
        empresaId="emp-1"
        client={sampleDetail}
        config={{
          ...DEFAULT_CLIENT_CONFIG,
          campos_personalizados: [
            {
              codigo: "area_local",
              nombre: "Área del local",
              tipo: "medida",
              unidades: ["m²"],
              unidad_default: "m²",
              activo: true,
            },
          ],
        }}
        canEdit
      />,
    );

    expect(
      screen.getByRole("link", { name: /Directorio de clientes/i }),
    ).toHaveAttribute("href", "/dashboard/clientes");
    expect(screen.getByText("Servicios Andinos SAC")).toBeInTheDocument();
    expect(screen.getByText(/Wilmer Abanto/)).toBeInTheDocument();
    expect(screen.getByText(/María López/)).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: "+51 987 654 321" }),
    ).toHaveAttribute("href", "tel:+51987654321");
    expect(
      screen.getByRole("link", {
        name: /Escribir por WhatsApp a \+51 987 654 321/i,
      }),
    ).toHaveAttribute("href", "https://wa.me/51987654321");
    expect(
      screen.getByRole("link", { name: /facturacion@andinos\.pe/i }),
    ).toHaveAttribute("href", "mailto:facturacion@andinos.pe");
    expect(
      screen.getByRole("link", {
        name: /Abrir en Google Maps: Av\. Javier Prado 456/i,
      }),
    ).toHaveAttribute("rel", "noopener noreferrer");

    expect(screen.getByText("Envío de cotizaciones")).toBeInTheDocument();
    expect(screen.getByText("120 m²")).toBeInTheDocument();
    expect(
      screen.getByText("Ingresar por puerta lateral."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Editar/i })).toBeInTheDocument();
  });
});
