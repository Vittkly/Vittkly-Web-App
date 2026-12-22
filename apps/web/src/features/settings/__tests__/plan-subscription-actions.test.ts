import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRevalidatePath = vi.fn();
const mockResolveActiveOrganization = vi.fn();
const mockCanUserManagePlan = vi.fn();
const mockRpc = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: () => mockResolveActiveOrganization(),
}));

vi.mock("../services/plan-subscription.repository", () => ({
  canUserManagePlan: (empresaId: string) => mockCanUserManagePlan(empresaId),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    rpc: mockRpc,
  })),
}));

import { changeCompanyPlanAction } from "../actions/plan-subscription.actions";

describe("changeCompanyPlanAction — VIT-43", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveActiveOrganization.mockResolvedValue({
      active: { id: "emp-1" },
    });
    mockCanUserManagePlan.mockResolvedValue(true);
    mockRpc.mockResolvedValue({ error: null });
  });

  it("valida los datos de entrada con Zod y devuelve fieldErrors si el plan es inválido", async () => {
    const result = await changeCompanyPlanAction({
      // @ts-expect-error prueba de validación en tiempo de ejecución
      planCodigo: "enterprise_invalid",
      periodo: "mensual",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors?.planCodigo).toBeDefined();
    }
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rechaza el cambio cuando no hay empresa activa", async () => {
    mockResolveActiveOrganization.mockResolvedValue({ active: null });

    const result = await changeCompanyPlanAction({
      planCodigo: "crece",
      periodo: "mensual",
    });

    expect(result).toEqual({
      ok: false,
      error: "No hay una empresa activa seleccionada en la sesión actual.",
    });
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("verifica permisos de propietario/administrador de cuenta antes de llamar al RPC", async () => {
    mockCanUserManagePlan.mockResolvedValue(false);

    const result = await changeCompanyPlanAction({
      planCodigo: "crece",
      periodo: "anual",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("propietario o administrador");
    }
    expect(mockCanUserManagePlan).toHaveBeenCalledWith("emp-1");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("rechaza período inválido y cupón mayor a 64 caracteres con Zod", async () => {
    const badPeriod = await changeCompanyPlanAction({
      planCodigo: "crece",
      // @ts-expect-error prueba de validación en tiempo de ejecución
      periodo: "trimestral",
    });
    expect(badPeriod.ok).toBe(false);
    if (!badPeriod.ok) {
      expect(badPeriod.fieldErrors?.periodo).toBeDefined();
    }

    const longCoupon = await changeCompanyPlanAction({
      planCodigo: "crece",
      periodo: "mensual",
      cupon: "A".repeat(65),
    });
    expect(longCoupon.ok).toBe(false);
    if (!longCoupon.ok) {
      expect(longCoupon.fieldErrors?.cupon).toBeDefined();
    }
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("propaga el error si el RPC cambiar_plan_empresa falla y no revalida rutas", async () => {
    mockRpc.mockResolvedValue({
      error: { message: "Plan inválido en base de datos" },
    });

    const result = await changeCompanyPlanAction({
      planCodigo: "empresa",
      periodo: "mensual",
    });

    expect(result).toEqual({
      ok: false,
      error: "Plan inválido en base de datos",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("invoca cambiar_plan_empresa y revalida el layout al cambiar de plan exitosamente", async () => {
    const result = await changeCompanyPlanAction({
      planCodigo: "crece",
      periodo: "anual",
      cupon: "  VITTKLY20  ",
    });

    expect(result).toEqual({
      ok: true,
      planCodigo: "crece",
      periodo: "anual",
    });

    expect(mockRpc).toHaveBeenCalledWith("cambiar_plan_empresa", {
      p_empresa_id: "emp-1",
      p_plan_codigo: "crece",
      p_periodo: "anual",
      p_cupon: "VITTKLY20",
    });

    expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/plan",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/mi-plan",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones",
    );
  });
});
