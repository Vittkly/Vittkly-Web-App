"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  completeOAuthProfileSchema,
  maskEmailAddress,
  maskPhoneLocal,
} from "@vittkly/shared";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  clearActiveOrganizationCookie,
  setActiveOrganizationCookies,
} from "@/features/tenants/services/org-session";
import {
  countRemainingPendingInvitations,
  createAndDispatchOtpVerification,
  escapeSqlLikePattern,
  findGlobalIdentityCollision,
  upsertMembershipSafe,
  verifyOtpVerificationCode,
} from "../services/oauth-onboarding.service";
import type { OtpChannel } from "../utils/contact-mask";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CompleteOAuthProfilePayload {
  firstName: string;
  lastName: string;
  tipoDocumento: string;
  numeroDocumento: string;
  countryPrefix: string;
  phone: string;
  acceptTerms: boolean;
  from?: "login" | "register";
}

export interface ClaimableInvitationSummary {
  id: string;
  empresaNombre: string;
  perfilNombre: string;
  maskedEmail: string;
  maskedPhone: string | null;
  hasPhone: boolean;
}

export type CompleteOAuthProfileResult =
  | {
      status: "validation_error";
      error: string;
      fieldErrors: Record<string, string>;
    }
  | {
      status: "collision_account";
      maskedEmail: string;
      error: string;
    }
  | {
      status: "collision_phone";
      error: string;
      fieldErrors: Record<string, string>;
    }
  | {
      status: "requires_invitation_otp";
      invitation: ClaimableInvitationSummary;
    }
  | {
      status: "redirect_activation";
      redirectUrl: string;
    }
  | {
      status: "saved_continue_company";
    }
  | {
      status: "saved_go_accesos";
      redirectUrl: "/accesos";
    }
  | {
      status: "error";
      error: string;
    };

export interface OAuthActionResponse<T = undefined> {
  success: boolean;
  data?: T;
  error?: string;
}

function mapZodFieldErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

/**
 * Guarda los datos personales obligatorios (nombres, apellidos, documento y celular)
 * para un usuario OAuth que aún no tiene documento asignado.
 * Detecta colisiones contra otras cuentas o invitaciones `nueva_cuenta` con otro correo.
 */
