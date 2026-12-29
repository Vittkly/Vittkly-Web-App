import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ANILLOS_COBERTURA,
  DEFAULT_CLIENT_SETTINGS,
  EMPTY_CLIENT_SETTINGS_IN_USE,
  cloneCoverageRings,
  type ClientCoverageRing,
  type ClientSettingsData,
} from "@vittkly/shared";
import type { ClientSettingsBundle } from "../../services/client-settings.repository";

vi.mock("server-only", () => ({}));

const mockRevalidatePath = vi.fn();
const mockResolveActiveOrganization = vi.fn();
const mockGetDashboardContext = vi.fn();
const mockUpdateClientSettingsSection = vi.fn();
const mockCreateServerClient = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => mockCreateServerClient(),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: () => mockResolveActiveOrganization(),
}));

vi.mock("@/features/dashboard/services/modules.service", () => ({
  getDashboardContext: (empresaId?: string) =>
    mockGetDashboardContext(empresaId),
}));

vi.mock("../../services/client-settings.repository", () => ({
  updateClientSettingsSection: (...args: unknown[]) =>
    mockUpdateClientSettingsSection(...args),
}));

import {
  resetClientSettingsSectionAction,
  updateClientSettingsSectionAction,
} from "../client-settings.actions";

function buildMockBundle(
  overrides: Partial<ClientSettingsData> = {},
): ClientSettingsBundle {
  return {
    id: "cfg-1",
    empresaId: "emp-1",
    settings: {
      ...DEFAULT_CLIENT_SETTINGS,
      ...overrides,
    },
    inUse: { ...EMPTY_CLIENT_SETTINGS_IN_USE },
    actualizadoEn: "2026-12-27T00:00:00.000Z",
  };
}

