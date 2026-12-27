"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin, Phone, Plus } from "lucide-react";
import {
  buildGoogleMapsUrl,
  buildTelHref,
  type ClientConfigCatalog,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import type { ClientListItem } from "../types/client.types";
import { resolveCatalogLabel } from "../utils/client-format";
import { ClientFormModal } from "./ClientFormModal";
import { CLIENT_LINK_CLASS } from "./client-ui-classes";

export interface ClientsDirectoryViewProps {
  empresaId: string;
  clients: ClientListItem[];
  config: ClientConfigCatalog;
  canEdit: boolean;
  openNewOnMount?: boolean;
}

export function ClientsDirectoryView({
  empresaId,
  clients,
  config,
  canEdit,
  openNewOnMount = false,
}: ClientsDirectoryViewProps) {
  const router = useRouter();
  const headingId = useId();
  const handledNewParamRef = useRef(false);

  const [prevOpenNew, setPrevOpenNew] = useState<boolean>(openNewOnMount);
  const [isModalOpen, setIsModalOpen] = useState<boolean>(
    Boolean(openNewOnMount && canEdit),
  );
  const [editingClient, setEditingClient] = useState<ClientListItem | null>(
    null,
  );

  if (openNewOnMount !== prevOpenNew) {
    setPrevOpenNew(openNewOnMount);
    if (openNewOnMount && canEdit) {
      setEditingClient(null);
      setIsModalOpen(true);
    }
  }

  useEffect(() => {
    if (!openNewOnMount) {
      handledNewParamRef.current = false;
      return;
    }
    if (handledNewParamRef.current) return;
    handledNewParamRef.current = true;
    router.replace("/dashboard/clientes", { scroll: false });
  }, [openNewOnMount, router]);

  const handleOpenCreate = () => {
    setEditingClient(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (client: ClientListItem) => {
    setEditingClient(client);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingClient(null);
  };

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 min-[900px]:p-6">
      <section className="border-line bg-surface-raised rounded-lg border p-4 min-[900px]:p-5">
        <div className="mb-4 flex flex-col gap-3 min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between">
          <div className="min-w-0 flex-1">
            <h2
              id={headingId}
              className="text-ink text-lg font-extrabold tracking-tight"
            >
              Directorio de clientes
            </h2>
            <p className="text-ink-muted mt-1 text-sm">
              Registra a tus clientes una vez y úsalos al armar cada cotización.
              Se agregan solos al guardar una cotización o importar una
              activación. Cada cliente se clasifica en un segmento según sus
              compras.
            </p>
          </div>

          {canEdit && (
            <Button
              type="button"
              variant="primary"
              onClick={handleOpenCreate}
              className="min-h-11 w-full shrink-0 min-[480px]:w-auto"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nuevo cliente</span>
            </Button>
          )}
        </div>

        {clients.length === 0 ? (
          <p className="text-ink-muted py-7 text-center text-sm">
            Aún no hay clientes registrados.
            <br />
            Agrega el primero con{" "}
            <strong className="text-ink font-bold">Nuevo cliente</strong> o
            guarda una cotización: el cliente se registra solo.
          </p>
        ) : (
          <>
            {/* Desktop >= 900px: semantic table */}
            <div className="border-line hidden overflow-hidden rounded-lg border min-[900px]:block">
              <table
                aria-labelledby={headingId}
                className="w-full border-collapse text-left text-sm"
              >
                <thead>
                  <tr className="bg-surface-sunken text-ink-muted text-xs font-bold tracking-wider uppercase">
                    <th scope="col" className="px-4 py-3">
                      Cliente
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Contacto
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Ubicación
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {clients.map((client) => {
                    const origenLabel = resolveCatalogLabel(
                      config.origenes_cliente,
                      client.origen,
                    );
                    const telHref = buildTelHref(
                      client.telefono_principal?.numero,
                    );
                    const mapsUrl = client.direccion_principal
                      ? buildGoogleMapsUrl(client.direccion_principal)
                      : null;

                    return (
                      <tr
                        key={client.id}
                        className="hover:bg-surface-sunken transition-colors"
                      >
                        <td className="px-4 py-3 align-top">
                          <p className="text-ink font-bold break-words">
                            {client.nombre_completo}
                          </p>
                          <p className="text-ink-muted mt-0.5 text-xs">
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
                            {origenLabel && (
                              <span> · Origen: {origenLabel}</span>
                            )}
                          </p>
                        </td>

                        <td className="px-4 py-3 align-top">
                          {client.telefono_principal ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {telHref ? (
                                <a
                                  href={telHref}
                                  className={`${CLIENT_LINK_CLASS} font-mono tabular-nums`}
                                >
                                  {client.telefono_principal.numero}
                                </a>
                              ) : (
                                <span className="text-ink font-mono tabular-nums">
                                  {client.telefono_principal.numero}
                                </span>
                              )}
                              <span className="text-ink-muted text-xs">
                                {client.telefono_principal.tipo}
                              </span>
                              {client.telefonos_extra_count > 0 && (
                                <span className="bg-surface-sunken text-ink-muted rounded-pill px-2 text-xs font-semibold tabular-nums">
                                  +{client.telefonos_extra_count}
                                </span>
                              )}
                            </div>
                          ) : (
                            <p className="text-ink-muted text-xs">
                              Sin teléfono
                            </p>
                          )}
                          {client.correo_principal && (
                            <a
                              href={`mailto:${client.correo_principal}`}
                              className={`${CLIENT_LINK_CLASS} mt-0.5 block text-xs break-all`}
                            >
                              {client.correo_principal}
                            </a>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          {client.direccion_principal ? (
                            <div className="min-w-0">
                              <p className="text-ink">
                                {client.direccion_principal.distrito || "—"}
                              </p>
                              {client.direccion_principal.direccion && (
                                <p className="text-ink-muted mt-0.5 line-clamp-2 text-xs">
                                  {client.direccion_principal.direccion}
                                </p>
                              )}
                              {client.direcciones_extra_count > 0 && (
                                <p className="text-ink-muted mt-0.5 text-xs">
                                  +{client.direcciones_extra_count}{" "}
                                  {client.direcciones_extra_count === 1
                                    ? "dirección"
                                    : "direcciones"}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="flex items-center justify-end gap-2">
                            <Link
                              href={`/dashboard/clientes/${client.id}`}
                              className="border-line bg-surface-raised text-ink hover:border-vitta hover:text-primary-ink rounded-pill focus-visible:outline-focus inline-flex min-h-11 items-center justify-center border px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                            >
                              Ficha
                            </Link>
                            {canEdit && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-11"
                                onClick={() => handleOpenEdit(client)}
                              >
                                Editar
                              </Button>
                            )}
                            {mapsUrl && (
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Abrir en Google Maps: ${client.direccion_principal?.direccion || client.direccion_principal?.distrito || client.nombre_completo} (se abre en una pestaña nueva)`}
                                className="border-line bg-surface-raised text-primary-ink hover:border-vitta rounded-pill focus-visible:outline-focus inline-flex size-11 shrink-0 items-center justify-center border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                              >
                                <MapPin
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile < 900px: stacked cards list without horizontal scroll */}
            <ul className="flex flex-col gap-3 min-[900px]:hidden">
              {clients.map((client) => {
                const origenLabel = resolveCatalogLabel(
                  config.origenes_cliente,
                  client.origen,
                );
                const telHref = buildTelHref(client.telefono_principal?.numero);
                const mapsUrl = client.direccion_principal
                  ? buildGoogleMapsUrl(client.direccion_principal)
                  : null;

                return (
                  <li
                    key={client.id}
                    className="border-line bg-surface-raised flex flex-col gap-2 rounded-lg border p-4"
                  >
                    <div className="min-w-0">
                      <p className="text-ink text-base font-bold break-words">
                        {client.nombre_completo}
                      </p>
                      <p className="text-ink-muted mt-0.5 text-xs">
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
                        {origenLabel && <span> · Origen: {origenLabel}</span>}
                      </p>
                    </div>

                    {client.telefono_principal ? (
                      telHref ? (
                        <a
                          href={telHref}
                          className={`${CLIENT_LINK_CLASS} inline-flex min-h-11 items-center gap-2 font-mono text-sm tabular-nums`}
                        >
                          <Phone
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{client.telefono_principal.numero}</span>
                          {client.telefonos_extra_count > 0 && (
                            <span className="bg-surface-sunken text-ink-muted rounded-pill px-2 font-sans text-xs font-semibold tabular-nums">
                              +{client.telefonos_extra_count}
                            </span>
                          )}
                        </a>
                      ) : (
                        <p className="text-ink font-mono text-sm tabular-nums">
                          {client.telefono_principal.numero}
                        </p>
                      )
                    ) : (
                      <p className="text-ink-muted text-xs">Sin teléfono</p>
                    )}

                    {client.correo_principal && (
                      <a
                        href={`mailto:${client.correo_principal}`}
                        className={`${CLIENT_LINK_CLASS} inline-flex min-h-11 items-center text-xs break-all`}
                      >
                        {client.correo_principal}
                      </a>
                    )}

                    {client.direccion_principal && (
                      <p className="text-ink-muted line-clamp-2 text-xs">
                        {[
                          client.direccion_principal.direccion,
                          client.direccion_principal.distrito,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}

                    <div className="mt-1 flex items-center gap-2">
                      <Link
                        href={`/dashboard/clientes/${client.id}`}
                        className="border-line bg-surface-raised text-ink hover:border-vitta hover:text-primary-ink rounded-pill focus-visible:outline-focus inline-flex min-h-11 flex-1 items-center justify-center border px-3 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        Ficha
                      </Link>
                      {canEdit && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11 flex-1"
                          onClick={() => handleOpenEdit(client)}
                        >
                          Editar
                        </Button>
                      )}
                      {mapsUrl && (
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Abrir en Google Maps: ${client.direccion_principal?.direccion || client.direccion_principal?.distrito || client.nombre_completo} (se abre en una pestaña nueva)`}
                          className="border-line bg-surface-raised text-primary-ink hover:border-vitta rounded-pill focus-visible:outline-focus inline-flex size-11 shrink-0 items-center justify-center border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          <MapPin className="h-4 w-4" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <ClientFormModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        empresaId={empresaId}
        config={config}
        client={editingClient}
      />
    </div>
  );
}