export async function completarDatosOAuthAction(
  input: CompleteOAuthProfilePayload,
): Promise<CompleteOAuthProfileResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return {
      status: "error",
      error: "Tu sesión no está activa. Inicia sesión nuevamente.",
    };
  }

  const parsed = completeOAuthProfileSchema.safeParse({
    firstName: input.firstName,
    lastName: input.lastName,
    tipoDocumento: input.tipoDocumento,
    numeroDocumento: input.numeroDocumento,
    countryPrefix: input.countryPrefix,
    phone: input.phone,
    acceptTerms: input.acceptTerms,
  });

  if (!parsed.success) {
    return {
      status: "validation_error",
      error:
        parsed.error.issues[0]?.message ||
        "Verifica los datos ingresados antes de continuar.",
      fieldErrors: mapZodFieldErrors(parsed.error.issues),
    };
  }

  const { firstName, lastName, tipoDocumento, numeroDocumento, phoneE164 } =
    parsed.data;
  const sessionEmail = user.email.trim().toLowerCase();
  const adminClient = createAdminClient();

  // 1. Verificar colisiones contra otras cuentas globales en public.usuarios
  const collision = await findGlobalIdentityCollision(adminClient, {
    userId: user.id,
    tipoDocumento,
    numeroDocumento,
    phoneE164,
  });

  if (collision.kind === "collision_account") {
    return {
      status: "collision_account",
      maskedEmail: collision.maskedEmail,
      error: `Este documento ya está registrado con otra cuenta (${collision.maskedEmail}). Inicia sesión con esa cuenta para acceder.`,
    };
  }

  if (collision.kind === "collision_phone") {
    return {
      status: "collision_phone",
      error:
        "Este número de celular ya está asociado a otra cuenta en Vittkly.",
      fieldErrors: {
        phone: "Este número de celular ya está asociado a otra cuenta.",
      },
    };
  }

  // 2. Verificar si existe una invitación nueva_cuenta pendiente para ese documento
  const { data: pendingInvRows } = await adminClient
    .from("invitaciones")
    .select(
      "id, correo, celular, tipo_documento, numero_documento, vence_en, estado, empresas!inner(razon_social, nombre_comercial, activa, eliminado_en), perfiles(nombre)",
    )
    .eq("tipo", "nueva_cuenta")
    .is("usuario_id", null)
    .eq("estado", "pendiente")
    .eq("tipo_documento", tipoDocumento)
    .ilike("numero_documento", escapeSqlLikePattern(numeroDocumento))
    .order("creado_en", { ascending: false })
    .limit(5);

  const nowMs = Date.now();
  const matchingInv = (
    (pendingInvRows ?? []) as unknown as Array<{
      id: string;
      correo: string | null;
      celular: string | null;
      tipo_documento: string | null;
      numero_documento: string | null;
      vence_en: string | null;
      estado: string;
      empresas:
        | {
            razon_social: string;
            nombre_comercial: string | null;
            activa: boolean;
            eliminado_en: string | null;
          }
        | Array<{
            razon_social: string;
            nombre_comercial: string | null;
            activa: boolean;
            eliminado_en: string | null;
          }>
        | null;
      perfiles: { nombre: string } | Array<{ nombre: string }> | null;
    }>
  ).find((row) => {
    if ((row.numero_documento ?? "").trim().toUpperCase() !== numeroDocumento) {
      return false;
    }
    if (row.vence_en && new Date(row.vence_en).getTime() < nowMs) {
      return false;
    }
    const emp = Array.isArray(row.empresas) ? row.empresas[0] : row.empresas;
    return Boolean(emp && emp.activa && !emp.eliminado_en);
  });

  if (matchingInv) {
    const invEmail = (matchingInv.correo ?? "").trim().toLowerCase();
    if (invEmail && invEmail === sessionEmail) {
      return {
        status: "redirect_activation",
        redirectUrl: `/activar-invitacion?invitacion=${encodeURIComponent(matchingInv.id)}`,
      };
    }

    const emp = Array.isArray(matchingInv.empresas)
      ? matchingInv.empresas[0]
      : matchingInv.empresas;
    const perf = Array.isArray(matchingInv.perfiles)
      ? matchingInv.perfiles[0]
      : matchingInv.perfiles;

    return {
      status: "requires_invitation_otp",
      invitation: {
        id: matchingInv.id,
        empresaNombre:
          emp?.nombre_comercial?.trim() ||
          emp?.razon_social ||
          "Empresa Vittkly",
        perfilNombre: perf?.nombre || "Colaborador",
        maskedEmail: maskEmailAddress(matchingInv.correo),
        maskedPhone: matchingInv.celular
          ? maskPhoneLocal(matchingInv.celular)
          : null,
        hasPhone: Boolean(matchingInv.celular),
      },
    };
  }

  // 3. Persistir identidad completa del usuario OAuth
  const fullName = `${firstName} ${lastName}`.trim();
  const nowIso = new Date().toISOString();

  const { error: upsertError } = await adminClient.from("usuarios").upsert({
    id: user.id,
    nombre: fullName,
    nombres: firstName,
    apellidos: lastName,
    correo: sessionEmail,
    tipo_documento: tipoDocumento,
    numero_documento: numeroDocumento,
    celular: phoneE164,
    correo_verificado_en: user.email_confirmed_at ?? nowIso,
  });

  if (upsertError) {
    if (
      upsertError.code === "23505" ||
      upsertError.message?.includes("usuarios_documento_uq")
    ) {
      const retryCollision = await findGlobalIdentityCollision(adminClient, {
        userId: user.id,
        tipoDocumento,
        numeroDocumento,
        phoneE164,
      });
      if (retryCollision.kind === "collision_account") {
        return {
          status: "collision_account",
          maskedEmail: retryCollision.maskedEmail,
          error: `Este documento ya está registrado con otra cuenta (${retryCollision.maskedEmail}). Inicia sesión con esa cuenta para acceder.`,
        };
      }
      return {
        status: "error",
        error:
          "El documento o celular ingresado ya se encuentra registrado en otra cuenta.",
      };
    }

    console.error(
      "[Vittkly OAuth Onboarding] Error guardando datos de usuario:",
      upsertError,
    );
    return {
      status: "error",
      error: "No se pudieron guardar tus datos personales. Intenta nuevamente.",
    };
  }

  // Sincronización best-effort del nombre en metadata de Supabase Auth
  try {
    await adminClient.auth.admin.updateUserById(user.id, {
      user_metadata: {
        ...(user.user_metadata ?? {}),
        full_name: fullName,
        nombre: fullName,
        first_name: firstName,
        last_name: lastName,
      },
    });
  } catch {
    // No bloquear por error en metadata
  }

  revalidatePath("/", "layout");

  if (input.from === "register") {
    return { status: "saved_continue_company" };
  }

  return {
    status: "saved_go_accesos",
    redirectUrl: "/accesos",
  };
}

