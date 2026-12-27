"use client";

import React, { useRef, useState } from "react";
import {
  Archive,
  Calendar,
  ChevronDown,
  ChevronRight,
  Eye,
  Hash,
  List,
  Plus,
  RotateCcw,
  Ruler,
  ToggleLeft,
  Trash2,
  Type,
  X,
} from "lucide-react";
import {
  CLIENT_CUSTOM_FIELD_TYPE_OPTIONS,
  CUSTOM_FIELD_UNIT_PRESETS,
  ClientCustomFieldListSchema,
  slugifyOptionCode,
  type ClientCustomField,
  type ClientCustomFieldType,
} from "@vittkly/shared";
import { ClientSettingsModalShell } from "./ClientSettingsModalShell";

export interface CustomFieldsModalProps {
  isOpen: boolean;
  items: ClientCustomField[];
  usageCounts: Record<string, number>;
  isSaving: boolean;
  serverError: string | null;
  onClose: () => void;
  onSave: (nextItems: ClientCustomField[]) => Promise<void>;
}

interface DraftCustomField extends ClientCustomField {
  _draftKey: string;
  _isNew?: boolean;
  _optionInput: string;
}

const FIELD_TYPE_ICONS: Record<
  ClientCustomFieldType,
  React.ComponentType<{ className?: string }>
> = {
  texto: Type,
  lista: List,
  fecha: Calendar,
  numero: Hash,
  booleano: ToggleLeft,
  medida: Ruler,
};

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

function buildInitialCustomFieldsDraft(
  items: ClientCustomField[],
): DraftCustomField[] {
  return items
    .slice()
    .sort((a, b) => a.orden - b.orden)
    .map((item, idx) => ({
      ...item,
      opciones: item.opciones ? [...item.opciones] : [],
      unidad: item.unidad ?? "",
      _draftKey: `cf-${item.codigo}-${idx}`,
      _isNew: false,
      _optionInput: "",
    }));
}

