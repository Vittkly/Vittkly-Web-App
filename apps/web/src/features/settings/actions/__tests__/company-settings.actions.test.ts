import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateCompanySettingsInput } from "@vittkly/shared";

vi.mock("server-only", () => ({}));

const mockRevalidatePath = vi.fn();
const mockResolveActiveOrganization = vi.fn();
const mockCreateServerClient = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: () => mockResolveActiveOrganization(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => mockCreateServerClient(),
}));

import {
  updateCompanySettingsAction,
  uploadCompanyBrandAssetAction,
} from "../company-settings.actions";
import {
  canUserEditCompanySettings,
  updateCompanySettingsInDb,
  uploadCompanyBrandAssetInDb,
} from "../../services/company-settings.repository";

function makeValidPayload(
  overrides: Partial<UpdateCompanySettingsInput> = {},
): UpdateCompanySettingsInput {
  return {
    razonSocial: "Vitta Kleanly S.A.C.",
    nombreComercial: "Vitta Kleanly",
    ruc: "20609000008",
    direccion: "Av. Javier Prado 4200",
    rubro: "Saneamiento",
    ciudad: "Lima, Lima, Surco",
    departamento: "Lima",
    provincia: "Lima",
    distrito: "Santiago de Surco",
    whatsappTelefono: "+51 987 654 321",
    encabezadoDocumento: "Vitta Kleanly",
    piePaginaDocumento: "Gracias",
    logoRuta: null,
    iconoMenuRuta: null,
    colorMarca: "#2AA8DE",
    modeloOperacion: "ambos",
    menuAcordeon: true,
    ...overrides,
  };
}

function makeSupabaseMock(options: {
  userId?: string | null;
  rpcHandler?: (
    name: string,
    args: Record<string, unknown>,
  ) => { data?: unknown; error?: { code?: string; message: string } | null };
  membership?: {
    id: string;
    es_propietario: boolean;
    perfil_id: string | null;
    perfiles: { codigo: string | null } | null;
  } | null;
  editPerm?: { permiso_codigo: string; alcance: string } | null;
  uploadError?: { message: string } | null;
  empresaUpdateError?: { message: string } | null;
  cfgUpsertError?: { message: string } | null;
}) {
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (options.rpcHandler) {
      return options.rpcHandler(name, args);
    }
    if (name === "puede_editar_configuracion_empresa") {
      return { data: true, error: null };
    }
    return { data: null, error: null };
  });

  const storageUpload = vi.fn(async () => ({
    error: options.uploadError ?? null,
  }));
  const getPublicUrl = vi.fn((path: string) => ({
    data: { publicUrl: `https://cdn.example.com/${path}` },
  }));

  const empresaUpdateEq = vi.fn(async () => ({
    error: options.empresaUpdateError ?? null,
  }));
  const empresaUpdate = vi.fn(() => ({ eq: empresaUpdateEq }));
  const cfgUpsert = vi.fn(async () => ({
    error: options.cfgUpsertError ?? null,
  }));

  const from = vi.fn((table: string) => {
    if (table === "membresias") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: options.membership ?? null,
                  error: null,
                }),
              }),
            }),
          }),
        }),
      };
    }
    if (table === "perfil_permisos") {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: options.editPerm ?? null,
                error: null,
              }),
            }),
          }),
        }),
      };
    }
    if (table === "empresas") {
      return {
        update: empresaUpdate,
      };
    }
    if (table === "empresa_configuracion") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { ajustes: { menu_acordeon: false, otro: "conservar" } },
              error: null,
            }),
          }),
        }),
        upsert: cfgUpsert,
      };
    }
    return {};
  });

  return {
    rpc,
    from,
    storageUpload,
    getPublicUrl,
    empresaUpdate,
    empresaUpdateEq,
    cfgUpsert,
    client: {
      auth: {
        getUser: async () => ({
          data: {
            user:
              options.userId === null
                ? null
                : { id: options.userId ?? "user-1" },
          },
        }),
      },
      rpc,
      from,
      storage: {
        from: () => ({
          upload: storageUpload,
          getPublicUrl,
        }),
      },
    },
  };
}

