import "server-only";

import { createHash } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { escapeSqlLikePattern } from "./oauth-onboarding.service";

export interface InvitationDetails {
  id: string;
  empresaId: string;
  empresaNombre: string;
  empresaLogoUrl: string | null;
  empresaMenuIconUrl?: string | null;
  empresaBrandColor?: string | null;
  perfilId: string;
  perfilNombre: string;
  perfilCodigo: string;
  nombres: string | null;
  apellidos: string | null;
  tipoDocumento?: string | null;
  numeroDocumento?: string | null;
  correo: string;
  celular: string | null;
  cargo: string | null;
  accesoWeb: boolean;
  accesoApp: boolean;
  venceEn: string;
}

export interface OtherPendingInvitationSummary {
  id: string;
  empresaNombre: string;
  perfilNombre: string;
  accesoWeb: boolean;
  accesoApp: boolean;
}

export type InvitationVerificationStatus =
  | {
      status: "valid";
      tipo: "cuenta_existente";
      invitation: InvitationDetails;
      existingUserName: string | null;
      isAuthenticated: boolean;
    }
  | {
      status: "valid";
      tipo: "nueva_cuenta";
      invitation: InvitationDetails;
      isAuthenticated: boolean;
    }
  | {
      status: "valid";
      tipo: "oauth_nueva_cuenta";
      invitation: InvitationDetails;
      otherPendingInvitations: OtherPendingInvitationSummary[];
      userEmail: string;
      isAuthenticated: true;
    }
  | {
      status: "oauth_expired";
      empresaNombre: string;
    }
  | {
      status: "invalid_or_expired";
      reason: "not_found" | "expired" | "already_used";
    };

export type OAuthInvitationVerificationStatus =
  | { status: "requires_login" }
  | { status: "already_completed" }
  | Extract<
      InvitationVerificationStatus,
      | { tipo: "oauth_nueva_cuenta" }
      | { status: "oauth_expired" }
      | { status: "invalid_or_expired" }
    >;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const INVITATION_SELECT_COLUMNS =
  "id, empresa_id, tipo, usuario_id, nombres, apellidos, tipo_documento, numero_documento, correo, celular, datos_enmascarados, perfil_id, cargo, acceso_web, acceso_app, codigo_hash, token_hash, vence_en, estado";

function hashToken(rawToken: string): string {
  return createHash("sha256")
    .update(rawToken.trim().toUpperCase(), "utf8")
    .digest("hex");
}

async function fetchInvitationCompanyAndProfile(
  adminClient: ReturnType<typeof createAdminClient>,
  empresaId: string,
  perfilId: string,
) {
  const { data: primaryEmp, error: empErr } = await adminClient
    .from("empresas")
    .select(
      "id, razon_social, nombre_comercial, logo_ruta, icono_menu_ruta, color_marca",
    )
    .eq("id", empresaId)
    .maybeSingle();

  let empresaData = primaryEmp as {
    id: string;
    razon_social: string;
    nombre_comercial: string | null;
    logo_ruta: string | null;
    icono_menu_ruta?: string | null;
    color_marca?: string | null;
  } | null;

  if (empErr?.message?.includes("icono_menu_ruta")) {
    const fallbackEmp = await adminClient
      .from("empresas")
      .select("id, razon_social, nombre_comercial, logo_ruta, color_marca")
      .eq("id", empresaId)
      .maybeSingle();
    empresaData = fallbackEmp.data as typeof empresaData;
  }

  const { data: perfilData } = await adminClient
    .from("perfiles")
    .select("id, nombre, codigo")
    .eq("id", perfilId)
    .maybeSingle();

  return {
    empresaNombre:
      empresaData?.nombre_comercial ||
      empresaData?.razon_social ||
      "Empresa Vittkly",
    empresaLogoUrl: empresaData?.logo_ruta ?? null,
    empresaMenuIconUrl: empresaData?.icono_menu_ruta ?? null,
    empresaBrandColor: empresaData?.color_marca ?? null,
    perfilNombre: perfilData?.nombre || "Colaborador",
    perfilCodigo: perfilData?.codigo || "colaborador",
  };
}

