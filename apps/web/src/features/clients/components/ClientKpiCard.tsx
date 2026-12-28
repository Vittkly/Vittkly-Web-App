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
    <article className="border-line bg-surface-raised hover:border-line-strong flex min-w-0 flex-col justify-between rounded-xl border p-4 transition-colors">
      <p className="text-ink-muted text-xs font-semibold tracking-wider uppercase">
        {label}
      </p>
      <p
        className={`mt-1.5 text-2xl leading-tight font-bold tracking-tight tabular-nums ${
          accent === "positive" ? "text-success-ink" : "text-ink"
        }`}
      >
        {value}
      </p>
      <p className="text-ink-muted mt-1 text-xs leading-snug">{subtitle}</p>
    </article>
  );
}
