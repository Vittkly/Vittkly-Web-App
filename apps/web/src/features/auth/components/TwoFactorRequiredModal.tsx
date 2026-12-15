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
  const [policy, setPolicy] = useState<Company2FAPolicyInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    getCompanyRequire2FA(empresaId)
      .then((info) => {
        if (!active || !info) return;
        if (!info.exigir_2fa || info.usuario_tiene_2fa) return;
        const sessionKey = `vittkly_2fa_required_dismissed_${empresaId}_${info.session_id || "current"}`;
        try {
          if (sessionStorage.getItem(sessionKey) === "1") return;
        } catch {}
        setPolicy(info);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [empresaId]);

  if (
    !policy ||
    dismissed ||
    pathname === "/dashboard/configuraciones/seguridad" ||
    pathname === "/dashboard/seguridad"
  ) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    const sessionKey = `vittkly_2fa_required_dismissed_${empresaId}_${policy.session_id || "current"}`;
    try {
      sessionStorage.setItem(sessionKey, "1");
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