async function isActiveGlobalUser(
  adminClient: ReturnType<typeof createAdminClient>,
  userRow: {
    id: string;
    tipo_documento: string | null;
    numero_documento: string | null;
  },
): Promise<boolean> {
  if (
    userRow.tipo_documento &&
    userRow.numero_documento &&
    userRow.numero_documento.trim().length > 0
  ) {
    return true;
  }

  const [{ data: memRows }, { data: cuentaRows }] = await Promise.all([
    adminClient
      .from("membresias")
      .select("id")
      .eq("usuario_id", userRow.id)
      .limit(1),
    adminClient
      .from("cuentas")
      .select("id")
      .eq("propietario_id", userRow.id)
      .is("eliminado_en", null)
      .limit(1),
  ]);

  return Boolean(
    (memRows && memRows.length > 0) || (cuentaRows && cuentaRows.length > 0),
  );
}

/**
 * Consulta y valida un token de invitación (`rawToken`), retornando el contexto
 * de la empresa, perfil y si el usuario ya existe previamente en Vittkly.
 */
export async function getInvitationByToken(
  rawToken: string,
): Promise<InvitationVerificationStatus> {
  if (!rawToken || !rawToken.trim()) {
    return { status: "invalid_or_expired", reason: "not_found" };
  }

  const trimmedToken = rawToken.trim();
  const hashed = hashToken(trimmedToken);
  const adminClient = createAdminClient();

  // 1. Buscar en public.invitaciones por token_hash, codigo_hash, o id directo
  const { data: invRow, error: invError } = await adminClient
    .from("invitaciones")
    .select(INVITATION_SELECT_COLUMNS)
    .or(
      `token_hash.eq.${hashed},codigo_hash.eq.${hashed},token_hash.eq.${trimmedToken}`,
    )
    .maybeSingle();

  if (invError || !invRow) {
    if (UUID_REGEX.test(trimmedToken)) {
      const { data: invById } = await adminClient
        .from("invitaciones")
        .select(INVITATION_SELECT_COLUMNS)
        .eq("id", trimmedToken)
        .maybeSingle();

      if (invById) {
        return processInvitationRow(invById, adminClient);
      }
    }

    return { status: "invalid_or_expired", reason: "not_found" };
  }

  return processInvitationRow(invRow, adminClient);
}

/**
 * Consulta y valida una invitación `nueva_cuenta` para el usuario autenticado vía OAuth
 * (Google/Microsoft) cuyo correo coincide exactamente con la invitación.
 */
