"use server";

import { revalidatePath } from "next/cache";
import {
  oauthInvitationActivationSchema,
  passwordSchema,
} from "@vittkly/shared";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerClient } from "@/lib/supabase/server";
import {
  clearActiveOrganizationCookie,
  setActiveOrganizationCookies,
} from "@/features/tenants/services/org-session";
import { getInvitationByToken } from "../services/invitacion-activation.service";
import {
  countRemainingPendingInvitations,
  createAndDispatchOtpVerification,
  escapeSqlLikePattern,
  findGlobalIdentityCollision,
  upsertMembershipSafe,
  verifyOtpVerificationCode,
} from "../services/oauth-onboarding.service";
import { type OtpChannel } from "../utils/contact-mask";

export type { OtpChannel };

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface ActionResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Genera y envía un código OTP de 6 dígitos al canal seleccionado (correo o celular).
 */
export async function enviarOtpActivacionAction(params: {
  token: string;
  canal: OtpChannel;
}): Promise<ActionResult<{ destinoEnmascarado: string }>> {
  const { token, canal } = params;
  const status = await getInvitationByToken(token);

  if (status.status !== "valid" || status.tipo !== "nueva_cuenta") {
    return {
      success: false,
      error:
        "La invitación no es válida o ya se encuentra vinculada a una cuenta activa.",
    };
  }

  const { invitation } = status;
  const destino = canal === "correo" ? invitation.correo : invitation.celular;

  if (!destino) {
    return {
      success: false,
      error: `La invitación no registra un ${canal === "correo" ? "correo electrónico" : "número de celular"} válido.`,
    };
  }

  const adminClient = createAdminClient();
  const otpResult = await createAndDispatchOtpVerification(adminClient, {
    canal,
    destino,
    empresaNombre: invitation.empresaNombre,
  });

  if (!otpResult.ok) {
    return {
      success: false,
      error: otpResult.error,
    };
  }

  return {
    success: true,
    data: {
      destinoEnmascarado: otpResult.destinoEnmascarado,
    },
  };
}

/**
 * Valida el código de 6 dígitos ingresado por el usuario.
 */
export async function verificarOtpActivacionAction(params: {
  token: string;
  canal: OtpChannel;
  code: string;
}): Promise<ActionResult<void>> {
  const { token, canal, code } = params;
  const status = await getInvitationByToken(token);

  if (status.status !== "valid" || status.tipo !== "nueva_cuenta") {
    return {
      success: false,
      error: "La invitación no es válida.",
    };
  }

  const destino =
    canal === "correo" ? status.invitation.correo : status.invitation.celular;

  if (!destino) {
    return { success: false, error: "Destino no encontrado en la invitación." };
  }

  const adminClient = createAdminClient();
  const verifyResult = await verifyOtpVerificationCode(adminClient, {
    canal,
    destino,
    code,
  });

  if (!verifyResult.ok) {
    return {
      success: false,
      error: verifyResult.error,
    };
  }

  return { success: true };
}

/**
 * Crea la cuenta de Supabase Auth, asegura las filas en `usuarios` y `membresias`,
 * marca la invitación como aceptada e inicia sesión en la cookie (flujo por enlace token).
 */
