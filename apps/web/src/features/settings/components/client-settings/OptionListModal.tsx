"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Plus, RotateCcw, X } from "lucide-react";
import {
  ClientOptionListSchema,
  slugifyOptionCode,
  type ClientOptionItem,
} from "@vittkly/shared";
import { ClientSettingsModalShell } from "./ClientSettingsModalShell";

export interface OptionListModalProps {
  isOpen: boolean;
  title: string;
  subtitle: string;
  items: ClientOptionItem[];
  usageCounts: Record<string, number>;
  isSaving: boolean;
  serverError: string | null;
  onClose: () => void;
  onSave: (nextItems: ClientOptionItem[]) => Promise<void>;
}

interface DraftOptionItem extends ClientOptionItem {
  _draftKey: string;
  _isNew?: boolean;
}

function getUsageCount(
  usageCounts: Record<string, number>,
  codigo: string,
): number {
  const direct = usageCounts[codigo];
  if (typeof direct === "number" && direct > 0) return direct;
  const lower = codigo.trim().toLowerCase();
  for (const [key, val] of Object.entries(usageCounts)) {
    if (key.trim().toLowerCase() === lower && val > 0) {
      return val;
    }
  }
  return 0;
}

function buildInitialDraft(items: ClientOptionItem[]): DraftOptionItem[] {
  return items
    .slice()
    .sort((a, b) => a.orden - b.orden)
    .map((item, idx) => ({
      ...item,
      _draftKey: `opt-${item.codigo}-${idx}`,
      _isNew: false,
    }));
}

