"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldAlert, ArrowRight, X } from "lucide-react";
import {
  getCompanyRequire2FA,
  type Company2FAPolicyInfo,
} from "../services/mfa.client";

interface TwoFactorRequiredModalProps {
  empresaId: string;
}

export function TwoFactorRequiredModal({
  empresaId,
}: TwoFactorRequiredModalProps) {
  const pathname = usePathname();
  const [policyState, setPolicyState] = useState<{
    empresaId: string;
    info: Company2FAPolicyInfo;
  } | null>(null);
  const [dismissedSessionKey, setDismissedSessionKey] = useState<string | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    getCompanyRequire2FA(empresaId)
      .then((info) => {
        if (cancelled) return;
        if (!info || !info.exigir_2fa || info.usuario_tiene_2fa) {
          setPolicyState((prev) =>
            prev?.empresaId === empresaId ? null : prev,
          );
          return;
        }
        const sessionKey = `vittkly_2fa_required_dismissed_${empresaId}_${info.session_id || "current"}`;
        try {
          if (sessionStorage.getItem(sessionKey) === "1") {
            setPolicyState((prev) =>
              prev?.empresaId === empresaId ? null : prev,
            );
            return;
          }
        } catch {}
        setPolicyState({ empresaId, info });
      })
      .catch(() => {
        if (cancelled) return;
        setPolicyState((prev) => (prev?.empresaId === empresaId ? null : prev));
      });
    return () => {
      cancelled = true;
    };
  }, [empresaId]);

  const policy = policyState?.empresaId === empresaId ? policyState.info : null;
  const currentSessionKey = policy
    ? `vittkly_2fa_required_dismissed_${empresaId}_${policy.session_id || "current"}`
    : null;

  if (
    !policy ||
    !currentSessionKey ||
    dismissedSessionKey === currentSessionKey ||
    pathname === "/dashboard/configuraciones/seguridad" ||
    pathname === "/dashboard/seguridad"
  ) {
    return null;
  }

  const handleDismiss = () => {
    setDismissedSessionKey(currentSessionKey);
    try {
      sessionStorage.setItem(currentSessionKey, "1");
    } catch {}
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="two-factor-required-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
    >
      <div className="bg-surface-raised border-line relative w-full max-w-md space-y-5 rounded-2xl border p-6 shadow-2xl">
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Cerrar aviso"
          className="text-ink-muted hover:text-ink hover:bg-surface-sunken absolute top-4 right-4 cursor-pointer rounded-lg p-1.5 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center space-y-3 pt-1 text-center">
          <div className="bg-primary/15 text-primary flex h-12 w-12 items-center justify-center rounded-2xl">
            <ShieldAlert className="h-6 w-6" />
          </div>

          <div className="space-y-1.5">
            <h2
              id="two-factor-required-title"
              className="text-ink text-lg font-bold"
            >
              Verificación en 2 pasos requerida
            </h2>
            <p className="text-ink-muted text-sm leading-relaxed">
              El administrador de tu empresa requiere que actives la
              verificación en 2 pasos para proteger tu cuenta y los datos de tu
              equipo.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <Link
            href="/dashboard/configuraciones/seguridad"
            onClick={handleDismiss}
            className="bg-primary text-surface-sunken inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-90"
          >
            Activar verificación en 2 pasos
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
