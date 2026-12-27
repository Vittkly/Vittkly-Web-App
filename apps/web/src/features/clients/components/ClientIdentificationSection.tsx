"use client";

import React, { useId } from "react";
import Link from "next/link";
import { AlertCircle, ChevronDown } from "lucide-react";
import {
  formatDocumentRuleHint,
  type ClientConfigCatalog,
  type ClientDocumentTypeDef,
  type ClientFormValues,
  type ClientPersonType,
} from "@vittkly/shared";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import type { ClientDuplicateMatch } from "../types/client.types";
import { getActiveCatalogOptionsWithCurrent } from "../utils/client-format";
import {
  CLIENT_CONTROL_CLASS,
  CLIENT_ERROR_TEXT_CLASS,
  CLIENT_LABEL_CLASS,
  CLIENT_LINK_CLASS,
  CLIENT_SECTION_HEADING_CLASS,
  CLIENT_SELECT_CLASS,
} from "./client-ui-classes";

interface ClientIdentificationSectionProps {
  values: ClientFormValues;
  config: ClientConfigCatalog;
  fieldErrors: Record<string, string>;
  duplicateDocument: ClientDuplicateMatch | null;
  disabled: boolean;
  onPersonTypeChange: (nextType: ClientPersonType) => void;
  onFieldChange: <K extends keyof ClientFormValues>(
    field: K,
    value: ClientFormValues[K],
  ) => void;
  onDocumentBlur: () => void;
  registerFieldRef?: (key: string, el: HTMLElement | null) => void;
}

function getActiveDocTypesWithCurrent(
  tipos: readonly ClientDocumentTypeDef[],
  currentCode: string,
): ClientDocumentTypeDef[] {
  const active = tipos.filter((t) => t.activo !== false);
  const clean = currentCode.trim().toUpperCase();
  if (!clean) return active.length > 0 ? active : [...tipos];
  if (active.some((t) => t.codigo.toUpperCase() === clean)) return active;
  const historical = tipos.find((t) => t.codigo.toUpperCase() === clean);
  return historical ? [...active, historical] : active;
}

