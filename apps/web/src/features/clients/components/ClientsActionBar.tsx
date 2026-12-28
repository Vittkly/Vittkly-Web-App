"use client";

import React from "react";
import Link from "next/link";
import {
  GitCompareArrows,
  Plus,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

export interface ClientsActionBarProps {
  canEdit: boolean;
  canAccessConfig: boolean;
  duplicatesCount: number;
  onlyDuplicates: boolean;
  onCreateClient: () => void;
  onOpenImport?: () => void;
  onToggleDuplicates: () => void;
}

export function ClientsActionBar({
  canEdit,
  canAccessConfig,
  duplicatesCount,
  onlyDuplicates,
  onCreateClient,
  onOpenImport,
  onToggleDuplicates,
}: ClientsActionBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        {canEdit && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="min-h-11 rounded-xl px-4 sm:min-h-10"
            onClick={onCreateClient}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Nuevo cliente</span>
          </Button>
        )}

        {canEdit && onOpenImport && (
          <button
            type="button"
            onClick={onOpenImport}
            className="border-line bg-surface-sunken text-ink hover:bg-surface-raised hover:border-line-strong focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:min-h-10"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Importar Excel</span>
          </button>
        )}

        <button
          type="button"
          aria-pressed={onlyDuplicates}
          onClick={onToggleDuplicates}
          title={
            duplicatesCount > 0
              ? `Mostrar los ${duplicatesCount} clientes con posible documento o teléfono repetido`
              : "No se encontraron clientes duplicados"
          }
          className={`focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:min-h-10 ${
            onlyDuplicates
              ? "border-primary bg-primary-soft text-primary-ink"
              : "border-line bg-surface-sunken text-ink hover:bg-surface-raised hover:border-line-strong"
          }`}
        >
          <GitCompareArrows
            className="h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>
            Duplicados
            {duplicatesCount > 0 && (
              <span className="ml-1 tabular-nums">({duplicatesCount})</span>
            )}
          </span>
        </button>
      </div>

      {canAccessConfig && (
        <Link
          href="/dashboard/configuraciones/crm-clientes"
          className="border-line bg-surface-sunken text-ink hover:border-line-strong hover:bg-surface-raised focus-visible:outline-focus inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:min-h-10"
        >
          <SlidersHorizontal
            className="h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>Configurar segmentos</span>
        </Link>
      )}
    </div>
  );
}
