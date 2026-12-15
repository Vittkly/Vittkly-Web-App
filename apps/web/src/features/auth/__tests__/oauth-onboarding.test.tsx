import React from "react";
import { createHash } from "crypto";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockRedirect = vi.fn((url: string) => {
  const err = new Error("NEXT_REDIRECT") as Error & { digest?: string };
  err.digest = `NEXT_REDIRECT;replace;${url};307;`;
  throw err;
});
const mockRevalidatePath = vi.fn();
const mockGetUser = vi.fn();
const mockSignOut = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockAdminUpdateUserById = vi.fn();
const mockAdminDeleteUser = vi.fn();
const mockSetActiveOrg = vi.fn();
const mockClearActiveOrg = vi.fn();
const mockCreateAdditionalCompany = vi.fn();

// Spies de escritura
const mockUsuariosUpsert = vi.fn();
const mockMembresiasUpsert = vi.fn();
const mockInvitacionesUpdate = vi.fn();
const mockVerificacionesUpdate = vi.fn();
const mockVerificacionesInsert = vi.fn();

// Manejadores configurables de consultas por tabla
let queryHandlers: Record<string, (ctx: QueryCtx) => unknown> = {};

interface QueryCtx {
  table: string;
  selectCols?: string;
  filters: Array<{ op: string; col?: string; val?: unknown }>;
}

function makeThenableQuery(
  table: string,
  op: "select" | "update" | "upsert" | "insert",
  payload?: unknown,
  upsertOpts?: unknown,
) {
  const ctx: QueryCtx = { table, filters: [] };

  const resolve = async (): Promise<{
    data: unknown;
    error: null | { message: string; code?: string };
  }> => {
    if (op === "upsert") {
      if (table === "usuarios") {
        return mockUsuariosUpsert(payload, upsertOpts);
      }
      if (table === "membresias") {
        return mockMembresiasUpsert(payload, upsertOpts);
      }
      return { data: null, error: null };
    }
    if (op === "insert") {
      if (table === "verificaciones") {
        return mockVerificacionesInsert(payload);
      }
      return { data: null, error: null };
    }
    if (op === "update") {
      if (table === "invitaciones") {
        return mockInvitacionesUpdate(payload, ctx.filters);
      }
      if (table === "verificaciones") {
        return mockVerificacionesUpdate(payload, ctx.filters);
      }
      return { data: null, error: null };
    }
    const handler = queryHandlers[table];
    if (!handler) return { data: [], error: null };
    const res = handler(ctx);
    return { data: res, error: null };
  };

  const builder: Record<string, unknown> = {
    select: (cols?: string) => {
      ctx.selectCols = cols;
      return builder;
    },
    eq: (col: string, val: unknown) => {
      ctx.filters.push({ op: "eq", col, val });
      return builder;
    },
    neq: (col: string, val: unknown) => {
      ctx.filters.push({ op: "neq", col, val });
      return builder;
    },
    is: (col: string, val: unknown) => {
      ctx.filters.push({ op: "is", col, val });
      return builder;
    },
    in: (col: string, val: unknown) => {
      ctx.filters.push({ op: "in", col, val });
      return builder;
    },
    gt: (col: string, val: unknown) => {
      ctx.filters.push({ op: "gt", col, val });
      return builder;
    },
    ilike: (col: string, val: unknown) => {
      ctx.filters.push({ op: "ilike", col, val });
      return builder;
    },
    or: (expr: string) => {
      ctx.filters.push({ op: "or", val: expr });
      return builder;
    },
    order: () => builder,
    limit: (n: number) => {
      ctx.filters.push({ op: "limit", val: n });
      return builder;
    },
    maybeSingle: async () => {
      const res = await resolve();
      if (Array.isArray(res.data)) {
        return { data: res.data[0] ?? null, error: res.error };
      }
      return res;
    },
    single: async () => {
      const res = await resolve();
      if (Array.isArray(res.data)) {
        return { data: res.data[0] ?? null, error: res.error };
      }
      return res;
    },
    then: (
      onFulfilled: (val: unknown) => unknown,
      onRejected?: (err: unknown) => unknown,
    ) => resolve().then(onFulfilled, onRejected),
  };

  return builder;
}

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (...args: unknown[]) => mockPush(...args),
    replace: vi.fn(),
    refresh: () => mockRefresh(),
  }),
  redirect: (url: string) => mockRedirect(url),
}));

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: () => mockGetUser(),
      signOut: () => mockSignOut(),
      signInWithPassword: (...args: unknown[]) =>
        mockSignInWithPassword(...args),
    },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        updateUserById: (...args: unknown[]) =>
          mockAdminUpdateUserById(...args),
        deleteUser: (...args: unknown[]) => mockAdminDeleteUser(...args),
      },
    },
    from: (table: string) => ({
      select: (cols?: string) => {
        const b = makeThenableQuery(table, "select");
        (b.select as (c?: string) => unknown)(cols);
        return b;
      },
      update: (payload: unknown) => makeThenableQuery(table, "update", payload),
      upsert: (payload: unknown, opts?: unknown) =>
        makeThenableQuery(table, "upsert", payload, opts),
      insert: (payload: unknown) => makeThenableQuery(table, "insert", payload),
    }),
  }),
}));

