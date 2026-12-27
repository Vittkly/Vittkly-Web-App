"use client";

import React, { useId } from "react";
import { AlertCircle, ChevronDown } from "lucide-react";
import type {
  ClientConfigCatalog,
  ClientCustomFieldDef,
  ClientCustomFieldValue,
} from "@vittkly/shared";
import {
  CLIENT_CONTROL_CLASS,
  CLIENT_ERROR_TEXT_CLASS,
  CLIENT_LABEL_CLASS,
  CLIENT_SECTION_HEADING_CLASS,
  CLIENT_SELECT_CLASS,
  CLIENT_TEXTAREA_CLASS,
} from "./client-ui-classes";

interface ClientCustomFieldsSectionProps {
  config: ClientConfigCatalog;
  customValues: Record<string, ClientCustomFieldValue>;
  notas: string;
  fieldErrors: Record<string, string>;
  disabled: boolean;
  onCustomFieldChange: (code: string, value: ClientCustomFieldValue) => void;
  onNotasChange: (value: string) => void;
  registerFieldRef?: (key: string, el: HTMLElement | null) => void;
}

function getStringValue(val: ClientCustomFieldValue | undefined): string {
  if (val === undefined || val === null) return "";
  if (typeof val === "object")
    return val.valor === null ? "" : String(val.valor);
  return String(val);
}

function getBoolSelectValue(val: ClientCustomFieldValue | undefined): string {
  if (val === true || val === "true") return "true";
  if (val === false || val === "false") return "false";
  return "";
}

function getMedidaValue(
  field: ClientCustomFieldDef,
  val: ClientCustomFieldValue | undefined,
): { valor: string; unidad: string } {
  const defaultUnit = field.unidad_default ?? field.unidades?.[0] ?? "";
  if (val && typeof val === "object") {
    return {
      valor:
        val.valor === null || val.valor === undefined ? "" : String(val.valor),
      unidad: val.unidad || defaultUnit,
    };
  }
  return {
    valor: val === undefined || val === null ? "" : String(val),
    unidad: defaultUnit,
  };
}

