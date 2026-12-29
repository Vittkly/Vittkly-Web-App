"use client";

import React from "react";
import { MapPin, Phone } from "lucide-react";
import { buildGoogleMapsUrl, buildTelHref } from "@vittkly/shared";
import type { ClientDirectoryRow } from "../types/client-directory.types";
import { formatPenCurrency } from "../utils/client-format.utils";
import { ClientSegmentBadge } from "./ClientSegmentBadge";

export interface ClientsMobileListProps {
  clients: ReadonlyArray<ClientDirectoryRow>;
  selectedIds: ReadonlySet<string>;
  onToggleSelect: (id: string) => void;
  onOpenFicha: (id: string) => void;
}

export function ClientsMobileList({
  clients,
  selectedIds,
  onToggleSelect,
  onOpenFicha,
}: ClientsMobileListProps) {
  return (
    <ul className="flex flex-col gap-3 md:hidden">
      {clients.map((client) => {
        const isSelected = selectedIds.has(client.id);
        const mapsUrl = buildGoogleMapsUrl({
          direccion: client.location.address,
          distrito: client.location.district,
          latitud: client.location.lat,
          longitud: client.location.lng,
        });
        const locationLabel = [
          client.location.district,
          client.location.address,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <li
            key={client.id}
            className={`rounded-xl border p-3.5 transition-colors ${
              isSelected
                ? "border-primary bg-primary-soft/50"
                : "border-line bg-surface"
            }`}
          >
            <div className="flex items-start gap-3">
              <label className="flex min-h-11 min-w-8 shrink-0 cursor-pointer items-start justify-center pt-1">
                <input
                  type="checkbox"
                  checked={isSelected}
                  onChange={() => onToggleSelect(client.id)}
                  aria-label={`Seleccionar a ${client.fullName}`}
                  className="accent-primary focus-visible:outline-focus h-5 w-5 rounded focus-visible:outline-2"
                />
              </label>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenFicha(client.id)}
                    className="text-ink hover:text-primary-ink min-h-6 cursor-pointer text-left text-sm font-bold break-words"
                  >
                    {client.fullName}
                  </button>
                  <ClientSegmentBadge segment={client.segment} />
                </div>

                <p className="text-ink-muted mt-0.5 font-mono text-xs tabular-nums">
                  {client.documentNumber
                    ? `${client.documentType || "Doc"}: ${client.documentNumber}`
                    : "Sin DNI/RUC"}
                  {client.originLabel ? ` · ${client.originLabel}` : ""}
                </p>

                <div className="mt-2 flex flex-col gap-1 text-xs">
                  {client.phone ? (
                    <a
                      href={buildTelHref(client.phone) ?? undefined}
                      className="text-primary-ink inline-flex min-h-11 items-center gap-1.5 font-mono font-semibold tabular-nums"
                    >
                      <Phone
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{client.phone}</span>
                    </a>
                  ) : (
                    <span className="text-ink-muted">Sin teléfono</span>
                  )}

                  {(client.location.district || client.location.address) &&
                    (mapsUrl ? (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Abrir ubicación de ${client.fullName} en Google Maps`}
                        className="text-ink-muted hover:text-primary-ink focus-visible:outline-focus inline-flex min-h-11 items-center gap-1.5 rounded-sm transition-colors hover:underline focus-visible:outline-2"
                      >
                        <MapPin
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="break-words">{locationLabel}</span>
                      </a>
                    ) : (
                      <p className="text-ink-muted inline-flex items-start gap-1.5">
                        <MapPin
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="break-words">{locationLabel}</span>
                      </p>
                    ))}
                </div>

                <div className="border-line mt-2.5 flex items-center justify-between gap-2 border-t pt-2.5 text-xs">
                  <span className="text-ink-muted tabular-nums">
                    Cotiz.:{" "}
                    <strong className="text-ink font-semibold">
                      {client.metrics.quotesCount}
                    </strong>
                  </span>
                  <span className="text-ink font-mono font-semibold tabular-nums">
                    {formatPenCurrency(client.metrics.totalPurchasedAmount)}
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenFicha(client.id)}
                    className="border-line bg-surface-raised text-ink hover:border-primary/60 inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg border px-3 text-xs font-semibold"
                  >
                    Ficha
                  </button>

                  <button
                    type="button"
                    aria-disabled="true"
                    title="Módulo de cotizaciones disponible próximamente"
                    className="bg-primary/20 text-ink-muted inline-flex min-h-11 flex-1 cursor-not-allowed items-center justify-center rounded-lg px-3 text-xs font-semibold opacity-75"
                  >
                    Cotizar
                  </button>
                </div>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
