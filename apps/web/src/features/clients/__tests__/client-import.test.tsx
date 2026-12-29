import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientImportPreviewResult } from "@vittkly/shared";

const mockPreviewClientImportAction = vi.fn();
const mockConfirmClientImportAction = vi.fn();

vi.mock("../actions/client-import.actions", () => ({
  previewClientImportAction: (...args: unknown[]) =>
    mockPreviewClientImportAction(...args),
  confirmClientImportAction: (...args: unknown[]) =>
    mockConfirmClientImportAction(...args),
}));

import { ClientImportModal } from "../components/ClientImportModal";

const MOCK_PREVIEW: ClientImportPreviewResult = {
  summary: {
    total: 3,
    toCreate: 1,
    duplicates: 1,
    withErrors: 1,
  },
  rows: [
    {
      rowNumber: 2,
      status: "create",
      displayName: "Ana Torres",
      raw: {
        rowNumber: 2,
        tipo: "Persona",
        nombres: "Ana",
        apellidos: "Torres",
        razon_social: "",
        nombre_comercial: "",
        nombre_o_razon_social: "",
        documento_tipo: "DNI",
        documento_numero: "71234568",
        telefono_tipo: "Móvil",
        codigo_pais: "+51",
        telefono: "987654321",
        telefono_contacto: "",
        telefono_2_tipo: "",
        codigo_pais_2: "",
        telefono_2: "",
        correo_tipo: "Personal",
        correo: "ana@ejemplo.com",
        correo_contacto: "",
        direccion_tipo: "Casa",
        departamento: "",
        provincia: "",
        distrito: "Miraflores",
        direccion: "Av. Larco 123",
        referencia: "",
        anillo_cobertura: "",
        google_maps_url: "",
        origen: "WhatsApp",
        segmento: "",
        notas: "",
        campos_personalizados: {},
      },
      normalized: {
        rowNumber: 2,
        tipo_persona: "persona",
        nombres: "Ana",
        apellidos: "Torres",
        razon_social: "",
        nombre_comercial: "",
        displayName: "Ana Torres",
        documento_tipo: "DNI",
        documento_numero: "71234568",
        documento_numero_normalizado: "71234568",
        telefono_tipo: "movil",
        telefono: "+51 987654321",
        telefono_digitos: "51987654321",
        telefono_contacto: "",
        telefono_2_tipo: "",
        telefono_2: "",
        telefono_2_digitos: "",
        correo_tipo: "personal",
        correo: "ana@ejemplo.com",
        correo_contacto: "",
        direccion_tipo: "casa",
        departamento: "",
        provincia: "",
        distrito: "Miraflores",
        direccion: "Av. Larco 123",
        referencia: "",
        anillo_cobertura: "",
        latitud: null,
        longitud: null,
        origen: "whatsapp",
        segmento_manual: null,
        notas: "",
        campos_personalizados: {},
      },
      errors: [],
    },
    {
      rowNumber: 3,
      status: "duplicate",
      displayName: "Inmobiliaria Sur SAC",
      raw: {
        rowNumber: 3,
        tipo: "Empresa",
        nombres: "",
        apellidos: "",
        razon_social: "Inmobiliaria Sur SAC",
        nombre_comercial: "",
        nombre_o_razon_social: "Inmobiliaria Sur SAC",
        documento_tipo: "RUC",
        documento_numero: "20123456789",
        telefono_tipo: "Oficina",
        codigo_pais: "+51",
        telefono: "911222333",
        telefono_contacto: "",
        telefono_2_tipo: "",
        codigo_pais_2: "",
        telefono_2: "",
        correo_tipo: "Facturación",
        correo: "contacto@sur.pe",
        correo_contacto: "",
        direccion_tipo: "Oficina",
        departamento: "",
        provincia: "",
        distrito: "San Isidro",
        direccion: "Av. Javier Prado 1200",
        referencia: "",
        anillo_cobertura: "",
        google_maps_url: "",
        origen: "Referido",
        segmento: "",
        notas: "",
        campos_personalizados: {},
      },
      normalized: {
        rowNumber: 3,
        tipo_persona: "empresa",
        nombres: "",
        apellidos: "",
        razon_social: "Inmobiliaria Sur SAC",
        nombre_comercial: "",
        displayName: "Inmobiliaria Sur SAC",
        documento_tipo: "RUC",
        documento_numero: "20123456789",
        documento_numero_normalizado: "20123456789",
        telefono_tipo: "oficina",
        telefono: "+51 911222333",
        telefono_digitos: "51911222333",
        telefono_contacto: "",
        telefono_2_tipo: "",
        telefono_2: "",
        telefono_2_digitos: "",
        correo_tipo: "facturacion",
        correo: "contacto@sur.pe",
        correo_contacto: "",
        direccion_tipo: "oficina",
        departamento: "",
        provincia: "",
        distrito: "San Isidro",
        direccion: "Av. Javier Prado 1200",
        referencia: "",
        anillo_cobertura: "",
        latitud: null,
        longitud: null,
        origen: "referido",
        segmento_manual: null,
        notas: "",
        campos_personalizados: {},
      },
      errors: [],
      duplicateReason: "documento",
      duplicateScope: "database",
      existingClientId: "cli-existing-1",
      existingClientName: "Inmobiliaria Sur SAC",
    },
    {
      rowNumber: 4,
      status: "error",
      displayName: "Fila 4",
      raw: {
        rowNumber: 4,
        tipo: "Persona",
        nombres: "",
        apellidos: "",
        razon_social: "",
        nombre_comercial: "",
        nombre_o_razon_social: "",
        documento_tipo: "DNI",
        documento_numero: "123",
        telefono_tipo: "",
        codigo_pais: "",
        telefono: "",
        telefono_contacto: "",
        telefono_2_tipo: "",
        codigo_pais_2: "",
        telefono_2: "",
        correo_tipo: "",
        correo: "malo",
        correo_contacto: "",
        direccion_tipo: "",
        departamento: "",
        provincia: "",
        distrito: "",
        direccion: "",
        referencia: "",
        anillo_cobertura: "",
        google_maps_url: "",
        origen: "",
        segmento: "",
        notas: "",
        campos_personalizados: {},
      },
      normalized: null,
      errors: [
        "Falta el nombre del cliente.",
        "El DNI debe tener exactamente 8 dígitos numéricos.",
      ],
    },
  ],
};

