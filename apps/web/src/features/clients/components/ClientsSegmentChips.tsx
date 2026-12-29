"use client";

import React from "react";
import {
  CLIENT_SEGMENT_KEYS,
  type ClientSegmentCounts,
  type ClientSegmentKey,
  type ClientSegmentThresholds,
} from "@vittkly/shared";
import type { ClientSegmentChipFilter } from "../types/client-directory.types";

export interface ClientsSegmentChipsProps {
  counts: ClientSegmentCounts;
  thresholds: ClientSegmentThresholds;
  quickCounts: {
    withServices: number;
    direct: number;
  };
  selected: ClientSegmentChipFilter;
  onSelect: (next: ClientSegmentChipFilter) => void;
  hasActiveFilters: boolean;
  onClearAll: () => void;
}

function formatSegmentPluralLabel(
  key: ClientSegmentKey,
  rawName: string,
): string {
  const clean = rawName.trim();
  if (
    (key === "recurrente" || key === "nuevo" || key === "prospecto") &&
    !/s$/i.test(clean)
  ) {
    return `${clean}s`;
  }
  return clean;
}

function getSegmentDescription(
  key: ClientSegmentKey,
  thresholds: ClientSegmentThresholds,
): { title: string; body: string } {
  const suffix = "Los umbrales se cambian en Configuraciones › CRM & Clientes.";

  switch (key) {
    case "vip": {
      const cfg = thresholds.vip;
      return {
        title: cfg.nombre,
        body: `Compró S/ ${cfg.min_monto_total.toLocaleString("es-PE")} o más, o ${cfg.min_compras}+ servicios, y sigue activo. ${suffix}`,
      };
    }
    case "recurrente": {
      const cfg = thresholds.recurrente;
      const qtyLabel = cfg.min_compras === 2 ? "Dos" : String(cfg.min_compras);
      return {
        title: cfg.nombre,
        body: `${qtyLabel} o más servicios y sigue activo. ${suffix}`,
      };
    }
    case "nuevo": {
      const cfg = thresholds.nuevo;
      return {
        title: cfg.nombre,
        body: `Compró una sola vez y sigue activo (ventana de ${cfg.max_dias_primera_compra} días). ${suffix}`,
      };
    }
    case "en_riesgo": {
      const cfg = thresholds.en_riesgo;
      return {
        title: cfg.nombre,
        body: `Compró antes, pero lleva ${cfg.dias_sin_servicio}+ días sin servicio. ${suffix}`,
      };
    }
    case "prospecto": {
      const cfg = thresholds.prospecto;
      return {
        title: cfg.nombre,
        body: `Todavía no compra: solo cotizó o escribió. ${suffix}`,
      };
    }
  }
}

export function ClientsSegmentChips({
  counts,
  thresholds,
  quickCounts,
  selected,
  onSelect,
  hasActiveFilters,
  onClearAll,
}: ClientsSegmentChipsProps) {
  const chipClass = (isActive: boolean) =>
    `focus-visible:outline-focus inline-flex min-h-11 sm:min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
      isActive
        ? "border-primary bg-primary text-on-primary"
        : "border-line bg-surface-sunken text-ink-muted hover:text-ink hover:border-primary/40 hover:bg-surface-raised"
    }`;

  const isSegmentSelected = (
    CLIENT_SEGMENT_KEYS as ReadonlyArray<string>
  ).includes(selected);
  const selectedSegmentMeta = isSegmentSelected
    ? getSegmentDescription(selected as ClientSegmentKey, thresholds)
    : null;

  return (
    <div className="flex flex-col gap-2.5">
      {hasActiveFilters && (
        <div className="flex items-center">
          <button
            type="button"
            onClick={onClearAll}
            className="text-primary-ink focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center rounded-sm text-xs font-semibold underline underline-offset-2 hover:opacity-85 focus-visible:outline-2 sm:min-h-0"
          >
            Limpiar todo
          </button>
        </div>
      )}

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
          className={chipClass(selected === "all")}
        >
          <span>Todos</span>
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
              className={chipClass(isActive)}
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: cfg.color }}
              />
              <span>{formatSegmentPluralLabel(key, cfg.nombre)}</span>
              <span
                className={`tabular-nums ${
                  isActive ? "opacity-90" : "text-ink-muted"
                }`}
              >
                ({count})
              </span>
            </button>
          );
        })}

        <button
          type="button"
          role="tab"
          aria-selected={selected === "with_services"}
          onClick={() => onSelect("with_services")}
          className={chipClass(selected === "with_services")}
        >
          <span>Con servicios</span>
          <span
            className={`tabular-nums ${
              selected === "with_services" ? "opacity-90" : "text-ink-muted"
            }`}
          >
            ({quickCounts.withServices})
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={selected === "direct"}
          onClick={() => onSelect("direct")}
          className={chipClass(selected === "direct")}
        >
          <span>Directos</span>
        </button>
      </div>

      {selectedSegmentMeta && (
        <p className="text-ink-muted text-xs leading-relaxed">
          <strong className="text-ink font-semibold">
            {selectedSegmentMeta.title}:
          </strong>{" "}
          {selectedSegmentMeta.body}
        </p>
      )}
    </div>
  );
}