export async function getAuthenticatedOAuthInvitation(
  invitacionId: string,
): Promise<OAuthInvitationVerificationStatus> {
  const trimmedId = invitacionId.trim();
  if (!trimmedId || !UUID_REGEX.test(trimmedId)) {
    return { status: "invalid_or_expired", reason: "not_found" };
  }

  const supabase = await createServerClient();
  const {
    data: { user: currentUser },
  } = await supabase.auth.getUser();

  if (!currentUser || !currentUser.email) {
    return { status: "requires_login" };
  }

  const adminClient = createAdminClient();
  const normalizedEmail = currentUser.email.trim().toLowerCase();

  const { data: usuarioRow } = await adminClient
    .from("usuarios")
    .select("id, tipo_documento, numero_documento")
    .eq("id", currentUser.id)
    .maybeSingle();

  if (
    usuarioRow?.tipo_documento &&
    usuarioRow?.numero_documento &&
    usuarioRow.numero_documento.trim().length > 0
  ) {
    return { status: "already_completed" };
  }

  const { data: invRow, error: invError } = await adminClient
    .from("invitaciones")
    .select(INVITATION_SELECT_COLUMNS)
    .eq("id", trimmedId)
    .maybeSingle();

  if (invError || !invRow) {
    return { status: "invalid_or_expired", reason: "not_found" };
  }

  const invEmail = (invRow.correo ?? "").trim().toLowerCase();
  if (
    invRow.tipo !== "nueva_cuenta" ||
    invRow.usuario_id !== null ||
    invEmail !== normalizedEmail
  ) {
    return { status: "invalid_or_expired", reason: "not_found" };
  }

  const meta = await fetchInvitationCompanyAndProfile(
    adminClient,
    invRow.empresa_id,
    invRow.perfil_id,
  );

  const isExpiredByDate = Boolean(
    invRow.vence_en && new Date(invRow.vence_en) < new Date(),
  );

  if (
    invRow.estado === "vencida" ||
    (invRow.estado === "pendiente" && isExpiredByDate)
  ) {
    if (invRow.estado === "pendiente" && isExpiredByDate) {
      await adminClient
        .from("invitaciones")
        .update({ estado: "vencida" })
        .eq("id", invRow.id);
    }
    return {
      status: "oauth_expired",
      empresaNombre: meta.empresaNombre,
    };
  }

  if (invRow.estado !== "pendiente") {
    return { status: "invalid_or_expired", reason: "already_used" };
  }

  const { data: otherRows } = await adminClient
    .from("invitaciones")
    .select(
      "id, correo, vence_en, acceso_web, acceso_app, empresas!inner(razon_social, nombre_comercial, activa, eliminado_en), perfiles(nombre)",
    )
    .eq("tipo", "nueva_cuenta")
    .is("usuario_id", null)
    .eq("estado", "pendiente")
    .neq("id", invRow.id)
    .ilike("correo", escapeSqlLikePattern(normalizedEmail))
    .order("creado_en", { ascending: false });

  const nowMs = Date.now();
  const otherPendingInvitations: OtherPendingInvitationSummary[] = [];

  for (const row of (otherRows ?? []) as unknown as Array<{
    id: string;
    correo: string | null;
    vence_en: string | null;
    acceso_web: boolean | null;
    acceso_app: boolean | null;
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
  }>) {
    if ((row.correo ?? "").trim().toLowerCase() !== normalizedEmail) continue;
    if (row.vence_en && new Date(row.vence_en).getTime() < nowMs) continue;
    const emp = Array.isArray(row.empresas) ? row.empresas[0] : row.empresas;
    if (!emp || !emp.activa || emp.eliminado_en) continue;
    const perf = Array.isArray(row.perfiles) ? row.perfiles[0] : row.perfiles;
    otherPendingInvitations.push({
      id: row.id,
      empresaNombre:
        emp.nombre_comercial?.trim() || emp.razon_social || "Empresa Vittkly",
      perfilNombre: perf?.nombre || "Colaborador",
      accesoWeb: Boolean(row.acceso_web),
      accesoApp: Boolean(row.acceso_app),
    });
  }

  return {
    status: "valid",
    tipo: "oauth_nueva_cuenta",
    invitation: {
      id: invRow.id,
      empresaId: invRow.empresa_id,
      perfilId: invRow.perfil_id,
      ...meta,
      nombres: invRow.nombres,
      apellidos: invRow.apellidos,
      tipoDocumento: invRow.tipo_documento,
      numeroDocumento: invRow.numero_documento,
      correo: normalizedEmail,
      celular: invRow.celular,
      cargo: invRow.cargo,
      accesoWeb: Boolean(invRow.acceso_web),
      accesoApp: Boolean(invRow.acceso_app),
      venceEn: invRow.vence_en ?? "",
    },
    otherPendingInvitations,
    userEmail: normalizedEmail,
    isAuthenticated: true,
  };
}

interface InvitationRowData {
  id: string;
  empresa_id: string;
  tipo: string;
  usuario_id: string | null;
  nombres: string | null;
  apellidos: string | null;
  tipo_documento: string | null;
  numero_documento: string | null;
  correo: string | null;
  celular: string | null;
  datos_enmascarados: unknown;
  perfil_id: string;
  cargo: string | null;
  acceso_web: boolean | null;
  acceso_app: boolean | null;
  codigo_hash: string;
  token_hash: string | null;
  vence_en: string | null;
  estado: string;
}