function createCsvFile(content: string, name = "clientes.csv"): File {
  const file = new File([content], name, { type: "text/csv" });
  Object.defineProperty(file, "arrayBuffer", {
    value: async () => new TextEncoder().encode(content).buffer,
  });
  return file;
}

describe("ClientImportModal (VIT-109)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders Step 1 with downloadable template buttons and advances to read-only Step 2 preview without saving", async () => {
    mockPreviewClientImportAction.mockResolvedValue({
      ok: true,
      data: MOCK_PREVIEW,
    });
    mockConfirmClientImportAction.mockResolvedValue({
      ok: true,
      data: {
        createdCount: 1,
        updatedCount: 1,
        skippedCount: 0,
        failedRows: [
          {
            rowNumber: 4,
            displayName: "Fila 4",
            raw: MOCK_PREVIEW.rows[2].raw,
            errors: MOCK_PREVIEW.rows[2].errors,
          },
        ],
      },
    });

    const onClose = vi.fn();
    const onImported = vi.fn();

    render(
      <ClientImportModal
        isOpen={true}
        onClose={onClose}
        onImported={onImported}
      />,
    );

    // Step 1: template download buttons exist
    expect(
      screen.getByRole("button", { name: /Descargar plantilla \(\.xlsx\)/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /\.csv/i })).toBeInTheDocument();

    // Upload CSV file
    const csvContent =
      "Tipo,Nombres,Apellidos,Nombre o Razón social,Tipo de documento,Número de documento,Teléfono,Correo\n" +
      "Persona,Ana,Torres,,DNI,71234568,987654321,ana@ejemplo.com\n";
    const fileInput = screen.getByTestId("client-import-file-input");
    fireEvent.change(fileInput, {
      target: { files: [createCsvFile(csvContent)] },
    });

    // Step 2: preview shown, confirm NOT called yet!
    await waitFor(() => {
      expect(screen.getByTestId("import-preview-kpis")).toBeInTheDocument();
    });
    expect(mockPreviewClientImportAction).toHaveBeenCalledTimes(1);
    expect(mockConfirmClientImportAction).not.toHaveBeenCalled();

    // Summary defaults to skipping duplicates (1 create, 0 update, 1 skip)
    expect(screen.getByTestId("import-confirmation-summary")).toHaveTextContent(
      "Se crearán 1, se actualizarán 0, se omitirán 1.",
    );

    // Download error rows button is visible
    expect(
      screen.getByRole("button", {
        name: /Descargar filas con error \(\.csv\)/i,
      }),
    ).toBeInTheDocument();

    // Switch duplicate strategy to Actualizar existentes
    fireEvent.click(
      screen.getByRole("radio", { name: /Actualizar existentes/i }),
    );
    expect(screen.getByTestId("import-confirmation-summary")).toHaveTextContent(
      "Se crearán 1, se actualizarán 1, se omitirán 0.",
    );

    // Confirm import -> Step 3
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar importación \(2\)/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("import-result-summary")).toBeInTheDocument();
    });
    expect(mockConfirmClientImportAction).toHaveBeenCalledWith(
      expect.objectContaining({ duplicateStrategy: "update" }),
    );

    // Click Ver clientes -> closes and refreshes directory
    fireEvent.click(screen.getByRole("button", { name: /Ver clientes/i }));
    expect(onImported).toHaveBeenCalledTimes(1);
  });
});
