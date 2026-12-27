"use client";

import React from "react";
import { Pin } from "lucide-react";
import type { ResolvedClientSegment } from "@vittkly/shared";

export interface ClientSegmentBadgeProps {
  segment: ResolvedClientSegment;
  showModeLabel?: boolean;
  size?: "sm" | "md";
}

export function ClientSegmentBadge({
  segment,
  showModeLabel = true,
  size = "sm",
}: ClientSegmentBadgeProps) {
  const paddingClass =
    size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]";

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        data-testid="client-segment-badge"
        className={`border-line bg-surface text-ink inline-flex items-center gap-1.5 rounded-md border font-semibold ${paddingClass}`}
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: segment.color }}
        />
        <span>{segment.label}</span>
      </span>

      {showModeLabel && segment.isManual && (
        <span
          data-testid="client-segment-manual-mark"
          title={`Asignado manualmente (el cálculo automático sería ${segment.automaticLabel})`}
          className="border-primary/35 bg-primary-soft text-primary-ink inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold"
        >
          <Pin className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
          <span>Manual</span>
        </span>
      )}
    </span>
  );
}