export function ClientCustomFieldsSection({
  config,
  customValues,
  notas,
  fieldErrors,
  disabled,
  onCustomFieldChange,
  onNotasChange,
  registerFieldRef,
}: ClientCustomFieldsSectionProps) {
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const notasId = `${baseId}-notas`;

  const activeFields = config.campos_personalizados.filter(
    (f) => f.activo !== false,
  );

  return (
    <section aria-labelledby={headingId} className="border-line border-t pt-5">
      <h3 id={headingId} className={CLIENT_SECTION_HEADING_CLASS}>
        Campos personalizados
      </h3>

      {activeFields.length === 0 ? (
        <p className="border-line bg-surface-sunken text-ink-muted rounded-lg border p-4 text-sm">
          Aún no hay campos personalizados. Crea los que necesites (texto,
          lista, fecha, número, verdadero/falso o medidas) desde{" "}
          <strong className="text-ink font-bold">Configuraciones</strong> en el
          menú lateral.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 min-[900px]:grid-cols-2">
          {activeFields.map((field) => {
            const fieldId = `${baseId}-cf-${field.codigo}`;
            const errorKey = `campos_personalizados.${field.codigo}`;
            const errorMsg = fieldErrors[errorKey];
            const currentVal = customValues[field.codigo];

            return (
              <div key={field.codigo} className="min-w-0">
                <label htmlFor={fieldId} className={CLIENT_LABEL_CLASS}>
                  {field.nombre}
                  {field.obligatorio && (
                    <>
                      {" "}
                      <span className="text-danger-ink" aria-hidden="true">
                        *
                      </span>
                    </>
                  )}
                </label>

                {field.tipo === "lista" ? (
                  <div className="relative">
                    <select
                      ref={(el) => registerFieldRef?.(errorKey, el)}
                      id={fieldId}
                      value={getStringValue(currentVal)}
                      disabled={disabled}
                      aria-required={field.obligatorio ? "true" : undefined}
                      aria-invalid={errorMsg ? "true" : undefined}
                      aria-describedby={
                        errorMsg ? `${fieldId}-error` : undefined
                      }
                      onChange={(e) =>
                        onCustomFieldChange(
                          field.codigo,
                          e.target.value || null,
                        )
                      }
                      className={CLIENT_SELECT_CLASS}
                    >
                      <option value="">— Sin dato —</option>
                      {(field.opciones ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
                    />
                  </div>
                ) : field.tipo === "booleano" || field.tipo === "bool" ? (
                  <div className="relative">
                    <select
                      ref={(el) => registerFieldRef?.(errorKey, el)}
                      id={fieldId}
                      value={getBoolSelectValue(currentVal)}
                      disabled={disabled}
                      aria-required={field.obligatorio ? "true" : undefined}
                      aria-invalid={errorMsg ? "true" : undefined}
                      aria-describedby={
                        errorMsg ? `${fieldId}-error` : undefined
                      }
                      onChange={(e) => {
                        const raw = e.target.value;
                        onCustomFieldChange(
                          field.codigo,
                          raw === "" ? null : raw === "true",
                        );
                      }}
                      className={CLIENT_SELECT_CLASS}
                    >
                      <option value="">— Sin dato —</option>
                      <option value="true">Verdadero (Sí)</option>
                      <option value="false">Falso (No)</option>
                    </select>
                    <ChevronDown
                      aria-hidden="true"
                      className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
                    />
                  </div>
                ) : field.tipo === "fecha" ? (
                  <input
                    ref={(el) => registerFieldRef?.(errorKey, el)}
                    id={fieldId}
                    type="date"
                    value={getStringValue(currentVal)}
                    disabled={disabled}
                    aria-required={field.obligatorio ? "true" : undefined}
                    aria-invalid={errorMsg ? "true" : undefined}
                    aria-describedby={errorMsg ? `${fieldId}-error` : undefined}
                    onChange={(e) =>
                      onCustomFieldChange(field.codigo, e.target.value || null)
                    }
                    className={CLIENT_CONTROL_CLASS}
                  />
                ) : field.tipo === "numero" ? (
                  <input
                    ref={(el) => registerFieldRef?.(errorKey, el)}
                    id={fieldId}
                    type="text"
                    inputMode="decimal"
                    value={getStringValue(currentVal)}
                    disabled={disabled}
                    aria-required={field.obligatorio ? "true" : undefined}
                    aria-invalid={errorMsg ? "true" : undefined}
                    aria-describedby={errorMsg ? `${fieldId}-error` : undefined}
                    onChange={(e) =>
                      onCustomFieldChange(field.codigo, e.target.value || null)
                    }
                    className={`${CLIENT_CONTROL_CLASS} font-mono tabular-nums`}
                  />
                ) : field.tipo === "medida" ? (
                  (() => {
                    const medida = getMedidaValue(field, currentVal);
                    const unitId = `${fieldId}-unit`;
                    const units =
                      field.unidades && field.unidades.length > 0
                        ? field.unidades
                        : [field.unidad_default || "unid"];
                    return (
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                        <input
                          ref={(el) => registerFieldRef?.(errorKey, el)}
                          id={fieldId}
                          type="text"
                          inputMode="decimal"
                          value={medida.valor}
                          disabled={disabled}
                          aria-required={field.obligatorio ? "true" : undefined}
                          aria-invalid={errorMsg ? "true" : undefined}
                          aria-describedby={
                            errorMsg ? `${fieldId}-error` : undefined
                          }
                          onChange={(e) =>
                            onCustomFieldChange(field.codigo, {
                              valor: e.target.value,
                              unidad: medida.unidad,
                            })
                          }
                          className={`${CLIENT_CONTROL_CLASS} font-mono tabular-nums`}
                        />
                        <div className="relative">
                          <label htmlFor={unitId} className="sr-only">
                            Unidad de {field.nombre}
                          </label>
                          <select
                            id={unitId}
                            value={medida.unidad}
                            disabled={disabled}
                            onChange={(e) =>
                              onCustomFieldChange(field.codigo, {
                                valor: medida.valor,
                                unidad: e.target.value,
                              })
                            }
                            className={`${CLIENT_SELECT_CLASS} font-mono`}
                          >
                            {units.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            aria-hidden="true"
                            className="text-ink-muted pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2"
                          />
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <input
                    ref={(el) => registerFieldRef?.(errorKey, el)}
                    id={fieldId}
                    type="text"
                    value={getStringValue(currentVal)}
                    disabled={disabled}
                    aria-required={field.obligatorio ? "true" : undefined}
                    aria-invalid={errorMsg ? "true" : undefined}
                    aria-describedby={errorMsg ? `${fieldId}-error` : undefined}
                    onChange={(e) =>
                      onCustomFieldChange(field.codigo, e.target.value || null)
                    }
                    className={CLIENT_CONTROL_CLASS}
                  />
                )}

                {errorMsg && (
                  <p
                    id={`${fieldId}-error`}
                    role="alert"
                    className={CLIENT_ERROR_TEXT_CLASS}
                  >
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{errorMsg}</span>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-4 min-w-0">
        <label htmlFor={notasId} className={CLIENT_LABEL_CLASS}>
          Notas internas
        </label>
        <textarea
          id={notasId}
          rows={3}
          placeholder="Preferencias, mascotas, horarios, observaciones…"
          value={notas}
          disabled={disabled}
          onChange={(e) => onNotasChange(e.target.value)}
          className={CLIENT_TEXTAREA_CLASS}
        />
      </div>
    </section>
  );
}
