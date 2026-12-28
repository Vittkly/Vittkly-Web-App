import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockGetUser = vi.fn();
const mockInvitacionesUpdate = vi.fn();
let queryHandlers: Record<string, (ctx: QueryCtx) => unknown> = {};

interface QueryCtx {
  table: string;
  filters: Array<{ op: string; col?: string; val?: unknown }>;
}

function makeQuery(table: string, op: "select" | "update", payload?: unknown) {
  const ctx: QueryCtx = { table, filters: [] };

  const resolve = async () => {
    if (op === "update" && table === "invitaciones") {
      return mockInvitacionesUpdate(payload, ctx.filters);
    }
    const handler = queryHandlers[table];
    if (!handler) return { data: null, error: null };
    return { data: handler(ctx), error: null };
  };

  const builder: Record<string, unknown> = {
    select: () => builder,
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
    then: (
      onFulfilled: (val: unknown) => unknown,
      onRejected?: (err: unknown) => unknown,
    ) => resolve().then(onFulfilled, onRejected),
  };

  return builder;
}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: () => mockGetUser(),
    },
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => makeQuery(table, "select"),
      update: (payload: unknown) => makeQuery(table, "update", payload),
    }),
  }),
}));

import {
  getAuthenticatedOAuthInvitation,
  getInvitationByToken,
} from "../services/invitacion-activation.service";

const INV_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_INV_ID = "22222222-2222-4222-8222-222222222222";
const EMP_ID = "33333333-3333-4333-8333-333333333333";
const PERFIL_ID = "44444444-4444-4444-8444-444444444444";
const USER_ID = "55555555-5555-4555-8555-555555555555";

function buildBaseInv(overrides: Record<string, unknown> = {}) {
  return {
    id: INV_ID,
    empresa_id: EMP_ID,
    tipo: "nueva_cuenta",
    usuario_id: null,
    nombres: "Ana",
    apellidos: "Torres",
    tipo_documento: "DNI",
    numero_documento: "70112233",
    correo: "ana@empresa.pe",
    celular: "+51987654321",
    datos_enmascarados: { correo: "an••••@empresa.pe", nombre: "Ana T." },
    perfil_id: PERFIL_ID,
    cargo: "Supervisora",
    acceso_web: true,
    acceso_app: true,
    codigo_hash: createHash("sha256").update("VK-1234").digest("hex"),
    token_hash: createHash("sha256").update("TOK-XYZ").digest("hex"),
    vence_en: new Date(Date.now() + 86_400_000).toISOString(),
    estado: "pendiente",
    ...overrides,
  };
}

