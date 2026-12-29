"use client";

import React from "react";

export interface ClientKpiCardProps {
  label: string;
  value: string;
  subtitle: string;
  accent?: "default" | "positive";
}

export function ClientKpiCard({
  label,
  value,
  subtitle,
  accent = "default",
}: ClientKpiCardProps) {
  return (
    <article className="border-line bg-surface-sunken flex min-w-0 flex-col justify-between gap-0.5 rounded-xl border px-3.5 py-3">
      <p className="text-ink-muted text-[11px] font-bold tracking-[0.04em] uppercase">
        {label}
      </p>
      <p
        className={`mt-0.5 text-xl leading-[1.1] font-bold tracking-tight break-words tabular-nums sm:text-[26px] ${
          accent === "positive" ? "text-success-ink" : "text-ink"
        }`}
      >
        {value}
      </p>
      <p className="text-ink-muted mt-0.5 text-xs leading-snug">{subtitle}</p>
    </article>
  );
}
