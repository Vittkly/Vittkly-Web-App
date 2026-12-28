"use client";

import React from "react";
import { BarChart3, CircleDot, Users } from "lucide-react";

export interface ClientsViewTabsProps {
  totalClients: number;
}

export function ClientsViewTabs({ totalClients }: ClientsViewTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="Vistas del módulo Clientes"
      className="border-line bg-surface-sunken inline-flex w-full max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 sm:w-auto"
    >
      <button
        type="button"
        role="tab"
        aria-selected="true"
        className="bg-primary text-on-primary focus-visible:outline-focus inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:text-sm"
      >
        <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Directorio <span className="tabular-nums">({totalClients})</span>
        </span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected="false"
        aria-disabled="true"
        title="Analítica comercial estará disponible próximamente"
        className="text-ink-muted inline-flex min-h-10 cursor-not-allowed items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap opacity-80 sm:text-sm"
      >
        <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Analítica</span>
        <span className="border-line bg-surface-raised text-ink-muted rounded-full border px-2 py-0.5 text-xs font-semibold">
          Próximamente
        </span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected="false"
        aria-disabled="true"
        title="Pipeline comercial estará disponible próximamente"
        className="text-ink-muted inline-flex min-h-10 cursor-not-allowed items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap opacity-80 sm:text-sm"
      >
        <CircleDot className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Pipeline</span>
        <span className="border-line bg-surface-raised text-ink-muted rounded-full border px-2 py-0.5 text-xs font-semibold">
          Próximamente
        </span>
      </button>
    </div>
  );
}
