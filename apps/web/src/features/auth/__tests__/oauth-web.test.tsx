import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockBrowserSignInWithOAuth = vi.fn();
const mockExchangeCodeForSession = vi.fn();
const mockVerifyOtp = vi.fn();
const mockServerGetUser = vi.fn();
const mockUpdateEq = vi.fn();
const mockSelectLimit = vi.fn();
const mockRpc = vi.fn();
const mockInitializeOrganizationContext = vi.fn();

const mockAdminUsuarioMaybeSingle = vi.fn();
const mockAdminStaffMaybeSingle = vi.fn();
const mockAdminInvitacionesOrder = vi.fn();
const mockAdminInvitacionesUpdateIn = vi.fn();

let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => mockSearchParams,
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      signInWithOAuth: (...args: unknown[]) =>
        mockBrowserSignInWithOAuth(...args),
    },
  }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      exchangeCodeForSession: (...args: unknown[]) =>
        mockExchangeCodeForSession(...args),
      verifyOtp: (...args: unknown[]) => mockVerifyOtp(...args),
      getUser: () => mockServerGetUser(),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: "aal1", nextLevel: "aal1" },
        }),
      },
    },
    from: (table: string) => ({
      update: () => ({
        eq: (...args: unknown[]) => mockUpdateEq(...args),
      }),
      select: () => ({
        eq: () => ({
          eq: () => ({
            limit: (...args: unknown[]) => mockSelectLimit(...args),
            maybeSingle: async () => ({ data: null }),
          }),
          maybeSingle: async () => {
            if (table === "usuarios") {
              return mockAdminUsuarioMaybeSingle();
            }
            return { data: null };
          },
        }),
      }),
    }),
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === "usuarios") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => mockAdminUsuarioMaybeSingle(),
            }),
          }),
        };
      }
      if (table === "staff_plataforma") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: () => mockAdminStaffMaybeSingle(),
              }),
            }),
          }),
        };
      }
      if (table === "invitaciones") {
        return {
          select: () => ({
            eq: () => ({
              is: () => ({
                in: () => ({
                  ilike: () => ({
                    order: () => mockAdminInvitacionesOrder(),
                  }),
                }),
              }),
            }),
          }),
          update: (payload: unknown) => ({
            in: (col: string, ids: string[]) =>
              mockAdminInvitacionesUpdateIn(payload, col, ids),
          }),
        };
      }
      throw new Error(`Unexpected admin table: ${table}`);
    },
  }),
}));

vi.mock("@/features/tenants/services/org-session", () => ({
  initializeOrganizationContext: () => mockInitializeOrganizationContext(),
}));

vi.mock("@/features/auth/actions/auth.actions", () => ({
  loginAction: vi.fn(),
  registerAction: vi.fn(),
}));

import { signInWithOAuthProvider } from "../services/oauth.client";
import { resolveAuthCallbackRedirect } from "../services/auth-callback.service";
import { LoginForm } from "../components/LoginForm";
import { RegisterForm } from "../components/RegisterForm";

