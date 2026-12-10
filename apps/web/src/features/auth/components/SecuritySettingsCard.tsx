"use client";

import React, { useCallback, useEffect, useState, useTransition } from "react";
import { ShieldCheck, ShieldAlert, LogOut, Monitor, Send } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  fetchSecurityState,
  getTeam2FAReminder,
  sendTeam2FAReminder,
} from "../services/mfa.client";
import { logoutAllDevicesAction } from "../actions/auth.actions";

interface TotpFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

interface SupportAccessChange {
  id: string;
  action: "Permitido por 24 horas" | "Permitido por 7 días" | "Acceso revocado";
  timestamp: string;
}

interface SupportAccessState {
  allowed: boolean;
  durationLabel: "24 horas" | "7 días" | null;
  expiresAt: string | null;
}

const SUPPORT_STATE_KEY = "vittkly_support_access_state";
const SUPPORT_HISTORY_KEY = "vittkly_support_access_history";

interface OpenSession {
  id: string;
  user_agent: string | null;
  ip: string | null;
  created_at: string;
  updated_at: string;
  es_actual: boolean;
}

function getCurrentClientUserAgent(): string | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent || "";
  const isBrave = Boolean((navigator as { brave?: unknown }).brave);
  if (isBrave && !ua.includes("Brave")) {
    return `${ua} Brave`;
  }
  return ua || null;
}

function formatUserAgent(
  ua: string | null,
  useNavigatorFallback = false,
): string {
  const effectiveUa =
    ua && !ua.toLowerCase().includes("node")
      ? ua
      : useNavigatorFallback
        ? getCurrentClientUserAgent()
        : null;
  if (!effectiveUa) return "Navegador web";
  const browser = effectiveUa.includes("Edg/")
    ? "Edge"
    : effectiveUa.includes("OPR/") || effectiveUa.includes("Opera")
      ? "Opera"
      : effectiveUa.includes("Brave")
        ? "Brave"
        : effectiveUa.includes("Chrome/")
          ? "Chrome"
          : effectiveUa.includes("Firefox/")
            ? "Firefox"
            : effectiveUa.includes("Safari/")
              ? "Safari"
              : "Navegador web";
  const os = effectiveUa.includes("Windows")
    ? "Windows"
    : effectiveUa.includes("Mac OS")
      ? "macOS"
      : effectiveUa.includes("Android")
        ? "Android"
        : effectiveUa.includes("iPhone") || effectiveUa.includes("iPad")
          ? "iOS"
          : effectiveUa.includes("Linux")
            ? "Linux"
            : "";
  return os ? `${browser} en ${os}` : browser;
}

