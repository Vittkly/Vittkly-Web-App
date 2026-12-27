"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  CLIENT_DOCUMENT_COUNTRIES,
  ClientDocumentTypeListSchema,
  isValidRegexPattern,
  slugifyOptionCode,
  validateClientDocumentNumber,
  type ClientDocumentCountryCode,
  type ClientDocumentType,
} from "@vittkly/shared";
import { ClientSettingsModalShell } from "./ClientSettingsModalShell";

export interface DocumentTypesModalProps {
  isOpen: boolean;
  items: ClientDocumentType[];
  usageCounts: Record<string, number>;
  isSaving: boolean;
  serverError: string | null;
  onClose: () => void;
  onSave: (nextItems: ClientDocumentType[]) => Promise<void>;
}

interface DraftDocumentType extends ClientDocumentType {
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

function buildInitialDocDraft(
  items: ClientDocumentType[],
): DraftDocumentType[] {
  return items
    .slice()
    .sort((a, b) => a.orden - b.orden)
    .map((item, idx) => ({
      ...item,
      _draftKey: `doc-${item.codigo}-${idx}`,
      _isNew: false,
    }));
}

export function DocumentTypesModal({
  isOpen,
  items,
  usageCounts,
  isSaving,
  serverError,
  onClose,
  onSave,
}: DocumentTypesModalProps) {
  const [draft, setDraft] = useState<DraftDocumentType[]>(() =>
    buildInitialDocDraft(items),
  );
  const [countryFilter, setCountryFilter] = useState<string>("ALL");
  const [localError, setLocalError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(() =>
    items.some((item) => !item.activo),
  );

  // Probador interactivo de «número de documento»
  const [testerDocKey, setTesterDocKey] = useState<string>(() => {
    const initial = buildInitialDocDraft(items);
    return initial.find((item) => item.activo)?._draftKey ?? "";
  });
  const [testerInput, setTesterInput] = useState<string>("");
  const counterRef = useRef(0);

  const activeItems = useMemo(
    () => draft.filter((item) => item.activo),
    [draft],
  );
  const archivedItems = useMemo(
    () => draft.filter((item) => !item.activo),
    [draft],
  );

  const presentCountries = useMemo(() => {
    const codes = new Set<string>();
    activeItems.forEach((item) => codes.add(item.pais));
    return Array.from(codes);
  }, [activeItems]);

  const visibleActiveItems = useMemo(() => {
    if (countryFilter === "ALL") return activeItems;
    return activeItems.filter((item) => item.pais === countryFilter);
  }, [activeItems, countryFilter]);

  const selectedTesterDoc = useMemo(() => {
    return (
      activeItems.find((item) => item._draftKey === testerDocKey) ??
      activeItems[0] ??
      null
    );
  }, [activeItems, testerDocKey]);

  const testerResult = useMemo(() => {
    if (!selectedTesterDoc || !testerInput.trim()) return null;
    return validateClientDocumentNumber(testerInput, selectedTesterDoc);
  }, [selectedTesterDoc, testerInput]);

  const updateItem = (draftKey: string, patch: Partial<DraftDocumentType>) => {
    setLocalError(null);
    setDraft((prev) =>
      prev.map((item) =>
        item._draftKey === draftKey ? { ...item, ...patch } : item,
      ),
    );
  };

  const handleAddDocument = () => {
    setLocalError(null);
    counterRef.current += 1;
    const defaultCountry: ClientDocumentCountryCode =
      countryFilter !== "ALL"
        ? (countryFilter as ClientDocumentCountryCode)
        : "PE";
    const nextCode = slugifyOptionCode(
      `doc_${counterRef.current}`,
      draft.map((d) => d.codigo),
    ).toUpperCase();
    const nextKey = `new-doc-${Date.now()}-${counterRef.current}`;

    const nextItem: DraftDocumentType = {
      _draftKey: nextKey,
      _isNew: true,
      codigo: nextCode,
      nombre: "",
      pais: defaultCountry,
      patron_regex: "",
      longitud_min: 6,
      longitud_max: 15,
      solo_digitos: false,
      orden: draft.length + 1,
      activo: true,
    };
    setDraft((prev) => [...prev, nextItem]);
    setTesterDocKey(nextKey);
  };

  const handleRemoveOrArchive = (item: DraftDocumentType) => {
    setLocalError(null);
    if (activeItems.length <= 1) {
      setLocalError("Debe quedar al menos un tipo de documento activo.");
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
    const ordered = [...activeItems, ...archivedItems];
    const prepared: ClientDocumentType[] = ordered.map((item, idx) => ({
      codigo: item.codigo.trim().toUpperCase(),
      nombre: item.nombre.trim(),
      pais: item.pais,
      patron_regex: item.patron_regex.trim(),
      longitud_min: item.longitud_min,
      longitud_max: item.longitud_max,
      solo_digitos: item.solo_digitos,
      orden: idx + 1,
      activo: item.activo,
    }));

    const parsed = ClientDocumentTypeListSchema.safeParse(prepared);
    if (!parsed.success) {
      setLocalError(
        parsed.error.issues[0]?.message ||
          "Revisa las reglas de los tipos de documento antes de guardar.",
      );
      return;
    }

    await onSave(parsed.data);
  };

  return (
    <ClientSettingsModalShell
      isOpen={isOpen}
      title="Tipos de documento por país"
      subtitle="Configura las reglas de validación para el número de documento de tus clientes."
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
      <div className="flex flex-col gap-5">
        {/* Probador interactivo en vivo de «número de documento» */}
        <section
          aria-labelledby="doc-tester-heading"
          className="border-primary/30 bg-primary-soft/40 flex flex-col gap-3 rounded-lg border p-4"
        >
          <div className="flex items-center gap-2">
            <FlaskConical
              className="text-primary-ink h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <h3
              id="doc-tester-heading"
              className="text-ink text-xs font-extrabold tracking-wide uppercase"
            >
              Probar número de documento
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label
                htmlFor="doc-tester-type"
                className="text-ink-muted mb-1 block text-[11px] font-bold"
              >
                Tipo de documento
              </label>
              <select
                id="doc-tester-type"
                value={selectedTesterDoc?._draftKey ?? ""}
                onChange={(e) => setTesterDocKey(e.target.value)}
                className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-medium outline-none sm:text-sm"
              >
                {activeItems.map((doc) => (
                  <option key={doc._draftKey} value={doc._draftKey}>
                    {doc.pais} · {doc.nombre || doc.codigo || "Sin nombre"}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-7">
              <label
                htmlFor="doc-tester-value"
                className="text-ink-muted mb-1 block text-[11px] font-bold"
              >
                Número de documento de prueba
              </label>
              <input
                id="doc-tester-value"
                type="text"
                value={testerInput}
                onChange={(e) => setTesterInput(e.target.value)}
                placeholder="Escribe un número de documento para validar..."
                className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 font-mono text-base font-medium outline-none sm:text-sm"
              />
            </div>
          </div>

          {testerResult && (
            <div
              role="status"
              data-testid="doc-tester-result"
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                testerResult.valid
                  ? "border-success/40 bg-success-soft text-success-ink"
                  : "border-danger/40 bg-danger-soft text-danger-ink"
              }`}
            >
              {testerResult.valid ? (
                <>
                  <CheckCircle2
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Número de documento válido para{" "}
                    {selectedTesterDoc?.nombre || selectedTesterDoc?.codigo}.
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{testerResult.error}</span>
                </>
              )}
            </div>
          )}
        </section>

        {/* Filtro rápido por país */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Filtrar tipos de documento por país"
            className="flex flex-wrap items-center gap-1.5"
          >
            <button
              type="button"
              onClick={() => setCountryFilter("ALL")}
              className={`focus-visible:outline-focus min-h-9 cursor-pointer rounded-md px-3 text-xs font-bold transition-colors focus-visible:outline-2 ${
                countryFilter === "ALL"
                  ? "bg-primary text-on-primary"
                  : "border-line bg-surface text-ink-muted hover:text-ink border"
              }`}
            >
              Todos ({activeItems.length})
            </button>
            {presentCountries.map((code) => {
              const count = activeItems.filter((i) => i.pais === code).length;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCountryFilter(code)}
                  className={`focus-visible:outline-focus min-h-9 cursor-pointer rounded-md px-3 text-xs font-bold transition-colors focus-visible:outline-2 ${
                    countryFilter === code
                      ? "bg-primary text-on-primary"
                      : "border-line bg-surface text-ink-muted hover:text-ink border"
                  }`}
                >
                  {code} ({count})
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleAddDocument}
            disabled={isSaving}
            className="border-line bg-surface hover:bg-surface-sunken hover:border-primary/50 text-ink focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-dashed px-3.5 text-xs font-bold transition-colors focus-visible:outline-2"
          >
            <Plus className="text-primary-ink h-4 w-4" aria-hidden="true" />
            <span>Agregar documento</span>
          </button>
        </div>

        {/* Tarjetas de reglas activas */}
        <div className="flex flex-col gap-3">
          {visibleActiveItems.map((doc) => {
            const inUseCount = getUsageCount(usageCounts, doc.codigo);
            const regexValid = isValidRegexPattern(doc.patron_regex);

            return (
              <div
                key={doc._draftKey}
                className="border-line bg-surface flex flex-col gap-3 rounded-lg border p-3.5 sm:p-4"
              >
                {/* Fila superior de controles */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="bg-primary-soft text-primary-ink rounded-md px-2.5 py-0.5 text-[11px] font-extrabold">
                      {doc.pais}
                    </span>
                    {inUseCount > 0 && (
                      <span className="bg-surface-sunken border-line text-ink rounded-md border px-2.5 py-0.5 text-[11px] font-bold tabular-nums">
                        En uso ({inUseCount})
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveOrArchive(doc)}
                    disabled={isSaving}
                    aria-label={
                      inUseCount > 0
                        ? `Archivar documento ${doc.nombre || doc.codigo}`
                        : `Quitar documento ${doc.nombre || doc.codigo}`
                    }
                    className={`focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors focus-visible:outline-2 ${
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

                {/* Campos principales */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <label className="text-ink-muted mb-1 block text-[11px] font-bold">
                      Nombre
                    </label>
                    <input
                      type="text"
                      value={doc.nombre}
                      disabled={isSaving}
                      maxLength={80}
                      placeholder="Ej. Carné de extranjería"
                      onChange={(e) =>
                        updateItem(doc._draftKey, { nombre: e.target.value })
                      }
                      className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-medium outline-none sm:text-sm"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="text-ink-muted mb-1 block text-[11px] font-bold">
                      Código
                    </label>
                    <input
                      type="text"
                      value={doc.codigo}
                      disabled={isSaving || inUseCount > 0}
                      maxLength={40}
                      placeholder="Ej. CE"
                      onChange={(e) =>
                        updateItem(doc._draftKey, {
                          codigo: e.target.value.toUpperCase(),
                        })
                      }
                      className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 font-mono text-base font-semibold uppercase outline-none disabled:opacity-60 sm:text-sm"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="text-ink-muted mb-1 block text-[11px] font-bold">
                      País
                    </label>
                    <select
                      value={doc.pais}
                      disabled={isSaving}
                      onChange={(e) =>
                        updateItem(doc._draftKey, {
                          pais: e.target.value as ClientDocumentCountryCode,
                        })
                      }
                      className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-medium outline-none sm:text-sm"
                    >
                      {CLIENT_DOCUMENT_COUNTRIES.map((country) => (
                        <option key={country.code} value={country.code}>
                          {country.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Reglas de longitud, solo dígitos y regex */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="grid grid-cols-2 gap-2 sm:col-span-4">
                    <div>
                      <label className="text-ink-muted mb-1 block text-[11px] font-bold">
                        Long. mín
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={doc.longitud_min}
                        disabled={isSaving}
                        onChange={(e) =>
                          updateItem(doc._draftKey, {
                            longitud_min: Math.max(
                              1,
                              Number.parseInt(e.target.value, 10) || 1,
                            ),
                          })
                        }
                        className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-semibold tabular-nums outline-none sm:text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-ink-muted mb-1 block text-[11px] font-bold">
                        Long. máx
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={doc.longitud_max}
                        disabled={isSaving}
                        onChange={(e) =>
                          updateItem(doc._draftKey, {
                            longitud_max: Math.max(
                              1,
                              Number.parseInt(e.target.value, 10) || 1,
                            ),
                          })
                        }
                        className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-semibold tabular-nums outline-none sm:text-sm"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-5">
                    <label className="text-ink-muted mb-1 block text-[11px] font-bold">
                      Expresión regular (opcional)
                    </label>
                    <input
                      type="text"
                      value={doc.patron_regex}
                      disabled={isSaving}
                      placeholder="Ej. ^[0-9]{8}$"
                      onChange={(e) =>
                        updateItem(doc._draftKey, {
                          patron_regex: e.target.value,
                        })
                      }
                      className={`bg-surface-raised text-ink min-h-11 w-full rounded-lg border px-3 font-mono text-base outline-none sm:text-sm ${
                        regexValid
                          ? "border-line focus:border-primary"
                          : "border-danger focus:border-danger"
                      }`}
                    />
                    {!regexValid && (
                      <span className="text-danger-ink mt-1 block text-[11px] font-semibold">
                        Expresión regular inválida.
                      </span>
                    )}
                  </div>

                  <div className="flex items-end sm:col-span-3">
                    <label className="border-line bg-surface-raised flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3">
                      <span className="text-ink text-xs font-bold">
                        Solo dígitos
                      </span>
                      <input
                        type="checkbox"
                        checked={doc.solo_digitos}
                        disabled={isSaving}
                        onChange={(e) =>
                          updateItem(doc._draftKey, {
                            solo_digitos: e.target.checked,
                          })
                        }
                        className="accent-primary h-4 w-4 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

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
                {archivedItems.map((doc) => (
                  <div
                    key={doc._draftKey}
                    className="border-line bg-surface-raised flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span className="bg-surface-sunken text-ink-muted rounded-md px-2 py-0.5 text-[11px] font-bold">
                        {doc.pais}
                      </span>
                      <span className="text-ink-muted text-xs font-semibold line-through">
                        {doc.nombre} ({doc.codigo})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReactivate(doc._draftKey)}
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