export function ClientIdentificationSection({
  values,
  config,
  fieldErrors,
  duplicateDocument,
  disabled,
  onPersonTypeChange,
  onFieldChange,
  onDocumentBlur,
  registerFieldRef,
}: ClientIdentificationSectionProps) {
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const nombresId = `${baseId}-nombres`;
  const apellidosId = `${baseId}-apellidos`;
  const razonSocialId = `${baseId}-razon-social`;
  const nombreComercialId = `${baseId}-nombre-comercial`;
  const docTipoId = `${baseId}-doc-tipo`;
  const docNumeroId = `${baseId}-doc-numero`;
  const docHintId = `${baseId}-doc-hint`;
  const docErrorId = `${baseId}-doc-error`;
  const docDupId = `${baseId}-doc-duplicate`;
  const origenId = `${baseId}-origen`;

  const docTypes = getActiveDocTypesWithCurrent(
    config.tipos_documento,
    values.documento_tipo,
  );
  const selectedDocDef = docTypes.find(
    (d) =>
      d.codigo.toUpperCase() === values.documento_tipo.trim().toUpperCase(),
  );
  const docHint = formatDocumentRuleHint(selectedDocDef);
  const docError = fieldErrors.documento_numero;
  const hasDocIssue = Boolean(docError || duplicateDocument);

  const docDescribedBy = [
    docHint ? docHintId : null,
    docError ? docErrorId : null,
    duplicateDocument ? docDupId : null,
  ]
    .filter(Boolean)
    .join(" ");

  const origenOptions = getActiveCatalogOptionsWithCurrent(
    config.origenes_cliente,
    values.origen,
  );

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className={CLIENT_SECTION_HEADING_CLASS}>
        Identificación
      </h3>

      <div className="mb-4">
        <div
          role="radiogroup"
          aria-label="Tipo de cliente"
          className="border-line-strong bg-surface-sunken rounded-pill grid grid-cols-2 border p-1 min-[480px]:inline-grid"
        >
          {(
            [
              { value: "persona", label: "Persona" },
              { value: "empresa", label: "Empresa" },
            ] as const
          ).map((option) => {
            const isChecked = values.tipo_persona === option.value;
            return (
              <label
                key={option.value}
                className="relative flex cursor-pointer"
              >
                <input
                  type="radio"
                  name={`${baseId}-tipo-persona`}
                  value={option.value}
                  checked={isChecked}
                  disabled={disabled}
                  onChange={() => onPersonTypeChange(option.value)}
                  className="peer sr-only"
                />
                <span
                  className={`rounded-pill peer-focus-visible:outline-focus flex min-h-11 w-full items-center justify-center px-5 text-sm font-bold transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 ${
                    isChecked
                      ? "bg-primary text-on-primary"
                      : "text-ink hover:bg-primary-soft"
                  }`}
                >
                  {option.label}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 min-[900px]:grid-cols-2">
        {values.tipo_persona === "persona" ? (
          <>
            <div className="min-w-0">
              <label htmlFor={nombresId} className={CLIENT_LABEL_CLASS}>
                Nombres{" "}
                <span className="text-danger-ink" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                ref={(el) => registerFieldRef?.("nombres", el)}
                id={nombresId}
                type="text"
                autoComplete="given-name"
                placeholder="Ana María"
                value={values.nombres}
                disabled={disabled}
                aria-required="true"
                aria-invalid={fieldErrors.nombres ? "true" : undefined}
                aria-describedby={
                  fieldErrors.nombres ? `${nombresId}-error` : undefined
                }
                onChange={(e) => onFieldChange("nombres", e.target.value)}
                className={CLIENT_CONTROL_CLASS}
              />
              {fieldErrors.nombres && (
                <p
                  id={`${nombresId}-error`}
                  role="alert"
                  className={CLIENT_ERROR_TEXT_CLASS}
                >
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{fieldErrors.nombres}</span>
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label htmlFor={apellidosId} className={CLIENT_LABEL_CLASS}>
                Apellidos{" "}
                <span className="text-danger-ink" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                ref={(el) => registerFieldRef?.("apellidos", el)}
                id={apellidosId}
                type="text"
                autoComplete="family-name"
                placeholder="Pérez Quispe"
                value={values.apellidos}
                disabled={disabled}
                aria-required="true"
                aria-invalid={fieldErrors.apellidos ? "true" : undefined}
                aria-describedby={
                  fieldErrors.apellidos ? `${apellidosId}-error` : undefined
                }
                onChange={(e) => onFieldChange("apellidos", e.target.value)}
                className={CLIENT_CONTROL_CLASS}
              />
              {fieldErrors.apellidos && (
                <p
                  id={`${apellidosId}-error`}
                  role="alert"
                  className={CLIENT_ERROR_TEXT_CLASS}
                >
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{fieldErrors.apellidos}</span>
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="min-w-0">
              <label htmlFor={razonSocialId} className={CLIENT_LABEL_CLASS}>
                Razón social{" "}
                <span className="text-danger-ink" aria-hidden="true">
                  *
                </span>
              </label>
              <input
                ref={(el) => registerFieldRef?.("razon_social", el)}
                id={razonSocialId}
                type="text"
                autoComplete="organization"
                placeholder="Razón social o negocio"
                value={values.razon_social}
                disabled={disabled}
                aria-required="true"
                aria-invalid={fieldErrors.razon_social ? "true" : undefined}
                aria-describedby={
                  fieldErrors.razon_social
                    ? `${razonSocialId}-error`
                    : undefined
                }
                onChange={(e) => onFieldChange("razon_social", e.target.value)}
                className={CLIENT_CONTROL_CLASS}
              />
              {fieldErrors.razon_social && (
                <p
                  id={`${razonSocialId}-error`}
                  role="alert"
                  className={CLIENT_ERROR_TEXT_CLASS}
                >
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{fieldErrors.razon_social}</span>
                </p>
              )}
            </div>

            <div className="min-w-0">
              <label htmlFor={nombreComercialId} className={CLIENT_LABEL_CLASS}>
                Nombre comercial
              </label>
              <input
                id={nombreComercialId}
                type="text"
                autoComplete="organization"
                placeholder="Nombre comercial"
                value={values.nombre_comercial}
                disabled={disabled}
                onChange={(e) =>
                  onFieldChange("nombre_comercial", e.target.value)
                }
                className={CLIENT_CONTROL_CLASS}
              />
            </div>
          </>
        )}

        <div className="min-w-0">
          <label htmlFor={docTipoId} className={CLIENT_LABEL_CLASS}>
            Tipo de documento
          </label>
          <div className="relative">
            <select
              id={docTipoId}
              value={values.documento_tipo}
              disabled={disabled}
              onChange={(e) => onFieldChange("documento_tipo", e.target.value)}
              className={CLIENT_SELECT_CLASS}
            >
              {docTypes.map((doc) => (
                <option key={doc.codigo} value={doc.codigo}>
                  {doc.nombre}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
            />
          </div>
        </div>

        <div className="min-w-0">
          <label htmlFor={docNumeroId} className={CLIENT_LABEL_CLASS}>
            Número de documento
          </label>
          <input
            ref={(el) => registerFieldRef?.("documento_numero", el)}
            id={docNumeroId}
            type="text"
            autoComplete="off"
            inputMode={selectedDocDef?.solo_digitos ? "numeric" : "text"}
            pattern={selectedDocDef?.solo_digitos ? "[0-9]*" : undefined}
            autoCapitalize={
              selectedDocDef?.solo_digitos ? undefined : "characters"
            }
            maxLength={selectedDocDef?.longitud_max || 20}
            placeholder={
              selectedDocDef?.solo_digitos
                ? "0".repeat(selectedDocDef.longitud_max)
                : ""
            }
            value={values.documento_numero}
            disabled={disabled}
            aria-invalid={hasDocIssue ? "true" : undefined}
            aria-describedby={docDescribedBy || undefined}
            onChange={(e) => onFieldChange("documento_numero", e.target.value)}
            onBlur={onDocumentBlur}
            className={`${CLIENT_CONTROL_CLASS} font-mono tabular-nums`}
          />
          {docHint && (
            <p id={docHintId} className="text-ink-muted mt-1 text-xs">
              {docHint}
            </p>
          )}
          {docError && !duplicateDocument && (
            <p id={docErrorId} role="alert" className={CLIENT_ERROR_TEXT_CLASS}>
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{docError}</span>
            </p>
          )}
          {duplicateDocument && (
            <FeedbackBanner
              id={docDupId}
              variant="danger"
              className="mt-2"
              message={
                <div className="flex flex-col gap-1">
                  <span>
                    Ya existe un cliente con ese{" "}
                    {duplicateDocument.documento_tipo || values.documento_tipo}:{" "}
                    <strong className="font-bold">
                      {duplicateDocument.nombre_completo}
                    </strong>
                    .
                  </span>
                  <Link
                    href={`/dashboard/clientes/${duplicateDocument.id}`}
                    className={`${CLIENT_LINK_CLASS} inline-flex min-h-11 items-center self-start underline`}
                  >
                    Abrir ficha de {duplicateDocument.nombre_completo}
                  </Link>
                </div>
              }
            />
          )}
        </div>

        <div className="min-w-0 min-[900px]:col-span-2">
          <label htmlFor={origenId} className={CLIENT_LABEL_CLASS}>
            ¿De dónde salió este cliente?
          </label>
          <div className="relative">
            <select
              id={origenId}
              value={values.origen}
              disabled={disabled}
              onChange={(e) => onFieldChange("origen", e.target.value)}
              className={CLIENT_SELECT_CLASS}
            >
              <option value="">— Sin dato —</option>
              {origenOptions.map((opt) => (
                <option key={opt.codigo} value={opt.codigo}>
                  {opt.nombre}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
