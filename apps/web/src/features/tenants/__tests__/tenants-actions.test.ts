import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockRedirect = vi.fn((url: string) => {
  const err = new Error("NEXT_REDIRECT") as Error & { digest?: string };
  err.digest = `NEXT_REDIRECT;replace;${url};307;`;
  throw err;
});
const mockRevalidatePath = vi.fn();
const mockGetOrganizationOptions = vi.fn();
const mockGetMisAccesos = vi.fn();
const mockCreateAdditionalCompany = vi.fn();
const mockPersistLastOrganization = vi.fn();
const mockSetActiveOrganizationCookies = vi.fn();
const mockRequestExitSupport = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
  unstable_rethrow: (err: unknown) => {
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      typeof (err as { digest?: unknown }).digest === "string" &&
      (err as { digest: string }).digest.startsWith("NEXT_REDIRECT;")
    ) {
      throw err;
    }
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("../services/org-session", () => ({
  setActiveOrganizationCookies: (...args: unknown[]) =>
    mockSetActiveOrganizationCookies(...args),
}));

vi.mock("../services/tenants.service", () => ({
  getOrganizationOptions: () => mockGetOrganizationOptions(),
  getMisAccesos: () => mockGetMisAccesos(),
  createAdditionalCompany: (...args: unknown[]) =>
    mockCreateAdditionalCompany(...args),
  persistLastOrganization: (...args: unknown[]) =>
    mockPersistLastOrganization(...args),
  requestExitMembership: vi.fn(),
  requestExitSupport: (...args: unknown[]) => mockRequestExitSupport(...args),
  respondInvitation: vi.fn(),
}));

import {
  createAdditionalCompanyAction,
  enterCompanyAction,
  requestExitSupportAction,
  selectOrganizationAction,
} from "../actions/tenants.actions";

const ORG_ALLOWED = "11111111-1111-4111-8111-111111111111";
const ORG_OTHER_TENANT = "22222222-2222-4222-8222-222222222222";
const ORG_NEW = "33333333-3333-4333-8333-333333333333";
const SOLICITUD_ID = "44444444-4444-4444-8444-444444444444";

