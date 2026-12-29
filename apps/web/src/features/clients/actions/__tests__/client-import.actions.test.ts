import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientImportRawRow } from "@vittkly/shared";

const mockResolveActiveOrganization = vi.fn();
const mockCanUserEditClients = vi.fn();
const mockPreviewClientImportInDb = vi.fn();
const mockConfirmClientImportInDb = vi.fn();
const mockRevalidatePath = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: (...args: unknown[]) =>
    mockResolveActiveOrganization(...args),
}));

vi.mock("../../services/clients.repository", () => ({
  canUserEditClients: (...args: unknown[]) => mockCanUserEditClients(...args),
}));

vi.mock("../../services/client-import.repository", () => ({
  previewClientImportInDb: (...args: unknown[]) =>
    mockPreviewClientImportInDb(...args),
  confirmClientImportInDb: (...args: unknown[]) =>
    mockConfirmClientImportInDb(...args),
}));

import {
  confirmClientImportAction,
  previewClientImportAction,
} from "../client-import.actions";

const SAMPLE_ROWS: ClientImportRawRow[] = [
  {
    rowNumber: 2,
    tipo: "Persona",
    nombres: "Ana",
    apellidos: "Torres",
    razon_social: "",
    nombre_comercial: "",
    nombre_o_razon_social: "",
    documento_tipo: "DNI",
    documento_numero: "71234568",
    telefono_tipo: "",
    codigo_pais: "",
    telefono: "987654321",
    telefono_contacto: "",
    telefono_2_tipo: "",
    codigo_pais_2: "",
    telefono_2: "",
    correo_tipo: "",
    correo: "ana@ejemplo.com",
    correo_contacto: "",
    direccion_tipo: "",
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
];

describe("client-import.actions (VIT-109)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated preview requests with UNAUTHORIZED", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: null,
      active: null,
    });

    const res = await previewClientImportAction(SAMPLE_ROWS);
    expect(res).toMatchObject({ ok: false, code: "UNAUTHORIZED" });
    expect(mockPreviewClientImportInDb).not.toHaveBeenCalled();
  });

  it("rejects users without edit permission with FORBIDDEN", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Vittkly" },
    });
    mockCanUserEditClients.mockResolvedValue(false);

    const res = await previewClientImportAction(SAMPLE_ROWS);
    expect(res).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(mockPreviewClientImportInDb).not.toHaveBeenCalled();
  });

  it("runs read-only preview without writing to DB or revalidating", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Vittkly" },
    });
    mockCanUserEditClients.mockResolvedValue(true);
    mockPreviewClientImportInDb.mockResolvedValue({
      summary: { total: 1, toCreate: 1, duplicates: 0, withErrors: 0 },
      rows: [],
    });

    const res = await previewClientImportAction(SAMPLE_ROWS);
    expect(res.ok).toBe(true);
    expect(mockPreviewClientImportInDb).toHaveBeenCalledWith(
      "emp-1",
      SAMPLE_ROWS,
    );
    expect(mockConfirmClientImportInDb).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("confirms import with chosen duplicate strategy and revalidates /dashboard/clientes", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Vittkly" },
    });
    mockCanUserEditClients.mockResolvedValue(true);
    mockConfirmClientImportInDb.mockResolvedValue({
      createdCount: 1,
      updatedCount: 0,
      skippedCount: 0,
      failedRows: [],
    });

    const res = await confirmClientImportAction({
      rows: SAMPLE_ROWS,
      duplicateStrategy: "update",
    });

    expect(res).toEqual({
      ok: true,
      data: {
        createdCount: 1,
        updatedCount: 0,
        skippedCount: 0,
        failedRows: [],
      },
    });
    expect(mockConfirmClientImportInDb).toHaveBeenCalledWith(
      "emp-1",
      "user-1",
      SAMPLE_ROWS,
      "update",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
  });
});
