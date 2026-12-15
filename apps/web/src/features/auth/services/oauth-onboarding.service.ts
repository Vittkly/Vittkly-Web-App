import "server-only";

import { createHash, randomInt } from "crypto";
import type { User } from "@supabase/supabase-js";
import { maskEmailAddress } from "@vittkly/shared";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { initializeOrganizationContext } from "@/features/tenants/services/org-session";
import { maskContact, type OtpChannel } from "../utils/contact-mask";

export interface AuthenticatedUserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  celular: string | null;
}

export interface PendingEmailInvitationSummary {
  id: string;
  empresaId: string;
  empresaNombre: string;
  perfilNombre: string;
  venceEn: string;
}

export type OAuthOnboardingState =
  | { kind: "unauthenticated" }
  | { kind: "staff"; user: AuthenticatedUserProfile }
  | { kind: "complete"; user: AuthenticatedUserProfile }
  | {
      kind: "pending_oauth_invitation";
      user: AuthenticatedUserProfile;
      invitations: PendingEmailInvitationSummary[];
      primaryInvitationId: string;
    }
  | {
      kind: "incomplete_profile";
      user: AuthenticatedUserProfile;
      expiredInvitationCompanyNames: string[];
    };

interface UsuarioRowLite {
  id: string;
  nombre: string | null;
  nombres: string | null;
  apellidos: string | null;
  tipo_documento: string | null;
  numero_documento: string | null;
  correo: string | null;
  celular: string | null;
}

interface InvitationLookupRow {
  id: string;
  empresa_id: string;
  correo: string | null;
  estado: string;
  vence_en: string | null;
  creado_en: string;
  empresas:
    | {
        id: string;
        razon_social: string;
        nombre_comercial: string | null;
        activa: boolean;
        eliminado_en: string | null;
      }
    | Array<{
        id: string;
        razon_social: string;
        nombre_comercial: string | null;
        activa: boolean;
        eliminado_en: string | null;
      }>
    | null;
  perfiles: { nombre: string } | Array<{ nombre: string }> | null;
}

export function escapeSqlLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function getSafeAdminClient() {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

function splitNameParts(rawFullName: string): {
  firstName: string;
  lastName: string;
} {
  const cleaned = rawFullName.trim().replace(/\s+/g, " ");
  if (!cleaned) {
    return { firstName: "", lastName: "" };
  }
  const words = cleaned.split(" ");
  if (words.length >= 4) {
    return {
      firstName: words.slice(0, 2).join(" "),
      lastName: words.slice(2).join(" "),
    };
  }
  if (words.length >= 2) {
    return {
      firstName: words[0] ?? "",
      lastName: words.slice(1).join(" "),
    };
  }
  return { firstName: cleaned, lastName: "" };
}

export function extractPrefilledNames(
  user: User,
  usuarioRow: UsuarioRowLite | null,
): { firstName: string; lastName: string; fullName: string } {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const metaGiven =
    (typeof meta.given_name === "string" && meta.given_name.trim()) ||
    (typeof meta.first_name === "string" && meta.first_name.trim()) ||
    "";
  const metaFamily =
    (typeof meta.family_name === "string" && meta.family_name.trim()) ||
    (typeof meta.last_name === "string" && meta.last_name.trim()) ||
    "";
  const metaFull =
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    (typeof meta.name === "string" && meta.name.trim()) ||
    "";

  const rowFirst = usuarioRow?.nombres?.trim() || "";
  const rowLast = usuarioRow?.apellidos?.trim() || "";
  const rowFull = usuarioRow?.nombre?.trim() || "";

  let firstName = rowFirst && rowLast ? rowFirst : "";
  let lastName = rowFirst && rowLast ? rowLast : "";

  if (!firstName || !lastName) {
    const rawFull = (rowFull || metaFull || rowFirst).trim();
    const words = rawFull.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const mid = Math.ceil(words.length / 2);
      firstName = words.slice(0, mid).join(" ");
      lastName = words.slice(mid).join(" ");
    } else {
      firstName = metaGiven || rawFull;
      lastName = metaFamily;
    }
  }

  const fullName =
    [firstName, lastName].filter(Boolean).join(" ").trim() ||
    rowFull ||
    metaFull ||
    user.email ||
    "Usuario";

  return { firstName, lastName, fullName };
}

