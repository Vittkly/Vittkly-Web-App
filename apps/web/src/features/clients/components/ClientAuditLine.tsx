"use client";

import React from "react";
import { Clock } from "lucide-react";

interface ClientAuditLineProps {
  creadoPorNombre: string | null;
  creadoEnFormatted: string;
  actualizadoPorNombre: string | null;
  actualizadoEnFormatted: string;
  fueEditado: boolean;
  onOpenAuditHistory?: () => void;
}

export function ClientAuditLine({
  creadoPorNombre,
  creadoEnFormatted,
  actualizadoPorNombre,
  actualizadoEnFormatted,
  fueEditado,
  onOpenAuditHistory,
}: ClientAuditLineProps) {
  return (
    <div className="border-line bg-surface-sunken/60 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3.5 py-2.5 text-xs">
      {creadoPorNombre ? (
        <div className="text-ink-muted flex flex-col gap-0.5 min-[900px]:flex-row min-[900px]:flex-wrap min-[900px]:items-center min-[900px]:gap-2">
          <span>
            Creado por{" "}
            <strong className="text-ink font-semibold">
              {creadoPorNombre}
            </strong>{" "}
            · <span className="tabular-nums">{creadoEnFormatted}</span>
          </span>
          {fueEditado && (
            <>
              <span className="hidden min-[900px]:inline" aria-hidden="true">
                |
              </span>
              <span>
                Última edición por{" "}
                <strong className="text-ink font-semibold">
                  {actualizadoPorNombre || creadoPorNombre}
                </strong>{" "}
                · <span className="tabular-nums">{actualizadoEnFormatted}</span>
              </span>
            </>
          )}
        </div>
      ) : (
        <p className="text-ink-muted">
          Sin registro de quién lo creó (es anterior a esta función).
        </p>
      )}

      {onOpenAuditHistory && (
        <button
          type="button"
          onClick={onOpenAuditHistory}
          className="text-primary-ink hover:text-primary focus-visible:outline-focus inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md font-semibold transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Historial de cambios</span>
        </button>
      )}
    </div>
  );
}
