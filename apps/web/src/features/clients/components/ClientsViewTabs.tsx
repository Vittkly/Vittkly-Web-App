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
      className="border-line bg-surface-raised divide-line flex w-full max-w-full [scrollbar-width:none] flex-nowrap items-stretch divide-x overflow-x-auto rounded-[10px] border sm:inline-flex sm:w-auto [&::-webkit-scrollbar]:hidden"
    >
      <button
        type="button"
        role="tab"
        aria-selected="true"
        className="bg-primary text-on-primary focus-visible:outline-focus inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] sm:gap-2 sm:px-4 sm:text-[13.5px]"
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
        className="bg-surface-raised text-ink-muted hover:text-ink inline-flex min-h-10 shrink-0 cursor-not-allowed items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap opacity-75 sm:gap-2 sm:px-4 sm:text-[13.5px]"
      >
        <BarChart3 className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Analítica</span>
        <span className="border-line bg-surface-sunken text-ink-muted hidden rounded-full border px-2 py-0.5 text-[11px] font-semibold sm:inline-flex">
          Próximamente
        </span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected="false"
        aria-disabled="true"
        title="Pipeline comercial estará disponible próximamente"
        className="bg-surface-raised text-ink-muted hover:text-ink inline-flex min-h-10 shrink-0 cursor-not-allowed items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap opacity-75 sm:gap-2 sm:px-4 sm:text-[13.5px]"
      >
        <CircleDot className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Pipeline</span>
        <span className="border-line bg-surface-sunken text-ink-muted hidden rounded-full border px-2 py-0.5 text-[11px] font-semibold sm:inline-flex">
          Próximamente
        </span>
      </button>
    </div>
  );
}