/**
 * Emite un código OTP de 6 dígitos hacia el correo o celular registrado en la invitación
 * cuando un usuario OAuth intenta reclamar una invitación `nueva_cuenta` con otro correo.
 */
export async function enviarOtpReclamoInvitacionAction(params: {
  invitacionId: string;
  canal: OtpChannel;
}): Promise<OAuthActionResponse<{ destinoEnmascarado: string }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      error: "Tu sesión ha expirado. Inicia sesión nuevamente.",
    };
  }

  if (!UUID_REGEX.test(params.invitacionId)) {
    return { success: false, error: "La invitación indicada no es válida." };
  }

  const adminClient = createAdminClient();
  const { data: rawInvRow } = await adminClient
    .from("invitaciones")
    .select(
      "id, tipo, usuario_id, correo, celular, estado, vence_en, empresas!inner(razon_social, nombre_comercial, activa, eliminado_en)",
    )
    .eq("id", params.invitacionId)
    .maybeSingle();

  const invRow = rawInvRow as unknown as {
    id: string;
    tipo: string;
    usuario_id: string | null;
    correo: string | null;
    celular: string | null;
    estado: string;
    vence_en: string | null;
    empresas:
      | {
          razon_social: string;
          nombre_comercial: string | null;
          activa: boolean;
          eliminado_en: string | null;
        }
      | Array<{
          razon_social: string;
          nombre_comercial: string | null;
          activa: boolean;
          eliminado_en: string | null;
        }>
      | null;
  } | null;

  if (
    !invRow ||
    invRow.tipo !== "nueva_cuenta" ||
    invRow.usuario_id !== null ||
    invRow.estado !== "pendiente" ||
    (invRow.vence_en && new Date(invRow.vence_en) < new Date())
  ) {
    return {
      success: false,
      error: "La invitación ya no se encuentra vigente o disponible.",
    };
  }

  const emp = Array.isArray(invRow.empresas)
    ? invRow.empresas[0]
    : invRow.empresas;
  if (!emp || !emp.activa || emp.eliminado_en) {
    return {
      success: false,
      error: "La empresa de esta invitación no está disponible.",
    };
  }

  const destino = params.canal === "correo" ? invRow.correo : invRow.celular;
  if (!destino) {
    return {
      success: false,
      error: `Esta invitación no registra un ${params.canal === "correo" ? "correo electrónico" : "celular"} válido.`,
    };
  }

  const empresaNombre =
    emp.nombre_comercial?.trim() || emp.razon_social || "Vittkly";
  const otpResult = await createAndDispatchOtpVerification(adminClient, {
    usuarioId: user.id,
    canal: params.canal,
    destino,
    empresaNombre,
  });

  if (!otpResult.ok) {
    return { success: false, error: otpResult.error };
  }

  return {
    success: true,
    data: { destinoEnmascarado: otpResult.destinoEnmascarado },
  };
}