export async function completarActivacionAction(params: {
  token: string;
  fullName: string;
  password: string;
  confirmPassword: string;
}): Promise<ActionResult<{ redirectUrl: string }>> {
  const { token, fullName, password, confirmPassword } = params;
  const status = await getInvitationByToken(token);

  if (status.status !== "valid" || status.tipo !== "nueva_cuenta") {
    return {
      success: false,
      error: "La invitación no es válida o ya fue utilizada.",
    };
  }

  const { invitation } = status;
  const trimmedName = fullName.trim();

  if (!trimmedName || trimmedName.length < 3) {
    return {
      success: false,
      error: "Ingresa tu nombre y apellido completos.",
    };
  }

  if (password !== confirmPassword) {
    return {
      success: false,
      error: "Las contraseñas no coinciden.",
    };
  }

  const passwordCheck = passwordSchema.safeParse(password);
  if (!passwordCheck.success) {
    return {
      success: false,
      error:
        passwordCheck.error.issues[0]?.message ||
        "La contraseña no cumple con los requisitos de seguridad.",
    };
  }

  const adminClient = createAdminClient();
  const normalizedEmail = invitation.correo.trim().toLowerCase();

  // Verificar que exista una verificación completada para este destino o celular en los últimos 30 min
  const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const validTargets = [normalizedEmail];
  if (invitation.celular) {
    validTargets.push(invitation.celular.trim().toLowerCase());
  }

  const { data: verifOk } = await adminClient
    .from("verificaciones")
    .select("id")
    .in("destino", validTargets)
    .not("verificado_en", "is", null)
    .gt("verificado_en", thirtyMinutesAgo)
    .limit(1)
    .maybeSingle();

  if (!verifOk && process.env.NODE_ENV !== "development") {
    return {
      success: false,
      error:
        "Debes verificar tu código de seguridad antes de establecer tu contraseña.",
    };
  }

  // Separar nombres y apellidos
  const nameParts = trimmedName.split(/\s+/).filter(Boolean);
  const parsedNombres =
    nameParts.length > 1 ? nameParts.slice(0, -1).join(" ") : trimmedName;
  const parsedApellidos =
    nameParts.length > 1 ? nameParts[nameParts.length - 1] : "";

  let authUserId: string;

  // 1. Verificar si ya existía cuenta incompleta en public.usuarios (1:1 con auth.users) antes de crear
  const { data: existingCandidates } = await adminClient
    .from("usuarios")
    .select("id, correo")
    .ilike("correo", escapeSqlLikePattern(normalizedEmail))
    .limit(5);

  const existingUser = (existingCandidates ?? []).find(
    (u) => (u.correo ?? "").trim().toLowerCase() === normalizedEmail,
  );

  if (existingUser) {
    authUserId = existingUser.id;
    const { error: updateAuthErr } =
      await adminClient.auth.admin.updateUserById(authUserId, {
        password,
        email_confirm: true,
        user_metadata: {
          full_name: trimmedName,
          nombre: trimmedName,
          first_name: parsedNombres,
          last_name: parsedApellidos || undefined,
        },
      });
    if (updateAuthErr) {
      return {
        success: false,
        error:
          updateAuthErr.message ||
          "No se pudo actualizar la cuenta en Vittkly.",
      };
    }
  } else {
    const { data: newAuthUser, error: authError } =
      await adminClient.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: trimmedName,
          nombre: trimmedName,
          first_name: parsedNombres,
          last_name: parsedApellidos || undefined,
        },
      });

    if (authError || !newAuthUser?.user) {
      return {
        success: false,
        error:
          authError?.message || "No se pudo registrar la cuenta en Vittkly.",
      };
    }
    authUserId = newAuthUser.user.id;
  }

  const nowIso = new Date().toISOString();

  // 2. Asegurar fila en public.usuarios (preservando identidad documental)
  const { error: userUpsertError } = await adminClient.from("usuarios").upsert({
    id: authUserId,
    nombre: trimmedName,
    nombres: parsedNombres,
    apellidos: parsedApellidos || null,
    correo: normalizedEmail,
    celular: invitation.celular,
    correo_verificado_en: nowIso,
    ultima_empresa_id: invitation.empresaId,
    ...(invitation.tipoDocumento && invitation.numeroDocumento
      ? {
          tipo_documento: invitation.tipoDocumento,
          numero_documento: invitation.numeroDocumento.trim().toUpperCase(),
        }
      : {}),
  });

  if (userUpsertError) {
    console.warn(
      "[Vittkly Auth] Advertencia al actualizar fila en public.usuarios:",
      userUpsertError,
    );
  }

  // 3. Crear/activar membresía en public.membresias
  const { error: memberError } = await upsertMembershipSafe(adminClient, {
    empresaId: invitation.empresaId,
    usuarioId: authUserId,
    perfilId: invitation.perfilId,
    cargo: invitation.cargo,
    accesoWeb: invitation.accesoWeb,
    accesoApp: invitation.accesoApp,
    correoCorporativo: null,
    invitacionId: invitation.id,
    invitadoPor: null,
  });

  if (memberError) {
    console.error(
      "[Vittkly Auth] Error asignando membresía en public.membresias:",
      memberError,
    );
    return {
      success: false,
      error: "No se pudo vincular tu membresía a la empresa.",
    };
  }

  // 4. Marcar la invitación como aceptada
  await adminClient
    .from("invitaciones")
    .update({
      estado: "aceptada",
      usuario_id: authUserId,
      usada_en: nowIso,
      usada_por: authUserId,
      respondida_en: nowIso,
    })
    .eq("id", invitation.id);

  // 5. Iniciar sesión automáticamente en la sesión SSR
  const supabase = await createServerClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (signInError) {
    console.warn(
      "[Vittkly Auth] Inicio de sesión automático posterior a registro:",
      signInError,
    );
    return {
      success: true,
      data: {
        redirectUrl: `/login?email=${encodeURIComponent(normalizedEmail)}&activated=true`,
      },
    };
  }

  const remaining = await countRemainingPendingInvitations(adminClient, {
    userId: authUserId,
    email: normalizedEmail,
    celular: invitation.celular,
    excludeInvitationId: invitation.id,
  });

  const canEnterDashboard = invitation.accesoWeb && remaining === 0;
  if (canEnterDashboard) {
    await setActiveOrganizationCookies(invitation.empresaId);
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
 * Completa la activación de una invitación `nueva_cuenta` desde una sesión OAuth
 * (Google/Microsoft) cuyo correo ya fue verificado por el proveedor.
 */
export async function completarActivacionOAuthAction(params: {
  invitacionId: string;
  firstName: string;
  lastName: string;
  countryPrefix: string;
  phone: string;
  password: string;
  confirmPassword: string;
}): Promise<ActionResult<{ redirectUrl: string }>> {
  if (!UUID_REGEX.test(params.invitacionId)) {
    return { success: false, error: "Invitación inválida." };
  }

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return {
      success: false,
      error: "Tu sesión ha expirado. Inicia sesión nuevamente.",
    };
  }

  const parsed = oauthInvitationActivationSchema.safeParse({
    firstName: params.firstName,
    lastName: params.lastName,
    countryPrefix: params.countryPrefix,
    phone: params.phone,
    password: params.password,
    confirmPassword: params.confirmPassword,
  });

  if (!parsed.success) {
    return {
      success: false,
      error:
        parsed.error.issues[0]?.message ||
        "Verifica los datos ingresados antes de continuar.",
    };
  }

  const adminClient = createAdminClient();
  const normalizedEmail = user.email.trim().toLowerCase();

  const { data: currentUserRow } = await adminClient
    .from("usuarios")
    .select("tipo_documento, numero_documento")
    .eq("id", user.id)
    .maybeSingle();

  if (
    currentUserRow?.tipo_documento &&
    currentUserRow?.numero_documento?.trim()
  ) {
    return {
      success: false,
      error: "Tu cuenta ya completó su activación.",
    };
  }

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
    (invRow.correo ?? "").trim().toLowerCase() !== normalizedEmail
  ) {
    return {
      success: false,
      error:
        "La invitación no corresponde a tu correo o ya no está disponible.",
    };
  }

  if (invRow.estado !== "pendiente") {
    return {
      success: false,
      error: "Esta invitación ya fue respondida o anulada.",
    };
  }

  if (invRow.vence_en && new Date(invRow.vence_en) < new Date()) {
    await adminClient
      .from("invitaciones")
      .update({ estado: "vencida" })
      .eq("id", invRow.id);
    return {
      success: false,
      error: "Esta invitación ha vencido. Completa tus datos para continuar.",
    };
  }

  const { firstName, lastName, phoneE164, password } = parsed.data;
  const fullName = `${firstName} ${lastName}`.trim();

  const collision = await findGlobalIdentityCollision(adminClient, {
    userId: user.id,
    tipoDocumento: invRow.tipo_documento,
    numeroDocumento: invRow.numero_documento,
    phoneE164,
  });

  if (collision.kind === "collision_account") {
    return {
      success: false,
      error: `El documento registrado en esta invitación ya pertenece a otra cuenta (${collision.maskedEmail}).`,
    };
  }

  if (collision.kind === "collision_phone") {
    return {
      success: false,
      error:
        "Este número de celular ya está asociado a otra cuenta en Vittkly.",
    };
  }

  // 1. Establecer contraseña en Supabase Auth conservando proveedores OAuth vinculados
  const { error: authUpdateError } =
    await adminClient.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
      user_metadata: {
        ...(user.user_metadata ?? {}),
        full_name: fullName,
        nombre: fullName,
        first_name: firstName,
        last_name: lastName,
      },
    });

  if (authUpdateError) {
    return {
      success: false,
      error:
        authUpdateError.message ||
        "No se pudo configurar tu contraseña en Vittkly.",
    };
  }

  // Refrescar sesión SSR best-effort tras definir contraseña
  try {
    await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
  } catch {
    // La sesión OAuth vigente sigue siendo válida
  }

  const nowIso = new Date().toISOString();

  // 2. Completar fila en public.usuarios con los datos de la invitación + ediciones válidas
  const { error: userErr } = await adminClient.from("usuarios").upsert({
    id: user.id,
    nombre: fullName,
    nombres: firstName,
    apellidos: lastName,
    correo: normalizedEmail,
    celular: phoneE164,
    correo_verificado_en: nowIso,
    ultima_empresa_id: invRow.empresa_id,
    ...(invRow.tipo_documento && invRow.numero_documento
      ? {
          tipo_documento: invRow.tipo_documento,
          numero_documento: invRow.numero_documento.trim().toUpperCase(),
        }
      : {}),
  });

  if (userErr) {
    console.error(
      "[Vittkly OAuth Activation] Error actualizando usuario:",
      userErr,
    );
    return {
      success: false,
      error: "No se pudo completar tu perfil de usuario.",
    };
  }

  // 3. Activar membresía en la empresa de la invitación
  const { error: memErr } = await upsertMembershipSafe(adminClient, {
    empresaId: invRow.empresa_id,
    usuarioId: user.id,
    perfilId: invRow.perfil_id,
    cargo: invRow.cargo,
    accesoWeb: Boolean(invRow.acceso_web),
    accesoApp: Boolean(invRow.acceso_app),
    correoCorporativo: null,
    invitacionId: invRow.id,
    invitadoPor: invRow.creado_por,
  });

  if (memErr) {
    console.error(
      "[Vittkly OAuth Activation] Error creando membresía:",
      memErr,
    );
    return {
      success: false,
      error: "No se pudo activar tu membresía en la empresa.",
    };
  }

  // 4. Marcar invitación como aceptada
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

  // 5. Verificar si hay otras invitaciones pendientes o si solo tiene acceso móvil
  const remaining = await countRemainingPendingInvitations(adminClient, {
    userId: user.id,
    email: normalizedEmail,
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
 * Rechaza una invitación `nueva_cuenta` desde la pantalla de activación OAuth
 * y redirige a la siguiente invitación pendiente o a `/completar-datos`.
 */
export async function rechazarInvitacionOAuthAction(params: {
  invitacionId: string;
  motivo?: string;
}): Promise<ActionResult<{ nextUrl: string }>> {
  if (!UUID_REGEX.test(params.invitacionId)) {
    return { success: false, error: "Invitación inválida." };
  }

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return {
      success: false,
      error: "Tu sesión ha expirado. Inicia sesión nuevamente.",
    };
  }

  const adminClient = createAdminClient();
  const normalizedEmail = user.email.trim().toLowerCase();

  const { data: invRow } = await adminClient
    .from("invitaciones")
    .select("id, tipo, usuario_id, correo, estado")
    .eq("id", params.invitacionId)
    .maybeSingle();

  if (
    !invRow ||
    invRow.tipo !== "nueva_cuenta" ||
    invRow.usuario_id !== null ||
    invRow.estado !== "pendiente" ||
    (invRow.correo ?? "").trim().toLowerCase() !== normalizedEmail
  ) {
    return {
      success: false,
      error: "La invitación no se encuentra disponible para rechazar.",
    };
  }

  await adminClient
    .from("invitaciones")
    .update({
      estado: "rechazada",
      motivo_rechazo: params.motivo?.trim() || null,
      respondida_en: new Date().toISOString(),
    })
    .eq("id", invRow.id);

  // Verificar si aún quedan invitaciones pendientes vigentes para ese correo
  const { data: nextRows } = await adminClient
    .from("invitaciones")
    .select("id, correo, vence_en, empresas!inner(activa, eliminado_en)")
    .eq("tipo", "nueva_cuenta")
    .is("usuario_id", null)
    .eq("estado", "pendiente")
    .neq("id", invRow.id)
    .ilike("correo", escapeSqlLikePattern(normalizedEmail))
    .order("creado_en", { ascending: false })
    .limit(5);

  const nowMs = Date.now();
  const nextPending = (
    (nextRows ?? []) as unknown as Array<{
      id: string;
      correo: string | null;
      vence_en: string | null;
      empresas:
        | { activa: boolean; eliminado_en: string | null }
        | Array<{ activa: boolean; eliminado_en: string | null }>
        | null;
    }>
  ).find((row) => {
    if ((row.correo ?? "").trim().toLowerCase() !== normalizedEmail) {
      return false;
    }
    if (row.vence_en && new Date(row.vence_en).getTime() < nowMs) return false;
    const emp = Array.isArray(row.empresas) ? row.empresas[0] : row.empresas;
    return Boolean(emp && emp.activa && !emp.eliminado_en);
  });

  revalidatePath("/", "layout");
  return {
    success: true,
    data: {
      nextUrl: nextPending
        ? `/activar-invitacion?invitacion=${encodeURIComponent(nextPending.id)}`
        : "/completar-datos?inv_rejected=1",
    },
  };
}
