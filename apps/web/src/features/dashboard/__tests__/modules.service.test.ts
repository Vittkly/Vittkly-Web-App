import { beforeEach, describe, expect, it, vi } from "vitest";
import { CANONICAL_MODULES, getPlanModuleCodes } from "@vittkly/shared";

vi.mock("server-only", () => ({}));

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

import {
  getDashboardContext,
  logModuleLockView,
} from "../services/modules.service";

interface MockContextOptions {
  estado?: string;
  pruebaHasta?: string | null;
  planCodigo?: "inicia" | "crece" | "empresa";
  planModulos?: string[];
  esPropietario?: boolean;
  propietarioId?: string;
  nullSuscripcion?: boolean;
  cuentasError?: { message: string } | null;
  perfilCodigo?: string;
  permisos?: Array<{ permiso_codigo: string; alcance: string | null }>;
  modeloOperacion?: string | null;
  dbModuloOverrides?: Record<string, { disponible: boolean }>;
}

function setupSupabaseMock(opts: MockContextOptions = {}) {
  const {
    estado = "prueba",
    pruebaHasta = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
    planCodigo = "inicia",
    planModulos = getPlanModuleCodes(planCodigo),
    esPropietario = true,
    propietarioId = "user-1",
    nullSuscripcion = false,
    cuentasError = null,
    perfilCodigo = "admin",
    permisos = [],
    modeloOperacion = "ambos",
    dbModuloOverrides = {},
  } = opts;

  mockGetUser.mockResolvedValue({
    data: {
      user: {
        id: "user-1",
        email: "admin@vittkly.com",
        user_metadata: {},
      },
    },
    error: null,
  });

  const planNombre =
    planCodigo === "inicia"
      ? "Inicia"
      : planCodigo === "crece"
        ? "Crece"
        : "Empresa";

  mockFrom.mockImplementation((table: string) => {
    if (table === "usuarios") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: "user-1",
                nombre: "Admin Test",
                correo: "admin@vittkly.com",
                avatar_ruta: null,
                ultima_empresa_id: "emp-1",
              },
            }),
          }),
        }),
      };
    }

    if (table === "membresias") {
      return {
        select: () => ({
          eq: () => ({
            eq: async () => ({
              data: [
                {
                  id: "mem-1",
                  empresa_id: "emp-1",
                  perfil_id: "perf-1",
                  es_propietario: esPropietario,
                  acceso_web: true,
                  activo: true,
                  empresas: {
                    id: "emp-1",
                    cuenta_id: "cta-1",
                    razon_social: "Empresa Test SAC",
                    nombre_comercial: "Empresa Test",
                    ruc: "20123456789",
                    modelo_operacion: modeloOperacion,
                    moneda: "PEN",
                    pais: "PE",
                    activa: true,
                    logo_ruta: null,
                    icono_menu_ruta: null,
                    color_marca: null,
                  },
                  perfiles: {
                    id: "perf-1",
                    codigo: perfilCodigo,
                    nombre: esPropietario ? "Administrador" : "Operaciones",
                    descripcion: null,
                    configuracion: null,
                  },
                },
              ],
            }),
          }),
        }),
      };
    }

    if (table === "cuentas") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: cuentasError
                ? null
                : {
                    id: "cta-1",
                    propietario_id: propietarioId,
                    suscripciones: nullSuscripcion
                      ? null
                      : {
                          estado,
                          prueba_hasta: pruebaHasta,
                          planes: {
                            id: `plan-${planCodigo}`,
                            codigo: planCodigo,
                            nombre: planNombre,
                            usuarios_incluidos: 3,
                          },
                        },
                  },
              error: cuentasError,
            }),
          }),
        }),
      };
    }

    if (table === "plan_modulos") {
      return {
        select: () => ({
          eq: async () => ({
            data: planModulos.map((modulo_codigo) => ({ modulo_codigo })),
          }),
        }),
      };
    }

    if (table === "perfiles") {
      return {
        select: () => ({
          or: async () => ({ data: [] }),
        }),
      };
    }

    if (table === "perfil_permisos") {
      return {
        select: () => ({
          eq: async () => ({
            data: permisos.map((p) => ({
              permiso_codigo: p.permiso_codigo,
              alcance: p.alcance,
              permisos: { descripcion: p.permiso_codigo },
            })),
          }),
        }),
      };
    }

    if (table === "modulos") {
      return {
        select: () => ({
          order: async () => ({
            data:
              Object.keys(dbModuloOverrides).length > 0
                ? CANONICAL_MODULES.map((m) => ({
                    codigo: m.code,
                    nombre: m.label,
                    grupo: m.process === "root" ? "sin_grupo" : m.process,
                    modelo: m.modelo,
                    etapa: 1,
                    disponible:
                      dbModuloOverrides[m.code]?.disponible ?? !m.isPronto,
                    orden: m.orden,
                  }))
                : [],
          }),
        }),
      };
    }

    if (table === "empresa_configuracion") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { menu_acordeon: true } }),
          }),
        }),
      };
    }

    return {
      select: () => ({
        eq: async () => ({ data: [] }),
      }),
    };
  });
}