async function processInvitationRow(
  invRow: InvitationRowData,
  adminClient: ReturnType<typeof createAdminClient>,
): Promise<InvitationVerificationStatus> {
  // Verificar si ya fue usada o anulada
  if (invRow.estado !== "pendiente") {
    return { status: "invalid_or_expired", reason: "already_used" };
  }

  // Verificar si expiró
  if (invRow.vence_en && new Date(invRow.vence_en) < new Date()) {
    return { status: "invalid_or_expired", reason: "expired" };
  }

  const meta = await fetchInvitationCompanyAndProfile(
    adminClient,
    invRow.empresa_id,
    invRow.perfil_id,
  );

  const maskedObj =
    invRow.datos_enmascarados &&
    typeof invRow.datos_enmascarados === "object" &&
    !Array.isArray(invRow.datos_enmascarados)
      ? (invRow.datos_enmascarados as Record<string, unknown>)
      : null;

  const targetEmail = (invRow.correo || "").trim().toLowerCase();
  const maskedEmail =
    typeof maskedObj?.correo === "string" ? maskedObj.correo : "";

  const invitation: InvitationDetails = {
    id: invRow.id,
    empresaId: invRow.empresa_id,
    perfilId: invRow.perfil_id,
    ...meta,
    nombres: invRow.nombres,
    apellidos: invRow.apellidos,
    tipoDocumento: invRow.tipo_documento,
    numeroDocumento: invRow.numero_documento,
    correo:
      invRow.tipo === "cuenta_existente"
        ? maskedEmail
        : targetEmail || maskedEmail,
    celular: invRow.tipo === "cuenta_existente" ? null : invRow.celular,
    cargo: invRow.cargo,
    accesoWeb: Boolean(invRow.acceso_web),
    accesoApp: Boolean(invRow.acceso_app),
    venceEn: invRow.vence_en ?? "",
  };

  // Verificar si el usuario que visita ya tiene sesión iniciada
  const supabase = await createServerClient();
  const {
    data: { user: currentUser },
  } = await supabase.auth.getUser();
  const isAuthenticated = Boolean(currentUser);

  // Determinar si ya existe una cuenta completa de usuario registrada en Vittkly sin exponer PII a visitantes anónimos
  let existingUserName: string | null = null;
  let userExists = invRow.tipo === "cuenta_existente";

  if (invRow.tipo === "cuenta_existente") {
    if (
      currentUser &&
      invRow.usuario_id &&
      currentUser.id === invRow.usuario_id
    ) {
      const { data: userRow } = await adminClient
        .from("usuarios")
        .select("nombre")
        .eq("id", invRow.usuario_id)
        .maybeSingle();
      existingUserName = userRow?.nombre ?? null;
    } else if (typeof maskedObj?.nombre === "string") {
      existingUserName = maskedObj.nombre;
    }
  } else {
    // Solo marcar como cuenta_existente si tiene identidad documental completa o membresías/cuentas activas
    let matchedUser: {
      id: string;
      nombre: string;
      correo: string | null;
      tipo_documento: string | null;
      numero_documento: string | null;
    } | null = null;

    if (targetEmail) {
      const { data: emailCandidates } = await adminClient
        .from("usuarios")
        .select("id, nombre, correo, tipo_documento, numero_documento")
        .ilike("correo", escapeSqlLikePattern(targetEmail))
        .limit(5);

      matchedUser =
        (emailCandidates ?? []).find(
          (u) => (u.correo ?? "").trim().toLowerCase() === targetEmail,
        ) ?? null;
    }

    if (
      !matchedUser &&
      invRow.tipo_documento &&
      invRow.numero_documento?.trim()
    ) {
      const { data: docUser } = await adminClient
        .from("usuarios")
        .select("id, nombre, correo, tipo_documento, numero_documento")
        .eq("tipo_documento", invRow.tipo_documento)
        .eq("numero_documento", invRow.numero_documento.trim().toUpperCase())
        .maybeSingle();

      matchedUser = docUser ?? null;
    }

    if (matchedUser && (await isActiveGlobalUser(adminClient, matchedUser))) {
      userExists = true;
      existingUserName = matchedUser.nombre;
    }
  }

  // Si la invitación fue marcada explícitamente como 'cuenta_existente' o el usuario ya existe con perfil completo
  if (userExists) {
    return {
      status: "valid",
      tipo: "cuenta_existente",
      invitation,
      existingUserName:
        existingUserName ||
        `${invRow.nombres ?? ""} ${invRow.apellidos ?? ""}`.trim() ||
        null,
      isAuthenticated,
    };
  }

  return {
    status: "valid",
    tipo: "nueva_cuenta",
    invitation,
    isAuthenticated,
  };
}
