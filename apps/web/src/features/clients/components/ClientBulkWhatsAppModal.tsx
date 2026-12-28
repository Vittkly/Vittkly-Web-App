"use client";

import React, { useId } from "react";
import { ExternalLink, MessageCircle } from "lucide-react";
import { buildWhatsAppHref } from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import type { ClientDirectoryRow } from "../types/client-directory.types";

export interface ClientBulkWhatsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedClients: ReadonlyArray<ClientDirectoryRow>;
}

export function ClientBulkWhatsAppModal({
  isOpen,
  onClose,
  selectedClients,
}: ClientBulkWhatsAppModalProps) {
  const titleId = useId();
  const withPhone = selectedClients.filter((c) =>
    Boolean(c.phone && buildWhatsAppHref(c.phone)),
  );
  const withoutPhoneCount = selectedClients.length - withPhone.length;

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onClose}
      titleId={titleId}
      title="Escribir por WhatsApp"
      subtitle={`${withPhone.length} de ${selectedClients.length} seleccionado(s) tienen teléfono válido.`}
      maxWidthClassName="min-[900px]:max-w-lg"
      footer={
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            onClick={onClose}
          >
            Cerrar
          </Button>
        </div>
      }
    >
      {withPhone.length === 0 ? (
        <p className="text-ink-muted text-sm">
          Ninguno de los clientes seleccionados tiene un número telefónico
          válido para WhatsApp.
        </p>
      ) : (
        <ul className="divide-line divide-y">
          {withPhone.map((client) => {
            const href = buildWhatsAppHref(client.phone ?? "");
            return (
              <li
                key={client.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-ink truncate text-sm font-semibold">
                    {client.fullName}
                  </p>
                  <p className="text-ink-muted font-mono text-xs tabular-nums">
                    {client.phone}
                  </p>
                </div>
                <a
                  href={href ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Abrir WhatsApp de ${client.fullName} (se abre en una pestaña nueva)`}
                  className="bg-primary text-on-primary hover:bg-primary-hover inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Abrir</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
      )}

      {withoutPhoneCount > 0 && (
        <p className="text-ink-muted border-line mt-3 border-t pt-3 text-xs">
          {withoutPhoneCount} cliente(s) seleccionado(s) no tienen teléfono
          registrado.
        </p>
      )}
    </ResponsiveModal>
  );
}
