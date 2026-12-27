import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CLIENT_SETTINGS,
  EMPTY_CLIENT_SETTINGS_IN_USE,
  type ClientSettingsData,
} from "@vittkly/shared";
import type { ClientSettingsBundle } from "../../services/client-settings.repository";

const mockRevalidatePath = vi.fn();
const mockResolveActiveOrganization = vi.fn();
const mockGetDashboardContext = vi.fn();
const mockUpdateClientSettingsSection = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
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
});