describe("OAuth Google y Microsoft en Vittkly Web", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams();
    mockUpdateEq.mockResolvedValue({ error: null });
    mockSelectLimit.mockResolvedValue({ data: [] });
    mockAdminStaffMaybeSingle.mockResolvedValue({ data: null });
    mockAdminInvitacionesOrder.mockResolvedValue({ data: [] });
    mockAdminInvitacionesUpdateIn.mockResolvedValue({ error: null });
  });

  it("signInWithOAuthProvider mapea Google y Microsoft (azure con scope email) y construye redirectTo seguro", async () => {
    mockBrowserSignInWithOAuth.mockResolvedValue({
      data: { url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });

    const googleRes = await signInWithOAuthProvider("google", {
      from: "login",
    });
    expect(googleRes).toEqual({ ok: true });
    expect(mockBrowserSignInWithOAuth).toHaveBeenNthCalledWith(1, {
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=%2Faccesos%2Fauto&from=login`,
        queryParams: { prompt: "select_account" },
      },
    });

    const msRes = await signInWithOAuthProvider("microsoft", {
      from: "register",
      next: "//evil.example",
    });
    expect(msRes).toEqual({ ok: true });
    expect(mockBrowserSignInWithOAuth).toHaveBeenNthCalledWith(2, {
      provider: "azure",
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=%2Faccesos%2Fauto&from=register`,
        scopes: "email",
        queryParams: { prompt: "select_account" },
      },
    });
  });

  it("LoginForm dispara OAuth para Google y Microsoft y muestra error si falla", async () => {
    mockBrowserSignInWithOAuth.mockResolvedValueOnce({
      data: null,
      error: { message: "Provider disabled" },
    });

    render(<LoginForm />);

    const googleBtn = screen.getByRole("button", {
      name: "Continuar con Google",
    });
    const msBtn = screen.getByRole("button", {
      name: "Continuar con Microsoft",
    });

    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(mockBrowserSignInWithOAuth).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "google" }),
      );
      expect(screen.getByRole("alert")).toHaveTextContent(
        /No se pudo conectar con Google/i,
      );
    });

    mockBrowserSignInWithOAuth.mockResolvedValueOnce({
      data: {
        url: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
      },
      error: null,
    });

    fireEvent.click(msBtn);

    await waitFor(() => {
      expect(mockBrowserSignInWithOAuth).toHaveBeenLastCalledWith(
        expect.objectContaining({
          provider: "azure",
          options: expect.objectContaining({ scopes: "email" }),
        }),
      );
      expect(msBtn).toHaveAttribute("aria-busy", "true");
    });
  });

  it("RegisterForm paso 1 habilita botones de Google y Microsoft y muestra cancelación desde URL", async () => {
    mockSearchParams = new URLSearchParams("error=oauth_cancelado");
    mockBrowserSignInWithOAuth.mockResolvedValue({
      data: { url: "https://accounts.google.com/o/oauth2/v2/auth" },
      error: null,
    });

    render(<RegisterForm />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      /Cancelaste el acceso con tu cuenta externa/i,
    );

    const googleBtn = screen.getByRole("button", {
      name: "Registrarte con Google",
    });
    const msBtn = screen.getByRole("button", {
      name: "Registrarte con Microsoft",
    });

    expect(googleBtn).toBeEnabled();
    expect(msBtn).toBeEnabled();

    fireEvent.click(msBtn);

    await waitFor(() => {
      expect(mockBrowserSignInWithOAuth).toHaveBeenCalledWith({
        provider: "azure",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=%2Faccesos%2Fauto&from=register`,
          scopes: "email",
          queryParams: { prompt: "select_account" },
        },
      });
    });
  });

  it("resolveAuthCallbackRedirect intercambia code PKCE y para usuario completo resuelve /dashboard (1 empresa o última usada) o /accesos (0 o múltiples sin última)", async () => {
    const completeUser = {
      id: "user-1",
      email: "ana@vittkly.com",
      email_confirmed_at: "2026-11-23T10:00:00Z",
      user_metadata: { given_name: "Ana", family_name: "Torres" },
      app_metadata: { provider: "google" },
    };

    mockExchangeCodeForSession.mockResolvedValue({
      data: { user: completeUser },
      error: null,
    });
    mockServerGetUser.mockResolvedValue({ data: { user: completeUser } });
    mockAdminUsuarioMaybeSingle.mockResolvedValue({
      data: {
        id: "user-1",
        nombre: "Ana Torres",
        nombres: "Ana",
        apellidos: "Torres",
        tipo_documento: "DNI",
        numero_documento: "70112233",
        correo: "ana@vittkly.com",
        celular: "+51999111222",
      },
    });

    mockInitializeOrganizationContext.mockResolvedValueOnce("ready");
    const readyTarget = await resolveAuthCallbackRedirect(
      new URL(
        "https://app.vittkly.com/auth/callback?code=pkce-123&next=/accesos/auto",
      ),
    );
    expect(readyTarget).toBe("/dashboard");

    mockInitializeOrganizationContext.mockResolvedValueOnce("select");
    const selectTarget = await resolveAuthCallbackRedirect(
      new URL("https://app.vittkly.com/auth/callback?code=pkce-456"),
    );
    expect(selectTarget).toBe("/accesos");
  });

  it("resolveAuthCallbackRedirect envía a /completar-datos o /completar-datos?from=register a un usuario OAuth nuevo sin DNI ni invitaciones", async () => {
    const newOAuthUser = {
      id: "user-oauth-1",
      email: "nuevo@gmail.com",
      email_confirmed_at: "2026-11-23T10:00:00Z",
      user_metadata: { given_name: "Luis", family_name: "Paz" },
      app_metadata: { provider: "google", providers: ["google"] },
    };

    mockExchangeCodeForSession.mockResolvedValue({
      data: { user: newOAuthUser },
      error: null,
    });
    mockServerGetUser.mockResolvedValue({ data: { user: newOAuthUser } });
    mockAdminUsuarioMaybeSingle.mockResolvedValue({ data: null });
    mockAdminInvitacionesOrder.mockResolvedValue({ data: [] });

    const fromLoginTarget = await resolveAuthCallbackRedirect(
      new URL(
        "https://app.vittkly.com/auth/callback?code=pkce-login&from=login&next=/accesos/auto",
      ),
    );
    expect(fromLoginTarget).toBe("/completar-datos");

    const fromRegisterTarget = await resolveAuthCallbackRedirect(
      new URL(
        "https://app.vittkly.com/auth/callback?code=pkce-reg&from=register&next=/accesos/auto",
      ),
    );
    expect(fromRegisterTarget).toBe("/completar-datos?from=register");
  });

  it("resolveAuthCallbackRedirect redirige a /activar-invitacion?invitacion=<id> cuando existe invitación nueva_cuenta pendiente para el correo OAuth", async () => {
    const oauthUser = {
      id: "user-oauth-2",
      email: "invitado@outlook.com",
      email_confirmed_at: "2026-11-23T10:00:00Z",
      user_metadata: { name: "Carlos Vega" },
      app_metadata: { provider: "azure", providers: ["azure"] },
    };

    mockExchangeCodeForSession.mockResolvedValue({
      data: { user: oauthUser },
      error: null,
    });
    mockServerGetUser.mockResolvedValue({ data: { user: oauthUser } });
    mockAdminUsuarioMaybeSingle.mockResolvedValue({
      data: {
        id: "user-oauth-2",
        nombre: "Carlos Vega",
        nombres: null,
        apellidos: null,
        tipo_documento: null,
        numero_documento: null,
        correo: "invitado@outlook.com",
        celular: null,
      },
    });
    mockAdminInvitacionesOrder.mockResolvedValue({
      data: [
        {
          id: "inv-pending-123",
          empresa_id: "emp-1",
          correo: "invitado@outlook.com",
          estado: "pendiente",
          vence_en: new Date(Date.now() + 86_400_000).toISOString(),
          creado_en: new Date().toISOString(),
          empresas: {
            id: "emp-1",
            razon_social: "Vitta Kleanly SAC",
            nombre_comercial: "Vitta Kleanly",
            activa: true,
            eliminado_en: null,
          },
          perfiles: { nombre: "Técnico" },
        },
      ],
    });

    const target = await resolveAuthCallbackRedirect(
      new URL("https://app.vittkly.com/auth/callback?code=pkce-inv&from=login"),
    );
    expect(target).toBe("/activar-invitacion?invitacion=inv-pending-123");
  });

  it("resolveAuthCallbackRedirect marca como vencida la invitación nueva_cuenta expirada y envía a /completar-datos?inv_expired=1", async () => {
    const oauthUser = {
      id: "user-oauth-3",
      email: "expirado@gmail.com",
      email_confirmed_at: "2026-11-23T10:00:00Z",
      user_metadata: {},
      app_metadata: { provider: "google" },
    };

    mockExchangeCodeForSession.mockResolvedValue({
      data: { user: oauthUser },
      error: null,
    });
    mockServerGetUser.mockResolvedValue({ data: { user: oauthUser } });
    mockAdminUsuarioMaybeSingle.mockResolvedValue({ data: null });
    mockAdminInvitacionesOrder.mockResolvedValue({
      data: [
        {
          id: "inv-expired-999",
          empresa_id: "emp-2",
          correo: "expirado@gmail.com",
          estado: "pendiente",
          vence_en: new Date(Date.now() - 86_400_000).toISOString(),
          creado_en: new Date(Date.now() - 172_800_000).toISOString(),
          empresas: {
            id: "emp-2",
            razon_social: "Servicios Sur SAC",
            nombre_comercial: "Servicios Sur",
            activa: true,
            eliminado_en: null,
          },
          perfiles: { nombre: "Operario" },
        },
      ],
    });

    const target = await resolveAuthCallbackRedirect(
      new URL("https://app.vittkly.com/auth/callback?code=pkce-exp&from=login"),
    );

    expect(mockAdminInvitacionesUpdateIn).toHaveBeenCalledWith(
      { estado: "vencida" },
      "id",
      ["inv-expired-999"],
    );
    expect(target).toBe("/completar-datos?inv_expired=1");
  });

  it("resolveAuthCallbackRedirect redirige al origen correcto cuando el usuario cancela OAuth", async () => {
    const fromRegister = await resolveAuthCallbackRedirect(
      new URL(
        "https://app.vittkly.com/auth/callback?error=access_denied&from=register",
      ),
    );
    expect(fromRegister).toBe("/register?error=oauth_cancelado");

    const fromLogin = await resolveAuthCallbackRedirect(
      new URL("https://app.vittkly.com/auth/callback?error=server_error"),
    );
    expect(fromLogin).toBe("/login?error=oauth_error");
  });
});
