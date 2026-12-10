import { beforeEach, describe, expect, it, vi } from "vitest";
import { CANONICAL_MODULE_CODES, getPlanModuleCodes } from "@vittkly/shared";

vi.mock("server-only", () => ({}));

const mockGetUser = vi.fn();
const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
    rpc: mockRpc,
  })),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(),
}));

import { getUsersProfilesBundle } from "../services/users-profiles.repository";

interface RepoMockOpts {
  estado?: string;
  pruebaHasta?: string | null;
  planCodigo?: "inicia" | "crece" | "empresa";
  planModulos?: string[];
  nullSub?: boolean;
}

function setupRepoMock(opts: RepoMockOpts = {}) {
  const {
    estado = "activa",
    pruebaHasta = null,
    planCodigo = "inicia",
    planModulos = getPlanModuleCodes(planCodigo),
    nullSub = false,
  } = opts;

  mockGetUser.mockResolvedValue({
    data: { user: { id: "user-1" } },
  });

  mockRpc.mockResolvedValue({ data: [], error: null });

  mockFrom.mockImplementation((table: string) => {
    if (table === "empresas") {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                cuenta_id: "cta-1",
                nombre_comercial: "Vitta",
                razon_social: "Vitta SAC",
              },
            }),
          }),
        }),
      };
    }

    if (table === "suscripciones") {
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () => ({
                maybeSingle: async () => ({
                  data: nullSub
                    ? null
                    : {
                        plan_id: `plan-${planCodigo}`,
                        estado,
                        prueba_hasta: pruebaHasta,
                        planes: { codigo: planCodigo },
                      },
                  error: null,
                }),
              }),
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
            error: null,
          }),
        }),
      };
    }

    if (table === "perfiles") {
      return {
        select: () => ({
          eq: () => ({
            order: () => ({
              order: async () => ({ data: [], error: null }),
            }),
          }),
        }),
      };
    }

    if (table === "perfil_permisos" || table === "auditoria") {
      return {
        select: () => ({
          in: async () => ({ data: [] }),
          eq: () => ({
            order: () => ({
              limit: async () => ({ data: [] }),
            }),
          }),
        }),
      };
    }

    const emptyChain: Record<string, unknown> = {};
    emptyChain.select = () => emptyChain;
    emptyChain.eq = () => emptyChain;
    emptyChain.in = () => emptyChain;
    emptyChain.order = () => emptyChain;
    emptyChain.limit = () => emptyChain;
    emptyChain.maybeSingle = async () => ({ data: null, error: null });
    emptyChain.then = (
      resolve: (val: { data: unknown[]; error: null }) => void,
    ) => Promise.resolve({ data: [], error: null }).then(resolve);

    return emptyChain;
  });
}

describe("users-profiles.repository — VIT-43 subscription gating", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("desbloquea los 19 módulos en allowedPlanModules durante prueba activa", async () => {
    setupRepoMock({
      estado: "prueba",
      pruebaHasta: new Date(
        Date.now() + 10 * 24 * 60 * 60 * 1000,
      ).toISOString(),
      planCodigo: "inicia",
    });

    const bundle = await getUsersProfilesBundle("emp-1");
    expect(bundle.allowedPlanModules).toHaveLength(
      CANONICAL_MODULE_CODES.length,
    );
  });

  it("usa plan_modulos cuando la prueba expiró y no hace fallback TS si plan_modulos está vacío", async () => {
    const iniciaMods = getPlanModuleCodes("inicia");
    setupRepoMock({
      estado: "prueba",
      pruebaHasta: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      planCodigo: "inicia",
      planModulos: iniciaMods,
    });

    const expiredBundle = await getUsersProfilesBundle("emp-1");
    expect(expiredBundle.allowedPlanModules).toEqual(
      expect.arrayContaining(iniciaMods),
    );
    expect(expiredBundle.allowedPlanModules.length).toBe(iniciaMods.length);

    setupRepoMock({
      estado: "activa",
      planCodigo: "empresa",
      planModulos: [],
    });
    const emptyBundle = await getUsersProfilesBundle("emp-1");
    expect(emptyBundle.allowedPlanModules).toEqual([]);
  });

  it("devuelve allowedPlanModules vacío si la suscripción está suspendida, cancelada o no existe", async () => {
    for (const estado of ["suspendida", "cancelada"]) {
      setupRepoMock({ estado, planCodigo: "empresa" });
      const bundle = await getUsersProfilesBundle("emp-1");
      expect(bundle.allowedPlanModules).toEqual([]);
    }

    setupRepoMock({ nullSub: true });
    const nullBundle = await getUsersProfilesBundle("emp-1");
    expect(nullBundle.allowedPlanModules).toEqual([]);
  });
});