export function hasVerifiedEmailForOAuthOnboarding(user: User): boolean {
  if (!user.email || !user.email.trim()) return false;
  if (user.email_confirmed_at) return true;

  const appMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
  const primaryProvider =
    typeof appMeta.provider === "string" ? appMeta.provider : "";
  const providers = Array.isArray(appMeta.providers) ? appMeta.providers : [];

  if (
    primaryProvider === "google" ||
    primaryProvider === "azure" ||
    providers.includes("google") ||
    providers.includes("azure")
  ) {
    return true;
  }

  return Boolean(
    user.identities?.some(
      (identity) =>
        identity.provider === "google" || identity.provider === "azure",
    ),
  );
}

/**
 * Evalúa el estado de completitud de identidad del usuario autenticado
 * y resuelve si tiene invitaciones `nueva_cuenta` pendientes o si debe
 * completar su documento y celular en `/completar-datos`.
 */
export async function resolveUserOnboardingState(options?: {
  markExpired?: boolean;
}): Promise<OAuthOnboardingState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { kind: "unauthenticated" };
  }

  const adminClient = getSafeAdminClient();
  const db = adminClient ?? supabase;

  let usuarioRow: UsuarioRowLite | null = null;
  try {
    const { data } = await db
      .from("usuarios")
      .select(
        "id, nombre, nombres, apellidos, tipo_documento, numero_documento, correo, celular",
      )
      .eq("id", user.id)
      .maybeSingle();
    usuarioRow = (data as UsuarioRowLite | null) ?? null;
  } catch {
    usuarioRow = null;
  }

  const { firstName, lastName, fullName } = extractPrefilledNames(
    user,
    usuarioRow,
  );
  const normalizedEmail = (usuarioRow?.correo || user.email || "")
    .trim()
    .toLowerCase();

  const profile: AuthenticatedUserProfile = {
    id: user.id,
    email: normalizedEmail,
    firstName,
    lastName,
    fullName,
    tipoDocumento: usuarioRow?.tipo_documento ?? null,
    numeroDocumento: usuarioRow?.numero_documento ?? null,
    celular: usuarioRow?.celular ?? null,
  };

  if (
    profile.tipoDocumento &&
    profile.numeroDocumento &&
    profile.numeroDocumento.trim().length > 0
  ) {
    return { kind: "complete", user: profile };
  }

  // Verificar si es staff interno de la plataforma
  try {
    const { data: staffRow } = await db
      .from("staff_plataforma")
      .select("usuario_id, activo")
      .eq("usuario_id", user.id)
      .eq("activo", true)
      .maybeSingle();

    if (staffRow) {
      return { kind: "staff", user: profile };
    }
  } catch {
    // Continuar evaluación normal
  }

  const pendingValid: PendingEmailInvitationSummary[] = [];
  const newlyExpiredIds: string[] = [];
  const expiredCompanies = new Set<string>();

  if (
    adminClient &&
    normalizedEmail &&
    hasVerifiedEmailForOAuthOnboarding(user)
  ) {
    try {
      const { data: invRows } = await adminClient
        .from("invitaciones")
        .select(
          "id, empresa_id, correo, estado, vence_en, creado_en, empresas!inner(id, razon_social, nombre_comercial, activa, eliminado_en), perfiles(nombre)",
        )
        .eq("tipo", "nueva_cuenta")
        .is("usuario_id", null)
        .in("estado", ["pendiente", "vencida"])
        .ilike("correo", escapeSqlLikePattern(normalizedEmail))
        .order("creado_en", { ascending: false });

      const nowMs = Date.now();
      for (const raw of (invRows ?? []) as unknown as InvitationLookupRow[]) {
        if ((raw.correo ?? "").trim().toLowerCase() !== normalizedEmail) {
          continue;
        }
        const emp = Array.isArray(raw.empresas)
          ? raw.empresas[0]
          : raw.empresas;
        if (!emp || !emp.activa || emp.eliminado_en) {
          continue;
        }
        const empName =
          emp.nombre_comercial?.trim() || emp.razon_social || "Empresa Vittkly";
        const perfilObj = Array.isArray(raw.perfiles)
          ? raw.perfiles[0]
          : raw.perfiles;
        const perfilNombre = perfilObj?.nombre || "Colaborador";

        const venceTime = raw.vence_en ? new Date(raw.vence_en).getTime() : NaN;
        const isExpiredByDate = !Number.isNaN(venceTime) && venceTime < nowMs;

        if (raw.estado === "vencida" || isExpiredByDate) {
          if (raw.estado === "pendiente" && isExpiredByDate) {
            newlyExpiredIds.push(raw.id);
          }
          expiredCompanies.add(empName);
          continue;
        }

        if (raw.estado === "pendiente") {
          pendingValid.push({
            id: raw.id,
            empresaId: raw.empresa_id,
            empresaNombre: empName,
            perfilNombre,
            venceEn: raw.vence_en ?? "",
          });
        }
      }

      if (options?.markExpired && newlyExpiredIds.length > 0) {
        await adminClient
          .from("invitaciones")
          .update({ estado: "vencida" })
          .in("id", newlyExpiredIds);
      }
    } catch (err) {
      console.warn(
        "[Vittkly OAuth Onboarding] Error verificando invitaciones pendientes:",
        err,
      );
    }
  }

  if (pendingValid.length > 0) {
    return {
      kind: "pending_oauth_invitation",
      user: profile,
      invitations: pendingValid,
      primaryInvitationId: pendingValid[0]!.id,
    };
  }

  return {
    kind: "incomplete_profile",
    user: profile,
    expiredInvitationCompanyNames: Array.from(expiredCompanies),
  };
}

