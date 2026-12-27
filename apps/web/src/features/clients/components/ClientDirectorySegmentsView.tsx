"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus, SlidersHorizontal, Users } from "lucide-react";
import type { ClientConfigCatalog } from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import type { ClientDirectorySegmentsBundle } from "../services/clients.repository";
import { ClientFormModal } from "./ClientFormModal";
import { ClientSegmentBadge } from "./ClientSegmentBadge";
import {
  ClientSegmentChips,
  type ClientSegmentFilter,
} from "./ClientSegmentChips";

export interface ClientDirectorySegmentsViewProps {
  bundle: ClientDirectorySegmentsBundle;
  canAccessConfig?: boolean;
  empresaId?: string;
  config?: ClientConfigCatalog;
  canEdit?: boolean;
  openNewOnMount?: boolean;
}

export function ClientDirectorySegmentsView({
  bundle,
  canAccessConfig = false,
  empresaId,
  config,
  canEdit = false,
  openNewOnMount = false,
}: ClientDirectorySegmentsViewProps) {
  const router = useRouter();
  const [selectedSegment, setSelectedSegment] =
    useState<ClientSegmentFilter>("all");
  const canCreate = Boolean(canEdit && empresaId && config);
  const [isFormOpen, setIsFormOpen] = useState(
    () => openNewOnMount && canCreate,
  );
  const [prevOpenNewOnMount, setPrevOpenNewOnMount] = useState(openNewOnMount);
  const handledNewParamRef = useRef(false);

  if (openNewOnMount !== prevOpenNewOnMount) {
    setPrevOpenNewOnMount(openNewOnMount);
    if (openNewOnMount && canCreate) {
      setIsFormOpen(true);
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

  const visibleClients = useMemo(() => {
    if (selectedSegment === "all") return bundle.clients;
    return bundle.clients.filter((c) => c.segment.key === selectedSegment);
  }, [bundle.clients, selectedSegment]);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 pb-12 sm:p-6">
      {/* Barra de chips por segmento con su cantidad (VIT-108 / E1-04) */}
      <section className="border-line bg-surface-raised flex flex-col gap-4 rounded-lg border p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-ink text-sm font-bold">
              Directorio de clientes
            </h2>
            <p className="text-ink-muted text-xs">
              Filtra por segmento y abre la ficha para ver datos, contactos,
              historial y clasificación.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canAccessConfig && (
              <Link
                href="/dashboard/configuraciones/crm-clientes"
                className="border-line bg-surface hover:bg-surface-sunken text-ink inline-flex min-h-11 items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Configurar segmentos</span>
              </Link>
            )}
            {canCreate && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="min-h-11"
                onClick={() => setIsFormOpen(true)}
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Nuevo cliente</span>
              </Button>
            )}
          </div>
        </div>

        <ClientSegmentChips
          counts={bundle.segmentCounts}
          thresholds={bundle.thresholds}
          selected={selectedSegment}
          onSelect={setSelectedSegment}
        />

        {visibleClients.length === 0 ? (
          <div className="border-line bg-surface flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center">
            <Users className="text-ink-muted h-7 w-7" aria-hidden="true" />
            <p className="text-ink text-sm font-bold">
              {bundle.clients.length === 0
                ? "Todavía no hay clientes registrados"
                : "No hay clientes en este segmento"}
            </p>
            <p className="text-ink-muted max-w-sm text-xs leading-relaxed">
              {bundle.clients.length === 0
                ? "Cuando registres tu primer cliente, aparecerá aquí con su segmento automático y acceso directo a su ficha."
                : "Prueba seleccionando otro chip de segmento para ver los demás clientes."}
            </p>
          </div>
        ) : (
          <div className="divide-line divide-y">
            {visibleClients.map((client) => (
              <div
                key={client.id}
                className="hover:bg-surface/40 flex flex-col gap-2.5 py-3.5 transition-colors md:grid md:grid-cols-12 md:items-center md:gap-4"
              >
                <div className="min-w-0 md:col-span-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/dashboard/clientes/${client.id}`}
                      className="text-ink hover:text-primary-ink text-sm font-bold break-words hover:underline"
                    >
                      {client.displayName}
                    </Link>
                    <ClientSegmentBadge segment={client.segment} />
                  </div>
                  <p className="text-ink-muted mt-0.5 text-xs">
                    {client.documentoNumero
                      ? `${client.documentoTipo || "Documento"}: ${client.documentoNumero}`
                      : "Sin número de documento"}
                    {client.origenLabel ? ` · ${client.origenLabel}` : ""}
                  </p>
                </div>

                <div className="text-ink-muted min-w-0 text-xs md:col-span-4">
                  <p className="text-ink font-medium break-all">
                    {client.telefonoPrincipal ||
                      client.correoPrincipal ||
                      "Sin contacto"}
                  </p>
                  {client.distritoPrincipal && (
                    <p>{client.distritoPrincipal}</p>
                  )}
                </div>

                <div className="flex md:col-span-3 md:justify-end">
                  <Link
                    href={`/dashboard/clientes/${client.id}`}
                    className="border-line bg-surface hover:bg-primary-soft hover:text-primary-ink text-primary-ink inline-flex min-h-10 w-full items-center justify-center gap-1 rounded-md border px-3 text-xs font-semibold transition-colors md:w-auto"
                  >
                    <span>Ver ficha</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {canCreate && empresaId && config && (
        <ClientFormModal
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          empresaId={empresaId}
          config={config}
          onSaved={() => {
            setIsFormOpen(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
