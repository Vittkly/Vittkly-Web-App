"use client";

import React from "react";
import type { ClientsKpiSummary } from "../types/client-directory.types";
import { formatPenCurrency } from "../utils/client-format.utils";
import { ClientKpiCard } from "./ClientKpiCard";

export interface ClientsKpiGridProps {
  summary: ClientsKpiSummary;
  riskThresholdDays: number;
}

export function ClientsKpiGrid({
  summary,
  riskThresholdDays,
}: ClientsKpiGridProps) {
  const retentionLabel =
    summary.retentionRate === 0 ? "0%" : `${summary.retentionRate.toFixed(1)}%`;

  return (
    <section
      aria-label="Indicadores clave de clientes"
      className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
    >
      <ClientKpiCard
        label="CLIENTES"
        value={String(summary.totalClients)}
        subtitle={`${summary.newThisMonth} nuevo(s) este mes`}
      />
      <ClientKpiCard
        label="VALOR PROMEDIO (LTV)"
        value={formatPenCurrency(summary.averageLtv)}
        subtitle={`${formatPenCurrency(summary.totalSold)} vendidos · ${summary.buyersCount} compraron`}
      />
      <ClientKpiCard
        label="TICKET PROMEDIO"
        value={formatPenCurrency(summary.averageTicket)}
        subtitle={`por servicio vendido (${summary.totalServices})`}
      />
      <ClientKpiCard
        label="RETENCIÓN"
        value={retentionLabel}
        subtitle={`${summary.repeatBuyersCount} volvieron a comprar`}
        accent="positive"
      />
      <ClientKpiCard
        label="EN RIESGO"
        value={String(summary.atRiskCount)}
        subtitle={`sin servicio hace ${riskThresholdDays}+ días`}
      />
      <ClientKpiCard
        label="EN JUEGO (PIPELINE)"
        value={formatPenCurrency(summary.openPipelineAmount)}
        subtitle={`${summary.openQuotesCount} cotización(es) abiertas`}
      />
    </section>
  );
}
