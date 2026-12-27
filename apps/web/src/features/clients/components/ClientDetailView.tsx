"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ExternalLink,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
} from "lucide-react";
import {
  buildGoogleMapsUrl,
  buildTelHref,
  buildWhatsAppHref,
  CLIENT_COMMUNICATION_USES,
  type ClientConfigCatalog,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import type { ClientDetail } from "../types/client.types";
import {
  formatCustomFieldDisplayValue,
  resolveCatalogLabel,
} from "../utils/client-format";
import { ClientAuditLine } from "./ClientAuditLine";
import { ClientFormModal } from "./ClientFormModal";
import {
  CLIENT_LINK_CLASS,
  CLIENT_SECTION_HEADING_CLASS,
} from "./client-ui-classes";

export interface ClientDetailViewProps {
  empresaId: string;
  client: ClientDetail;
  config: ClientConfigCatalog;
  canEdit: boolean;
}

export function ClientDetailView({
  empresaId,
  client,
  config,
  canEdit,
}: ClientDetailViewProps) {
  const [isEditOpen, setIsEditOpen] = useState(false);

  const phonesHeadingId = useId();
  const emailsHeadingId = useId();
  const addressesHeadingId = useId();
  const usesHeadingId = useId();
  const customHeadingId = useId();
  const notesHeadingId = useId();

  const origenLabel = resolveCatalogLabel(
    config.origenes_cliente,
    client.origen,
  );
  const tipoLabel = client.tipo_persona === "empresa" ? "Empresa" : "Persona";

  const customFieldEntries = config.campos_personalizados
    .filter((f) => f.activo !== false)
    .map((field) => ({
      field,
      display: formatCustomFieldDisplayValue(
        field,
        client.campos_personalizados[field.codigo],
      ),
    }))
    .filter((entry): entry is { field: typeof entry.field; display: string } =>
      Boolean(entry.display),
    );

  const hasContacts = client.telefonos.length > 0 || client.correos.length > 0;

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 min-[900px]:p-6">
      <div>
        <Link
          href="/dashboard/clientes"
          className={`${CLIENT_LINK_CLASS} inline-flex min-h-11 items-center gap-1 text-sm`}
        >
          <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Directorio de clientes</span>
        </Link>
      </div>

      {/* Cabecera */}
      <section className="border-line bg-surface-raised rounded-lg border p-4 min-[900px]:p-5">
        <div className="flex flex-col gap-4 min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <h2 className="text-ink text-xl font-extrabold tracking-tight break-words">
              {client.nombre_completo}
            </h2>

            <p className="text-ink-muted text-sm">
              <span>{tipoLabel}</span>
              <span aria-hidden="true"> · </span>
              {client.documento_numero ? (
                <span>
                  {client.documento_tipo || "Documento"}{" "}
                  <span className="font-mono tabular-nums">
                    {client.documento_numero}
                  </span>
                </span>
              ) : (
                <span>Sin DNI/RUC</span>
              )}
              {client.tipo_persona === "empresa" && client.nombre_comercial && (
                <span> · {client.nombre_comercial}</span>
              )}
              {origenLabel && <span> · Origen: {origenLabel}</span>}
            </p>

            <ClientAuditLine
              creadoPorNombre={client.creado_por?.nombre ?? null}
              creadoEnFormatted={client.creado_en_formatted}
              actualizadoPorNombre={client.actualizado_por?.nombre ?? null}
              actualizadoEnFormatted={client.actualizado_en_formatted}
              fueEditado={client.fue_editado}
            />
          </div>

          {canEdit && (
            <Button
              type="button"
              variant="primary"
              className="min-h-11 w-full shrink-0 min-[480px]:w-auto"
              onClick={() => setIsEditOpen(true)}
            >
              <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Editar</span>
            </Button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 min-[900px]:grid-cols-2">
        {/* Teléfonos */}
        <section
          aria-labelledby={phonesHeadingId}
          className="border-line bg-surface-raised rounded-lg border p-4 min-[900px]:p-5"
        >
          <h3 id={phonesHeadingId} className={CLIENT_SECTION_HEADING_CLASS}>
            Teléfonos
          </h3>
          {client.telefonos.length === 0 ? (
            <p className="text-ink-muted text-sm">Sin teléfono</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {client.telefonos.map((phone) => {
                const telHref = buildTelHref(phone.numero);
                const waHref = buildWhatsAppHref(phone.numero);
                return (
                  <li
                    key={phone.id}
                    className="border-line flex flex-col gap-2 border-b pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        {telHref ? (
                          <a
                            href={telHref}
                            className={`${CLIENT_LINK_CLASS} inline-flex min-h-11 items-center gap-2 font-mono tabular-nums`}
                          >
                            <Phone
                              className="h-4 w-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{phone.numero}</span>
                          </a>
                        ) : (
                          <span className="text-ink font-mono font-bold tabular-nums">
                            {phone.numero}
                          </span>
                        )}
                        <p className="text-ink-muted flex flex-wrap items-center gap-2 text-xs">
                          <span>{phone.tipo}</span>
                          {phone.etiqueta_contacto && (
                            <span>· {phone.etiqueta_contacto}</span>
                          )}
                          {phone.es_principal && (
                            <span className="bg-primary-soft text-primary-ink rounded-pill px-2 py-0.5 text-xs font-bold">
                              Principal
                            </span>
                          )}
                        </p>
                      </div>

                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Escribir por WhatsApp a ${phone.numero} (se abre en una pestaña nueva)`}
                          className="border-line bg-surface-raised text-ink hover:border-vitta hover:text-primary-ink rounded-pill focus-visible:outline-focus inline-flex min-h-11 items-center gap-1.5 border px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          <MessageCircle
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>WhatsApp</span>
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Correos electrónicos */}
        <section
          aria-labelledby={emailsHeadingId}
          className="border-line bg-surface-raised rounded-lg border p-4 min-[900px]:p-5"
        >
          <h3 id={emailsHeadingId} className={CLIENT_SECTION_HEADING_CLASS}>
            Correos electrónicos
          </h3>
          {client.correos.length === 0 ? (
            <p className="text-ink-muted text-sm">Sin correo electrónico</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {client.correos.map((mail) => (
                <li
                  key={mail.id}
                  className="border-line flex flex-col gap-1 border-b pb-3 last:border-b-0 last:pb-0"
                >
                  <a
                    href={`mailto:${mail.correo}`}
                    className={`${CLIENT_LINK_CLASS} inline-flex min-h-11 items-center gap-2 text-sm break-all`}
                  >
                    <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{mail.correo}</span>
                  </a>
                  <p className="text-ink-muted flex flex-wrap items-center gap-2 text-xs">
                    <span>{mail.tipo}</span>
                    {mail.etiqueta_contacto && (
                      <span>· {mail.etiqueta_contacto}</span>
                    )}
                    {mail.es_principal && (
                      <span className="bg-primary-soft text-primary-ink rounded-pill px-2 py-0.5 text-xs font-bold">
                        Principal
                      </span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Direcciones de atención */}
        <section
          aria-labelledby={addressesHeadingId}
          className="border-line bg-surface-raised rounded-lg border p-4 min-[900px]:col-span-2 min-[900px]:p-5"
        >
          <h3 id={addressesHeadingId} className={CLIENT_SECTION_HEADING_CLASS}>
            Direcciones de atención
          </h3>
          {client.direcciones.length === 0 ? (
            <p className="text-ink-muted text-sm">—</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {client.direcciones.map((dir) => {
                const locationLine = [
                  dir.distrito,
                  dir.provincia,
                  dir.departamento,
                ]
                  .filter(Boolean)
                  .join(", ");
                const mapsUrl = buildGoogleMapsUrl(dir);
                const hasCoords =
                  typeof dir.latitud === "number" &&
                  typeof dir.longitud === "number";

                return (
                  <li
                    key={dir.id}
                    className="border-line flex flex-col gap-2 border-b pb-4 last:border-b-0 last:pb-0 min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-ink-muted text-xs font-bold tracking-wider uppercase">
                          {dir.tipo}
                        </span>
                        {dir.es_principal && (
                          <span className="bg-primary-soft text-primary-ink rounded-pill px-2 py-0.5 text-xs font-bold">
                            Principal
                          </span>
                        )}
                      </div>
                      <p className="text-ink text-sm font-semibold break-words">
                        {dir.direccion}
                      </p>
                      {locationLine && (
                        <p className="text-ink-muted text-xs">{locationLine}</p>
                      )}
                      {dir.anillo_cobertura && (
                        <p className="text-ink-muted text-xs">
                          Anillo de cobertura: {dir.anillo_cobertura}
                        </p>
                      )}
                      {dir.referencia && (
                        <p className="text-ink-muted text-xs">
                          Referencia: {dir.referencia}
                        </p>
                      )}
                      {hasCoords && (
                        <p className="text-ink-muted font-mono text-xs tabular-nums">
                          {dir.latitud}, {dir.longitud}
                        </p>
                      )}
                    </div>

                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Abrir en Google Maps: ${dir.direccion} (se abre en una pestaña nueva)`}
                        className="border-line bg-surface-raised text-ink hover:border-vitta hover:text-primary-ink rounded-pill focus-visible:outline-focus inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 border px-4 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 min-[480px]:w-auto"
                      >
                        <ExternalLink
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Abrir en Google Maps</span>
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* ¿A qué teléfono o correo escribir? */}
        {hasContacts && (
          <section
            aria-labelledby={usesHeadingId}
            className="border-line bg-surface-raised rounded-lg border p-4 min-[900px]:p-5"
          >
            <h3 id={usesHeadingId} className={CLIENT_SECTION_HEADING_CLASS}>
              ¿A qué teléfono o correo escribir?
            </h3>
            <dl className="flex flex-col gap-2.5 text-sm">
              {CLIENT_COMMUNICATION_USES.map((useItem) => {
                const phone = client.telefonos.find((t) =>
                  t.usos.includes(useItem.codigo),
                );
                const email = client.correos.find((c) =>
                  c.usos.includes(useItem.codigo),
                );
                const parts: string[] = [];
                if (phone) parts.push(phone.numero);
                if (email) parts.push(email.correo);

                return (
                  <div
                    key={useItem.codigo}
                    className="border-line flex flex-col gap-0.5 border-b pb-2 last:border-b-0 last:pb-0"
                  >
                    <dt className="text-ink-muted text-xs font-semibold">
                      {useItem.label}
                    </dt>
                    <dd className="text-ink text-sm break-all">
                      {parts.length > 0 ? parts.join(" · ") : "Principal"}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        )}

        {/* Campos personalizados */}
        {customFieldEntries.length > 0 && (
          <section
            aria-labelledby={customHeadingId}
            className="border-line bg-surface-raised rounded-lg border p-4 min-[900px]:p-5"
          >
            <h3 id={customHeadingId} className={CLIENT_SECTION_HEADING_CLASS}>
              Campos personalizados
            </h3>
            <dl className="flex flex-col gap-2.5 text-sm">
              {customFieldEntries.map(({ field, display }) => (
                <div
                  key={field.codigo}
                  className="border-line flex flex-col gap-0.5 border-b pb-2 last:border-b-0 last:pb-0"
                >
                  <dt className="text-ink-muted text-xs font-semibold">
                    {field.nombre}
                  </dt>
                  <dd
                    className={`text-ink text-sm break-words ${
                      field.tipo === "medida" || field.tipo === "numero"
                        ? "font-mono tabular-nums"
                        : ""
                    }`}
                  >
                    {display}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {/* Notas internas */}
        {client.notas && client.notas.trim().length > 0 && (
          <section
            aria-labelledby={notesHeadingId}
            className="border-line bg-surface-raised rounded-lg border p-4 min-[900px]:col-span-2 min-[900px]:p-5"
          >
            <h3 id={notesHeadingId} className={CLIENT_SECTION_HEADING_CLASS}>
              Notas internas
            </h3>
            <p className="text-ink text-sm break-words whitespace-pre-line">
              {client.notas}
            </p>
          </section>
        )}
      </div>

      <ClientFormModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        empresaId={empresaId}
        config={config}
        client={client}
      />
    </div>
  );
}
