import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CLIENT_CONFIG,
  type ClientConfigCatalog,
  type ClientCoverageRing,
  type ClientImportRawRow,
} from "@vittkly/shared";

vi.mock("server-only", () => ({}));

const mockResolveActiveOrganization = vi.fn();
const mockCanUserEditClients = vi.fn();
const mockGetClientsConfig = vi.fn();
const mockRecalculateCompanyClientSegments = vi.fn();
const mockPreviewClientImportInDb = vi.fn();
const mockConfirmClientImportInDb = vi.fn();
const mockRevalidatePath = vi.fn();
const mockCreateServerClient = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => mockCreateServerClient(),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: (...args: unknown[]) =>
    mockResolveActiveOrganization(...args),
}));

vi.mock("../../services/clients.repository", () => ({
  canUserEditClients: (...args: unknown[]) => mockCanUserEditClients(...args),
  getClientsConfig: (...args: unknown[]) => mockGetClientsConfig(...args),
}));

vi.mock("../../services/clients-profile.repository", () => ({
  recalculateCompanyClientSegments: (...args: unknown[]) =>
    mockRecalculateCompanyClientSegments(...args),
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

describe("client-import.repository — auto-asignación de anillo_cobertura en importación Excel/CSV", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRecalculateCompanyClientSegments.mockResolvedValue(undefined);
  });

  it("auto-asigna anillo_cobertura al crear clientes nuevos usando anillos_cobertura de la empresa (o DEFAULT_ANILLOS_COBERTURA si está vacío)", async () => {
    const actualImportRepo = await vi.importActual<
      typeof import("../../services/client-import.repository")
    >("../../services/client-import.repository");

    // Config vacía -> cae automáticamente en DEFAULT_ANILLOS_COBERTURA
    const emptyRingsConfig: ClientConfigCatalog = {
      ...DEFAULT_CLIENT_CONFIG,
      anillos_cobertura: [],
    };
    mockGetClientsConfig.mockResolvedValueOnce(emptyRingsConfig);

    const insertedAddresses: Array<Record<string, unknown>> = [];
    let createdClientCounter = 0;

    mockCreateServerClient.mockResolvedValue({
      from: (table: string) => {
        let op: "select" | "insert" | "update" = "select";
        let payload: Record<string, unknown> | null = null;

        const builder: Record<string, unknown> = {
          select: () => builder,
          insert: (nextPayload: Record<string, unknown>) => {
            op = "insert";
            payload = nextPayload;
            if (table === "cliente_direcciones") {
              insertedAddresses.push(nextPayload);
            }
            return builder;
          },
          update: (nextPayload: Record<string, unknown>) => {
            op = "update";
            payload = nextPayload;
            return builder;
          },
          eq: () => builder,
          is: () => builder,
          order: () => builder,
          limit: () => builder,
          maybeSingle: async () => ({ data: null, error: null }),
          single: async () => {
            if (table === "clientes" && op === "insert") {
              createdClientCounter += 1;
              return {
                data: { id: `cli-new-${createdClientCounter}` },
                error: null,
              };
            }
            return { data: payload, error: null };
          },
          then: (resolve: (val: { data: unknown; error: null }) => void) => {
            if (op === "select") {
              return Promise.resolve({ data: [], error: null }).then(resolve);
            }
            return Promise.resolve({ data: payload, error: null }).then(
              resolve,
            );
          },
        };

        return builder;
      },
    });

    const rowsToImport: ClientImportRawRow[] = [
      {
        ...SAMPLE_ROWS[0]!,
        rowNumber: 2,
        documento_numero: "71234561",
        telefono: "987654321",
        distrito: "Miraflores",
        direccion: "Av. Larco 123",
      },
      {
        ...SAMPLE_ROWS[0]!,
        rowNumber: 3,
        nombres: "Luis",
        apellidos: "Paredes",
        documento_numero: "71234562",
        telefono: "987654322",
        distrito: "San Martín de Porres",
        direccion: "Av. Perú 2500",
      },
      {
        ...SAMPLE_ROWS[0]!,
        rowNumber: 4,
        nombres: "Carla",
        apellidos: "Ríos",
        documento_numero: "71234563",
        telefono: "987654323",
        distrito: "Arequipa",
        direccion: "Calle Mercaderes 100",
      },
    ];

    const res = await actualImportRepo.confirmClientImportInDb(
      "emp-1",
      "user-1",
      rowsToImport,
      "skip",
    );

    expect(res.createdCount).toBe(3);
    expect(insertedAddresses).toHaveLength(3);
    expect(insertedAddresses[0]).toMatchObject({
      cliente_id: "cli-new-1",
      distrito: "Miraflores",
      anillo_cobertura: "Anillo 1",
    });
    expect(insertedAddresses[1]).toMatchObject({
      cliente_id: "cli-new-2",
      distrito: "San Martín de Porres",
      anillo_cobertura: "Anillo 3",
    });
    expect(insertedAddresses[2]).toMatchObject({
      cliente_id: "cli-new-3",
      distrito: "Arequipa",
      anillo_cobertura: null,
    });
  });

  it("actualiza anillo_cobertura en cliente_direcciones al actualizar un cliente duplicado con nuevo distrito según los anillos configurados de la empresa", async () => {
    const actualImportRepo = await vi.importActual<
      typeof import("../../services/client-import.repository")
    >("../../services/client-import.repository");

    const customRings: ClientCoverageRing[] = [
      {
        codigo: "zona_vip",
        nombre: "Zona Corporativa",
        descripcion: "Sin recargo",
        movilidad_tipo: "sin_recargo",
        monto_sugerido: 0,
        sin_cobro_desde: 0,
        distritos: ["San Isidro", "Miraflores"],
        orden: 1,
        activo: true,
      },
    ];

    mockGetClientsConfig.mockResolvedValueOnce({
      ...DEFAULT_CLIENT_CONFIG,
      anillos_cobertura: customRings,
    });

    const addressUpdates: Array<Record<string, unknown>> = [];

    mockCreateServerClient.mockResolvedValue({
      from: (table: string) => {
        let op: "select" | "insert" | "update" = "select";
        let payload: Record<string, unknown> | null = null;

        const builder: Record<string, unknown> = {
          select: () => builder,
          insert: (nextPayload: Record<string, unknown>) => {
            op = "insert";
            payload = nextPayload;
            return builder;
          },
          update: (nextPayload: Record<string, unknown>) => {
            op = "update";
            payload = nextPayload;
            if (table === "cliente_direcciones") {
              addressUpdates.push(nextPayload);
            }
            return builder;
          },
          eq: () => builder,
          is: () => builder,
          order: () => builder,
          limit: () => builder,
          maybeSingle: async () => {
            if (table === "cliente_direcciones" && op === "select") {
              return { data: { id: "addr-existing-1" }, error: null };
            }
            return { data: null, error: null };
          },
          single: async () => ({ data: payload, error: null }),
          then: (resolve: (val: { data: unknown; error: null }) => void) => {
            if (table === "clientes" && op === "select") {
              return Promise.resolve({
                data: [
                  {
                    id: "cli-existing-1",
                    nombre_completo: "Ana Torres",
                    documento_numero_normalizado: "71234568",
                    telefono: "+51 987654321",
                  },
                ],
                error: null,
              }).then(resolve);
            }
            return Promise.resolve({ data: [], error: null }).then(resolve);
          },
        };

        return builder;
      },
    });

    const duplicateRow: ClientImportRawRow[] = [
      {
        ...SAMPLE_ROWS[0]!,
        distrito: "San Isidro",
        direccion: "Av. Rivera Navarrete 500",
      },
    ];

    const res = await actualImportRepo.confirmClientImportInDb(
      "emp-1",
      "user-1",
      duplicateRow,
      "update",
    );

    expect(res.updatedCount).toBe(1);
    expect(addressUpdates).toHaveLength(1);
    expect(addressUpdates[0]).toMatchObject({
      direccion: "Av. Rivera Navarrete 500",
      distrito: "San Isidro",
      anillo_cobertura: "Zona Corporativa",
      actualizado_por: "user-1",
    });
  });
});
