"use client";

import React from "react";
import { Clock, MessageCircle } from "lucide-react";

export interface ClientsBulkActionBarProps {
  selectedCount: number;
  onOpenWhatsApp: () => void;
  onClearSelection: () => void;
}

export function ClientsBulkActionBar({
  selectedCount,
  onOpenWhatsApp,
  onClearSelection,
}: ClientsBulkActionBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div
      role="region"
      aria-label="Acciones masivas sobre clientes seleccionados"
      className="border-primary/40 bg-primary-soft flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2.5"
    >
      <span
        aria-live="polite"
        className="text-ink text-xs font-bold tabular-nums"
      >
        {selectedCount} seleccionado(s)
      </span>

      <button
        type="button"
        onClick={onOpenWhatsApp}
        className="bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:min-h-9"
      >
        <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>WhatsApp</span>
      </button>

      <button
        type="button"
        aria-disabled="true"
        title="Programación de seguimientos disponible próximamente"
        className="border-line bg-surface-raised text-ink-muted inline-flex min-h-11 cursor-not-allowed items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold opacity-80 sm:min-h-9"
      >
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Programar seguimiento</span>
        <span className="border-line bg-surface-sunken text-ink-muted rounded-full border px-1.5 py-0.5 text-xs">
          Próximamente
        </span>
      </button>

      <button
        type="button"
        onClick={onClearSelection}
        className="text-primary-ink focus-visible:outline-focus ml-1 inline-flex min-h-11 cursor-pointer items-center rounded-md px-1.5 text-xs font-semibold hover:underline focus-visible:outline-2 sm:min-h-9"
      >
        Limpiar selección
      </button>
    </div>
  );
}