describe("invitacion-activation.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockInvitacionesUpdate.mockResolvedValue({ data: null, error: null });
    queryHandlers = {
      empresas: () => ({
        id: EMP_ID,
        razon_social: "Vitta Norte SAC",
        nombre_comercial: "Vitta Norte",
        logo_ruta: null,
        icono_menu_ruta: null,
        color_marca: "#22C4F0",
      }),
      perfiles: () => ({
        id: PERFIL_ID,
        nombre: "Supervisora",
        codigo: "supervisora",
      }),
      usuarios: () => [],
      membresias: () => [],
      cuentas: () => [],
      invitaciones: () => null,
    };
  });

  describe("getInvitationByToken", () => {
    it("retorna not_found para token vacío o inexistente", async () => {
      expect(await getInvitationByToken("")).toEqual({
        status: "invalid_or_expired",
        reason: "not_found",
      });
      expect(await getInvitationByToken("   ")).toEqual({
        status: "invalid_or_expired",
        reason: "not_found",
      });
      expect(await getInvitationByToken("NO-EXISTE")).toEqual({
        status: "invalid_or_expired",
        reason: "not_found",
      });
    });

    it("encuentra invitación por UUID fallback cuando no coincide por hash", async () => {
      queryHandlers.invitaciones = (ctx) => {
        if (ctx.filters.some((f) => f.op === "eq" && f.col === "id")) {
          return buildBaseInv();
        }
        return null;
      };

      const res = await getInvitationByToken(INV_ID);
      expect(res.status).toBe("valid");
      if (res.status === "valid") {
        expect(res.tipo).toBe("nueva_cuenta");
        expect(res.invitation.empresaNombre).toBe("Vitta Norte");
        expect(res.invitation.correo).toBe("ana@empresa.pe");
      }
    });

    it("clasifica invitaciones ya usadas y vencidas correctamente", async () => {
      queryHandlers.invitaciones = () => buildBaseInv({ estado: "aceptada" });
      expect(await getInvitationByToken("TOK-XYZ")).toEqual({
        status: "invalid_or_expired",
        reason: "already_used",
      });

      queryHandlers.invitaciones = () =>
        buildBaseInv({
          vence_en: new Date(Date.now() - 60_000).toISOString(),
        });
      expect(await getInvitationByToken("TOK-XYZ")).toEqual({
        status: "invalid_or_expired",
        reason: "expired",
      });
    });

    it("oculta PII (enmascara correo y omite celular) en invitaciones cuenta_existente para visitantes anónimos", async () => {
      queryHandlers.invitaciones = () =>
        buildBaseInv({
          tipo: "cuenta_existente",
          usuario_id: USER_ID,
        });

      const res = await getInvitationByToken("TOK-XYZ");
      expect(res.status).toBe("valid");
      if (res.status === "valid" && res.tipo === "cuenta_existente") {
        expect(res.invitation.correo).toBe("an••••@empresa.pe");
        expect(res.invitation.celular).toBeNull();
        expect(res.existingUserName).toBe("Ana T.");
        expect(res.isAuthenticated).toBe(false);
      }
    });

    it("ignora cuentas OAuth incompletas (sin documento ni membresías ni cuentas) y mantiene tipo nueva_cuenta", async () => {
      queryHandlers.invitaciones = () => buildBaseInv();
      queryHandlers.usuarios = () => [
        {
          id: "incomplete-oauth",
          nombre: "Ana Temporal",
          correo: "ana@empresa.pe",
          tipo_documento: null,
          numero_documento: null,
        },
      ];

      const res = await getInvitationByToken("TOK-XYZ");
      expect(res.status).toBe("valid");
      if (res.status === "valid") {
        expect(res.tipo).toBe("nueva_cuenta");
      }
    });

    it("promueve a cuenta_existente cuando existe un usuario global con documento completo", async () => {
      queryHandlers.invitaciones = () => buildBaseInv();
      queryHandlers.usuarios = () => [
        {
          id: USER_ID,
          nombre: "Ana Registrada",
          correo: "ana@empresa.pe",
          tipo_documento: "DNI",
          numero_documento: "70112233",
        },
      ];

      const res = await getInvitationByToken("TOK-XYZ");
      expect(res.status).toBe("valid");
      if (res.status === "valid" && res.tipo === "cuenta_existente") {
        expect(res.existingUserName).toBe("Ana Registrada");
      }
    });
  });

  describe("getAuthenticatedOAuthInvitation", () => {
    it("rechaza IDs no UUID, falta de sesión y usuarios ya completados", async () => {
      expect(await getAuthenticatedOAuthInvitation("not-a-uuid")).toEqual({
        status: "invalid_or_expired",
        reason: "not_found",
      });

      expect(await getAuthenticatedOAuthInvitation(INV_ID)).toEqual({
        status: "requires_login",
      });

      mockGetUser.mockResolvedValue({
        data: { user: { id: USER_ID, email: "ana@empresa.pe" } },
      });
      queryHandlers.usuarios = () => ({
        id: USER_ID,
        tipo_documento: "DNI",
        numero_documento: "70112233",
      });

      expect(await getAuthenticatedOAuthInvitation(INV_ID)).toEqual({
        status: "already_completed",
      });
    });

    it("rechaza si el correo de la sesión no coincide o si la invitación no es nueva_cuenta", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: USER_ID, email: "otro@empresa.pe" } },
      });
      queryHandlers.invitaciones = () => buildBaseInv();

      expect(await getAuthenticatedOAuthInvitation(INV_ID)).toEqual({
        status: "invalid_or_expired",
        reason: "not_found",
      });

      mockGetUser.mockResolvedValue({
        data: { user: { id: USER_ID, email: "ana@empresa.pe" } },
      });
      queryHandlers.invitaciones = () =>
        buildBaseInv({ tipo: "cuenta_existente" });

      expect(await getAuthenticatedOAuthInvitation(INV_ID)).toEqual({
        status: "invalid_or_expired",
        reason: "not_found",
      });
    });

    it("marca invitación pendiente vencida como 'vencida' y retorna oauth_expired", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: USER_ID, email: "ana@empresa.pe" } },
      });
      queryHandlers.invitaciones = () =>
        buildBaseInv({
          vence_en: new Date(Date.now() - 86_400_000).toISOString(),
        });

      const res = await getAuthenticatedOAuthInvitation(INV_ID);
      expect(res).toEqual({
        status: "oauth_expired",
        empresaNombre: "Vitta Norte",
      });
      expect(mockInvitacionesUpdate).toHaveBeenCalledWith(
        { estado: "vencida" },
        [{ op: "eq", col: "id", val: INV_ID }],
      );
    });

    it("retorna oauth_nueva_cuenta y filtra otherPendingInvitations dejando solo activas y vigentes", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: USER_ID, email: "ANA@empresa.pe" } },
      });
      queryHandlers.invitaciones = (ctx) => {
        if (ctx.filters.some((f) => f.op === "neq" && f.col === "id")) {
          return [
            {
              id: OTHER_INV_ID,
              correo: "ana@empresa.pe",
              vence_en: new Date(Date.now() + 86_400_000).toISOString(),
              acceso_web: false,
              acceso_app: true,
              empresas: {
                razon_social: "Kleanly Sur SAC",
                nombre_comercial: "Kleanly Sur",
                activa: true,
                eliminado_en: null,
              },
              perfiles: { nombre: "Técnica" },
            },
            {
              id: "expired-other",
              correo: "ana@empresa.pe",
              vence_en: new Date(Date.now() - 60_000).toISOString(),
              acceso_web: true,
              acceso_app: true,
              empresas: {
                razon_social: "Old SAC",
                nombre_comercial: "Old",
                activa: true,
                eliminado_en: null,
              },
              perfiles: { nombre: "Admin" },
            },
            {
              id: "inactive-emp",
              correo: "ana@empresa.pe",
              vence_en: new Date(Date.now() + 86_400_000).toISOString(),
              acceso_web: true,
              acceso_app: true,
              empresas: {
                razon_social: "Baja SAC",
                nombre_comercial: "Baja",
                activa: false,
                eliminado_en: null,
              },
              perfiles: { nombre: "Admin" },
            },
          ];
        }
        return buildBaseInv();
      };

      const res = await getAuthenticatedOAuthInvitation(INV_ID);
      expect(res.status).toBe("valid");
      if (res.status === "valid" && res.tipo === "oauth_nueva_cuenta") {
        expect(res.userEmail).toBe("ana@empresa.pe");
        expect(res.otherPendingInvitations).toEqual([
          {
            id: OTHER_INV_ID,
            empresaNombre: "Kleanly Sur",
            perfilNombre: "Técnica",
            accesoWeb: false,
            accesoApp: true,
          },
        ]);
      }
    });
  });
});
