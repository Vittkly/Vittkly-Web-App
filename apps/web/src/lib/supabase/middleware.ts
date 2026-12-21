import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database.types";
import { ACTIVE_ORG_COOKIE } from "@/features/tenants/types/tenants.types";

function isTransientAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { name?: unknown; status?: unknown };
  if (candidate.name === "AuthRetryableFetchError") return true;
  if (candidate.name === "TypeError") return true;
  if (
    typeof candidate.status === "number" &&
    (candidate.status === 0 || candidate.status >= 500)
  ) {
    return true;
  }
  return false;
}

function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some(
      (c) =>
        /^sb-[a-z0-9_-]+-auth-token(\.\d+)?$/i.test(c.name) && Boolean(c.value),
    );
}

function copyResponseCookies(
  source: NextResponse,
  target: NextResponse,
): NextResponse {
  source.cookies.getAll().forEach((c) => target.cookies.set(c));
  return target;
}

function getSafeRedirectPath(raw: string | null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return supabaseResponse;
  }

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  // IMPORTANT: Do not run between createServerClient and supabase.auth.getUser()
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isReadRequest = request.method === "GET" || request.method === "HEAD";
  const startsWithAny = (prefixes: string[]) =>
    prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  const isStaffDashboardRoute = startsWithAny([
    "/internal/dashboard",
    "/staff/dashboard",
  ]);
  const isWorkspaceRoute = startsWithAny([
    "/hoy",
    "/agenda",
    "/perfil",
    "/dashboard",
  ]);
  const isTenantProtectedRoute =
    isWorkspaceRoute ||
    startsWithAny(["/accesos", "/select-org", "/completar-datos"]);

  // Evitar falsos deslogueos cuando Supabase Auth sufre un timeout o error transitorio
  // y la petición aún porta cookies de sesión activas: delegar la validación al Server Component.
  if (
    !user &&
    isTransientAuthError(authError) &&
    hasSupabaseAuthCookie(request)
  ) {
    return supabaseResponse;
  }

  // No redirigir peticiones POST (p. ej. Server Actions) con 307 desde middleware;
  // cada Server Action valida su propia sesión y responde de forma segura.
  if (!isReadRequest) {
    return supabaseResponse;
  }

  // Si el usuario ya tiene sesión activa y llega a /login, redirigir sin mostrar el formulario.
  if (user && pathname === "/login") {
    const destUrl = request.nextUrl.clone();
    const safeRedirect = getSafeRedirectPath(
      request.nextUrl.searchParams.get("redirectTo"),
    );
    if (safeRedirect) {
      const parsed = new URL(safeRedirect, request.url);
      destUrl.pathname = parsed.pathname;
      destUrl.search = parsed.search;
    } else if (request.nextUrl.searchParams.get("stay") === "1") {
      destUrl.pathname = "/accesos";
      destUrl.search = "?stay=1";
    } else if (request.cookies.get(ACTIVE_ORG_COOKIE)?.value) {
      destUrl.pathname = "/dashboard";
      destUrl.search = "";
    } else {
      destUrl.pathname = "/accesos";
      destUrl.search = "";
    }
    return copyResponseCookies(
      supabaseResponse,
      NextResponse.redirect(destUrl),
    );
  }

  if (!user && isStaffDashboardRoute) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/internal/login";
    loginUrl.search = "";
    return copyResponseCookies(
      supabaseResponse,
      NextResponse.redirect(loginUrl),
    );
  }

  if (!user && isTenantProtectedRoute) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    return copyResponseCookies(
      supabaseResponse,
      NextResponse.redirect(loginUrl),
    );
  }

  // Sin empresa activa seleccionada: elegir primero (la pertenencia real se valida en el layout).
  if (
    user &&
    isWorkspaceRoute &&
    !request.cookies.get(ACTIVE_ORG_COOKIE)?.value
  ) {
    const selectUrl = request.nextUrl.clone();
    selectUrl.pathname = "/accesos";
    selectUrl.search = "";
    return copyResponseCookies(
      supabaseResponse,
      NextResponse.redirect(selectUrl),
    );
  }

  return supabaseResponse;
}