export function OptionListModal({
  isOpen,
  title,
  subtitle,
  items,
  usageCounts,
  isSaving,
  serverError,
  onClose,
  onSave,
}: OptionListModalProps) {
  const [draft, setDraft] = useState<DraftOptionItem[]>(() =>
    buildInitialDraft(items),
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(() =>
    items.some((item) => !item.activo),
  );
  const pendingFocusKeyRef = useRef<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const counterRef = useRef(0);

  useEffect(() => {
    const key = pendingFocusKeyRef.current;
    if (!key) return;
    const el = inputRefs.current[key];
    if (el) {
      el.focus();
      pendingFocusKeyRef.current = null;
    }
  }, [draft]);

  const activeItems = draft.filter((item) => item.activo);
  const archivedItems = draft.filter((item) => !item.activo);

  const handleNameChange = (draftKey: string, value: string) => {
    setLocalError(null);
    setDraft((prev) =>
      prev.map((item) =>
        item._draftKey === draftKey ? { ...item, nombre: value } : item,
      ),
    );
  };

  const handleAddOption = () => {
    setLocalError(null);
    counterRef.current += 1;
    const nextKey = `new-opt-${Date.now()}-${counterRef.current}`;
    const tempCode = slugifyOptionCode(
      `opcion_${counterRef.current}`,
      draft.map((d) => d.codigo),
    );
    const nextItem: DraftOptionItem = {
      _draftKey: nextKey,
      _isNew: true,
      codigo: tempCode,
      nombre: "",
      orden: draft.length + 1,
      activo: true,
    };
    setDraft((prev) => [...prev, nextItem]);
    pendingFocusKeyRef.current = nextKey;
  };

  const handleRemoveOrArchive = (item: DraftOptionItem) => {
    setLocalError(null);
    if (activeItems.length <= 1) {
      setLocalError("Debe quedar al menos una opción activa en la lista.");
      return;
    }

    const inUseCount = getUsageCount(usageCounts, item.codigo);
    if (inUseCount > 0) {
      setDraft((prev) =>
        prev.map((entry) =>
          entry._draftKey === item._draftKey
            ? { ...entry, activo: false }
            : entry,
        ),
      );
      setShowArchived(true);
      return;
    }

    setDraft((prev) =>
      prev.filter((entry) => entry._draftKey !== item._draftKey),
    );
  };

  const handleReactivate = (draftKey: string) => {
    setLocalError(null);
    setDraft((prev) =>
      prev.map((entry) =>
        entry._draftKey === draftKey ? { ...entry, activo: true } : entry,
      ),
    );
  };

  const handleConfirmSave = async () => {
    setLocalError(null);

    const takenCodes = new Set<string>();
    const prepared: ClientOptionItem[] = [];

    for (const item of draft) {
      if (!item._isNew) {
        takenCodes.add(item.codigo.trim().toLowerCase());
      }
    }

    const ordered = [...activeItems, ...archivedItems];
    ordered.forEach((item, index) => {
      const trimmedName = item.nombre.trim();
      const codigo = item._isNew
        ? slugifyOptionCode(trimmedName || `opcion_${index + 1}`, takenCodes)
        : item.codigo;
      takenCodes.add(codigo.toLowerCase());

      prepared.push({
        codigo,
        nombre: trimmedName,
        orden: index + 1,
        activo: item.activo,
      });
    });

    const parsed = ClientOptionListSchema.safeParse(prepared);
    if (!parsed.success) {
      setLocalError(
        parsed.error.issues[0]?.message ||
          "Revisa las opciones antes de guardar.",
      );
      return;
    }

    await onSave(parsed.data);
  };

  return (
    <ClientSettingsModalShell
      isOpen={isOpen}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      onSave={handleConfirmSave}
      isSaving={isSaving}
      errorMessage={localError || serverError}
    >
      <div className="flex flex-col gap-3">
        <p className="text-ink-muted text-xs leading-relaxed">
          Los registros ya guardados conservan el valor que tenían.
        </p>

        {/* Lista de opciones activas estilo Central */}
        <div className="flex flex-col gap-2">
          {activeItems.map((item, idx) => {
            const inUseCount = getUsageCount(usageCounts, item.codigo);
            return (
              <div key={item._draftKey} className="flex items-center gap-2">
                <input
                  ref={(el) => {
                    inputRefs.current[item._draftKey] = el;
                  }}
                  type="text"
                  value={item.nombre}
                  disabled={isSaving}
                  maxLength={80}
                  aria-label={`Nombre de opción ${idx + 1}`}
                  placeholder="Nombre de la opción..."
                  onChange={(e) =>
                    handleNameChange(item._draftKey, e.target.value)
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddOption();
                    }
                  }}
                  className="border-line bg-surface text-ink focus:border-primary min-h-10 min-w-0 flex-1 rounded-md border px-3 text-base font-normal transition-colors outline-none sm:text-sm"
                />

                {inUseCount > 0 && (
                  <span className="text-ink-muted shrink-0 text-[11px] font-medium tabular-nums">
                    En uso ({inUseCount})
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => handleRemoveOrArchive(item)}
                  disabled={isSaving}
                  aria-label={
                    inUseCount > 0
                      ? `Archivar opción ${item.nombre || idx + 1}`
                      : `Quitar opción ${item.nombre || idx + 1}`
                  }
                  title={
                    inUseCount > 0
                      ? "Archivar (conserva el historial)"
                      : "Quitar opción"
                  }
                  className="border-danger/45 text-danger-ink hover:bg-danger-soft focus-visible:outline-focus inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Botón + Agregar opción */}
        <div>
          <button
            type="button"
            onClick={handleAddOption}
            disabled={isSaving}
            className="border-line bg-surface hover:bg-surface-sunken text-ink focus-visible:outline-focus inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Agregar opción</span>
          </button>
        </div>

        {/* Sección colapsable de opciones archivadas */}
        {archivedItems.length > 0 && (
          <div className="border-line bg-surface-sunken/70 mt-1 rounded-md border">
            <button
              type="button"
              onClick={() => setShowArchived((prev) => !prev)}
              aria-expanded={showArchived}
              className="text-ink hover:text-primary-ink focus-visible:outline-focus flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-2"
            >
              <span className="flex items-center gap-1.5">
                {showArchived ? (
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span>Archivadas (conservadas en historial)</span>
              </span>
              <span className="text-ink-muted text-[11px] font-semibold tabular-nums">
                {archivedItems.length}
              </span>
            </button>

            {showArchived && (
              <div className="border-line flex flex-col gap-2 border-t p-2.5">
                {archivedItems.map((item) => {
                  const inUseCount = getUsageCount(usageCounts, item.codigo);
                  return (
                    <div
                      key={item._draftKey}
                      className="border-line bg-surface flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="text-ink-muted truncate text-xs font-medium line-through">
                          {item.nombre}
                        </span>
                        {inUseCount > 0 && (
                          <span className="text-ink-muted text-[11px] tabular-nums">
                            En uso ({inUseCount})
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleReactivate(item._draftKey)}
                        disabled={isSaving}
                        className="border-line bg-surface-raised hover:bg-primary-soft hover:text-primary-ink text-ink focus-visible:outline-focus inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-2"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Reactivar</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </ClientSettingsModalShell>
  );
}