describe("tenants.actions — validaciones multi-tenant y Zod", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrganizationOptions.mockResolvedValue({
      userId: "user-1",
      organizations: [{ id: ORG_ALLOWED, name: "Vitta Kleanly" }],
    });
    mockPersistLastOrganization.mockResolvedValue(undefined);
    mockSetActiveOrganizationCookies.mockResolvedValue(undefined);
    mockCreateAdditionalCompany.mockResolvedValue(ORG_NEW);
    mockRequestExitSupport.mockResolvedValue(undefined);
  });

  describe("selectOrganizationAction", () => {
    it("redirige a /accesos con UUID inválido o intento cross-tenant sin escribir cookies", async () => {
      const badForm = new FormData();
      badForm.set("organizationId", "no-es-uuid");
      await expect(selectOrganizationAction(badForm)).rejects.toThrow(
        "NEXT_REDIRECT",
      );
      expect(mockRedirect).toHaveBeenCalledWith("/accesos");
      expect(mockSetActiveOrganizationCookies).not.toHaveBeenCalled();

      vi.clearAllMocks();
      const crossTenantForm = new FormData();
      crossTenantForm.set("organizationId", ORG_OTHER_TENANT);
      await expect(selectOrganizationAction(crossTenantForm)).rejects.toThrow(
        "NEXT_REDIRECT",
      );
      expect(mockRedirect).toHaveBeenCalledWith("/accesos");
      expect(mockSetActiveOrganizationCookies).not.toHaveBeenCalled();
      expect(mockPersistLastOrganization).not.toHaveBeenCalled();
    });

    it("redirige a /login si no hay sesión", async () => {
      mockGetOrganizationOptions.mockResolvedValueOnce({
        userId: null,
        organizations: [],
      });
      const form = new FormData();
      form.set("organizationId", ORG_ALLOWED);
      await expect(selectOrganizationAction(form)).rejects.toThrow(
        "NEXT_REDIRECT",
      );
      expect(mockRedirect).toHaveBeenCalledWith("/login");
    });

    it("establece cookies, persiste última empresa y redirige a /dashboard cuando pertenece al tenant", async () => {
      const form = new FormData();
      form.set("organizationId", ORG_ALLOWED);
      await expect(selectOrganizationAction(form)).rejects.toThrow(
        "NEXT_REDIRECT",
      );
      expect(mockSetActiveOrganizationCookies).toHaveBeenCalledWith(
        ORG_ALLOWED,
      );
      expect(mockPersistLastOrganization).toHaveBeenCalledWith(
        "user-1",
        ORG_ALLOWED,
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
      expect(mockRedirect).toHaveBeenCalledWith("/dashboard");
    });
  });

  describe("enterCompanyAction", () => {
    it("rechaza UUID inválido y bloquea empresa de otro tenant sin fijar cookies", async () => {
      const badRes = await enterCompanyAction("invalid");
      expect(badRes).toEqual({ ok: false, error: "Empresa inválida." });

      const crossRes = await enterCompanyAction(ORG_OTHER_TENANT);
      expect(crossRes).toEqual({
        ok: false,
        error: "No tienes acceso activo a esta empresa.",
      });
      expect(mockSetActiveOrganizationCookies).not.toHaveBeenCalled();
    });

    it("ingresa a empresa autorizada y redirige a /dashboard", async () => {
      await expect(enterCompanyAction(ORG_ALLOWED)).rejects.toThrow(
        "NEXT_REDIRECT",
      );
      expect(mockSetActiveOrganizationCookies).toHaveBeenCalledWith(
        ORG_ALLOWED,
      );
      expect(mockPersistLastOrganization).toHaveBeenCalledWith(
        "user-1",
        ORG_ALLOWED,
      );
      expect(mockRedirect).toHaveBeenCalledWith("/dashboard");
    });
  });

  describe("createAdditionalCompanyAction", () => {
    const validInput = {
      nombreEmpresa: "Vitta Sur SAC",
      departamento: "Lima",
      provincia: "Lima",
      distrito: "Miraflores",
      modo: "sumar_cuenta" as const,
      planCodigo: "empresa" as const,
      periodo: "mensual" as const,
    };

    it("exige nombre mínimo y ubigeo peruano completo (departamento, provincia, distrito)", async () => {
      const shortName = await createAdditionalCompanyAction({
        ...validInput,
        nombreEmpresa: "A",
      });
      expect(shortName.ok).toBe(false);
      expect(mockCreateAdditionalCompany).not.toHaveBeenCalled();

      const missingDistrito = await createAdditionalCompanyAction({
        ...validInput,
        distrito: "",
      });
      expect(missingDistrito).toEqual({
        ok: false,
        error: "Selecciona un distrito.",
      });
      expect(mockCreateAdditionalCompany).not.toHaveBeenCalled();
    });

    it("en modo='sumar_cuenta' impide forzar planCodigo='empresa' cuando la cuenta actual no es Empresa", async () => {
      mockGetMisAccesos.mockResolvedValueOnce({
        cuenta_actual: { plan_codigo: "inicia" },
      });

      await expect(createAdditionalCompanyAction(validInput)).rejects.toThrow(
        "NEXT_REDIRECT",
      );
      expect(mockCreateAdditionalCompany).toHaveBeenCalledWith(
        expect.objectContaining({ planCodigo: "crece" }),
      );
      expect(mockSetActiveOrganizationCookies).toHaveBeenCalledWith(ORG_NEW);
      expect(mockPersistLastOrganization).toHaveBeenCalledWith(
        "user-1",
        ORG_NEW,
      );
      expect(mockRedirect).toHaveBeenCalledWith("/dashboard");
    });

    it("sanitiza errores del servicio evitando filtrar NEXT_REDIRECT", async () => {
      mockGetMisAccesos.mockResolvedValueOnce({
        cuenta_actual: { plan_codigo: "empresa" },
      });
      mockCreateAdditionalCompany.mockRejectedValueOnce(
        new Error("NEXT_REDIRECT"),
      );

      const res = await createAdditionalCompanyAction(validInput);
      expect(res).toEqual({
        ok: false,
        error: "No se pudo crear la empresa.",
      });
    });
  });

  describe("requestExitSupportAction", () => {
    it("valida UUID y escala la solicitud a soporte", async () => {
      expect(await requestExitSupportAction({ solicitudId: "bad" })).toEqual({
        ok: false,
        error: "Solicitud inválida.",
      });
      expect(mockRequestExitSupport).not.toHaveBeenCalled();

      const okRes = await requestExitSupportAction({
        solicitudId: SOLICITUD_ID,
      });
      expect(okRes).toEqual({ ok: true });
      expect(mockRequestExitSupport).toHaveBeenCalledWith(SOLICITUD_ID);
      expect(mockRevalidatePath).toHaveBeenCalledWith("/accesos");
    });
  });
});
