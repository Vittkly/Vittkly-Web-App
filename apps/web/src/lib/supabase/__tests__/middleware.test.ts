import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { ACTIVE_ORG_COOKIE } from "@/features/tenants/types/tenants.types";

const mockGetUser = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

import { updateSession } from "../middleware";

function buildRequest(
  url: string,
  options?: { method?: string; cookies?: Record<string, string> },
) {
  const req = new NextRequest(url, { method: options?.method ?? "GET" });
  if (options?.cookies) {
    for (const [name, value] of Object.entries(options.cookies)) {
      req.cookies.set(name, value);
    }
  }
  return req;
}

describe("updateSession middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  });

  it("redirige a /login limpiando query params (?stay=1) cuando no hay sesión en /accesos?stay=1", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: { name: "AuthSessionMissingError", status: 400 },
    });

    const res = await updateSession(
      buildRequest("http://localhost:3000/accesos?stay=1"),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("no desloguea ante error transitorio de red si existen cookies de sesión de Supabase", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: { name: "AuthRetryableFetchError", status: 0 },
    });

    const res = await updateSession(
      buildRequest("http://localhost:3000/accesos?stay=1", {
        cookies: { "sb-proj-auth-token": "jwt-token" },
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("no redirige peticiones POST (Server Actions) a /login", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: { name: "AuthSessionMissingError", status: 400 },
    });

    const res = await updateSession(
      buildRequest("http://localhost:3000/dashboard/inventario", {
        method: "POST",
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirige a /accesos?stay=1 si un usuario ya autenticado entra a /login?stay=1", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const res = await updateSession(
      buildRequest("http://localhost:3000/login?stay=1", {
        cookies: { [ACTIVE_ORG_COOKIE]: "org-1" },
      }),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/accesos?stay=1",
    );
  });

  it("redirige a /dashboard si un usuario autenticado con empresa activa entra a /login", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const res = await updateSession(
      buildRequest("http://localhost:3000/login", {
        cookies: { [ACTIVE_ORG_COOKIE]: "org-1" },
      }),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/dashboard");
  });

  it("redirige a /accesos si un usuario autenticado sin empresa activa entra a /login", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const res = await updateSession(
      buildRequest("http://localhost:3000/login"),
    );

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/accesos");
  });

  it("bloquea open redirect en /login?redirectTo=//evil.example y respeta rutas internas seguras", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });
    const evilRes = await updateSession(
      buildRequest("http://localhost:3000/login?redirectTo=//evil.example", {
        cookies: { [ACTIVE_ORG_COOKIE]: "org-1" },
      }),
    );
    expect(evilRes.status).toBe(307);
    expect(evilRes.headers.get("location")).toBe(
      "http://localhost:3000/dashboard",
    );

    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });
    const safeRes = await updateSession(
      buildRequest(
        "http://localhost:3000/login?redirectTo=/dashboard/clientes?tab=todos",
      ),
    );
    expect(safeRes.status).toBe(307);
    expect(safeRes.headers.get("location")).toBe(
      "http://localhost:3000/dashboard/clientes?tab=todos",
    );
  });

  it("redirige rutas de staff (/internal/dashboard, /staff/dashboard) a /internal/login sin sesión", async () => {
    for (const staffPath of ["/internal/dashboard", "/staff/dashboard/ops"]) {
      mockGetUser.mockResolvedValueOnce({
        data: { user: null },
        error: { name: "AuthSessionMissingError", status: 400 },
      });
      const res = await updateSession(
        buildRequest(`http://localhost:3000${staffPath}`),
      );
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe(
        "http://localhost:3000/internal/login",
      );
    }
  });

  it("redirige /dashboard sin cookie de empresa activa a /accesos y protege /completar-datos", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });
    const noOrgRes = await updateSession(
      buildRequest("http://localhost:3000/dashboard/clientes"),
    );
    expect(noOrgRes.status).toBe(307);
    expect(noOrgRes.headers.get("location")).toBe(
      "http://localhost:3000/accesos",
    );

    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: null,
    });
    const completeRes = await updateSession(
      buildRequest("http://localhost:3000/completar-datos"),
    );
    expect(completeRes.status).toBe(307);
    expect(completeRes.headers.get("location")).toBe(
      "http://localhost:3000/login",
    );
  });
});