/**
 * Resuelve la ruta post-autenticación obligatoria según el estado del usuario.
 */
export async function resolvePostAuthDestination(options?: {
  from?: "login" | "register";
  next?: string;
}): Promise<string> {
  const nextPath = options?.next;
  const state = await resolveUserOnboardingState({ markExpired: true });

  if (state.kind === "unauthenticated") {
    return "/login";
  }

  if (
    state.kind === "staff" &&
    nextPath &&
    (nextPath.startsWith("/internal") || nextPath.startsWith("/staff"))
  ) {
    return nextPath;
  }

  if (state.kind === "pending_oauth_invitation") {
    return `/activar-invitacion?invitacion=${encodeURIComponent(state.primaryInvitationId)}`;
  }

  if (state.kind === "incomplete_profile" || state.kind === "staff") {
    const params = new URLSearchParams();
    if (options?.from === "register") {
      params.set("from", "register");
    }
    if (
      state.kind === "incomplete_profile" &&
      state.expiredInvitationCompanyNames.length > 0
    ) {
      params.set("inv_expired", "1");
    }
    const qs = params.toString();
    return qs ? `/completar-datos?${qs}` : "/completar-datos";
  }

  if (nextPath && nextPath !== "/accesos/auto") {
    return nextPath;
  }

  return (await initializeOrganizationContext()) === "ready"
    ? "/dashboard"
    : "/accesos";
}

export type IdentityCollisionCheck =
  | { kind: "none" }
  | { kind: "collision_account"; maskedEmail: string }
  | { kind: "collision_phone" };

/**
 * Verifica que el documento de identidad y el celular no pertenezcan a otra cuenta
 * activa/completa en Vittkly (`id <> userId`).
 */
export async function findGlobalIdentityCollision(
  adminClient: ReturnType<typeof createAdminClient>,
  params: {
    userId: string;
    tipoDocumento: string | null;
    numeroDocumento: string | null;
    phoneE164: string | null;
  },
): Promise<IdentityCollisionCheck> {
  if (params.tipoDocumento && params.numeroDocumento) {
    const { data: docMatch } = await adminClient
      .from("usuarios")
      .select("id, correo")
      .eq("tipo_documento", params.tipoDocumento)
      .eq("numero_documento", params.numeroDocumento.trim().toUpperCase())
      .neq("id", params.userId)
      .limit(1)
      .maybeSingle();

    if (docMatch) {
      return {
        kind: "collision_account",
        maskedEmail: maskEmailAddress(docMatch.correo),
      };
    }
  }

  if (params.phoneE164) {
    const { data: phoneMatches } = await adminClient
      .from("usuarios")
      .select("id, tipo_documento, numero_documento")
      .eq("celular", params.phoneE164)
      .neq("id", params.userId)
      .limit(5);

    for (const row of phoneMatches ?? []) {
      const hasDoc = Boolean(
        row.tipo_documento && row.numero_documento?.trim(),
      );
      if (hasDoc) {
        return { kind: "collision_phone" };
      }

      const [{ data: memRows }, { data: cuentaRows }] = await Promise.all([
        adminClient
          .from("membresias")
          .select("id")
          .eq("usuario_id", row.id)
          .limit(1),
        adminClient
          .from("cuentas")
          .select("id")
          .eq("propietario_id", row.id)
          .is("eliminado_en", null)
          .limit(1),
      ]);

      if (
        (memRows && memRows.length > 0) ||
        (cuentaRows && cuentaRows.length > 0)
      ) {
        return { kind: "collision_phone" };
      }
    }
  }

  return { kind: "none" };
}