export function CustomFieldsModal({
  isOpen,
  items,
  usageCounts,
  isSaving,
  serverError,
  onClose,
  onSave,
}: CustomFieldsModalProps) {
  const [draft, setDraft] = useState<DraftCustomField[]>(() =>
    buildInitialCustomFieldsDraft(items),
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(() =>
    items.some((item) => !item.activo),
  );
  const counterRef = useRef(0);

  const activeItems = draft.filter((item) => item.activo);
  const archivedItems = draft.filter((item) => !item.activo);

  const updateField = (draftKey: string, patch: Partial<DraftCustomField>) => {
    setLocalError(null);
    setDraft((prev) =>
      prev.map((item) =>
        item._draftKey === draftKey ? { ...item, ...patch } : item,
      ),
    );
  };

  const handleAddField = () => {
    setLocalError(null);
    counterRef.current += 1;
    const nextCode = slugifyOptionCode(
      `campo_${counterRef.current}`,
      draft.map((d) => d.codigo),
    );
    const nextItem: DraftCustomField = {
      _draftKey: `new-cf-${Date.now()}-${counterRef.current}`,
      _isNew: true,
      _optionInput: "",
      codigo: nextCode,
      nombre: "",
      tipo: "texto",
      opciones: [],
      unidad: "m²",
      obligatorio: false,
      orden: draft.length + 1,
      activo: true,
    };
    setDraft((prev) => [...prev, nextItem]);
  };

  const handleRemoveOrArchive = (field: DraftCustomField) => {
    setLocalError(null);
    const inUseCount = getUsageCount(usageCounts, field.codigo);
    if (inUseCount > 0) {
      setDraft((prev) =>
        prev.map((entry) =>
          entry._draftKey === field._draftKey
            ? { ...entry, activo: false }
            : entry,
        ),
      );
      setShowArchived(true);
      return;
    }
    setDraft((prev) =>
      prev.filter((entry) => entry._draftKey !== field._draftKey),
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

  const handleAddListOption = (field: DraftCustomField) => {
    const candidate = field._optionInput.trim();
    if (!candidate) return;
    const existing = field.opciones ?? [];
    if (existing.some((opt) => opt.toLowerCase() === candidate.toLowerCase())) {
      setLocalError(`La opción «${candidate}» ya existe en esta lista.`);
      return;
    }
    updateField(field._draftKey, {
      opciones: [...existing, candidate],
      _optionInput: "",
    });
  };

  const handleRemoveListOption = (
    field: DraftCustomField,
    optionIdx: number,
  ) => {
    const next = (field.opciones ?? []).filter((_, idx) => idx !== optionIdx);
    updateField(field._draftKey, { opciones: next });
  };

  const handleConfirmSave = async () => {
    setLocalError(null);

    const takenCodes = new Set<string>();
    for (const item of draft) {
      if (!item._isNew) takenCodes.add(item.codigo.trim().toLowerCase());
    }

    const ordered = [...activeItems, ...archivedItems];
    const prepared: ClientCustomField[] = ordered.map((item, idx) => {
      const trimmedName = item.nombre.trim();
      const codigo = item._isNew
        ? slugifyOptionCode(trimmedName || `campo_${idx + 1}`, takenCodes)
        : item.codigo;
      takenCodes.add(codigo.toLowerCase());

      const cleanedOptions =
        item.tipo === "lista"
          ? [
              ...(item.opciones ?? []),
              ...(item._optionInput.trim() ? [item._optionInput.trim()] : []),
            ]
              .map((o) => o.trim())
              .filter(Boolean)
          : undefined;

      return {
        codigo,
        nombre: trimmedName,
        tipo: item.tipo,
        opciones: cleanedOptions,
        unidad: item.tipo === "medida" ? (item.unidad ?? "").trim() : undefined,
        obligatorio: item.obligatorio,
        orden: idx + 1,
        activo: item.activo,
      };
    });

    const parsed = ClientCustomFieldListSchema.safeParse(prepared);
    if (!parsed.success) {
      setLocalError(
        parsed.error.issues[0]?.message ||
          "Revisa los campos personalizados antes de guardar.",
      );
      return;
    }

    await onSave(parsed.data);
  };

  return (
    <ClientSettingsModalShell
      isOpen={isOpen}
      title="Campos personalizados del cliente"
      subtitle="Define datos adicionales propios de tu negocio. Aparecerán al crear y editar clientes."
      maxWidthClass="sm:max-w-3xl"
      onClose={onClose}
      onSave={handleConfirmSave}
      isSaving={isSaving}
      errorMessage={localError || serverError}
      footerExtra={
        <span className="text-ink-muted text-xs">
          {activeItems.length} activo(s)
          {archivedItems.length > 0
            ? ` · ${archivedItems.length} archivado(s)`
            : ""}
        </span>
      }
    >
      <div className="flex flex-col gap-4">
        {activeItems.length === 0 ? (
          <div className="border-line bg-surface flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-4 py-8 text-center">
            <p className="text-ink text-sm font-bold">
              Todavía no creaste ningún campo personalizado
            </p>
            <p className="text-ink-muted max-w-md text-xs leading-relaxed">
              Crea campos como «Metraje del local (m²)», «Tipo de inmueble»,
              «Fecha de aniversario» o «Requiere factura» según lo que necesite
              tu operación.
            </p>
            <button
              type="button"
              onClick={handleAddField}
              disabled={isSaving}
              className="bg-primary hover:bg-primary-hover text-on-primary inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-4 text-xs font-extrabold shadow-xs transition-colors"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Crear primer campo</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3.5">
            {activeItems.map((field, idx) => {
              const inUseCount = getUsageCount(usageCounts, field.codigo);
              return (
                <div
                  key={field._draftKey}
                  className="border-line bg-surface flex flex-col gap-3.5 rounded-lg border p-4"
                >
                  {/* Barra superior */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-ink-muted text-xs font-bold">
                        Campo #{idx + 1}
                      </span>
                      {inUseCount > 0 && (
                        <span className="bg-primary-soft text-primary-ink rounded-md px-2.5 py-0.5 text-[11px] font-bold tabular-nums">
                          En uso ({inUseCount})
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveOrArchive(field)}
                      disabled={isSaving}
                      aria-label={
                        inUseCount > 0
                          ? `Archivar campo ${field.nombre || idx + 1}`
                          : `Quitar campo ${field.nombre || idx + 1}`
                      }
                      className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors ${
                        inUseCount > 0
                          ? "border-warning/40 bg-warning-soft text-warning-ink"
                          : "border-danger/35 bg-danger-soft text-danger-ink"
                      }`}
                    >
                      {inUseCount > 0 ? (
                        <>
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Archivar</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Quitar</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Nombre + Obligatorio */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-8">
                      <label className="text-ink-muted mb-1 block text-[11px] font-bold">
                        Nombre del campo
                      </label>
                      <input
                        type="text"
                        value={field.nombre}
                        disabled={isSaving}
                        maxLength={80}
                        placeholder="Ej. Área aproximada, Tipo de propiedad..."
                        onChange={(e) =>
                          updateField(field._draftKey, {
                            nombre: e.target.value,
                          })
                        }
                        className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-medium outline-none sm:text-sm"
                      />
                    </div>

                    <div className="flex items-end sm:col-span-4">
                      <label className="border-line bg-surface-raised flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3">
                        <span className="text-ink text-xs font-bold">
                          Obligatorio
                        </span>
                        <input
                          type="checkbox"
                          checked={field.obligatorio}
                          disabled={isSaving}
                          onChange={(e) =>
                            updateField(field._draftKey, {
                              obligatorio: e.target.checked,
                            })
                          }
                          className="accent-primary h-4 w-4 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Selector visual de tipo de campo */}
                  <div>
                    <span className="text-ink-muted mb-1.5 block text-[11px] font-bold">
                      Tipo de campo
                    </span>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {CLIENT_CUSTOM_FIELD_TYPE_OPTIONS.map((opt) => {
                        const Icon = FIELD_TYPE_ICONS[opt.value];
                        const selected = field.tipo === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={isSaving}
                            onClick={() =>
                              updateField(field._draftKey, {
                                tipo: opt.value,
                              })
                            }
                            aria-pressed={selected}
                            className={`focus-visible:outline-focus flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs font-bold transition-all focus-visible:outline-2 ${
                              selected
                                ? "border-primary bg-primary-soft text-primary-ink shadow-2xs"
                                : "border-line bg-surface-raised text-ink hover:border-primary/40"
                            }`}
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Controles condicionales: Lista desplegable */}
                  {field.tipo === "lista" && (
                    <div className="border-line bg-surface-raised flex flex-col gap-2.5 rounded-lg border p-3">
                      <label className="text-ink-muted text-[11px] font-bold">
                        Opciones de la lista desplegable
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          type="text"
                          value={field._optionInput}
                          disabled={isSaving}
                          placeholder="Escribe una opción y pulsa Agregar..."
                          onChange={(e) =>
                            updateField(field._draftKey, {
                              _optionInput: e.target.value,
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleAddListOption(field);
                            }
                          }}
                          className="border-line bg-surface text-ink focus:border-primary min-h-11 min-w-0 flex-1 rounded-lg border px-3 text-base outline-none sm:text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddListOption(field)}
                          disabled={isSaving || !field._optionInput.trim()}
                          className="bg-primary-soft text-primary-ink hover:bg-primary hover:text-on-primary inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-bold transition-colors disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Agregar</span>
                        </button>
                      </div>

                      {(field.opciones ?? []).length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {(field.opciones ?? []).map((opt, optIdx) => (
                            <span
                              key={`${opt}-${optIdx}`}
                              className="border-line bg-surface text-ink inline-flex items-center gap-1.5 rounded-md border py-1 pr-1.5 pl-3 text-xs font-semibold"
                            >
                              <span>{opt}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveListOption(field, optIdx)
                                }
                                aria-label={`Quitar opción ${opt}`}
                                className="hover:bg-danger-soft hover:text-danger-ink inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-md transition-colors"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-ink-muted text-[11px]">
                          Agrega al menos una opción para esta lista.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Controles condicionales: Medida */}
                  {field.tipo === "medida" && (
                    <div className="border-line bg-surface-raised flex flex-col gap-2.5 rounded-lg border p-3">
                      <label className="text-ink-muted text-[11px] font-bold">
                        Unidad de medida
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={field.unidad ?? ""}
                          disabled={isSaving}
                          maxLength={24}
                          placeholder="Ej. m², kg, cm, L"
                          onChange={(e) =>
                            updateField(field._draftKey, {
                              unidad: e.target.value,
                            })
                          }
                          className="border-line bg-surface text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-semibold outline-none sm:w-36 sm:text-sm"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          {CUSTOM_FIELD_UNIT_PRESETS.map((unit) => {
                            const activeUnit =
                              (field.unidad ?? "").trim() === unit;
                            return (
                              <button
                                key={unit}
                                type="button"
                                onClick={() =>
                                  updateField(field._draftKey, { unidad: unit })
                                }
                                className={`min-h-9 cursor-pointer rounded-lg border px-2.5 text-xs font-bold transition-colors ${
                                  activeUnit
                                    ? "border-primary bg-primary-soft text-primary-ink"
                                    : "border-line bg-surface text-ink-muted hover:text-ink"
                                }`}
                              >
                                {unit}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Mini vista previa en vivo */}
                  <div className="border-line bg-surface-sunken/70 flex flex-col gap-1.5 rounded-lg border px-3 py-2.5">
                    <div className="text-ink-muted flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider uppercase">
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      <span>Vista previa en ficha de cliente</span>
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="text-ink text-xs font-bold">
                        {field.nombre.trim() || "Nombre del campo"}
                        {field.obligatorio && (
                          <span className="text-danger-ink ml-1">*</span>
                        )}
                      </span>
                      {field.tipo === "texto" && (
                        <div className="border-line bg-surface-raised text-ink-muted rounded-lg border px-2.5 py-1.5 text-xs">
                          Escribir texto...
                        </div>
                      )}
                      {field.tipo === "lista" && (
                        <div className="border-line bg-surface-raised text-ink-muted flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs">
                          <span>
                            {(field.opciones ?? [])[0] ||
                              "Seleccionar opción..."}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5" />
                        </div>
                      )}
                      {field.tipo === "fecha" && (
                        <div className="border-line bg-surface-raised text-ink-muted flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs">
                          <span>dd / mm / aaaa</span>
                          <Calendar className="h-3.5 w-3.5" />
                        </div>
                      )}
                      {field.tipo === "numero" && (
                        <div className="border-line bg-surface-raised text-ink-muted rounded-lg border px-2.5 py-1.5 font-mono text-xs tabular-nums">
                          0
                        </div>
                      )}
                      {field.tipo === "booleano" && (
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <span className="bg-primary-soft text-primary-ink rounded-md px-2.5 py-0.5">
                            Sí
                          </span>
                          <span className="bg-surface-raised border-line text-ink-muted rounded-md border px-2.5 py-0.5">
                            No
                          </span>
                        </div>
                      )}
                      {field.tipo === "medida" && (
                        <div className="border-line bg-surface-raised flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs">
                          <span className="text-ink-muted font-mono tabular-nums">
                            0.00
                          </span>
                          <span className="bg-primary-soft text-primary-ink rounded-lg px-1.5 py-0.5 text-[11px] font-bold">
                            {field.unidad?.trim() || "unidad"}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            <div>
              <button
                type="button"
                onClick={handleAddField}
                disabled={isSaving}
                className="border-line bg-surface hover:bg-surface-sunken hover:border-primary/50 text-ink inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-4 text-xs font-bold transition-colors sm:w-auto"
              >
                <Plus className="text-primary-ink h-4 w-4" aria-hidden="true" />
                <span>Agregar otro campo</span>
              </button>
            </div>
          </div>
        )}

        {/* Archivados */}
        {archivedItems.length > 0 && (
          <div className="border-line bg-surface-sunken/70 rounded-lg border">
            <button
              type="button"
              onClick={() => setShowArchived((prev) => !prev)}
              aria-expanded={showArchived}
              className="text-ink hover:text-primary-ink flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-bold"
            >
              <span className="flex items-center gap-2">
                {showArchived ? (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Archivados (conservados en historial)</span>
              </span>
              <span className="bg-surface-raised border-line text-ink-muted rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums">
                {archivedItems.length}
              </span>
            </button>

            {showArchived && (
              <div className="border-line flex flex-col gap-2 border-t p-3">
                {archivedItems.map((field) => (
                  <div
                    key={field._draftKey}
                    className="border-line bg-surface-raised flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                  >
                    <span className="text-ink-muted text-xs font-semibold line-through">
                      {field.nombre} ({field.tipo})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleReactivate(field._draftKey)}
                      disabled={isSaving}
                      className="border-line bg-surface hover:bg-primary-soft hover:text-primary-ink text-ink inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-bold"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reactivar</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ClientSettingsModalShell>
  );
}