describe("client-settings.actions — VIT-105", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-admin-1",
      active: { id: "emp-1" },
    });
    mockGetDashboardContext.mockResolvedValue({
      user: { id: "user-admin-1" },
      canAccessConfig: true,
      globalCapabilities: { canEditConfig: true },
    });
    mockUpdateClientSettingsSection.mockResolvedValue({
      bundle: buildMockBundle(),
      preservedInUseCodes: [],
    });
  });

  it("rechaza con UNAUTHORIZED cuando el usuario no ha iniciado sesión o no tiene empresa activa", async () => {
    mockResolveActiveOrganization.mockResolvedValueOnce({
      userId: null,
      active: null,
    });

    const unauthRes = await updateClientSettingsSectionAction({
      section: "tipos_telefono",
      data: DEFAULT_CLIENT_SETTINGS.tipos_telefono,
    });

    expect(unauthRes.ok).toBe(false);
    if (!unauthRes.ok) {
      expect(unauthRes.code).toBe("UNAUTHORIZED");
    }
    expect(mockGetDashboardContext).not.toHaveBeenCalled();
    expect(mockUpdateClientSettingsSection).not.toHaveBeenCalled();

    mockResolveActiveOrganization.mockResolvedValueOnce({
      userId: "user-1",
      active: null,
    });

    const noOrgRes = await updateClientSettingsSectionAction({
      section: "tipos_telefono",
      data: DEFAULT_CLIENT_SETTINGS.tipos_telefono,
    });

    expect(noOrgRes.ok).toBe(false);
    if (!noOrgRes.ok) {
      expect(noOrgRes.code).toBe("UNAUTHORIZED");
    }
    expect(mockUpdateClientSettingsSection).not.toHaveBeenCalled();
  });

  it("rechaza con FORBIDDEN a usuarios no administradores sin llamar al repositorio ni revalidar", async () => {
    mockGetDashboardContext.mockResolvedValueOnce({
      user: { id: "user-member-1" },
      canAccessConfig: false,
      globalCapabilities: { canEditConfig: false },
    });

    const res = await updateClientSettingsSectionAction({
      section: "tipos_telefono",
      data: DEFAULT_CLIENT_SETTINGS.tipos_telefono,
    });

    expect(res).toEqual({
      ok: false,
      code: "FORBIDDEN",
      error: "Sin permiso para modificar la configuración de clientes.",
    });
    expect(mockGetDashboardContext).toHaveBeenCalledWith("emp-1");
    expect(mockUpdateClientSettingsSection).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("rechaza con FORBIDDEN al restablecer sección si el usuario no es administrador", async () => {
    mockGetDashboardContext.mockResolvedValueOnce({
      user: { id: "user-member-1" },
      canAccessConfig: false,
    });

    const res = await resetClientSettingsSectionAction("origenes_cliente");

    expect(res).toEqual({
      ok: false,
      code: "FORBIDDEN",
      error: "Sin permiso para modificar la configuración de clientes.",
    });
    expect(mockUpdateClientSettingsSection).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("devuelve VALIDATION_ERROR sin mutar BD cuando el payload falla validación Zod", async () => {
    const invalidList = await updateClientSettingsSectionAction({
      section: "tipos_telefono",
      data: [{ codigo: "movil", nombre: "Móvil", orden: 1, activo: false }],
    });

    expect(invalidList.ok).toBe(false);
    if (!invalidList.ok) {
      expect(invalidList.code).toBe("VALIDATION_ERROR");
      expect(invalidList.fieldErrors).toBeDefined();
    }

    const invalidCustomField = await updateClientSettingsSectionAction({
      section: "campos_personalizados",
      data: [
        {
          codigo: "area_m2",
          nombre: "Área",
          tipo: "medida",
          unidad: "",
          obligatorio: false,
          orden: 1,
          activo: true,
        },
      ],
    });

    expect(invalidCustomField.ok).toBe(false);
    if (!invalidCustomField.ok) {
      expect(invalidCustomField.code).toBe("VALIDATION_ERROR");
    }

    expect(mockUpdateClientSettingsSection).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("permite al administrador actualizar listas, documentos, campos personalizados y segmentos y revalida rutas", async () => {
    const nextOrigenes = [
      ...DEFAULT_CLIENT_SETTINGS.origenes_cliente,
      { codigo: "feria", nombre: "Feria", orden: 7, activo: true },
    ];
    const origenesBundle = buildMockBundle({ origenes_cliente: nextOrigenes });
    mockUpdateClientSettingsSection.mockResolvedValueOnce({
      bundle: origenesBundle,
      preservedInUseCodes: [],
    });

    const origenesRes = await updateClientSettingsSectionAction({
      section: "origenes_cliente",
      data: nextOrigenes,
    });

    expect(origenesRes).toEqual({
      ok: true,
      data: origenesBundle,
      preservedInUseCodes: [],
    });
    expect(mockUpdateClientSettingsSection).toHaveBeenCalledWith(
      "emp-1",
      "user-admin-1",
      "origenes_cliente",
      nextOrigenes,
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/crm-clientes",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/clientes",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");

    // Tipos de documento
    const nextDocs = [
      ...DEFAULT_CLIENT_SETTINGS.tipos_documento,
      {
        codigo: "NIT_CO",
        nombre: "NIT",
        pais: "CO" as const,
        patron_regex: "^[0-9]{9,10}$",
        longitud_min: 9,
        longitud_max: 10,
        solo_digitos: true,
        orden: 5,
        activo: true,
      },
    ];
    mockUpdateClientSettingsSection.mockResolvedValueOnce({
      bundle: buildMockBundle({ tipos_documento: nextDocs }),
      preservedInUseCodes: [],
    });

    const docsRes = await updateClientSettingsSectionAction({
      section: "tipos_documento",
      data: nextDocs,
    });
    expect(docsRes.ok).toBe(true);

    // Campos personalizados (lista + medida)
    const nextCustomFields = [
      {
        codigo: "frecuencia",
        nombre: "Frecuencia deseada",
        tipo: "lista" as const,
        opciones: ["Semanal", "Mensual"],
        obligatorio: true,
        orden: 1,
        activo: true,
      },
      {
        codigo: "superficie",
        nombre: "Superficie",
        tipo: "medida" as const,
        unidad: "m²",
        obligatorio: false,
        orden: 2,
        activo: true,
      },
    ];
    mockUpdateClientSettingsSection.mockResolvedValueOnce({
      bundle: buildMockBundle({ campos_personalizados: nextCustomFields }),
      preservedInUseCodes: [],
    });

    const fieldsRes = await updateClientSettingsSectionAction({
      section: "campos_personalizados",
      data: nextCustomFields,
    });
    expect(fieldsRes.ok).toBe(true);

    // Umbrales y nombres de segmentos (nombre vacío vuelve al original)
    const nextSegments = {
      ...DEFAULT_CLIENT_SETTINGS.umbrales_segmentos,
      vip: {
        ...DEFAULT_CLIENT_SETTINGS.umbrales_segmentos.vip,
        nombre: "   ",
        min_monto_total: 2500,
      },
    };
    mockUpdateClientSettingsSection.mockResolvedValueOnce({
      bundle: buildMockBundle({
        umbrales_segmentos: {
          ...DEFAULT_CLIENT_SETTINGS.umbrales_segmentos,
          vip: {
            ...DEFAULT_CLIENT_SETTINGS.umbrales_segmentos.vip,
            nombre: "VIP",
            min_monto_total: 2500,
          },
        },
      }),
      preservedInUseCodes: [],
    });

    const segmentsRes = await updateClientSettingsSectionAction({
      section: "umbrales_segmentos",
      data: nextSegments,
    });
    expect(segmentsRes.ok).toBe(true);
    expect(mockUpdateClientSettingsSection).toHaveBeenLastCalledWith(
      "emp-1",
      "user-admin-1",
      "umbrales_segmentos",
      expect.objectContaining({
        vip: expect.objectContaining({
          nombre: "VIP",
          min_monto_total: 2500,
        }),
      }),
    );
  });

  it("retorna preservedInUseCodes cuando el repositorio preserva opciones en uso al guardar o restablecer", async () => {
    const bundleWithArchived = buildMockBundle({
      tipos_telefono: [
        { codigo: "movil", nombre: "Móvil", orden: 1, activo: true },
        { codigo: "casa", nombre: "Casa", orden: 2, activo: false },
      ],
    });

    mockUpdateClientSettingsSection.mockResolvedValueOnce({
      bundle: bundleWithArchived,
      preservedInUseCodes: ["casa"],
    });

    const updateRes = await updateClientSettingsSectionAction({
      section: "tipos_telefono",
      data: [{ codigo: "movil", nombre: "Móvil", orden: 1, activo: true }],
    });

    expect(updateRes).toEqual({
      ok: true,
      data: bundleWithArchived,
      preservedInUseCodes: ["casa"],
    });

    // Reset de sección también preserva códigos en uso y revalida
    mockUpdateClientSettingsSection.mockResolvedValueOnce({
      bundle: buildMockBundle(),
      preservedInUseCodes: ["canal_custom"],
    });

    const resetRes = await resetClientSettingsSectionAction("origenes_cliente");

    expect(resetRes.ok).toBe(true);
    if (resetRes.ok) {
      expect(resetRes.preservedInUseCodes).toEqual(["canal_custom"]);
    }
    expect(mockUpdateClientSettingsSection).toHaveBeenLastCalledWith(
      "emp-1",
      "user-admin-1",
      "origenes_cliente",
      DEFAULT_CLIENT_SETTINGS.origenes_cliente,
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/crm-clientes",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/clientes",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
  });

  it("captura errores de persistencia sin revalidar rutas", async () => {
    mockUpdateClientSettingsSection.mockRejectedValueOnce(
      new Error("Error de base de datos"),
    );

    const res = await updateClientSettingsSectionAction({
      section: "tipos_correo",
      data: DEFAULT_CLIENT_SETTINGS.tipos_correo,
    });

    expect(res).toEqual({
      ok: false,
      code: "PERSISTENCE_ERROR",
      error: "Error de base de datos",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("permite guardar y restablecer anillos_cobertura ('Volver a la tabla original') validando duplicados y permisos", async () => {
    // 1. No-admin recibe FORBIDDEN tanto al guardar como al restablecer
    mockGetDashboardContext.mockResolvedValueOnce({
      user: { id: "user-member-1" },
      canAccessConfig: false,
      globalCapabilities: { canEditConfig: false },
    });

    const forbiddenUpdate = await updateClientSettingsSectionAction({
      section: "anillos_cobertura",
      data: cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA),
    });
    expect(forbiddenUpdate).toMatchObject({ ok: false, code: "FORBIDDEN" });

    mockGetDashboardContext.mockResolvedValueOnce({
      user: { id: "user-member-1" },
      canAccessConfig: false,
    });

    const forbiddenReset =
      await resetClientSettingsSectionAction("anillos_cobertura");
    expect(forbiddenReset).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(mockUpdateClientSettingsSection).not.toHaveBeenCalled();

    // 2. Validación Zod bloquea distritos duplicados entre anillos activos
    const duplicateZoneRings: ClientCoverageRing[] = [
      {
        codigo: "anillo_1",
        nombre: "Anillo 1",
        descripcion: "Sin recargo",
        movilidad_tipo: "sin_recargo",
        monto_sugerido: 0,
        sin_cobro_desde: 0,
        distritos: ["Miraflores", "San Isidro"],
        orden: 1,
        activo: true,
      },
      {
        codigo: "anillo_2",
        nombre: "Anillo 2",
        descripcion: "Recargo S/ 20",
        movilidad_tipo: "recargo",
        monto_sugerido: 20,
        sin_cobro_desde: 200,
        distritos: ["miraflores"],
        orden: 2,
        activo: true,
      },
    ];

    const invalidRingsRes = await updateClientSettingsSectionAction({
      section: "anillos_cobertura",
      data: duplicateZoneRings,
    });
    expect(invalidRingsRes.ok).toBe(false);
    if (!invalidRingsRes.ok) {
      expect(invalidRingsRes.code).toBe("VALIDATION_ERROR");
    }
    expect(mockUpdateClientSettingsSection).not.toHaveBeenCalled();

    // 3. Guardar configuración personalizada con las 3 reglas de movilidad
    const customRings: ClientCoverageRing[] = [
      {
        codigo: "anillo_1",
        nombre: "Anillo 1",
        descripcion: "Sin recargo",
        movilidad_tipo: "sin_recargo",
        monto_sugerido: 0,
        sin_cobro_desde: 0,
        distritos: ["Miraflores", "San Isidro", "Barranco"],
        orden: 1,
        activo: true,
      },
      {
        codigo: "anillo_2",
        nombre: "Anillo 2",
        descripcion: "Recargo S/ 25 (sin costo > S/ 180)",
        movilidad_tipo: "recargo",
        monto_sugerido: 25,
        sin_cobro_desde: 180,
        distritos: ["Ate (Salamanca)", "La Molina (Rotonda - Musa)"],
        orden: 2,
        activo: true,
      },
      {
        codigo: "anillo_3",
        nombre: "Anillo Sur",
        descripcion: "Sujeto a cotización (sin costo > S/ 300)",
        movilidad_tipo: "a_cotizar",
        monto_sugerido: 0,
        sin_cobro_desde: 300,
        distritos: ["Punta Hermosa"],
        orden: 3,
        activo: true,
      },
    ];

    const savedBundle = buildMockBundle({ anillos_cobertura: customRings });
    mockUpdateClientSettingsSection.mockResolvedValueOnce({
      bundle: savedBundle,
      preservedInUseCodes: [],
    });

    const saveRes = await updateClientSettingsSectionAction({
      section: "anillos_cobertura",
      data: customRings,
    });

    expect(saveRes).toEqual({
      ok: true,
      data: savedBundle,
      preservedInUseCodes: [],
    });
    expect(mockUpdateClientSettingsSection).toHaveBeenCalledWith(
      "emp-1",
      "user-admin-1",
      "anillos_cobertura",
      customRings,
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/crm-clientes",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/clientes",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");

    // 4. Volver a la tabla original (5 anillos, 56 zonas)
    vi.clearAllMocks();
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-admin-1",
      active: { id: "emp-1" },
    });
    mockGetDashboardContext.mockResolvedValue({
      user: { id: "user-admin-1" },
      canAccessConfig: true,
      globalCapabilities: { canEditConfig: true },
    });
    const resetBundle = buildMockBundle({
      anillos_cobertura: cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA),
    });
    mockUpdateClientSettingsSection.mockResolvedValueOnce({
      bundle: resetBundle,
      preservedInUseCodes: [],
    });

    const resetRes =
      await resetClientSettingsSectionAction("anillos_cobertura");

    expect(resetRes).toEqual({
      ok: true,
      data: resetBundle,
      preservedInUseCodes: [],
    });
    expect(mockUpdateClientSettingsSection).toHaveBeenCalledWith(
      "emp-1",
      "user-admin-1",
      "anillos_cobertura",
      cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA),
    );
    const persistedDefaultRings = mockUpdateClientSettingsSection.mock
      .calls[0]?.[3] as ClientCoverageRing[];
    expect(persistedDefaultRings).toHaveLength(5);
    expect(
      persistedDefaultRings.reduce((acc, r) => acc + r.distritos.length, 0),
    ).toBe(56);
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/crm-clientes",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/clientes",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
  });
});

describe("client-settings.repository — anillos_cobertura inUse & direct persistence", () => {
  it("calcula clientes activos únicos por zona (case/accent-insensitive + subzonas) y guarda sin archivar zonas quitadas", async () => {
    const actualRepo = await vi.importActual<
      typeof import("../../services/client-settings.repository")
    >("../../services/client-settings.repository");

    let storedConfigRow: Record<string, unknown> = {
      id: "cfg-emp-1",
      empresa_id: "emp-1",
      tipos_telefono: DEFAULT_CLIENT_SETTINGS.tipos_telefono,
      tipos_correo: DEFAULT_CLIENT_SETTINGS.tipos_correo,
      tipos_direccion: DEFAULT_CLIENT_SETTINGS.tipos_direccion,
      anillos_cobertura: cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA),
      origenes_cliente: DEFAULT_CLIENT_SETTINGS.origenes_cliente,
      tipos_documento: DEFAULT_CLIENT_SETTINGS.tipos_documento,
      campos_personalizados: [],
      umbrales_segmentos: DEFAULT_CLIENT_SETTINGS.umbrales_segmentos,
      actualizado_en: "2026-12-29T12:00:00.000Z",
      eliminado_en: null,
    };

    const recordedUpdates: Array<Record<string, unknown>> = [];

    mockCreateServerClient.mockResolvedValue({
      from: (table: string) => {
        let op: "select" | "update" | "insert" = "select";
        let payload: Record<string, unknown> | null = null;

        const resolveTableData = () => {
          if (table === "clientes_configuracion") {
            if (op === "update" && payload) {
              recordedUpdates.push(payload);
              storedConfigRow = { ...storedConfigRow, ...payload };
            }
            return { data: storedConfigRow, error: null };
          }
          if (table === "clientes") {
            return {
              data: [
                {
                  id: "c1",
                  origen: "whatsapp",
                  documento_tipo: "DNI",
                  distrito: "Miraflores",
                  campos_personalizados: {},
                },
                {
                  id: "c2",
                  origen: "web",
                  documento_tipo: "DNI",
                  distrito: "miraflores",
                  campos_personalizados: {},
                },
                {
                  id: "c3",
                  origen: "web",
                  documento_tipo: "DNI",
                  distrito: "Jesús María",
                  campos_personalizados: {},
                },
                {
                  id: "c4",
                  origen: "referido",
                  documento_tipo: "DNI",
                  distrito: "La Molina",
                  campos_personalizados: {},
                },
              ],
              error: null,
            };
          }
          if (table === "cliente_direcciones") {
            return {
              data: [
                // c1 tiene dos direcciones en Miraflores -> debe contarse 1 sola vez
                {
                  cliente_id: "c1",
                  tipo: "casa",
                  distrito: "Miraflores",
                  anillo_cobertura: "Anillo 1",
                },
                {
                  cliente_id: "c1",
                  tipo: "oficina",
                  distrito: "MIRAFLORES",
                  anillo_cobertura: "Anillo 1",
                },
                // c3 sin tilde en cliente_direcciones -> coincide con "Jesús María"
                {
                  cliente_id: "c3",
                  tipo: "casa",
                  distrito: "Jesus Maria",
                  anillo_cobertura: "Anillo 1",
                },
                // c4 en La Molina con Anillo 2 -> se atribuye a "La Molina (Rotonda - Musa)"
                {
                  cliente_id: "c4",
                  tipo: "casa",
                  distrito: "La Molina",
                  anillo_cobertura: "Anillo 2",
                },
                // cliente eliminado c-deleted -> ignorado porque no está en activeClientes
                {
                  cliente_id: "c-deleted",
                  tipo: "casa",
                  distrito: "Miraflores",
                  anillo_cobertura: "Anillo 1",
                },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        };

        const builder: Record<string, unknown> = {
          select: () => builder,
          update: (nextPayload: Record<string, unknown>) => {
            op = "update";
            payload = nextPayload;
            return builder;
          },
          insert: (nextPayload: Record<string, unknown>) => {
            op = "insert";
            payload = nextPayload;
            return builder;
          },
          eq: () => builder,
          is: () => builder,
          maybeSingle: async () => resolveTableData(),
          single: async () => resolveTableData(),
          then: (resolve: (val: { data: unknown; error: null }) => void) =>
            Promise.resolve(resolveTableData()).then(resolve),
        };

        return builder;
      },
    });

    const bundle = await actualRepo.getClientSettingsBundle("emp-1");

    expect(bundle.inUse.anillos_cobertura["Miraflores"]).toBe(2);
    expect(bundle.inUse.anillos_cobertura["Jesús María"]).toBe(1);
    expect(bundle.inUse.anillos_cobertura["La Molina (Rotonda - Musa)"]).toBe(
      1,
    );
    expect(
      bundle.inUse.anillos_cobertura[
        "La Molina (hasta Javier Prado / La Molina)"
      ],
    ).toBeUndefined();

    // Quitar "Miraflores" del Anillo 1 NO archiva anillos ni preserva zonas eliminadas
    const reducedRings: ClientCoverageRing[] = [
      {
        codigo: "anillo_1",
        nombre: "Anillo 1",
        descripcion: "Sin recargo",
        movilidad_tipo: "sin_recargo",
        monto_sugerido: 0,
        sin_cobro_desde: 0,
        distritos: ["San Isidro", "Barranco"],
        orden: 1,
        activo: true,
      },
    ];

    const updated = await actualRepo.updateClientSettingsSection(
      "emp-1",
      "user-admin-1",
      "anillos_cobertura",
      reducedRings,
    );

    expect(updated.preservedInUseCodes).toEqual([]);
    expect(updated.bundle.settings.anillos_cobertura).toEqual(reducedRings);
    expect(recordedUpdates).toHaveLength(1);
    expect(recordedUpdates[0]?.anillos_cobertura).toEqual(reducedRings);
  });
});
