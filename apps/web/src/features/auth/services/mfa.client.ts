"use client";

import { createClient } from "@/lib/supabase/client";

export interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

export interface OpenSession {
  id: string;
  user_agent: string | null;
  ip: string | null;
  created_at: string;
  updated_at: string;
  es_actual: boolean;
}

export async function getPendingTotpFactorId(): Promise<{
  alreadyAal2: boolean;
  factorId: string | null;
}> {
  const supabase = createClient();
  const { data: aalData } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.currentLevel === "aal2") {
    return { alreadyAal2: true, factorId: null };
  }
  const { data: factorsData } = await supabase.auth.mfa.listFactors();
  const verifiedTotp = (factorsData?.totp ?? []).find(
    (f) => f.status === "verified",
  );
  return {
    alreadyAal2: false,
    factorId: verifiedTotp?.id ?? null,
  };
}

export async function verifyTotpCode(
  factorId: string,
  code: string,
): Promise<{ error: string | null }> {
  const supabase = createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId,
    code,
  });
  return { error: error ? error.message : null };
}

export async function fetchSecurityState(
  clientUserAgent: string | null,
): Promise<{
  factors: TotpFactor[];
  sessions: OpenSession[];
}> {
  const supabase = createClient();
  if (clientUserAgent) {
    await supabase.rpc(
      "registrar_user_agent_sesion" as never,
      { p_user_agent: clientUserAgent } as never,
    );
  }
  const [{ data, error: listErr }, { data: sessData }] = await Promise.all([
    supabase.auth.mfa.listFactors(),
    supabase.rpc("mis_sesiones_abiertas" as never),
  ]);
  if (listErr) throw listErr;
  const verified = (data?.totp ?? []).filter((f) => f.status === "verified");
  return {
    factors: verified,
    sessions: (sessData as OpenSession[] | null) ?? [],
  };
}

export async function startTotpEnrollment(): Promise<{
  data: { factorId: string; qrCode: string; secret: string } | null;
  error: string | null;
}> {
  const supabase = createClient();
  const { data: existing } = await supabase.auth.mfa.listFactors();
  const unverified = (existing?.all ?? existing?.totp ?? []).filter(
    (f) => f.status !== "verified",
  );
  for (const factor of unverified) {
    await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Vittkly Authenticator",
  });
  if (error || !data) {
    return {
      data: null,
      error: error?.message || "No se pudo iniciar la configuración 2FA.",
    };
  }
  return {
    data: {
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
    },
    error: null,
  };
}

export async function removeTotpFactor(
  factorId: string,
): Promise<{ error: string | null }> {
  const supabase = createClient();
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  return { error: error ? error.message : null };
}

export async function closeSpecificSession(
  sessionId: string,
): Promise<{ error: string | null }> {
  const supabase = createClient();
  const { error } = await supabase.rpc(
    "cerrar_sesion_especifica" as never,
    { p_session_id: sessionId } as never,
  );
  return { error: error ? error.message : null };
}

export interface Team2FAReminderInfo {
  enviado_en: string | null;
  emisor_nombre: string | null;
  es_emisor: boolean;
  usuario_tiene_2fa: boolean;
}

export async function sendTeam2FAReminder(
  empresaId: string,
): Promise<{ sentAt: string | null; error: string | null }> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    "enviar_recordatorio_2fa_empresa" as never,
    { p_empresa_id: empresaId } as never,
  );
  return {
    sentAt: typeof data === "string" ? data : null,
    error: error ? error.message : null,
  };
}

export async function getTeam2FAReminder(
  empresaId: string,
): Promise<Team2FAReminderInfo | null> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    "obtener_recordatorio_2fa_empresa" as never,
    { p_empresa_id: empresaId } as never,
  );
  if (error || !data) return null;
  const rows = data as Team2FAReminderInfo[];
  return rows[0] ?? null;
}