/**
 * Genera y almacena un código OTP criptográfico de 6 dígitos en `public.verificaciones`
 * y lo despacha por correo vía Resend si está configurado.
 */
export async function createAndDispatchOtpVerification(
  adminClient: ReturnType<typeof createAdminClient>,
  params: {
    usuarioId?: string | null;
    canal: OtpChannel;
    destino: string;
    empresaNombre: string;
  },
): Promise<
  { ok: true; destinoEnmascarado: string } | { ok: false; error: string }
> {
  const otpCode = randomInt(100000, 1000000).toString();
  const hashedCode = createHash("sha256").update(otpCode, "utf8").digest("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const normalizedDestino = params.destino.trim().toLowerCase();

  const { error: insertError } = await adminClient
    .from("verificaciones")
    .insert({
      ...(params.usuarioId ? { usuario_id: params.usuarioId } : {}),
      canal: params.canal,
      destino: normalizedDestino,
      codigo_hash: hashedCode,
      intentos: 0,
      vence_en: expiresAt,
    });

  if (insertError) {
    console.error("[Vittkly OTP] Error registrando verificación:", insertError);
    return {
      ok: false,
      error: "No se pudo emitir el código de verificación. Inténtalo de nuevo.",
    };
  }

  if (process.env.NODE_ENV === "development") {
    console.log(
      `[Vittkly OTP] Código para ${params.destino} (${params.canal}) en empresa ${params.empresaNombre}: ${otpCode}`,
    );
  }

  if (params.canal === "correo" && process.env.RESEND_API_KEY) {
    try {
      const fromEmail =
        process.env.RESEND_FROM_EMAIL || "Vittkly <notificaciones@vittkly.com>";
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.destino],
          subject: `${otpCode} es tu código de confirmación en Vittkly`,
          html: `
            <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; color: #0E2A3B; background: #FFFFFF; border: 1px solid #DDE7EC; border-radius: 16px;">
              <h2 style="color: #157AA8; margin-top: 0;">Código de Confirmación</h2>
              <p>Hola,</p>
              <p>Usa este código de 6 dígitos para verificar tu identidad y activar tu acceso en <strong>${params.empresaNombre}</strong>:</p>
              <div style="margin: 24px 0; text-align: center;">
                <span style="font-size: 32px; font-weight: 800; letter-spacing: 6px; background: #F0F9FF; color: #157AA8; padding: 12px 24px; border-radius: 8px; border: 1px dashed #157AA8; display: inline-block; font-family: monospace;">
                  ${otpCode}
                </span>
              </div>
              <p style="font-size: 13px; color: #52626D;">Este código expira en 15 minutos. Si no solicitaste este acceso, puedes ignorar este mensaje.</p>
            </div>
          `,
        }),
      });
    } catch (mailErr) {
      console.warn("[Vittkly OTP] Error despachando OTP con Resend:", mailErr);
    }
  }

  return {
    ok: true,
    destinoEnmascarado: maskContact(params.destino, params.canal),
  };
}

/**
 * Valida un código OTP de 6 dígitos contra `public.verificaciones` y marca `verificado_en`.
 */
export async function verifyOtpVerificationCode(
  adminClient: ReturnType<typeof createAdminClient>,
  params: {
    usuarioId?: string | null;
    canal: OtpChannel;
    destino: string;
    code: string;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cleanCode = params.code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return {
      ok: false,
      error: "Ingresa el código numérico de 6 dígitos completo.",
    };
  }

  const normalizedDestino = params.destino.trim().toLowerCase();
  let query = adminClient
    .from("verificaciones")
    .select("id, codigo_hash, intentos, vence_en, verificado_en")
    .eq("canal", params.canal)
    .eq("destino", normalizedDestino)
    .is("verificado_en", null)
    .gt("vence_en", new Date().toISOString())
    .order("creado_en", { ascending: false })
    .limit(1);

  if (params.usuarioId) {
    query = query.eq("usuario_id", params.usuarioId);
  }

  const { data: verifRow, error: fetchError } = await query.maybeSingle();

  if (fetchError || !verifRow) {
    return {
      ok: false,
      error:
        "El código ha expirado o no se encontró una solicitud activa. Solicita un nuevo código.",
    };
  }

  if (verifRow.intentos >= 5) {
    return {
      ok: false,
      error:
        "Demasiados intentos incorrectos. Por seguridad, solicita un nuevo código.",
    };
  }

  const hashedInput = createHash("sha256")
    .update(cleanCode, "utf8")
    .digest("hex");

  if (hashedInput !== verifRow.codigo_hash) {
    await adminClient
      .from("verificaciones")
      .update({ intentos: verifRow.intentos + 1 })
      .eq("id", verifRow.id);

    const remaining = 5 - (verifRow.intentos + 1);
    return {
      ok: false,
      error: `Código de verificación incorrecto. ${remaining > 0 ? `Te quedan ${remaining} intentos.` : "Código bloqueado; solicita uno nuevo."}`,
    };
  }

  await adminClient
    .from("verificaciones")
    .update({
      verificado_en: new Date().toISOString(),
    })
    .eq("id", verifRow.id);

  return { ok: true };
}