describe("modules.service — VIT-43 plan & trial access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("desbloquea los 19 módulos durante una prueba activa de 30 días aunque el plan base sea Inicia", async () => {
    setupSupabaseMock({
      estado: "prueba",
      pruebaHasta: new Date(
        Date.now() + 20 * 24 * 60 * 60 * 1000,
      ).toISOString(),
      planCodigo: "inicia",
      esPropietario: true,
    });

    const ctx = await getDashboardContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.allowedByPlanModules).toHaveLength(CANONICAL_MODULES.length);
    expect(ctx?.allowedModules).toHaveLength(CANONICAL_MODULES.length);
    expect(ctx?.planLockedModules).toHaveLength(0);
    expect(ctx?.activePlan.estadoSuscripcion).toBe("prueba");
  });

  it("aplica plan_modulos cuando la prueba expiró o el plan está activo", async () => {
    const iniciaModules = getPlanModuleCodes("inicia");
    setupSupabaseMock({
      estado: "prueba",
      pruebaHasta: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      planCodigo: "inicia",
      planModulos: iniciaModules,
      esPropietario: true,
    });

    const expiredCtx = await getDashboardContext();
    expect(expiredCtx).not.toBeNull();
    expect(expiredCtx?.allowedModules).toEqual(
      expect.arrayContaining(iniciaModules),
    );
    expect(expiredCtx?.allowedModules.length).toBe(iniciaModules.length);
    expect(expiredCtx?.planLockedModules.length).toBe(
      CANONICAL_MODULES.length - iniciaModules.length,
    );

    setupSupabaseMock({
      estado: "activa",
      pruebaHasta: null,
      planCodigo: "inicia",
      planModulos: iniciaModules,
      esPropietario: true,
    });

    const activeCtx = await getDashboardContext();
    expect(activeCtx?.allowedModules.length).toBe(iniciaModules.length);
    expect(activeCtx?.planLockedModules.length).toBe(
      CANONICAL_MODULES.length - iniciaModules.length,
    );
  });

  it("bloquea todos los módulos por plan cuando la suscripción está suspendida o cancelada", async () => {
    for (const estado of ["suspendida", "cancelada"]) {
      setupSupabaseMock({
        estado,
        pruebaHasta: null,
        planCodigo: "empresa",
        esPropietario: true,
      });

      const ctx = await getDashboardContext();
      expect(ctx).not.toBeNull();
      expect(ctx?.allowedByPlanModules).toHaveLength(0);
      expect(ctx?.allowedModules).toHaveLength(0);
      expect(ctx?.planLockedModules).toHaveLength(CANONICAL_MODULES.length);
    }
  });

  it("excluye de planLockedModules los módulos restringidos por perfil de usuario", async () => {
    // Usuario no-admin que solo tiene permiso de ver 'trabajos' (Inicia) y 'post_venta' (Crece)
    // pero NO tiene permiso para 'rentabilidad' (Crece) ni 'marketing' (Empresa).
    setupSupabaseMock({
      estado: "activa",
      pruebaHasta: null,
      planCodigo: "inicia",
      planModulos: getPlanModuleCodes("inicia"),
      esPropietario: false,
      perfilCodigo: "ventas_operaciones",
      permisos: [
        { permiso_codigo: "trabajos.ver", alcance: "todas" },
        { permiso_codigo: "post_venta.ver", alcance: "todas" },
      ],
    });

    const ctx = await getDashboardContext();
    expect(ctx).not.toBeNull();

    // 'trabajos' está en Inicia y en el perfil -> permitido
    expect(ctx?.allowedModules).toContain("trabajos");

    // 'post_venta' está en el perfil, pero requiere Crece -> planLockedModules
    const lockedCodes = ctx?.planLockedModules.map((m) => m.codigo) ?? [];
    expect(lockedCodes).toContain("post_venta");

    // 'rentabilidad' y 'marketing' NO están en el perfil -> deben quedar ocultos en roleRestrictedModules
    expect(lockedCodes).not.toContain("rentabilidad");
    expect(lockedCodes).not.toContain("marketing");

    const restrictedCodes =
      ctx?.roleRestrictedModules.map((m) => m.codigo) ?? [];
    expect(restrictedCodes).toContain("rentabilidad");
    expect(restrictedCodes).toContain("marketing");
  });

  it("logModuleLockView invoca registrar_bloqueo_modulo sin lanzar excepción si falla", async () => {
    mockRpc.mockResolvedValueOnce({ data: "lock-1", error: null });
    await expect(
      logModuleLockView("emp-1", "cotizaciones"),
    ).resolves.toBeUndefined();
    expect(mockRpc).toHaveBeenCalledWith("registrar_bloqueo_modulo", {
      p_empresa_id: "emp-1",
      p_modulo_codigo: "cotizaciones",
    });

    mockRpc.mockRejectedValueOnce(new Error("RPC failure"));
    await expect(
      logModuleLockView("emp-1", "cotizaciones"),
    ).resolves.toBeUndefined();
  });

  it("no trata prueba_hasta = null como prueba infinita y usa plan_modulos", async () => {
    const iniciaModules = getPlanModuleCodes("inicia");
    setupSupabaseMock({
      estado: "prueba",
      pruebaHasta: null,
      planCodigo: "inicia",
      planModulos: iniciaModules,
      esPropietario: true,
    });

    const ctx = await getDashboardContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.allowedModules.length).toBe(iniciaModules.length);
    expect(ctx?.planLockedModules.length).toBe(
      CANONICAL_MODULES.length - iniciaModules.length,
    );
  });

  it("falla cerrado (suspendida/inicia/0 usuarios) si no existe suscripción", async () => {
    setupSupabaseMock({
      nullSuscripcion: true,
      esPropietario: true,
    });

    const ctx = await getDashboardContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.activePlan.estadoSuscripcion).toBe("suspendida");
    expect(ctx?.activePlan.codigo).toBe("inicia");
    expect(ctx?.activePlan.usuariosIncluidos).toBe(0);
    expect(ctx?.allowedModules).toHaveLength(0);
  });

  it("propaga error si la consulta de cuenta/suscripción falla en vez de simular plan suspendido", async () => {
    setupSupabaseMock({
      cuentasError: { message: "Connection timeout" },
    });

    await expect(getDashboardContext()).rejects.toThrow(
      "No se pudo verificar la suscripción de la empresa.",
    );
  });

  it("no usa fallback TS cuando plan_modulos está vacío para un plan activo", async () => {
    setupSupabaseMock({
      estado: "activa",
      pruebaHasta: null,
      planCodigo: "empresa",
      planModulos: [],
      esPropietario: true,
    });

    const ctx = await getDashboardContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.allowedByPlanModules).toHaveLength(0);
    expect(ctx?.allowedModules).toHaveLength(0);
  });

  it("calcula canManagePlan solo para propietario de empresa o propietario de cuenta", async () => {
    setupSupabaseMock({
      esPropietario: false,
      propietarioId: "other-user",
      perfilCodigo: "operaciones",
      permisos: [{ permiso_codigo: "configuracion.editar", alcance: null }],
    });

    const nonOwnerCtx = await getDashboardContext();
    expect(nonOwnerCtx?.globalCapabilities.canEditConfig).toBe(true);
    expect(nonOwnerCtx?.globalCapabilities.canManagePlan).toBe(false);

    setupSupabaseMock({
      esPropietario: true,
      propietarioId: "user-1",
    });

    const ownerCtx = await getDashboardContext();
    expect(ownerCtx?.globalCapabilities.canManagePlan).toBe(true);
  });
});