describe("company-settings.actions & repository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Vitta Kleanly" },
    });
  });

  describe("updateCompanySettingsAction", () => {
    it("rechaza si no hay empresa activa en la sesión", async () => {
      mockResolveActiveOrganization.mockResolvedValueOnce({ active: null });

      const res = await updateCompanySettingsAction(makeValidPayload());
      expect(res).toEqual({
        success: false,
        error: "No hay una empresa activa seleccionada en la sesión actual.",
      });
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });

    it("valida con Zod RUC inválido, razón social vacía y modelo de operación inválido sin llamar a BD", async () => {
      const badRuc = await updateCompanySettingsAction(
        makeValidPayload({ ruc: "20609000009" }),
      );
      expect(badRuc.success).toBe(false);
      expect(badRuc.fieldErrors?.ruc).toBeDefined();

      const badName = await updateCompanySettingsAction(
        makeValidPayload({ nombreComercial: "" }),
      );
      expect(badName.success).toBe(false);
      expect(badName.fieldErrors?.nombreComercial).toBeDefined();

      const badModel = await updateCompanySettingsAction(
        makeValidPayload({
          // @ts-expect-error prueba de validación en tiempo de ejecución
          modeloOperacion: "suscripcion_invalida",
        }),
      );
      expect(badModel.success).toBe(false);
      expect(badModel.fieldErrors?.modeloOperacion).toBeDefined();

      expect(mockCreateServerClient).not.toHaveBeenCalled();
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });

    it("bloquea a usuario no dueño/admin sin ejecutar RPC ni revalidar rutas", async () => {
      const supa = makeSupabaseMock({
        rpcHandler: (name) => {
          if (name === "puede_editar_configuracion_empresa") {
            return { data: false, error: null };
          }
          return { data: null, error: null };
        },
      });
      mockCreateServerClient.mockResolvedValue(supa.client);

      const res = await updateCompanySettingsAction(makeValidPayload());
      expect(res).toEqual({
        success: false,
        error:
          "No tienes permisos para editar la configuración de esta empresa.",
      });
      expect(supa.rpc).toHaveBeenCalledWith(
        "puede_editar_configuracion_empresa",
        { p_empresa_id: "emp-1" },
      );
      expect(supa.rpc).toHaveBeenCalledTimes(1);
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });

    it("ejecuta actualizar_configuracion_empresa scoped a active.id y revalida las 4 rutas", async () => {
      const supa = makeSupabaseMock({});
      mockCreateServerClient.mockResolvedValue(supa.client);

      const res = await updateCompanySettingsAction(makeValidPayload());
      expect(res).toEqual({ success: true });
      expect(supa.rpc).toHaveBeenCalledWith(
        "actualizar_configuracion_empresa",
        expect.objectContaining({
          p_empresa_id: "emp-1",
          p_razon_social: "Vitta Kleanly S.A.C.",
          p_nombre_comercial: "Vitta Kleanly",
          p_ruc: "20609000008",
          p_color_marca: "#2AA8DE",
          p_modelo_operacion: "ambos",
          p_menu_acordeon: true,
        }),
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith(
        "/dashboard/configuraciones/empresa",
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith(
        "/dashboard/configuraciones",
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/accesos");
    });

    it("usa fallback directo a empresas + empresa_configuracion cuando falta la RPC", async () => {
      const supa = makeSupabaseMock({
        rpcHandler: (name) => {
          if (name === "puede_editar_configuracion_empresa") {
            return { data: true, error: null };
          }
          return {
            data: null,
            error: { code: "PGRST202", message: "function not found" },
          };
        },
      });
      mockCreateServerClient.mockResolvedValue(supa.client);

      const res = await updateCompanySettingsInDb("emp-1", {
        ...makeValidPayload(),
        ruc: "20609000008",
      });
      expect(res).toEqual({ success: true });
      expect(supa.empresaUpdateEq).toHaveBeenCalledWith("id", "emp-1");
      expect(supa.cfgUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          empresa_id: "emp-1",
          menu_acordeon: true,
          ajustes: expect.objectContaining({
            otro: "conservar",
            encabezado_documento: "Vitta Kleanly",
          }),
        }),
        { onConflict: "empresa_id" },
      );
    });
  });

  describe("canUserEditCompanySettings fallback", () => {
    it("resuelve dueño/admin y permiso configuracion.editar cuando la RPC falla", async () => {
      const ownerSupa = makeSupabaseMock({
        rpcHandler: () => ({
          data: null,
          error: { code: "PGRST202", message: "missing rpc" },
        }),
        membership: {
          id: "m1",
          es_propietario: true,
          perfil_id: null,
          perfiles: null,
        },
      });
      mockCreateServerClient.mockResolvedValueOnce(ownerSupa.client);
      expect(await canUserEditCompanySettings("emp-1")).toBe(true);

      const deniedSupa = makeSupabaseMock({
        rpcHandler: () => ({
          data: null,
          error: { code: "PGRST202", message: "missing rpc" },
        }),
        membership: {
          id: "m2",
          es_propietario: false,
          perfil_id: "perf-op",
          perfiles: { codigo: "operador" },
        },
        editPerm: {
          permiso_codigo: "configuracion.editar",
          alcance: "ninguna",
        },
      });
      mockCreateServerClient.mockResolvedValueOnce(deniedSupa.client);
      expect(await canUserEditCompanySettings("emp-1")).toBe(false);
    });
  });

  describe("uploadCompanyBrandAssetAction & repository", () => {
    it("rechaza sin empresa activa o sin archivo válido", async () => {
      mockResolveActiveOrganization.mockResolvedValueOnce({ active: null });
      const fd = new FormData();
      expect(await uploadCompanyBrandAssetAction(fd)).toEqual({
        success: false,
        error: "No hay una empresa activa seleccionada en la sesión actual.",
      });

      const emptyFd = new FormData();
      emptyFd.set("kind", "logo");
      expect(await uploadCompanyBrandAssetAction(emptyFd)).toEqual({
        success: false,
        error: "Selecciona un archivo de imagen válido.",
      });
    });

    it("valida permiso, MIME permitido, límite de 5 MB y prefija ruta con empresaId", async () => {
      const deniedSupa = makeSupabaseMock({
        rpcHandler: () => ({ data: false, error: null }),
      });
      mockCreateServerClient.mockResolvedValueOnce(deniedSupa.client);
      const validFile = new File(["img"], "logo.png", { type: "image/png" });
      expect(
        await uploadCompanyBrandAssetInDb("emp-1", "logo", validFile),
      ).toEqual({
        success: false,
        error:
          "No tienes permisos para subir archivos de marca en esta empresa.",
      });

      const allowedSupa = makeSupabaseMock({});
      mockCreateServerClient.mockResolvedValue(allowedSupa.client);

      const badMime = new File(["bin"], "doc.pdf", { type: "application/pdf" });
      const badMimeRes = await uploadCompanyBrandAssetInDb(
        "emp-1",
        "icono",
        badMime,
      );
      expect(badMimeRes.success).toBe(false);
      expect(badMimeRes.error).toContain("Formato no permitido");

      const bigFile = new File(
        [new Uint8Array(5 * 1024 * 1024 + 1)],
        "big.png",
        {
          type: "image/png",
        },
      );
      const bigRes = await uploadCompanyBrandAssetInDb(
        "emp-1",
        "logo",
        bigFile,
      );
      expect(bigRes.success).toBe(false);
      expect(bigRes.error).toContain("5 MB");

      const fd = new FormData();
      fd.set("kind", "icono");
      fd.set("file", validFile);
      const okRes = await uploadCompanyBrandAssetAction(fd);
      expect(okRes.success).toBe(true);
      expect(okRes.url).toMatch(
        /^https:\/\/cdn\.example\.com\/emp-1\/icono-.*\.png$/,
      );
    });
  });
});
