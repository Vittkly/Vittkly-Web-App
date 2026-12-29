"use client";

import React from "react";
import { MapPin } from "lucide-react";
import { buildGoogleMapsUrl, buildTelHref } from "@vittkly/shared";
import type { ClientDirectoryRow } from "../types/client-directory.types";
import {
  formatPenCurrency,
  formatRelativeDaysLabel,
  formatShortDateEsPe,
} from "../utils/client-format.utils";
import { ClientSegmentBadge } from "./ClientSegmentBadge";

export interface ClientsTableRowProps {
  client: ClientDirectoryRow;
  isSelected: boolean;
  onToggleSelect: (id: string) => void;
  onOpenFicha: (id: string) => void;
  referenceDate: Date;
}

export const ClientsTableRow = React.memo(function ClientsTableRow({
  client,
  isSelected,
  onToggleSelect,
  onOpenFicha,
  referenceDate,
}: ClientsTableRowProps) {
  const relativeDays = formatRelativeDaysLabel(
    client.metrics.lastServiceDate,
    referenceDate,
  );
  const telHref = buildTelHref(client.phone);
  const mapsUrl = buildGoogleMapsUrl({
    direccion: client.location.address,
    distrito: client.location.district,
    latitud: client.location.lat,
    longitud: client.location.lng,
  });

  return (
    <tr
      className={`border-line/70 transition-colors ${
        isSelected ? "bg-primary-soft/60" : "hover:bg-surface-sunken/50"
      } border-b last:border-b-0`}
    >
      {/* 1. Checkbox */}
      <td
        className="w-10 px-2 py-2.5 text-center align-middle"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelect(client.id)}
          aria-label={`Seleccionar a ${client.fullName}`}
          className="accent-primary focus-visible:outline-focus h-4 w-4 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      </td>

      {/* 2. CLIENTE */}
      <td className="min-w-64 px-3 py-3 align-middle">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenFicha(client.id)}
              className="text-ink hover:text-primary-ink focus-visible:outline-focus cursor-pointer rounded-sm text-left text-sm font-semibold transition-colors focus-visible:outline-2"
            >
              {client.fullName}
            </button>
            <ClientSegmentBadge segment={client.segment} />
          </div>
          <div className="text-ink-muted flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-mono tabular-nums">
              {client.documentNumber
                ? `${client.documentType || "Doc"}: ${client.documentNumber}`
                : "Sin DNI/RUC"}
            </span>
            {client.originLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="border-line bg-surface-sunken text-ink-muted rounded-full border px-2 py-0.5 text-xs font-medium">
                  {client.originLabel}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap tabular-nums">
              Registrado {formatShortDateEsPe(client.createdAt)}
            </span>
          </div>
        </div>
      </td>

      {/* 3. CONTACTO */}
      <td className="min-w-36 px-3 py-3 align-middle">
        {client.phone ? (
          <div className="flex flex-col gap-0.5">
            {telHref ? (
              <a
                href={telHref}
                className="text-ink hover:text-primary-ink focus-visible:outline-focus self-start rounded-sm font-mono text-xs font-medium tabular-nums transition-colors hover:underline focus-visible:outline-2"
              >
                {client.phone}
              </a>
            ) : (
              <span className="text-ink font-mono text-xs font-medium tabular-nums">
                {client.phone}
              </span>
            )}
            {client.email && (
              <span className="text-ink-muted max-w-44 truncate text-xs">
                {client.email}
              </span>
            )}
          </div>
        ) : client.email ? (
          <span className="text-ink max-w-44 truncate text-xs">
            {client.email}
          </span>
        ) : (
          <span className="text-ink-muted text-xs">Sin teléfono</span>
        )}
      </td>

      {/* 4. UBICACIÓN */}
      <td className="max-w-72 min-w-48 px-3 py-3 align-middle">
        {client.location.district || client.location.address ? (
          mapsUrl ? (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Abrir ubicación de ${client.fullName} en Google Maps`}
              className="group focus-visible:outline-focus flex flex-col gap-0.5 rounded-sm focus-visible:outline-2"
            >
              <span className="text-ink group-hover:text-primary-ink text-xs font-medium transition-colors group-hover:underline">
                {client.location.district || "—"}
              </span>
              {client.location.address && (
                <span
                  title={client.location.address}
                  className="text-ink-muted group-hover:text-primary-ink line-clamp-2 text-xs transition-colors"
                >
                  {client.location.address}
                </span>
              )}
            </a>
          ) : (
            <div className="flex flex-col gap-0.5">
              <span className="text-ink text-xs font-medium">
                {client.location.district || "—"}
              </span>
              {client.location.address && (
                <span
                  title={client.location.address}
                  className="text-ink-muted line-clamp-2 text-xs"
                >
                  {client.location.address}
                </span>
              )}
            </div>
          )
        ) : (
          <span className="text-ink-muted text-xs">Sin ubicación</span>
        )}
      </td>

      {/* 5. COTIZ. */}
      <td className="min-w-24 px-3 py-3 text-right align-middle">
        <div className="flex flex-col items-end">
          <span className="text-ink font-mono text-xs font-semibold tabular-nums">
            {client.metrics.quotesCount}
          </span>
          <span className="text-ink-muted text-xs tabular-nums">
            {client.metrics.soldQuotesCount} vendida(s)
          </span>
        </div>
      </td>

      {/* 6. COMPRADO */}
      <td className="min-w-28 px-3 py-3 text-right align-middle">
        <span className="text-ink font-mono text-xs font-semibold whitespace-nowrap tabular-nums">
          {formatPenCurrency(client.metrics.totalPurchasedAmount)}
        </span>
      </td>

      {/* 7. ÚLTIMO SERVICIO */}
      <td className="min-w-32 px-3 py-3 align-middle">
        {client.metrics.lastServiceDate ? (
          <div className="flex flex-col gap-0.5">
            <span className="text-ink text-xs whitespace-nowrap tabular-nums">
              {formatShortDateEsPe(client.metrics.lastServiceDate)}
            </span>
            {relativeDays && (
              <span className="text-ink-muted text-xs">{relativeDays}</span>
            )}
          </div>
        ) : (
          <span className="text-ink-muted text-xs">Sin servicios</span>
        )}
      </td>

      {/* 8. ACCIONES: Ficha, Cotizar y Mapa (fiel al artefacto) */}
      <td
        className="min-w-44 px-2 py-2.5 text-right align-middle"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => onOpenFicha(client.id)}
            className="border-line bg-surface-raised text-ink hover:bg-surface-sunken hover:border-primary/40 hover:text-primary-ink focus-visible:outline-focus inline-flex h-8 cursor-pointer items-center rounded-[10px] border px-3 text-[13px] font-bold transition-colors focus-visible:outline-2"
          >
            Ficha
          </button>

          <button
            type="button"
            aria-disabled="true"
            title="Módulo de cotizaciones disponible próximamente"
            className="border-line/60 bg-surface-sunken text-ink-muted inline-flex h-8 cursor-not-allowed items-center rounded-[10px] border px-3 text-[13px] font-bold opacity-65"
          >
            Cotizar
          </button>

          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Ver ubicación en Google Maps"
              aria-label={`Ver mapa de ${client.fullName}`}
              className="border-line bg-surface-raised text-ink-muted hover:bg-surface-sunken hover:border-primary/40 hover:text-primary-ink focus-visible:outline-focus inline-flex h-8 w-8 items-center justify-center rounded-[10px] border transition-colors focus-visible:outline-2"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          )}
        </div>
      </td>
    </tr>
  );
});