/**
 * Valida el código OTP de reclamo, guarda la identidad del usuario OAuth con su correo
 * principal, activa la membresía de la empresa y guarda el correo de la invitación
 * como `membresias.correo_corporativo` (si difiere del principal).
 */
export async function confirmarReclamoInvitacionOtpAction(params: {
  invitacionId: string;
  canal: OtpChannel;
  code: string;
  profile: Omit<CompleteOAuthProfilePayload, "from">;
}): Promise<OAuthActionResponse<{ redirectUrl: string }>> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return {
      success: false,
      error: "Tu sesión ha expirado. Inicia sesión nuevamente.",
    };
  }

  if (!UUID_REGEX.test(params.invitacionId)) {
    return { success: false, error: "Invitación inválida." };
  }

  const parsed = completeOAuthProfileSchema.safeParse(params.profile);
  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ||
        "Verifica tus datos personales antes de confirmar.",
    };
  }

  const adminClient = createAdminClient();
  const { data: invRow } = await adminClient
    .from("invitaciones")
    .select(
      "id, empresa_id, tipo, usuario_id, tipo_documento, numero_documento, correo, celular, perfil_id, cargo, acceso_web, acceso_app, vence_en, estado, creado_por",
    )
    .eq("id", params.invitacionId)
    .maybeSingle();

  if (
    !invRow ||
    invRow.tipo !== "nueva_cuenta" ||
    invRow.usuario_id !== null ||
    invRow.estado !== "pendiente" ||
    (invRow.vence_en && new Date(invRow.vence_en) < new Date())
  ) {
    return {
      success: false,
      error: "La invitación ha vencido o ya fue utilizada.",
    };
  }

  const { firstName, lastName, tipoDocumento, numeroDocumento, phoneE164 } =
    parsed.data;

  if (
    invRow.tipo_documento !== tipoDocumento ||
    (invRow.numero_documento ?? "").trim().toUpperCase() !== numeroDocumento
  ) {
    return {
      success: false,
      error:
        "El documento de identidad no coincide con la invitación que estás reclamando.",
    };
  }

  const destino = params.canal === "correo" ? invRow.correo : invRow.celular;
  if (!destino) {
    return {
      success: false,
      error: "No se encontró el canal de verificación en la invitación.",
    };
  }

  const otpCheck = await verifyOtpVerificationCode(adminClient, {
    usuarioId: user.id,
    canal: params.canal,
    destino,
    code: params.code,
  });

  if (!otpCheck.ok) {
    return { success: false, error: otpCheck.error };
  }

  const collision = await findGlobalIdentityCollision(adminClient, {
    userId: user.id,
    tipoDocumento,
    numeroDocumento,
    phoneE164,
  });

  if (collision.kind === "collision_account") {
    return {
      success: false,
      error: `Este documento ya pertenece a otra cuenta (${collision.maskedEmail}).`,
    };
  }

  if (collision.kind === "collision_phone") {
    return {
      success: false,
      error:
        "Este número de celular ya está asociado a otra cuenta en Vittkly.",
    };
  }

  const sessionEmail = user.email.trim().toLowerCase();
  const invEmail = (invRow.correo ?? "").trim().toLowerCase();
  const correoCorporativo =
    invEmail && invEmail !== sessionEmail ? invEmail : null;
  const fullName = `${firstName} ${lastName}`.trim();
  const nowIso = new Date().toISOString();

  const { error: userErr } = await adminClient.from("usuarios").upsert({
    id: user.id,
    nombre: fullName,
    nombres: firstName,
    apellidos: lastName,
    correo: sessionEmail,
    celular: phoneE164,
    tipo_documento: tipoDocumento,
    numero_documento: numeroDocumento,
    correo_verificado_en: user.email_confirmed_at ?? nowIso,
    ultima_empresa_id: invRow.empresa_id,
  });

  if (userErr) {
    console.error("[Vittkly Claim OTP] Error guardando usuario:", userErr);
    return {
      success: false,
      error:
        "No se pudo guardar tu perfil. Verifica tus datos e intenta de nuevo.",
    };
  }

  const { error: memErr } = await upsertMembershipSafe(adminClient, {
    empresaId: invRow.empresa_id,
    usuarioId: user.id,
    perfilId: invRow.perfil_id,
    cargo: invRow.cargo,
    accesoWeb: Boolean(invRow.acceso_web),
    accesoApp: Boolean(invRow.acceso_app),
    correoCorporativo,
    invitacionId: invRow.id,
    invitadoPor: invRow.creado_por,
  });

  if (memErr) {
    console.error("[Vittkly Claim OTP] Error activando membresía:", memErr);
    return {
      success: false,
      error: "No se pudo vincular tu membresía con la empresa.",
    };
  }

  await adminClient
    .from("invitaciones")
    .update({
      estado: "aceptada",
      usuario_id: user.id,
      usada_en: nowIso,
      usada_por: user.id,
      respondida_en: nowIso,
    })
    .eq("id", invRow.id);

  try {
    await adminClient.auth.admin.updateUserById(user.id, {
      user_metadata: {
        ...(user.user_metadata ?? {}),
        full_name: fullName,
        nombre: fullName,
        first_name: firstName,
        last_name: lastName,
      },
    });
  } catch {
    // No bloquear por metadata
  }

  const remaining = await countRemainingPendingInvitations(adminClient, {
    userId: user.id,
    email: sessionEmail,
    celular: phoneE164,
    excludeInvitationId: invRow.id,
  });

  const canEnterDashboard = Boolean(invRow.acceso_web) && remaining === 0;
  if (canEnterDashboard) {
    await setActiveOrganizationCookies(invRow.empresa_id);
  } else {
    await clearActiveOrganizationCookie();
  }

  revalidatePath("/", "layout");
  return {
    success: true,
    data: {
      redirectUrl: canEnterDashboard ? "/dashboard" : "/accesos?stay=1",
    },
  };
}

