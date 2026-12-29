"use client";

import React from "react";
import Link from "next/link";
import { MapPin, Phone } from "lucide-react";
import { buildGoogleMapsUrl, buildTelHref } from "@vittkly/shared";
import type { ClientDirectoryRow } from "../types/client-directory.types";
import {
  formatPenCurrency,
  formatRelativeDaysLabel,
  formatShortDateEsPe,
} from "../utils/client-format.utils";
import { ClientSegmentBadge } from "./ClientSegmentBadge";

export interface ClientsMobileListProps {
  clients: ReadonlyArray<ClientDirectoryRow>;
  selectedIds: ReadonlySet<string>;
  onToggleSelect: (id: string) => void;
  onOpenFicha?: (id: string) => void;
  getClientProfileHref?: (id: string) => string;
  referenceDate: Date;
}

export function ClientsMobileList({
  clients,
  selectedIds,
  onToggleSelect,
  getClientProfileHref,
  referenceDate,
}: ClientsMobileListProps) {
  return (
    <ul className="flex flex-col gap-3 md:hidden">
      {clients.map((client) => {
        const isSelected = selectedIds.has(client.id);
        const profileHref = getClientProfileHref
          ? getClientProfileHref(client.id)
          : `/dashboard/clientes/${client.id}`;
        const telHref = buildTelHref(client.phone);
        const mapsUrl = buildGoogleMapsUrl({
          direccion: client.location.address,
          distrito: client.location.district,
          latitud: client.location.lat,
          longitud: client.location.lng,
        });
        const relativeDays = formatRelativeDaysLabel(
          client.metrics.lastServiceDate,
          referenceDate,
        );

        return (
          <li
            key={client.id}
            className={`rounded-xl border p-3.5 transition-colors ${
              isSelected
                ? "border-primary bg-primary-soft/40"
                : "border-line bg-surface-raised"
            }`}
          >
            {/* Cabecera: nombre a la izquierda, badge + checkbox separados a la derecha */}
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <Link
                  href={profileHref}
                  className="text-ink hover:text-primary-ink focus-visible:outline-focus inline-block cursor-pointer rounded-sm text-left text-sm leading-snug font-bold break-words focus-visible:outline-2"
                >
                  {client.fullName}
                </Link>
                <div className="text-ink-muted mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-mono tabular-nums">
                    {client.documentNumber
                      ? `${client.documentType || "Doc"}: ${client.documentNumber}`
                      : "Sin DNI/RUC"}
                  </span>
                  {client.originLabel && (
                    <span className="border-line bg-surface-sunken text-ink-muted rounded-full border px-2 py-0.5 text-[11px] font-semibold">
                      {client.originLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <ClientSegmentBadge segment={client.segment} />
                <label className="flex h-7 w-7 cursor-pointer items-center justify-center">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect(client.id)}
                    aria-label={`Seleccionar a ${client.fullName}`}
                    className="accent-primary focus-visible:outline-focus h-4 w-4 cursor-pointer rounded focus-visible:outline-2"
                  />
                </label>
              </div>
            </div>

            {/* Grilla de 2 columnas fiel al artefacto móvil */}
            <div className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-3 text-xs">
              {/* CONTACTO */}
              <div className="min-w-0">
                <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
                  Contacto
                </p>
                {client.phone ? (
                  <div className="mt-1 flex flex-col gap-0.5">
                    {telHref ? (
                      <a
                        href={telHref}
                        className="text-primary-ink inline-flex items-center gap-1 font-mono font-semibold tabular-nums hover:underline"
                      >
                        <span>{client.phone}</span>
                      </a>
                    ) : (
                      <span className="text-ink font-mono font-semibold tabular-nums">
                        {client.phone}
                      </span>
                    )}
                    {client.email && (
                      <span className="text-ink-muted truncate">
                        {client.email}
                      </span>
                    )}
                  </div>
                ) : client.email ? (
                  <p className="text-ink mt-1 truncate">{client.email}</p>
                ) : (
                  <p className="text-ink-muted mt-1">Sin teléfono</p>
                )}
              </div>

              {/* UBICACIÓN */}
              <div className="min-w-0">
                <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
                  Ubicación
                </p>
                {client.location.district || client.location.address ? (
                  <div className="mt-1 flex flex-col gap-0.5">
                    {client.location.district && (
                      <span className="text-ink leading-snug font-semibold break-words">
                        {client.location.district}
                      </span>
                    )}
                    {client.location.address && (
                      <span className="text-ink-muted line-clamp-3 leading-snug break-words">
                        {client.location.address}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-ink-muted mt-1">Sin ubicación</p>
                )}
              </div>

              {/* COTIZACIONES */}
              <div className="min-w-0">
                <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
                  Cotizaciones
                </p>
                <p className="text-ink mt-1 font-mono font-bold tabular-nums">
                  {client.metrics.quotesCount}
                </p>
                <p className="text-ink-muted tabular-nums">
                  {client.metrics.soldQuotesCount} vendida(s)
                </p>
              </div>

              {/* COMPRADO */}
              <div className="min-w-0">
                <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
                  Comprado
                </p>
                <p className="text-ink mt-1 font-mono font-bold whitespace-nowrap tabular-nums">
                  {formatPenCurrency(client.metrics.totalPurchasedAmount)}
                </p>
              </div>

              {/* ÚLTIMO SERVICIO */}
              <div className="col-span-2 min-w-0">
                <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
                  Último servicio
                </p>
                {client.metrics.lastServiceDate ? (
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                    <span className="text-ink font-semibold tabular-nums">
                      {formatShortDateEsPe(client.metrics.lastServiceDate)}
                    </span>
                    {relativeDays && (
                      <span className="text-ink-muted">{relativeDays}</span>
                    )}
                  </div>
                ) : (
                  <p className="text-ink-muted mt-1">Sin servicios</p>
                )}
              </div>
            </div>

            {/* Acciones inferiores: Ficha, Cotizar, Mapa y Llamar */}
            <div className="border-line mt-3.5 flex items-center gap-2 border-t pt-3">
              <Link
                href={profileHref}
                className="border-line bg-surface-raised text-ink hover:bg-surface-sunken hover:border-primary/40 focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[10px] border px-4 text-xs font-bold transition-colors focus-visible:outline-2"
              >
                Ficha
              </Link>

              <button
                type="button"
                aria-disabled="true"
                title="Módulo de cotizaciones disponible próximamente"
                className="border-line/60 bg-surface-sunken text-ink-muted inline-flex min-h-11 cursor-not-allowed items-center justify-center rounded-[10px] border px-4 text-xs font-bold opacity-65"
              >
                Cotizar
              </button>

              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Abrir ubicación de ${client.fullName} en Google Maps`}
                  className="border-line bg-surface-raised text-ink hover:bg-surface-sunken hover:border-primary/40 hover:text-primary-ink focus-visible:outline-focus inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border transition-colors focus-visible:outline-2"
                >
                  <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
              )}

              {telHref && (
                <a
                  href={telHref}
                  aria-label={`Llamar a ${client.fullName}`}
                  className="border-line bg-surface-raised text-primary-ink hover:bg-surface-sunken hover:border-primary/40 focus-visible:outline-focus inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border transition-colors focus-visible:outline-2"
                >
                  <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