export function SecuritySettingsCard({
  empresaId,
  isAdmin = true,
}: {
  empresaId?: string;
  isAdmin?: boolean;
} = {}) {
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [sessions, setSessions] = useState<OpenSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrollData, setEnrollData] = useState<{
    factorId: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [requireForTeam, setRequireForTeam] = useState(false);
  const [reminderSentAt, setReminderSentAt] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem("vittkly_2fa_reminder_sent_at");
      if (!raw) return null;
      const ts = Number(raw);
      return Number.isFinite(ts) && Date.now() - ts < 60 * 60 * 1000
        ? ts
        : null;
    } catch {
      return null;
    }
  });
  const [supportAccess, setSupportAccess] = useState<SupportAccessState>(() => {
    if (typeof window === "undefined") {
      return { allowed: false, durationLabel: null, expiresAt: null };
    }
    try {
      const raw = localStorage.getItem(SUPPORT_STATE_KEY);
      if (raw) {
        return JSON.parse(raw) as SupportAccessState;
      }
    } catch {}
    return { allowed: false, durationLabel: null, expiresAt: null };
  });
  const [supportHistory, setSupportHistory] = useState<SupportAccessChange[]>(
    () => {
      if (typeof window === "undefined") return [];
      try {
        const raw = localStorage.getItem(SUPPORT_HISTORY_KEY);
        if (raw) {
          return JSON.parse(raw) as SupportAccessChange[];
        }
      } catch {}
      return [];
    },
  );
  const [pendingSupportDuration, setPendingSupportDuration] = useState<
    "24 horas" | "7 días" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const loadFactors = useCallback(async () => {
    try {
      const result = await fetchSecurityState(getCurrentClientUserAgent());
      setFactors(result.factors);
      setSessions(result.sessions);
    } catch (err) {
      console.error("[SecuritySettingsCard] Error listando factores MFA:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchSecurityState(getCurrentClientUserAgent())
      .then((result) => {
        if (!active) return;
        setFactors(result.factors);
        setSessions(result.sessions);
      })
      .catch((err) => {
        console.error(
          "[SecuritySettingsCard] Error listando factores MFA:",
          err,
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    if (empresaId) {
      getTeam2FAReminder(empresaId)
        .then((info) => {
          if (!active || !info?.enviado_en) return;
          const ts = new Date(info.enviado_en).getTime();
          if (Number.isFinite(ts) && Date.now() - ts < 60 * 60 * 1000) {
            setReminderSentAt(ts);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [empresaId]);

  const handleStartEnroll = async () => {
    setError(null);
    setSuccess(null);
    try {
      const supabase = createClient();
      const { data: existing } = await supabase.auth.mfa.listFactors();
      const unverified = (existing?.all ?? existing?.totp ?? []).filter(
        (f) => f.status !== "verified",
      );
      for (const factor of unverified) {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }

      const { data, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Vittkly Authenticator",
      });
      if (enrollErr || !data) {
        setError(
          enrollErr?.message || "No se pudo iniciar la configuración 2FA.",
        );
        return;
      }
      setEnrollData({
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
      setCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al configurar 2FA.");
    }
  };

  const handleVerifyEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollData) return;
    const cleanCode = code.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      setError("Ingresa el código de 6 dígitos de tu aplicación.");
      return;
    }

    setError(null);
    try {
      const supabase = createClient();
      const { error: verifyErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId: enrollData.factorId,
        code: cleanCode,
      });
      if (verifyErr) {
        setError("Código incorrecto o expirado. Intenta nuevamente.");
        return;
      }
      setEnrollData(null);
      setCode("");
      setSuccess("Verificación en 2 pasos activada correctamente.");
      await loadFactors();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo verificar el código.",
      );
    }
  };

  const handleUnenroll = async (factorId: string) => {
    setError(null);
    setSuccess(null);
    try {
      const supabase = createClient();
      const { error: unenrollErr } = await supabase.auth.mfa.unenroll({
        factorId,
      });
      if (unenrollErr) {
        setError(unenrollErr.message);
        return;
      }
      setSuccess("Verificación en 2 pasos desactivada.");
      await loadFactors();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo desactivar el 2FA.",
      );
    }
  };

  const handleGlobalSignOut = () => {
    startTransition(async () => {
      await logoutAllDevicesAction();
    });
  };

  const handleCloseSession = async (sessionId: string) => {
    setError(null);
    try {
      const supabase = createClient();
      const { error: rpcErr } = await supabase.rpc(
        "cerrar_sesion_especifica" as never,
        { p_session_id: sessionId } as never,
      );
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo cerrar la sesión.",
      );
    }
  };

  const has2FA = factors.length > 0;

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
          {success}
        </div>
      )}

      {/* Fila 1: Grid 2 columnas (Verificación en 2 pasos + Acceso del soporte de Vittkly) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Tarjeta 1: Verificación en 2 pasos */}
        <section className="bg-surface-raised border-line space-y-4 rounded-xl border p-6">
          <div className="space-y-1">
            <h2 className="text-ink flex items-center gap-2 text-base font-bold">
              {has2FA ? (
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              ) : (
                <ShieldAlert className="h-5 w-5 text-amber-400" />
              )}
              Verificación en 2 pasos
            </h2>
            <p className="text-ink-muted text-sm">
              Además de tu contraseña, se pide un código de tu celular. Protege
              tu cuenta aunque alguien sepa tu clave.
            </p>
          </div>

          {loading ? (
            <p className="text-ink-muted text-xs">Cargando estado de 2FA...</p>
          ) : has2FA ? (
            <div className="space-y-4">
              <span className="bg-success-soft text-success-ink border-success/30 rounded-pill inline-flex items-center gap-1.5 border px-2.5 py-0.5 text-xs font-bold">
                <span className="bg-success h-1.5 w-1.5 rounded-full" />
                Activa
              </span>

              <p className="text-ink-muted text-xs">
                Usas una app de códigos (Google Authenticator, Authy o Microsoft
                Authenticator).
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleUnenroll(factors[0]!.id)}
                  className="border-danger/40 text-danger-ink hover:bg-danger-soft/40 cursor-pointer rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors"
                >
                  Desactivar
                </button>
              </div>

              {isAdmin && (
                <label className="text-ink-muted flex cursor-pointer items-center gap-2 pt-1 text-xs">
                  <input
                    type="checkbox"
                    checked={requireForTeam}
                    onChange={(e) => setRequireForTeam(e.target.checked)}
                    className="border-line bg-surface-sunken accent-primary h-4 w-4 rounded"
                  />
                  <span>Exigirla a todo mi equipo</span>
                </label>
              )}
            </div>
          ) : enrollData ? (
            <form onSubmit={handleVerifyEnroll} className="space-y-4">
              <p className="text-ink text-sm font-medium">
                1. Escanea este código QR con Google Authenticator, Authy o
                Microsoft Authenticator:
              </p>
              <div className="flex flex-wrap items-center gap-5">
                <div className="rounded-lg bg-white p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={enrollData.qrCode}
                    alt="Código QR para 2FA"
                    className="h-36 w-36"
                  />
                </div>
                <div className="space-y-2 text-xs">
                  <p className="text-ink-muted">
                    Si no puedes escanear el QR, ingresa esta clave manualmente:
                  </p>
                  <code className="bg-surface-sunken border-line text-ink block rounded border px-2.5 py-1.5 font-mono text-xs break-all">
                    {enrollData.secret}
                  </code>
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="totp-enroll-code"
                  className="text-ink-muted block text-[11px] font-semibold tracking-wider uppercase"
                >
                  2. Ingresa el código de 6 dígitos
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="totp-enroll-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="000000"
                    className="border-line bg-surface-sunken text-ink focus:border-primary w-36 rounded-lg border px-3 py-2 text-center font-mono text-sm tracking-widest focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="bg-primary text-surface-sunken cursor-pointer rounded-lg px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
                  >
                    Confirmar y activar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEnrollData(null);
                      setError(null);
                    }}
                    className="text-ink-muted hover:text-ink cursor-pointer px-3 py-2 text-xs"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <span className="border-line text-ink-muted rounded-pill inline-flex items-center gap-1.5 border px-2.5 py-0.5 text-xs font-medium">
                Inactiva
              </span>

              <div>
                <button
                  type="button"
                  onClick={handleStartEnroll}
                  className="bg-primary text-surface-sunken cursor-pointer rounded-lg px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
                >
                  Activar verificación en 2 pasos
                </button>
              </div>
            </div>
          )}

          {isAdmin && (
            <div className="border-line bg-surface-sunken/70 mt-4 space-y-3 rounded-xl border p-4">
              <div className="space-y-1">
                <p className="text-ink text-xs font-bold">
                  Recordatorio para tu equipo
                </p>
                <p className="text-ink-muted text-xs">
                  {reminderSentAt
                    ? "Recordatorio enviado. Podrás volver a enviarlo en 1 hora."
                    : "¿Deseas enviar un recordatorio a los usuarios a tu cargo para que activen la verificación en 2 pasos?"}
                </p>
              </div>

              <div>
                <button
                  type="button"
                  disabled={Boolean(reminderSentAt)}
                  onClick={async () => {
                    setError(null);
                    const now = Date.now();
                    if (empresaId) {
                      const { error: sendErr } =
                        await sendTeam2FAReminder(empresaId);
                      if (sendErr) {
                        setError(sendErr);
                        return;
                      }
                    }
                    try {
                      localStorage.setItem(
                        "vittkly_2fa_reminder_sent_at",
                        String(now),
                      );
                    } catch {}
                    setReminderSentAt(now);
                  }}
                  className="bg-primary text-surface-sunken inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {reminderSentAt ? "Recordatorio enviado" : "Enviar mensaje"}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Tarjeta 1B: Acceso del soporte de Vittkly */}
        <section className="bg-surface-raised border-line space-y-4 rounded-xl border p-6">
          <div className="space-y-1">
            <h2 className="text-ink text-base font-bold">
              Acceso del soporte de Vittkly
            </h2>
            <p className="text-ink-muted text-sm">
              El equipo de Vittkly solo entra a tu cuenta si tú lo permites.
              Cada acceso queda registrado.
            </p>
          </div>

          {supportAccess.allowed ? (
            <div className="space-y-1">
              <span className="bg-success-soft text-success-ink border-success/30 rounded-pill inline-flex items-center gap-1.5 border px-2.5 py-0.5 text-xs font-bold">
                <span className="bg-success h-1.5 w-1.5 rounded-full" />
                Permitido ({supportAccess.durationLabel})
              </span>
              {supportAccess.expiresAt && (
                <p className="text-ink-muted text-xs">
                  Vence el {supportAccess.expiresAt}
                </p>
              )}
            </div>
          ) : (
            <span className="border-line text-ink-muted rounded-pill inline-flex items-center border px-2.5 py-0.5 text-xs font-medium">
              No permitido
            </span>
          )}

          {pendingSupportDuration ? (
            <div className="border-line bg-surface-sunken/60 space-y-2.5 rounded-lg border p-3 text-xs">
              <p className="text-ink font-medium">
                ¿Confirmas permitir el acceso del soporte de Vittkly por{" "}
                <span className="font-bold">{pendingSupportDuration}</span>?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const hours =
                      pendingSupportDuration === "24 horas" ? 24 : 168;
                    const nowStr = new Date().toLocaleString("es-PE");
                    const expires = new Date(
                      Date.now() + hours * 60 * 60 * 1000,
                    ).toLocaleString("es-PE");
                    const nextState: SupportAccessState = {
                      allowed: true,
                      durationLabel: pendingSupportDuration,
                      expiresAt: expires,
                    };
                    const entry: SupportAccessChange = {
                      id: `${Date.now()}`,
                      action:
                        pendingSupportDuration === "24 horas"
                          ? "Permitido por 24 horas"
                          : "Permitido por 7 días",
                      timestamp: nowStr,
                    };
                    const nextHistory = [entry, ...supportHistory].slice(0, 8);
                    setSupportAccess(nextState);
                    setSupportHistory(nextHistory);
                    try {
                      localStorage.setItem(
                        SUPPORT_STATE_KEY,
                        JSON.stringify(nextState),
                      );
                      localStorage.setItem(
                        SUPPORT_HISTORY_KEY,
                        JSON.stringify(nextHistory),
                      );
                    } catch {}
                    setPendingSupportDuration(null);
                  }}
                  className="bg-primary text-surface-sunken cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setPendingSupportDuration(null)}
                  className="text-ink-muted hover:text-ink cursor-pointer px-2.5 py-1.5 text-xs"
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setPendingSupportDuration("24 horas")}
                className={
                  supportAccess.allowed &&
                  supportAccess.durationLabel === "24 horas"
                    ? "bg-primary text-surface-sunken cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
                    : "border-line text-ink hover:border-primary/60 cursor-pointer rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors"
                }
              >
                Permitir 24 horas
              </button>
              <button
                type="button"
                onClick={() => setPendingSupportDuration("7 días")}
                className={
                  supportAccess.allowed &&
                  supportAccess.durationLabel === "7 días"
                    ? "bg-primary text-surface-sunken cursor-pointer rounded-lg px-3.5 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
                    : "border-line text-ink hover:border-primary/60 cursor-pointer rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors"
                }
              >
                Permitir 7 días
              </button>
              {supportAccess.allowed && (
                <button
                  type="button"
                  onClick={() => {
                    const nextState: SupportAccessState = {
                      allowed: false,
                      durationLabel: null,
                      expiresAt: null,
                    };
                    const entry: SupportAccessChange = {
                      id: `${Date.now()}`,
                      action: "Acceso revocado",
                      timestamp: new Date().toLocaleString("es-PE"),
                    };
                    const nextHistory = [entry, ...supportHistory].slice(0, 8);
                    setSupportAccess(nextState);
                    setSupportHistory(nextHistory);
                    try {
                      localStorage.setItem(
                        SUPPORT_STATE_KEY,
                        JSON.stringify(nextState),
                      );
                      localStorage.setItem(
                        SUPPORT_HISTORY_KEY,
                        JSON.stringify(nextHistory),
                      );
                    } catch {}
                  }}
                  className="text-danger-ink cursor-pointer px-2 py-2 text-xs font-medium hover:underline"
                >
                  Revocar acceso
                </button>
              )}
            </div>
          )}

          <div className="space-y-1 pt-1">
            <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
              ÚLTIMOS ACCESOS
            </p>
            <p className="text-ink-muted text-xs">
              Nadie de Vittkly entró a tu cuenta.
            </p>
          </div>

          <div className="border-line space-y-1.5 border-t pt-3">
            <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
              ÚLTIMOS CAMBIOS
            </p>
            {supportHistory.length === 0 ? (
              <p className="text-ink-muted text-xs">
                Aún no se registraron cambios.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {supportHistory.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span
                      className={
                        item.action === "Acceso revocado"
                          ? "text-danger-ink font-medium"
                          : "text-ink font-medium"
                      }
                    >
                      {item.action}
                    </span>
                    <span className="text-ink-muted shrink-0 text-[11px]">
                      {item.timestamp}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Tarjeta 2: Sesiones abiertas */}
      <section className="bg-surface-raised border-line space-y-4 rounded-xl border p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-ink text-base font-bold">Sesiones abiertas</h2>
            <p className="text-ink-muted text-xs">
              Dónde está abierta tu cuenta
            </p>
          </div>
          <button
            type="button"
            onClick={handleGlobalSignOut}
            disabled={isPending}
            className="border-line text-ink flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors hover:border-red-500/60 hover:text-red-400 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {isPending
              ? "Cerrando sesiones..."
              : "Cerrar sesión en todos los dispositivos"}
          </button>
        </div>

        <div className="space-y-2">
          {sessions.length === 0 ? (
            <div className="border-line bg-surface-sunken/50 flex items-center justify-between rounded-lg border px-4 py-3">
              <div className="flex items-center gap-3">
                <Monitor className="text-ink-muted h-4 w-4" />
                <div>
                  <p className="text-ink text-sm font-medium">Sesión actual</p>
                  <p className="text-ink-muted text-xs">
                    Navegador web · Ahora
                  </p>
                </div>
              </div>
              <span className="bg-primary/15 text-primary rounded-pill px-2.5 py-0.5 text-xs font-semibold">
                Esta sesión
              </span>
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="border-line bg-surface-sunken/50 flex items-center justify-between gap-3 rounded-lg border px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <Monitor className="text-ink-muted h-4 w-4 shrink-0" />
                  <div>
                    <p className="text-ink text-sm font-medium">
                      {formatUserAgent(s.user_agent, s.es_actual)}
                    </p>
                    <p className="text-ink-muted text-xs">
                      {s.ip ? `IP ${s.ip} · ` : ""}
                      Iniciada {new Date(s.created_at).toLocaleString("es-PE")}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {s.es_actual ? (
                    <span className="bg-primary/15 text-primary rounded-pill px-2.5 py-0.5 text-xs font-semibold">
                      Esta sesión
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleCloseSession(s.id)}
                      className="border-line text-ink-muted cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors hover:border-red-500/60 hover:text-red-400"
                    >
                      Cerrar
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Tarjeta 3: Tus datos */}
      <section className="bg-surface-raised border-line space-y-4 rounded-xl border p-6">
        <div className="space-y-0.5">
          <h2 className="text-ink text-base font-bold">Tus datos</h2>
          <p className="text-ink-muted text-xs">
            Cómo cuidamos la información de tu empresa y de tus clientes
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
              COPIA DE SEGURIDAD
            </p>
            <p className="text-ink text-sm font-semibold">
              Diaria a las 03:00 h
            </p>
          </div>
          <div>
            <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
              RECUPERACIÓN
            </p>
            <p className="text-ink text-sm font-semibold">
              A cualquier momento de los últimos 7 días
            </p>
          </div>
          <div>
            <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
              CIFRADO
            </p>
            <p className="text-ink text-sm font-semibold">
              En tránsito y en reposo
            </p>
          </div>
          <div>
            <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
              SEPARACIÓN
            </p>
            <p className="text-ink text-sm font-semibold">
              Tus datos no se mezclan con los de otras empresas
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1">
          <button
            type="button"
            className="border-line text-ink hover:border-primary/60 cursor-pointer rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors"
          >
            Exportar mis datos
          </button>
          <button
            type="button"
            className="text-ink-muted hover:text-ink cursor-pointer text-xs font-medium transition-colors"
          >
            Solicitar eliminación de la cuenta
          </button>
        </div>
      </section>
    </div>
  );
}
