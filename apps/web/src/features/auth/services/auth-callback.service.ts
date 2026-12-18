import "server-only";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeRelativePath } from "@/lib/site-url";
import { resolvePostAuthDestination } from "./oauth-onboarding.service";

const ALLOWED_OTP_TYPES = [
  "recovery",
  "signup",
  "invite",
  "magiclink",
  "email_change",
] as const;

/**
 * Auto-aprovisiona cuenta, suscripción en prueba de 30 días, empresa y membresía
 * de propietario Administrador cuando el usuario viene del registro por correo
 * con `company_name` en `user_metadata` y aún no tiene membresías activas.
 */
async function provisionPendingCompanyFromMetadata(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: User,
): Promise<void> {
  try {
    await supabase
      .from("usuarios")
      .update({ ultimo_ingreso_en: new Date().toISOString() })
      .eq("id", user.id);
  } catch {
    // No bloquear la entrada si la fila aún se sincroniza
  }

  try {
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    if (typeof meta.company_name === "string" && meta.company_name.trim()) {
      const { data: existingMemberships } = await supabase
        .from("membresias")
        .select("id")
        .eq("usuario_id", user.id)
        .eq("activo", true)
        .limit(1);

      if (!existingMemberships || existingMemberships.length === 0) {
        if (
          typeof meta.tipo_documento === "string" &&
          typeof meta.numero_documento === "string" &&
          meta.numero_documento.trim()
        ) {
          await supabase
            .from("usuarios")
            .update({
              tipo_documento: meta.tipo_documento,
              numero_documento: meta.numero_documento.trim().toUpperCase(),
              correo_verificado_en: new Date().toISOString(),
            })
            .eq("id", user.id);
        }

        await supabase.rpc("crear_cuenta_y_empresa", {
          p_nombre_empresa: meta.company_name.trim(),
          p_ruc:
            typeof meta.ruc === "string" && meta.ruc.trim()
              ? meta.ruc.trim()
              : undefined,
          p_plan_codigo:
            typeof meta.plan_code === "string" ? meta.plan_code : "crece",
          p_rubro: typeof meta.rubro === "string" ? meta.rubro : undefined,
          p_ciudad: typeof meta.ciudad === "string" ? meta.ciudad : undefined,
          p_departamento:
            typeof meta.departamento === "string"
              ? meta.departamento
              : undefined,
          p_provincia:
            typeof meta.provincia === "string" ? meta.provincia : undefined,
          p_distrito:
            typeof meta.distrito === "string" ? meta.distrito : undefined,
          p_modo: "plan_propio",
          p_periodo:
            typeof meta.periodo === "string" ? meta.periodo : "mensual",
        });
      }
    }
  } catch (provErr) {
    console.warn(
      "[Vittkly Auth Callback] Advertencia en auto-aprovisionamiento:",
      provErr,
    );
  }
}

/**
 * Procesa el retorno de Supabase Auth (`/auth/callback`) tanto para OAuth PKCE (`?code=`)
 * como para enlaces por correo (`?token_hash=&type=`).
 * Retorna la ruta relativa segura a la que debe redirigir el Route Handler.
 */
export async function resolveAuthCallbackRedirect(
  requestUrl: URL,
): Promise<string> {
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const rawType = requestUrl.searchParams.get("type");
  const providerError = requestUrl.searchParams.get("error");
  const rawFrom = requestUrl.searchParams.get("from");
  const entryOrigin = rawFrom === "register" ? "register" : "login";
  const errorOriginPath = entryOrigin === "register" ? "/register" : "/login";

  if (providerError) {
    const errorCode =
      providerError === "access_denied" ? "oauth_cancelado" : "oauth_error";
    return `${errorOriginPath}?error=${errorCode}`;
  }

  const type = ALLOWED_OTP_TYPES.find((t) => t === rawType) ?? null;
  const next = safeRelativePath(
    requestUrl.searchParams.get("next"),
    "/accesos/auto",
  );

  const supabase = await createClient();

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) {
      return `${errorOriginPath}?error=oauth_error`;
    }

    await provisionPendingCompanyFromMetadata(supabase, data.user);

    const aalResp = await supabase.auth.mfa?.getAuthenticatorAssuranceLevel?.();
    const aalData = aalResp?.data;
    if (aalData?.nextLevel === "aal2" && aalData.currentLevel !== "aal2") {
      return "/verificar-2fa";
    }

    return resolvePostAuthDestination({
      from: entryOrigin,
      next,
    });
  }

  if (tokenHash && type) {
    const { data: otpData, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (!error) {
      if (type === "recovery") {
        return next === "/accesos/auto" ? "/restablecer-contrasena" : next;
      }

      const verifiedUser =
        otpData?.user ?? (await supabase.auth.getUser()).data.user;
      if (verifiedUser) {
        await provisionPendingCompanyFromMetadata(supabase, verifiedUser);
      }

      const aalResp =
        await supabase.auth.mfa?.getAuthenticatorAssuranceLevel?.();
      const aalData = aalResp?.data;
      if (aalData?.nextLevel === "aal2" && aalData.currentLevel !== "aal2") {
        return "/verificar-2fa";
      }

      return resolvePostAuthDestination({
        from: entryOrigin,
        next,
      });
    }
  }

  return "/login?error=enlace_expirado";
}
