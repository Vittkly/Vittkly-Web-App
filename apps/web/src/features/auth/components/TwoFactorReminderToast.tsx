"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldAlert, ArrowRight, X } from "lucide-react";
import {
  getTeam2FAReminder,
  type Team2FAReminderInfo,
} from "../services/mfa.client";

interface TwoFactorReminderToastProps {
  empresaId: string;
}

export function TwoFactorReminderToast({
  empresaId,
}: TwoFactorReminderToastProps) {
  const pathname = usePathname();
  const [reminder, setReminder] = useState<Team2FAReminderInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    getTeam2FAReminder(empresaId)
      .then((info) => {
        if (!active || !info || !info.enviado_en) return;
        if (info.usuario_tiene_2fa || info.es_emisor) return;
        try {
          const dismissedKey = `vittkly_2fa_dismissed_${empresaId}`;
          const lastDismissed = localStorage.getItem(dismissedKey);
          if (lastDismissed === info.enviado_en) return;
        } catch {}
        setReminder(info);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [empresaId]);

  if (
    !reminder ||
    dismissed ||
    pathname === "/dashboard/configuraciones/seguridad" ||
    pathname === "/dashboard/seguridad"
  ) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    if (reminder.enviado_en) {
      try {
        localStorage.setItem(
          `vittkly_2fa_dismissed_${empresaId}`,
          reminder.enviado_en,
        );
      } catch {}
    }
  };

  return (
    <div className="fixed right-4 bottom-20 z-50 w-[calc(100%-2rem)] max-w-sm sm:right-6 sm:bottom-6">
      <div className="bg-surface-raised border-line space-y-3 rounded-2xl border p-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="bg-primary/15 text-primary mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <div className="space-y-1">
              <p className="text-ink text-sm font-bold">
                Activa tu verificación en 2 pasos
              </p>
              <p className="text-ink-muted text-xs leading-relaxed">
                <span className="text-ink font-medium">
                  {reminder.emisor_nombre || "Tu administrador"}
                </span>{" "}
                te recuerda activar la verificación en 2 pasos para proteger tu
                cuenta en la empresa.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Cerrar aviso"
            className="text-ink-muted hover:text-ink cursor-pointer rounded-md p-1 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleDismiss}
            className="border-line text-ink-muted hover:text-ink cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
          >
            Cerrar
          </button>
          <Link
            href="/dashboard/configuraciones/seguridad"
            onClick={handleDismiss}
            className="bg-primary text-surface-sunken inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90"
          >
            Activar ahora
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
