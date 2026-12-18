"use client";

import React from "react";

export interface CompanySwitchOverlayProps {
  visible: boolean;
}

/** Pantalla de carga a pantalla completa durante el cambio de empresa activa. */
export function CompanySwitchOverlay({ visible }: CompanySwitchOverlayProps) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Cambiando de empresa"
      className="bg-surface fixed inset-0 z-[100] flex items-center justify-center px-6"
    >
      <p className="text-ink text-center text-lg font-bold tracking-tight">
        Cargando tus empresas...
      </p>
    </div>
  );
}
