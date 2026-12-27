import React from "react";

interface ClientAuditLineProps {
  creadoPorNombre: string | null;
  creadoEnFormatted: string;
  actualizadoPorNombre: string | null;
  actualizadoEnFormatted: string;
  fueEditado: boolean;
}

export function ClientAuditLine({
  creadoPorNombre,
  creadoEnFormatted,
  actualizadoPorNombre,
  actualizadoEnFormatted,
  fueEditado,
}: ClientAuditLineProps) {
  if (!creadoPorNombre) {
    return (
      <p className="text-ink-muted text-xs">
        Sin registro de quién lo creó (es anterior a esta función).
      </p>
    );
  }

  return (
    <div className="text-ink-muted flex flex-col gap-0.5 text-xs min-[900px]:flex-row min-[900px]:flex-wrap min-[900px]:items-center min-[900px]:gap-2">
      <span>
        Creado por{" "}
        <strong className="text-ink font-semibold">{creadoPorNombre}</strong> ·{" "}
        {creadoEnFormatted}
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
            · {actualizadoEnFormatted}
          </span>
        </>
      )}
    </div>
  );
}
