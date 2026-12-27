"use client";

import React from "react";
import {
  CLIENT_SEGMENT_KEYS,
  type ClientSegmentCounts,
  type ClientSegmentKey,
  type ClientSegmentThresholds,
} from "@vittkly/shared";

export type ClientSegmentFilter = "all" | ClientSegmentKey;

export interface ClientSegmentChipsProps {
  counts: ClientSegmentCounts;
  thresholds: ClientSegmentThresholds;
  selected: ClientSegmentFilter;
  onSelect: (next: ClientSegmentFilter) => void;
}

export function ClientSegmentChips({
  counts,
  thresholds,
  selected,
  onSelect,
}: ClientSegmentChipsProps) {
  return (
    <div
      role="tablist"
      aria-label="Filtrar clientes por segmento"
      className="flex flex-wrap items-center gap-2"
    >
      <button
        type="button"
        role="tab"
        aria-selected={selected === "all"}
        onClick={() => onSelect("all")}
        className={`focus-visible:outline-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 ${
          selected === "all"
            ? "border-primary bg-primary text-on-primary font-bold"
            : "border-line bg-surface-raised text-ink-muted hover:text-ink hover:bg-surface-sunken"
        }`}
      >
        <span>Todos</span>{" "}
        <span className="tabular-nums opacity-85">({counts.total})</span>
      </button>

      {CLIENT_SEGMENT_KEYS.map((key) => {
        const cfg = thresholds[key];
        const count = counts.counts[key] ?? 0;
        const isActive = selected === key;

        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(key)}
            className={`focus-visible:outline-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 ${
              isActive
                ? "border-primary bg-primary-soft text-primary-ink font-bold"
                : "border-line bg-surface-raised text-ink hover:bg-surface-sunken"
            }`}
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: cfg.color }}
            />
            <span>{cfg.nombre}</span>{" "}
            <span className="text-ink-muted tabular-nums">({count})</span>
          </button>
        );
      })}
    </div>
  );
}