vi.mock("@/features/tenants/services/org-session", () => ({
  setActiveOrganizationCookies: (...args: unknown[]) =>
    mockSetActiveOrg(...args),
  clearActiveOrganizationCookie: (...args: unknown[]) =>
    mockClearActiveOrg(...args),
}));

vi.mock("@/features/tenants/actions/tenants.actions", () => ({
  createAdditionalCompanyAction: (...args: unknown[]) =>
    mockCreateAdditionalCompany(...args),
}));

import {
  cancelIncompleteOAuthAccountAction,
  completarDatosOAuthAction,
  confirmarReclamoInvitacionOtpAction,
} from "../actions/oauth-onboarding.actions";
import {
  completarActivacionOAuthAction,
  rechazarInvitacionOAuthAction,
} from "../actions/activar-invitacion.actions";
import { CompletarDatosFlow } from "../components/CompletarDatosFlow";
import { ActivarInvitacionView } from "../components/ActivarInvitacionView";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const INV_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_INV_ID = "33333333-3333-4333-8333-333333333333";
const EMP_ID = "44444444-4444-4444-8444-444444444444";
const PERFIL_ID = "55555555-5555-4555-8555-555555555555";

describe("OAuth Onboarding, Reclamación OTP, Activación y Limpieza Segura", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    queryHandlers = {
      usuarios: () => [],
      membresias: () => [],
      cuentas: () => [],
      staff_plataforma: () => [],
      invitaciones: () => [],
      verificaciones: () => [],
    };
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: USER_ID,
          email: "ana.oauth@gmail.com",
          email_confirmed_at: "2026-11-23T10:00:00Z",
          user_metadata: {},
        },
      },
    });
    mockSignOut.mockResolvedValue({ error: null });
    mockSignInWithPassword.mockResolvedValue({ error: null });
    mockAdminUpdateUserById.mockResolvedValue({ error: null });
    mockAdminDeleteUser.mockResolvedValue({ error: null });
    mockUsuariosUpsert.mockResolvedValue({ data: null, error: null });
    mockMembresiasUpsert.mockResolvedValue({ data: null, error: null });
    mockInvitacionesUpdate.mockResolvedValue({ data: null, error: null });
    mockVerificacionesUpdate.mockResolvedValue({ data: null, error: null });
    mockVerificacionesInsert.mockResolvedValue({ data: null, error: null });
    mockSetActiveOrg.mockResolvedValue(undefined);
    mockClearActiveOrg.mockResolvedValue(undefined);
    mockCreateAdditionalCompany.mockResolvedValue({ ok: true });
  });

  describe("Server Actions — completarDatosOAuthAction, OTP Claim y cancelIncompleteOAuthAccountAction", () => {
    it("happy path from='login': guarda usuarios con DNI + celular E.164 y retorna saved_go_accesos", async () => {
      const res = await completarDatosOAuthAction({
        firstName: "Ana",
        lastName: "Torres",
        tipoDocumento: "DNI",
        numeroDocumento: "70112233",
        countryPrefix: "+51",
        phone: "987654321",
        acceptTerms: true,
        from: "login",
      });

      expect(res).toEqual({
        status: "saved_go_accesos",
        redirectUrl: "/accesos",
      });
      expect(mockUsuariosUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: USER_ID,
          nombre: "Ana Torres",
          nombres: "Ana",
          apellidos: "Torres",
          correo: "ana.oauth@gmail.com",
          tipo_documento: "DNI",
          numero_documento: "70112233",
          celular: "+51987654321",
        }),
        undefined,
      );
    });

    it("happy path from='register': guarda usuarios y retorna saved_continue_company", async () => {
      const res = await completarDatosOAuthAction({
        firstName: "Luis",
        lastName: "Mendoza",
        tipoDocumento: "DNI",
        numeroDocumento: "70998877",
        countryPrefix: "+51",
        phone: "912345678",
        acceptTerms: true,
        from: "register",
      });

      expect(res).toEqual({ status: "saved_continue_company" });
      expect(mockUsuariosUpsert).toHaveBeenCalledTimes(1);
    });

    it("detecta colisión de DNI contra otra cuenta completa devolviendo correo enmascarado sin guardar ni filtrar PII", async () => {
      queryHandlers.usuarios = (ctx) => {
        const isDocQuery = ctx.filters.some(
          (f) => f.op === "eq" && f.col === "numero_documento",
        );
        if (isDocQuery) {
          return {
            id: "other-user-id",
            correo: "roberto.diaz@empresa.com",
          };
        }
        return [];
      };

      const res = await completarDatosOAuthAction({
        firstName: "Ana",
        lastName: "Torres",
        tipoDocumento: "DNI",
        numeroDocumento: "70112233",
        countryPrefix: "+51",
        phone: "987654321",
        acceptTerms: true,
        from: "login",
      });

      expect(res.status).toBe("collision_account");
      if (res.status === "collision_account") {
        expect(res.maskedEmail).not.toContain("roberto.diaz@empresa.com");
        expect(res.maskedEmail).toContain("@");
        expect(res.error).not.toContain("roberto.diaz@empresa.com");
      }
      expect(mockUsuariosUpsert).not.toHaveBeenCalled();
    });

    it("detecta colisión de celular contra otra cuenta completa", async () => {
      queryHandlers.usuarios = (ctx) => {
        const isPhoneQuery = ctx.filters.some(
          (f) => f.op === "eq" && f.col === "celular",
        );
        if (isPhoneQuery) {
          return [
            {
              id: "other-phone-owner",
              tipo_documento: "DNI",
              numero_documento: "44556677",
            },
          ];
        }
        return null;
      };

      const res = await completarDatosOAuthAction({
        firstName: "Ana",
        lastName: "Torres",
        tipoDocumento: "DNI",
        numeroDocumento: "70112233",
        countryPrefix: "+51",
        phone: "987654321",
        acceptTerms: true,
        from: "login",
      });

      expect(res.status).toBe("collision_phone");
      expect(mockUsuariosUpsert).not.toHaveBeenCalled();
    });

    it("cuando el DNI coincide con una invitación nueva_cuenta pendiente bajo otro correo, exige OTP y NO guarda DNI antes del OTP", async () => {
      queryHandlers.invitaciones = () => [
        {
          id: INV_ID,
          tipo: "nueva_cuenta",
          usuario_id: null,
          correo: "ana.corp@vittanorte.pe",
          celular: "+51999888777",
          tipo_documento: "DNI",
          numero_documento: "70112233",
          vence_en: new Date(Date.now() + 86_400_000).toISOString(),
          estado: "pendiente",
          empresas: {
            razon_social: "Vitta Norte SAC",
            nombre_comercial: "Vitta Norte",
            activa: true,
            eliminado_en: null,
          },
          perfiles: { nombre: "Técnico" },
        },
      ];

      const res = await completarDatosOAuthAction({
        firstName: "Ana",
        lastName: "Torres",
        tipoDocumento: "DNI",
        numeroDocumento: "70112233",
        countryPrefix: "+51",
        phone: "987654321",
        acceptTerms: true,
        from: "login",
      });

      expect(res.status).toBe("requires_invitation_otp");
      if (res.status === "requires_invitation_otp") {
        expect(res.invitation.id).toBe(INV_ID);
        expect(res.invitation.empresaNombre).toBe("Vitta Norte");
        expect(res.invitation.maskedEmail).not.toContain(
          "ana.corp@vittanorte.pe",
        );
      }
      expect(mockUsuariosUpsert).not.toHaveBeenCalled();
    });

    it("confirmarReclamoInvitacionOtpAction rechaza OTP inválido y, si es válido, guarda usuario con correo principal y membresia con correo_corporativo", async () => {
      const validHash = createHash("sha256")
        .update("654321", "utf8")
        .digest("hex");

      queryHandlers.invitaciones = (ctx) => {
        const isPendingCountQuery = ctx.filters.some(
          (f) => f.op === "neq" && f.col === "id",
        );
        if (isPendingCountQuery) return [];
        return {
          id: INV_ID,
          empresa_id: EMP_ID,
          tipo: "nueva_cuenta",
          usuario_id: null,
          tipo_documento: "DNI",
          numero_documento: "70112233",
          correo: "ana.corp@vittanorte.pe",
          celular: "+51999888777",
          perfil_id: PERFIL_ID,
          cargo: "Técnico",
          acceso_web: true,
          acceso_app: true,
          vence_en: new Date(Date.now() + 86_400_000).toISOString(),
          estado: "pendiente",
          creado_por: "admin-1",
        };
      };

      queryHandlers.verificaciones = () => ({
        id: "verif-1",
        codigo_hash: validHash,
        intentos: 0,
        vence_en: new Date(Date.now() + 600_000).toISOString(),
        verificado_en: null,
      });

      const baseProfile = {
        firstName: "Ana",
        lastName: "Torres",
        tipoDocumento: "DNI" as const,
        numeroDocumento: "70112233",
        countryPrefix: "+51",
        phone: "987654321",
        acceptTerms: true as const,
      };

      const badRes = await confirmarReclamoInvitacionOtpAction({
        invitacionId: INV_ID,
        canal: "correo",
        code: "000000",
        profile: baseProfile,
      });

      expect(badRes.success).toBe(false);
      expect(mockUsuariosUpsert).not.toHaveBeenCalled();
      expect(mockMembresiasUpsert).not.toHaveBeenCalled();

      const okRes = await confirmarReclamoInvitacionOtpAction({
        invitacionId: INV_ID,
        canal: "correo",
        code: "654321",
        profile: baseProfile,
      });

      expect(okRes).toEqual({
        success: true,
        data: { redirectUrl: "/dashboard" },
      });
      expect(mockUsuariosUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: USER_ID,
          correo: "ana.oauth@gmail.com",
          tipo_documento: "DNI",
          numero_documento: "70112233",
        }),
        undefined,
      );
      expect(mockMembresiasUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          empresa_id: EMP_ID,
          usuario_id: USER_ID,
          correo_corporativo: "ana.corp@vittanorte.pe",
        }),
        { onConflict: "empresa_id,usuario_id" },
      );
      expect(mockInvitacionesUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          estado: "aceptada",
          usuario_id: USER_ID,
        }),
        expect.anything(),
      );
    });

    it("cancelIncompleteOAuthAccountAction elimina auth.users solo si pasa los 4 guardias de seguridad", async () => {
      // Caso 1: Temporal sin documento, 0 membresías, 0 cuentas, 0 staff -> SÍ elimina
      queryHandlers.usuarios = () => ({
        tipo_documento: null,
        numero_documento: null,
      });

      await expect(cancelIncompleteOAuthAccountAction()).rejects.toThrow(
        "NEXT_REDIRECT",
      );
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(mockClearActiveOrg).toHaveBeenCalledTimes(1);
      expect(mockAdminDeleteUser).toHaveBeenCalledWith(USER_ID);
      expect(mockRedirect).toHaveBeenCalledWith("/login");

      vi.clearAllMocks();

      // Caso 2: Usuario ya tiene documento o membresía -> NO elimina
      queryHandlers.usuarios = () => ({
        tipo_documento: "DNI",
        numero_documento: "70112233",
      });
      queryHandlers.membresias = () => [{ id: "mem-1" }];

      await expect(cancelIncompleteOAuthAccountAction()).rejects.toThrow(
        "NEXT_REDIRECT",
      );
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(mockAdminDeleteUser).not.toHaveBeenCalled();
    });
  });

  describe("Server Actions — completarActivacionOAuthAction y rechazarInvitacionOAuthAction", () => {
    const validInvitationRow = {
      id: INV_ID,
      empresa_id: EMP_ID,
      tipo: "nueva_cuenta",
      usuario_id: null,
      tipo_documento: "DNI",
      numero_documento: "70112233",
      nombres: "Ana",
      apellidos: "Torres",
      correo: "ana.oauth@gmail.com",
      celular: "+51987654321",
      perfil_id: PERFIL_ID,
      cargo: "Supervisora",
      acceso_web: true,
      acceso_app: true,
      vence_en: new Date(Date.now() + 86_400_000).toISOString(),
      estado: "pendiente",
      creado_por: "admin-1",
    };

    it("rechaza si la contraseña no cumple passwordSchema (ej. sin símbolo)", async () => {
      const res = await completarActivacionOAuthAction({
        invitacionId: INV_ID,
        firstName: "Ana",
        lastName: "Torres",
        countryPrefix: "+51",
        phone: "987654321",
        password: "Password123",
        confirmPassword: "Password123",
      });

      expect(res.success).toBe(false);
      expect(mockAdminUpdateUserById).not.toHaveBeenCalled();
    });

    it("rechaza si el correo de la sesión no coincide con la invitación", async () => {
      queryHandlers.invitaciones = () => ({
        ...validInvitationRow,
        correo: "otro@empresa.com",
      });

      const res = await completarActivacionOAuthAction({
        invitacionId: INV_ID,
        firstName: "Ana",
        lastName: "Torres",
        countryPrefix: "+51",
        phone: "987654321",
        password: "Password123!",
        confirmPassword: "Password123!",
      });

      expect(res.success).toBe(false);
      expect(mockAdminUpdateUserById).not.toHaveBeenCalled();
    });

    it("activa cuenta OAuth con acceso_web=true y 0 pendientes restantes -> /dashboard con cookie activa", async () => {
      queryHandlers.invitaciones = (ctx) => {
        const isRemaining = ctx.filters.some(
          (f) => f.op === "neq" && f.col === "id",
        );
        if (isRemaining) return [];
        return validInvitationRow;
      };

      const res = await completarActivacionOAuthAction({
        invitacionId: INV_ID,
        firstName: "Ana María",
        lastName: "Torres",
        countryPrefix: "+51",
        phone: "987654321",
        password: "Password123!",
        confirmPassword: "Password123!",
      });

      expect(res).toEqual({
        success: true,
        data: { redirectUrl: "/dashboard" },
      });
      expect(mockAdminUpdateUserById).toHaveBeenCalledWith(
        USER_ID,
        expect.objectContaining({
          password: "Password123!",
          email_confirm: true,
        }),
      );
      expect(mockUsuariosUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          id: USER_ID,
          tipo_documento: "DNI",
          numero_documento: "70112233",
        }),
        undefined,
      );
      expect(mockSetActiveOrg).toHaveBeenCalledWith(EMP_ID);
    });

    it("activa cuenta OAuth con acceso_web=false y 0 pendientes restantes -> /dashboard con cookie activa (100% Web)", async () => {
      queryHandlers.invitaciones = (ctx) => {
        const isRemaining = ctx.filters.some(
          (f) => f.op === "neq" && f.col === "id",
        );
        if (isRemaining) return [];
        return { ...validInvitationRow, acceso_web: false, acceso_app: true };
      };

      const res = await completarActivacionOAuthAction({
        invitacionId: INV_ID,
        firstName: "Ana",
        lastName: "Torres",
        countryPrefix: "+51",
        phone: "987654321",
        password: "Password123!",
        confirmPassword: "Password123!",
      });

      expect(res).toEqual({
        success: true,
        data: { redirectUrl: "/dashboard" },
      });
      expect(mockSetActiveOrg).toHaveBeenCalledWith(EMP_ID);
      expect(mockClearActiveOrg).not.toHaveBeenCalled();
    });

    it("activa cuenta OAuth con otra invitación pendiente -> limpia cookie y redirige a /accesos?stay=1", async () => {
      queryHandlers.invitaciones = (ctx) => {
        const isRemaining = ctx.filters.some(
          (f) => f.op === "neq" && f.col === "id",
        );
        if (isRemaining) {
          return [
            {
              id: OTHER_INV_ID,
              usuario_id: null,
              correo: "ana.oauth@gmail.com",
              celular: null,
              vence_en: new Date(Date.now() + 86_400_000).toISOString(),
              empresas: { activa: true, eliminado_en: null },
            },
          ];
        }
        return validInvitationRow;
      };

      const res = await completarActivacionOAuthAction({
        invitacionId: INV_ID,
        firstName: "Ana",
        lastName: "Torres",
        countryPrefix: "+51",
        phone: "987654321",
        password: "Password123!",
        confirmPassword: "Password123!",
      });

      expect(res).toEqual({
        success: true,
        data: { redirectUrl: "/accesos?stay=1" },
      });
      expect(mockClearActiveOrg).toHaveBeenCalled();
    });

    it("rechazarInvitacionOAuthAction marca rechazada y redirige a siguiente invitación o /completar-datos?inv_rejected=1", async () => {
      queryHandlers.invitaciones = (ctx) => {
        const isNext = ctx.filters.some(
          (f) => f.op === "neq" && f.col === "id",
        );
        if (isNext) {
          return [
            {
              id: OTHER_INV_ID,
              correo: "ana.oauth@gmail.com",
              vence_en: new Date(Date.now() + 86_400_000).toISOString(),
              empresas: { activa: true, eliminado_en: null },
            },
          ];
        }
        return {
          id: INV_ID,
          tipo: "nueva_cuenta",
          usuario_id: null,
          correo: "ana.oauth@gmail.com",
          estado: "pendiente",
        };
      };

      const nextInvRes = await rechazarInvitacionOAuthAction({
        invitacionId: INV_ID,
        motivo: "Prefiero usar otra invitación",
      });
      expect(nextInvRes).toEqual({
        success: true,
        data: { nextUrl: `/activar-invitacion?invitacion=${OTHER_INV_ID}` },
      });
      expect(mockInvitacionesUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ estado: "rechazada" }),
        expect.anything(),
      );

      // Sin otras pendientes
      queryHandlers.invitaciones = (ctx) => {
        const isNext = ctx.filters.some(
          (f) => f.op === "neq" && f.col === "id",
        );
        if (isNext) return [];
        return {
          id: INV_ID,
          tipo: "nueva_cuenta",
          usuario_id: null,
          correo: "ana.oauth@gmail.com",
          estado: "pendiente",
        };
      };

      const fallbackRes = await rechazarInvitacionOAuthAction({
        invitacionId: INV_ID,
      });
      expect(fallbackRes).toEqual({
        success: true,
        data: { nextUrl: "/completar-datos?inv_rejected=1" },
      });
    });
  });

  describe("Componentes UI — CompletarDatosFlow y ActivarInvitacionView", () => {
    it("CompletarDatosFlow valida Paso 1, enfoca primer campo inválido y avanza Paso 2 -> Paso 3 (data-register-step=3) en from=register", async () => {
      const { container } = render(
        <CompletarDatosFlow
          userEmail="luis.oauth@gmail.com"
          initialFirstName="Luis"
          initialLastName="Paz"
          from="register"
          initialStep={1}
        />,
      );

      // Envío inválido sin DNI ni celular ni términos: destaca errores y enfoca doc
      const docInput = screen.getByLabelText("DOCUMENTO DE IDENTIDAD");
      fireEvent.click(
        screen.getByRole("button", { name: /Guardar y continuar/i }),
      );

      expect(
        await screen.findByText(/Ingresa tu número de documento/i),
      ).toBeInTheDocument();
      expect(document.activeElement).toBe(docInput);

      // Rellenar datos válidos
      fireEvent.change(docInput, { target: { value: "70112233" } });
      fireEvent.change(screen.getByLabelText("CELULAR"), {
        target: { value: "987654321" },
      });
      fireEvent.click(screen.getByRole("checkbox"));

      fireEvent.click(
        screen.getByRole("button", { name: /Guardar y continuar/i }),
      );

      // Avanza a Paso 2 (empresa)
      expect(
        await screen.findByText(/Cuéntanos de tu empresa/i),
      ).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("NOMBRE DE LA EMPRESA"), {
        target: { value: "Vitta Servicios SAC" },
      });
      expect(
        screen.getByRole("button", { name: /Continuar: elegir plan/i }),
      ).toBeDisabled();
      fireEvent.change(screen.getByLabelText("DISTRITO"), {
        target: { value: "Miraflores" },
      });
      fireEvent.click(
        screen.getByRole("button", { name: /Continuar: elegir plan/i }),
      );

      // Avanza a Paso 3 (PlanSelectorStep con data-register-step="3")
      await waitFor(() => {
        expect(
          container.querySelector('[data-register-step="3"]'),
        ).toBeInTheDocument();
      });
    });

    it("CompletarDatosFlow renderiza sub-flujo inline de OTP con inputMode='numeric' y autoComplete='one-time-code' cuando el DNI coincide con invitación de otro correo", async () => {
      queryHandlers.invitaciones = () => [
        {
          id: INV_ID,
          tipo: "nueva_cuenta",
          usuario_id: null,
          correo: "ana.corp@vittanorte.pe",
          celular: "+51999888777",
          tipo_documento: "DNI",
          numero_documento: "70112233",
          vence_en: new Date(Date.now() + 86_400_000).toISOString(),
          estado: "pendiente",
          empresas: {
            razon_social: "Vitta Norte SAC",
            nombre_comercial: "Vitta Norte",
            activa: true,
            eliminado_en: null,
          },
          perfiles: { nombre: "Técnico" },
        },
      ];

      render(
        <CompletarDatosFlow
          userEmail="ana.oauth@gmail.com"
          initialFirstName="Ana"
          initialLastName="Torres"
          from="login"
          initialStep={1}
        />,
      );

      fireEvent.change(screen.getByLabelText("DOCUMENTO DE IDENTIDAD"), {
        target: { value: "70112233" },
      });
      fireEvent.change(screen.getByLabelText("CELULAR"), {
        target: { value: "987654321" },
      });
      fireEvent.click(screen.getByRole("checkbox"));
      fireEvent.click(
        screen.getByRole("button", { name: /Guardar y entrar a Accesos/i }),
      );

      expect(
        await screen.findByText(/Verifica tu invitación pendiente/i),
      ).toBeInTheDocument();

      // Avanzar al input de OTP de 6 dígitos (esperar a que useTransition termine y habilite el botón)
      const sendOtpBtn = await screen.findByRole("button", {
        name: /Enviar código de verificación/i,
      });
      await waitFor(() => {
        expect(sendOtpBtn).toBeEnabled();
      });
      fireEvent.click(sendOtpBtn);

      const otpInput = await screen.findByLabelText(
        /CÓDIGO DE VERIFICACIÓN \(6 DÍGITOS\)/i,
        undefined,
        { timeout: 3000 },
      );
      expect(otpInput).toHaveAttribute("inputmode", "numeric");
      expect(otpInput).toHaveAttribute("autocomplete", "one-time-code");
    });

    it("ActivarInvitacionView en oauth_nueva_cuenta omite OTP, bloquea correo/documento, muestra 4 reglas de contraseña y acciones de rechazo/cancelación", () => {
      render(
        <ActivarInvitacionView
          token=""
          invitacionId={INV_ID}
          initialStatus={{
            status: "valid",
            tipo: "oauth_nueva_cuenta",
            isAuthenticated: true,
            userEmail: "ana.oauth@gmail.com",
            otherPendingInvitations: [
              {
                id: OTHER_INV_ID,
                empresaNombre: "Servicios Sur",
                perfilNombre: "Operario",
                accesoWeb: false,
                accesoApp: true,
              },
            ],
            invitation: {
              id: INV_ID,
              empresaId: EMP_ID,
              empresaNombre: "Vitta Kleanly",
              empresaLogoUrl: null,
              perfilId: PERFIL_ID,
              perfilNombre: "Supervisora",
              perfilCodigo: "supervisora",
              nombres: "Ana",
              apellidos: "Torres",
              tipoDocumento: "DNI",
              numeroDocumento: "70112233",
              correo: "ana.oauth@gmail.com",
              celular: "+51987654321",
              cargo: "Jefa de Operaciones",
              accesoWeb: true,
              accesoApp: true,
              venceEn: "2026-12-30T00:00:00Z",
            },
          }}
        />,
      );

      expect(
        screen.getByText(/Acepta tu invitación y crea tu contraseña/i),
      ).toBeInTheDocument();
      // Correo y documento solo lectura (no inputs editables)
      expect(screen.getByText("ana.oauth@gmail.com")).toBeInTheDocument();
      expect(screen.getByText("70112233")).toBeInTheDocument();
      // Nombres, apellidos y celular editables
      expect(screen.getByLabelText("Nombres")).toHaveValue("Ana");
      expect(screen.getByLabelText("Apellidos")).toHaveValue("Torres");
      expect(screen.getByLabelText("Celular")).toHaveValue("987654321");
      // Checklist 4/4 reglas incluyendo símbolo
      expect(screen.getByText("Mínimo 8 caracteres")).toBeInTheDocument();
      expect(
        screen.getByText("Al menos una letra mayúscula"),
      ).toBeInTheDocument();
      expect(screen.getByText("Al menos un número")).toBeInTheDocument();
      expect(
        screen.getByText("Al menos un símbolo (! # $ %)"),
      ).toBeInTheDocument();
      // Acciones inline
      expect(
        screen.getByRole("button", { name: /Rechazar esta invitación/i }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Cancelar y usar otra cuenta/i }),
      ).toBeInTheDocument();
    });

    it("ActivarInvitacionView en oauth_expired muestra aviso de vencimiento y acción hacia /completar-datos?inv_expired=1", () => {
      render(
        <ActivarInvitacionView
          token=""
          invitacionId={INV_ID}
          initialStatus={{
            status: "oauth_expired",
            empresaNombre: "Servicios Sur SAC",
          }}
        />,
      );

      expect(
        screen.getByText(/Esta invitación ha vencido/i),
      ).toBeInTheDocument();
      expect(screen.getByText("Servicios Sur SAC")).toBeInTheDocument();
      const continueLink = screen.getByRole("link", {
        name: /Completar mis datos para continuar/i,
      });
      expect(continueLink).toHaveAttribute(
        "href",
        "/completar-datos?inv_expired=1",
      );
      expect(
        screen.getByRole("button", { name: /Cancelar y usar otra cuenta/i }),
      ).toBeInTheDocument();
    });
  });
});