/**
 * Inserta o reactiva una membresía en `public.membresias` incluyendo `correo_corporativo`
 * con fallback seguro si la migración aún no se aplica en el entorno remoto.
 */
export async function upsertMembershipSafe(
  adminClient: ReturnType<typeof createAdminClient>,
  payload: {
    empresaId: string;
    usuarioId: string;
    perfilId: string;
    cargo: string | null;
    accesoWeb: boolean;
    accesoApp: boolean;
    correoCorporativo: string | null;
    invitacionId: string;
    invitadoPor: string | null;
  },
): Promise<{ error: { message: string } | null }> {
  const baseRecord = {
    empresa_id: payload.empresaId,
    usuario_id: payload.usuarioId,
    perfil_id: payload.perfilId,
    cargo: payload.cargo,
    acceso_web: payload.accesoWeb,
    acceso_app: payload.accesoApp,
    estado: "activa" as const,
    activo: true,
    desde: new Date().toISOString(),
    invitacion_id: payload.invitacionId,
    invitado_por: payload.invitadoPor,
    creado_por: payload.usuarioId,
    desvinculada_en: null,
  };

  const { error } = await adminClient.from("membresias").upsert(
    {
      ...baseRecord,
      ...(payload.correoCorporativo
        ? { correo_corporativo: payload.correoCorporativo }
        : {}),
    },
    { onConflict: "empresa_id,usuario_id" },
  );

  if (error?.message?.includes("correo_corporativo")) {
    const fallback = await adminClient
      .from("membresias")
      .upsert(baseRecord, { onConflict: "empresa_id,usuario_id" });
    return { error: fallback.error };
  }

  return { error };
}

/**
 * Cuenta otras invitaciones pendientes vigentes dirigidas al usuario (por usuario_id, correo o celular).
 */
export async function countRemainingPendingInvitations(
  adminClient: ReturnType<typeof createAdminClient>,
  params: {
    userId: string;
    email: string | null;
    celular: string | null;
    excludeInvitationId: string;
  },
): Promise<number> {
  const normalizedEmail = params.email?.trim().toLowerCase() || null;
  const cleanPhone = params.celular?.trim() || null;

  const orFilters: string[] = [`usuario_id.eq.${params.userId}`];
  if (normalizedEmail) {
    orFilters.push(`correo.ilike.${escapeSqlLikePattern(normalizedEmail)}`);
  }
  if (cleanPhone) {
    orFilters.push(`celular.eq.${cleanPhone}`);
  }

  const { data: rows } = await adminClient
    .from("invitaciones")
    .select(
      "id, usuario_id, correo, celular, vence_en, empresas!inner(activa, eliminado_en)",
    )
    .eq("estado", "pendiente")
    .neq("id", params.excludeInvitationId)
    .or(orFilters.join(","));

  const nowMs = Date.now();
  let count = 0;

  for (const row of (rows ?? []) as unknown as Array<{
    id: string;
    usuario_id: string | null;
    correo: string | null;
    celular: string | null;
    vence_en: string | null;
    empresas:
      | { activa: boolean; eliminado_en: string | null }
      | Array<{ activa: boolean; eliminado_en: string | null }>
      | null;
  }>) {
    if (row.vence_en && new Date(row.vence_en).getTime() < nowMs) continue;
    const emp = Array.isArray(row.empresas) ? row.empresas[0] : row.empresas;
    if (!emp || !emp.activa || emp.eliminado_en) continue;

    const matchesUser =
      row.usuario_id === params.userId ||
      (row.usuario_id === null &&
        ((normalizedEmail &&
          (row.correo ?? "").trim().toLowerCase() === normalizedEmail) ||
          (cleanPhone && row.celular === cleanPhone)));

    if (matchesUser) count++;
  }

  return count;
}