describe("modules.service — VIT-46 modelo_operacion y módulos Pronto", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("filtra módulos según modelo_operacion = 'visita' (oculta contratos, calidad, valorizaciones)", async () => {
    setupSupabaseMock({
      estado: "prueba",
      pruebaHasta: new Date(
        Date.now() + 10 * 24 * 60 * 60 * 1000,
      ).toISOString(),
      esPropietario: true,
      modeloOperacion: "visita",
    });

    const ctx = await getDashboardContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.allowedModules).toContain("post_venta");
    expect(ctx?.allowedModules).toContain("marketing");
    expect(ctx?.allowedModules).toContain("sitio_web_reservas");
    expect(ctx?.allowedModules).toContain("ocurrencias");
    expect(ctx?.allowedModules).not.toContain("contratos");
    expect(ctx?.allowedModules).not.toContain("calidad");
    expect(ctx?.allowedModules).not.toContain("valorizaciones");
  });

  it("filtra módulos según modelo_operacion = 'contrato' (oculta post_venta, marketing, sitio_web_reservas)", async () => {
    setupSupabaseMock({
      estado: "prueba",
      pruebaHasta: new Date(
        Date.now() + 10 * 24 * 60 * 60 * 1000,
      ).toISOString(),
      esPropietario: true,
      modeloOperacion: "contrato",
    });

    const ctx = await getDashboardContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.allowedModules).toContain("contratos");
    expect(ctx?.allowedModules).toContain("calidad");
    expect(ctx?.allowedModules).toContain("valorizaciones");
    expect(ctx?.allowedModules).not.toContain("post_venta");
    expect(ctx?.allowedModules).not.toContain("marketing");
    expect(ctx?.allowedModules).not.toContain("sitio_web_reservas");
  });

  it("muestra todos los módulos cuando modelo_operacion es 'ambos' o null", async () => {
    for (const modelo of ["ambos", null]) {
      setupSupabaseMock({
        estado: "prueba",
        pruebaHasta: new Date(
          Date.now() + 10 * 24 * 60 * 60 * 1000,
        ).toISOString(),
        esPropietario: true,
        modeloOperacion: modelo,
      });

      const ctx = await getDashboardContext();
      expect(ctx?.allowedModules).toHaveLength(CANONICAL_MODULES.length);
    }
  });

  it("oculta módulos Pronto completamente para perfiles no-admin incluso si tienen permiso o están bloqueados por plan", async () => {
    setupSupabaseMock({
      estado: "activa",
      pruebaHasta: null,
      planCodigo: "inicia",
      planModulos: getPlanModuleCodes("inicia"),
      esPropietario: false,
      perfilCodigo: "operaciones",
      modeloOperacion: "ambos",
      permisos: [
        { permiso_codigo: "trabajos.ver", alcance: "todas" },
        { permiso_codigo: "ocurrencias.ver", alcance: "todas" },
        { permiso_codigo: "contratos.ver", alcance: "todas" },
        { permiso_codigo: "calidad.ver", alcance: "todas" },
        { permiso_codigo: "valorizaciones.ver", alcance: "todas" },
        { permiso_codigo: "personal.ver", alcance: "todas" },
      ],
    });

    const ctx = await getDashboardContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.allowedModules).toEqual(["trabajos"]);

    const lockedCodes = ctx?.planLockedModules.map((m) => m.codigo) ?? [];
    expect(lockedCodes).not.toContain("contratos");
    expect(lockedCodes).not.toContain("calidad");
    expect(lockedCodes).not.toContain("valorizaciones");
    expect(lockedCodes).not.toContain("ocurrencias");
    expect(lockedCodes).not.toContain("personal");

    const restrictedCodes =
      ctx?.roleRestrictedModules.map((m) => m.codigo) ?? [];
    expect(restrictedCodes).toContain("ocurrencias");
    expect(restrictedCodes).toContain("contratos");
    expect(restrictedCodes).toContain("calidad");
    expect(restrictedCodes).toContain("valorizaciones");
    expect(restrictedCodes).toContain("personal");
  });

  it("mantiene módulos no-Pronto como 'trabajos' visibles para no-admin aunque dbRow.disponible sea false", async () => {
    setupSupabaseMock({
      estado: "activa",
      pruebaHasta: null,
      planCodigo: "inicia",
      planModulos: getPlanModuleCodes("inicia"),
      esPropietario: false,
      perfilCodigo: "operaciones",
      permisos: [{ permiso_codigo: "trabajos.ver", alcance: "todas" }],
      dbModuloOverrides: {
        trabajos: { disponible: false },
      },
    });

    const ctx = await getDashboardContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.allowedModules).toContain("trabajos");
  });
});