/**
 * Cierra la sesión actual y elimina la cuenta OAuth temporal ÚNICAMENTE si
 * carece de documento de identidad, membresías, cuentas de facturación y registro de staff.
 */
export async function cancelIncompleteOAuthAccountAction(): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  await supabase.auth.signOut();
  await clearActiveOrganizationCookie();

  if (user) {
    try {
      const adminClient = createAdminClient();
      const [
        { data: userRow },
        { data: memRows },
        { data: cuentaRows },
        { data: staffRows },
      ] = await Promise.all([
        adminClient
          .from("usuarios")
          .select("tipo_documento, numero_documento")
          .eq("id", user.id)
          .maybeSingle(),
        adminClient
          .from("membresias")
          .select("id")
          .eq("usuario_id", user.id)
          .limit(1),
        adminClient
          .from("cuentas")
          .select("id")
          .eq("propietario_id", user.id)
          .limit(1),
        adminClient
          .from("staff_plataforma")
          .select("usuario_id")
          .eq("usuario_id", user.id)
          .limit(1),
      ]);

      const hasDocument = Boolean(
        userRow?.tipo_documento || userRow?.numero_documento?.trim(),
      );
      const hasMemberships = Boolean(memRows && memRows.length > 0);
      const hasAccounts = Boolean(cuentaRows && cuentaRows.length > 0);
      const isStaff = Boolean(staffRows && staffRows.length > 0);

      if (!hasDocument && !hasMemberships && !hasAccounts && !isStaff) {
        await adminClient.auth.admin.deleteUser(user.id);
      }
    } catch (err) {
      console.warn(
        "[Vittkly OAuth Cancel] No se pudo limpiar la cuenta temporal:",
        err,
      );
    }
  }

  revalidatePath("/", "layout");
  redirect("/login");
}
