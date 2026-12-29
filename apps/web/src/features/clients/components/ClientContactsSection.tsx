"use client";

import React, { useId, useRef } from "react";
import Link from "next/link";
import { AlertCircle, ChevronDown, Phone, Plus } from "lucide-react";
import {
  CLIENT_COMMUNICATION_USES,
  CLIENT_PHONE_PREFIXES,
  buildTelHref,
  composePhoneNumber,
  normalizePhoneDigits,
  type ClientCommunicationUse,
  type ClientConfigCatalog,
  type ClientEmailInput,
  type ClientPhoneInput,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import type { ClientPhoneWarning } from "../types/client.types";
import {
  createEmptyEmailRow,
  createEmptyPhoneRow,
  getActiveCatalogOptionsWithCurrent,
} from "../utils/client-format";
import {
  CLIENT_CONTROL_CLASS,
  CLIENT_ERROR_TEXT_CLASS,
  CLIENT_LABEL_CLASS,
  CLIENT_LINK_CLASS,
  CLIENT_SECTION_HEADING_CLASS,
  CLIENT_SELECT_CLASS,
  CLIENT_SELECT_COMPACT_CLASS,
} from "./client-ui-classes";

interface ClientContactsSectionProps {
  telefonos: ClientPhoneInput[];
  correos: ClientEmailInput[];
  config: ClientConfigCatalog;
  fieldErrors: Record<string, string>;
  phoneWarnings: ClientPhoneWarning[];
  disabled: boolean;
  onTelefonosChange: (next: ClientPhoneInput[]) => void;
  onCorreosChange: (next: ClientEmailInput[]) => void;
  onPhoneBlur: () => void;
  registerFieldRef?: (key: string, el: HTMLElement | null) => void;
}

export function ClientContactsSection({
  telefonos,
  correos,
  config,
  fieldErrors,
  phoneWarnings,
  disabled,
  onTelefonosChange,
  onCorreosChange,
  onPhoneBlur,
  registerFieldRef,
}: ClientContactsSectionProps) {
  const baseId = useId();
  const phonesHeadingId = `${baseId}-phones-heading`;
  const emailsHeadingId = `${baseId}-emails-heading`;
  const usesHeadingId = `${baseId}-uses-heading`;

  const addPhoneBtnRef = useRef<HTMLDivElement>(null);
  const addEmailBtnRef = useRef<HTMLDivElement>(null);
  const phoneInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const emailInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const validPhones = telefonos.filter((p) => p.numeroLocal.trim().length > 0);
  const validEmails = correos.filter((c) => c.correo.trim().length > 0);
  const primaryPhone =
    validPhones.find((p) => p.es_principal) ?? validPhones[0] ?? null;
  const primaryEmail =
    validEmails.find((c) => c.es_principal) ?? validEmails[0] ?? null;

  const handleUpdatePhone = (
    clientKey: string,
    patch: Partial<ClientPhoneInput>,
  ) => {
    const next = telefonos.map((item) => {
      if (patch.es_principal) {
        return item.clientKey === clientKey
          ? { ...item, ...patch, es_principal: true }
          : { ...item, es_principal: false };
      }
      return item.clientKey === clientKey ? { ...item, ...patch } : item;
    });
    onTelefonosChange(next);
  };

  const handleAddPhone = () => {
    const row = createEmptyPhoneRow(config, telefonos.length === 0);
    onTelefonosChange([...telefonos, row]);
    setTimeout(() => {
      phoneInputRefs.current[row.clientKey]?.focus();
    }, 0);
  };

  const handleRemovePhone = (clientKey: string) => {
    const target = telefonos.find((t) => t.clientKey === clientKey);
    const remaining = telefonos.filter((t) => t.clientKey !== clientKey);
    if (remaining.length === 0) {
      onTelefonosChange([createEmptyPhoneRow(config, true)]);
    } else {
      if (target?.es_principal && !remaining.some((r) => r.es_principal)) {
        remaining[0] = { ...remaining[0], es_principal: true };
      }
      onTelefonosChange(remaining);
    }
    setTimeout(() => {
      addPhoneBtnRef.current?.querySelector("button")?.focus();
    }, 0);
  };

  const handleUpdateEmail = (
    clientKey: string,
    patch: Partial<ClientEmailInput>,
  ) => {
    const next = correos.map((item) => {
      if (patch.es_principal) {
        return item.clientKey === clientKey
          ? { ...item, ...patch, es_principal: true }
          : { ...item, es_principal: false };
      }
      return item.clientKey === clientKey ? { ...item, ...patch } : item;
    });
    onCorreosChange(next);
  };

  const handleAddEmail = () => {
    const row = createEmptyEmailRow(config, correos.length === 0);
    onCorreosChange([...correos, row]);
    setTimeout(() => {
      emailInputRefs.current[row.clientKey]?.focus();
    }, 0);
  };

  const handleRemoveEmail = (clientKey: string) => {
    const target = correos.find((c) => c.clientKey === clientKey);
    const remaining = correos.filter((c) => c.clientKey !== clientKey);
    if (remaining.length === 0) {
      onCorreosChange([createEmptyEmailRow(config, true)]);
    } else {
      if (target?.es_principal && !remaining.some((r) => r.es_principal)) {
        remaining[0] = { ...remaining[0], es_principal: true };
      }
      onCorreosChange(remaining);
    }
    setTimeout(() => {
      addEmailBtnRef.current?.querySelector("button")?.focus();
    }, 0);
  };

  const handlePhoneUseChange = (
    useCode: ClientCommunicationUse,
    selectedClientKey: string,
  ) => {
    const next = telefonos.map((phone) => {
      const withoutUse = phone.usos.filter((u) => u !== useCode);
      if (selectedClientKey && phone.clientKey === selectedClientKey) {
        return { ...phone, usos: [...withoutUse, useCode] };
      }
      return { ...phone, usos: withoutUse };
    });
    onTelefonosChange(next);
  };

  const handleEmailUseChange = (
    useCode: ClientCommunicationUse,
    selectedClientKey: string,
  ) => {
    const next = correos.map((mail) => {
      const withoutUse = mail.usos.filter((u) => u !== useCode);
      if (selectedClientKey && mail.clientKey === selectedClientKey) {
        return { ...mail, usos: [...withoutUse, useCode] };
      }
      return { ...mail, usos: withoutUse };
    });
    onCorreosChange(next);
  };

  const getWarningForPhone = (
    phone: ClientPhoneInput,
  ): ClientPhoneWarning | undefined => {
    const composed = composePhoneNumber(phone.prefijo, phone.numeroLocal);
    const digits = normalizePhoneDigits(composed);
    if (digits.length < 6) return undefined;
    return phoneWarnings.find((w) => w.numero_digitos === digits);
  };

  const onlyEmptyPhone =
    telefonos.length === 1 && !telefonos[0].numeroLocal.trim();
  const onlyEmptyEmail = correos.length === 1 && !correos[0].correo.trim();

  return (
    <>
      {/* Teléfonos */}
      <section
        aria-labelledby={phonesHeadingId}
        className="border-line border-t pt-5"
      >
        <h3 id={phonesHeadingId} className={CLIENT_SECTION_HEADING_CLASS}>
          Teléfonos
        </h3>

        <div className="flex flex-col gap-3">
          {telefonos.map((phone, idx) => {
            const rowNum = idx + 1;
            const prefixId = `${baseId}-tel-prefix-${phone.clientKey}`;
            const numId = `${baseId}-tel-num-${phone.clientKey}`;
            const tipoId = `${baseId}-tel-tipo-${phone.clientKey}`;
            const labelId = `${baseId}-tel-label-${phone.clientKey}`;
            const errorKey = `telefonos.${idx}.numeroLocal`;
            const errorMsg = fieldErrors[errorKey];
            const warning = getWarningForPhone(phone);
            const telHref = buildTelHref(
              composePhoneNumber(phone.prefijo, phone.numeroLocal),
            );
            const tipoOptions = getActiveCatalogOptionsWithCurrent(
              config.tipos_telefono,
              phone.tipo,
            );

            return (
              <div
                key={phone.clientKey}
                role="group"
                aria-label={`Teléfono ${rowNum}`}
                className="border-line bg-surface-raised rounded-lg border p-3 min-[900px]:p-4"
              >
                <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2">
                  <div className="min-w-0">
                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-5 min-w-0">
                        <label
                          htmlFor={prefixId}
                          className={CLIENT_LABEL_CLASS}
                        >
                          Prefijo
                          <span className="sr-only">
                            {" "}
                            del teléfono {rowNum}
                          </span>
                        </label>
                        <div className="relative">
                          <select
                            id={prefixId}
                            value={phone.prefijo}
                            disabled={disabled}
                            onChange={(e) =>
                              handleUpdatePhone(phone.clientKey, {
                                prefijo: e.target.value,
                              })
                            }
                            className={`${CLIENT_SELECT_COMPACT_CLASS} font-mono tabular-nums`}
                          >
                            {CLIENT_PHONE_PREFIXES.map((p) => (
                              <option key={p.code} value={p.code}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            aria-hidden="true"
                            className="text-ink-muted pointer-events-none absolute top-1/2 right-2.5 h-4 w-4 -translate-y-1/2"
                          />
                        </div>
                      </div>

                      <div className="col-span-7 min-w-0">
                        <label htmlFor={numId} className={CLIENT_LABEL_CLASS}>
                          Número
                          <span className="sr-only">
                            {" "}
                            del teléfono {rowNum}
                          </span>
                        </label>
                        <input
                          ref={(el) => {
                            phoneInputRefs.current[phone.clientKey] = el;
                            registerFieldRef?.(errorKey, el);
                          }}
                          id={numId}
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          placeholder="987 654 321"
                          value={phone.numeroLocal}
                          disabled={disabled}
                          aria-invalid={errorMsg ? "true" : undefined}
                          aria-describedby={
                            errorMsg ? `${numId}-error` : undefined
                          }
                          onChange={(e) =>
                            handleUpdatePhone(phone.clientKey, {
                              numeroLocal: e.target.value,
                            })
                          }
                          onBlur={onPhoneBlur}
                          className={`${CLIENT_CONTROL_CLASS} font-mono tabular-nums`}
                        />
                      </div>
                    </div>
                    {errorMsg && (
                      <p
                        id={`${numId}-error`}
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

                  <div className="min-w-0">
                    <label htmlFor={tipoId} className={CLIENT_LABEL_CLASS}>
                      Tipo
                      <span className="sr-only"> del teléfono {rowNum}</span>
                    </label>
                    <div className="relative">
                      <select
                        id={tipoId}
                        value={phone.tipo}
                        disabled={disabled}
                        onChange={(e) =>
                          handleUpdatePhone(phone.clientKey, {
                            tipo: e.target.value,
                          })
                        }
                        className={CLIENT_SELECT_CLASS}
                      >
                        {tipoOptions.map((opt) => (
                          <option key={opt.codigo} value={opt.nombre}>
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

                <div className="mt-3 grid grid-cols-1 gap-3 min-[900px]:grid-cols-2 min-[900px]:items-end">
                  <div className="min-w-0">
                    <label htmlFor={labelId} className={CLIENT_LABEL_CLASS}>
                      Etiqueta de contacto
                      <span className="sr-only"> del teléfono {rowNum}</span>
                    </label>
                    <input
                      id={labelId}
                      type="text"
                      placeholder="Asistente, Contabilidad, Familiar…"
                      value={phone.etiqueta_contacto}
                      disabled={disabled}
                      onChange={(e) =>
                        handleUpdatePhone(phone.clientKey, {
                          etiqueta_contacto: e.target.value,
                        })
                      }
                      className={CLIENT_CONTROL_CLASS}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-ink inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
                      <input
                        type="radio"
                        name="telefono-principal"
                        checked={phone.es_principal}
                        disabled={disabled}
                        onChange={() =>
                          handleUpdatePhone(phone.clientKey, {
                            es_principal: true,
                          })
                        }
                        className="accent-primary focus-visible:outline-focus size-5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
                      />
                      <span>Principal</span>
                    </label>

                    <div className="flex items-center gap-2">
                      {telHref && (
                        <a
                          href={telHref}
                          aria-label="Llamar a este número"
                          className="border-line bg-surface text-primary-ink hover:border-primary/60 hover:bg-primary-soft/50 focus-visible:outline-focus inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2"
                        >
                          <Phone
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                        </a>
                      )}
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        className="min-h-11"
                        disabled={disabled || onlyEmptyPhone}
                        aria-label={`Quitar teléfono ${rowNum}`}
                        onClick={() => handleRemovePhone(phone.clientKey)}
                      >
                        Quitar
                      </Button>
                    </div>
                  </div>
                </div>

                {warning && (
                  <FeedbackBanner
                    variant="warning"
                    role="status"
                    className="mt-3"
                    message={
                      <div className="flex flex-col gap-1">
                        <span>
                          Ya existe un cliente con el teléfono{" "}
                          <span className="font-mono tabular-nums">
                            {warning.numero}
                          </span>
                          :{" "}
                          <strong className="font-bold">
                            {warning.existingClientName}
                          </strong>
                          . Puedes guardar igual.
                        </span>
                        <Link
                          href={`/dashboard/clientes/${warning.existingClientId}`}
                          className={`${CLIENT_LINK_CLASS} inline-flex min-h-11 items-center self-start underline`}
                        >
                          Abrir ficha de {warning.existingClientName}
                        </Link>
                      </div>
                    }
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-col gap-2">
          <div ref={addPhoneBtnRef}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              disabled={disabled}
              onClick={handleAddPhone}
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Agregar teléfono</span>
            </Button>
          </div>
          <p className="text-ink-muted text-xs">
            Elige el país (por defecto Perú +51).
          </p>
        </div>
      </section>

      {/* Correos electrónicos */}
      <section
        aria-labelledby={emailsHeadingId}
        className="border-line border-t pt-5"
      >
        <h3 id={emailsHeadingId} className={CLIENT_SECTION_HEADING_CLASS}>
          Correos electrónicos
        </h3>

        <div className="flex flex-col gap-3">
          {correos.map((mail, idx) => {
            const rowNum = idx + 1;
            const emailId = `${baseId}-mail-val-${mail.clientKey}`;
            const tipoId = `${baseId}-mail-tipo-${mail.clientKey}`;
            const labelId = `${baseId}-mail-label-${mail.clientKey}`;
            const errorKey = `correos.${idx}.correo`;
            const errorMsg = fieldErrors[errorKey];
            const tipoOptions = getActiveCatalogOptionsWithCurrent(
              config.tipos_correo,
              mail.tipo,
            );

            return (
              <div
                key={mail.clientKey}
                role="group"
                aria-label={`Correo ${rowNum}`}
                className="border-line bg-surface-raised rounded-lg border p-3 min-[900px]:p-4"
              >
                <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2">
                  <div className="min-w-0">
                    <label htmlFor={emailId} className={CLIENT_LABEL_CLASS}>
                      Correo
                      <span className="sr-only"> {rowNum}</span>
                    </label>
                    <input
                      ref={(el) => {
                        emailInputRefs.current[mail.clientKey] = el;
                        registerFieldRef?.(errorKey, el);
                      }}
                      id={emailId}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="nombre@correo.com"
                      value={mail.correo}
                      disabled={disabled}
                      aria-invalid={errorMsg ? "true" : undefined}
                      aria-describedby={
                        errorMsg ? `${emailId}-error` : undefined
                      }
                      onChange={(e) =>
                        handleUpdateEmail(mail.clientKey, {
                          correo: e.target.value,
                        })
                      }
                      className={CLIENT_CONTROL_CLASS}
                    />
                    {errorMsg && (
                      <p
                        id={`${emailId}-error`}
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

                  <div className="min-w-0">
                    <label htmlFor={tipoId} className={CLIENT_LABEL_CLASS}>
                      Tipo
                      <span className="sr-only"> del correo {rowNum}</span>
                    </label>
                    <div className="relative">
                      <select
                        id={tipoId}
                        value={mail.tipo}
                        disabled={disabled}
                        onChange={(e) =>
                          handleUpdateEmail(mail.clientKey, {
                            tipo: e.target.value,
                          })
                        }
                        className={CLIENT_SELECT_CLASS}
                      >
                        {tipoOptions.map((opt) => (
                          <option key={opt.codigo} value={opt.nombre}>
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

                <div className="mt-3 grid grid-cols-1 gap-3 min-[900px]:grid-cols-2 min-[900px]:items-end">
                  <div className="min-w-0">
                    <label htmlFor={labelId} className={CLIENT_LABEL_CLASS}>
                      Etiqueta de contacto
                      <span className="sr-only"> del correo {rowNum}</span>
                    </label>
                    <input
                      id={labelId}
                      type="text"
                      placeholder="Asistente, Contabilidad, Familiar…"
                      value={mail.etiqueta_contacto}
                      disabled={disabled}
                      onChange={(e) =>
                        handleUpdateEmail(mail.clientKey, {
                          etiqueta_contacto: e.target.value,
                        })
                      }
                      className={CLIENT_CONTROL_CLASS}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-ink inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
                      <input
                        type="radio"
                        name="correo-principal"
                        checked={mail.es_principal}
                        disabled={disabled}
                        onChange={() =>
                          handleUpdateEmail(mail.clientKey, {
                            es_principal: true,
                          })
                        }
                        className="accent-primary focus-visible:outline-focus size-5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
                      />
                      <span>Principal</span>
                    </label>

                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      className="min-h-11"
                      disabled={disabled || onlyEmptyEmail}
                      aria-label={`Quitar correo ${rowNum}`}
                      onClick={() => handleRemoveEmail(mail.clientKey)}
                    >
                      Quitar
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div ref={addEmailBtnRef} className="mt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11"
            disabled={disabled}
            onClick={handleAddEmail}
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Agregar correo</span>
          </Button>
        </div>
      </section>

      {/* Matriz ¿A qué teléfono o correo escribir? */}
      <section
        aria-labelledby={usesHeadingId}
        className="border-line border-t pt-5"
      >
        <h3 id={usesHeadingId} className={CLIENT_SECTION_HEADING_CLASS}>
          ¿A qué teléfono o correo escribir?
        </h3>

        <p className="text-ink-muted mb-3 text-sm">
          Indica qué dato usar para cada tipo de comunicación. Si lo dejas en
          “Principal”, se usa el principal.
        </p>

        {validPhones.length === 0 && validEmails.length === 0 ? (
          <p className="border-line bg-surface-sunken text-ink-muted rounded-lg border p-4 text-sm">
            Agrega al menos un teléfono o correo para elegir cuál usar en cada
            tipo de comunicación.
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {CLIENT_COMMUNICATION_USES.map((useItem) => {
              const selectedPhone =
                validPhones.find((p) => p.usos.includes(useItem.codigo)) ??
                null;
              const selectedEmail =
                validEmails.find((c) => c.usos.includes(useItem.codigo)) ??
                null;
              const phoneSelectId = `${baseId}-use-tel-${useItem.codigo}`;
              const emailSelectId = `${baseId}-use-mail-${useItem.codigo}`;
              const hasPhones = validPhones.length > 0;
              const hasEmails = validEmails.length > 0;
              const secondaryPhones = validPhones.filter(
                (p) => p.clientKey !== primaryPhone?.clientKey,
              );
              const secondaryEmails = validEmails.filter(
                (c) => c.clientKey !== primaryEmail?.clientKey,
              );
              const phoneSelectValue =
                selectedPhone &&
                selectedPhone.clientKey !== primaryPhone?.clientKey
                  ? selectedPhone.clientKey
                  : "";
              const emailSelectValue =
                selectedEmail &&
                selectedEmail.clientKey !== primaryEmail?.clientKey
                  ? selectedEmail.clientKey
                  : "";

              const primaryPhoneText = `Principal (${
                primaryPhone
                  ? composePhoneNumber(
                      primaryPhone.prefijo,
                      primaryPhone.numeroLocal,
                    )
                  : ""
              })`;
              const selectedPhoneText =
                selectedPhone && phoneSelectValue
                  ? `${selectedPhone.tipo} · ${composePhoneNumber(
                      selectedPhone.prefijo,
                      selectedPhone.numeroLocal,
                    )}`
                  : primaryPhoneText;

              const primaryEmailText = `Principal (${primaryEmail?.correo ?? ""})`;
              const selectedEmailText =
                selectedEmail && emailSelectValue
                  ? `${selectedEmail.tipo} · ${selectedEmail.correo}`
                  : primaryEmailText;

              return (
                <div
                  key={useItem.codigo}
                  className="border-line bg-surface-raised flex flex-col gap-2.5 rounded-lg border p-3"
                >
                  <p className="text-ink text-sm font-bold">{useItem.label}</p>

                  <div className="grid grid-cols-1 gap-2.5 min-[900px]:grid-cols-12">
                    {hasPhones && (
                      <div
                        className={
                          hasEmails
                            ? "min-w-0 min-[900px]:col-span-5"
                            : "min-w-0 min-[900px]:col-span-12"
                        }
                      >
                        <label
                          htmlFor={phoneSelectId}
                          className={CLIENT_LABEL_CLASS}
                        >
                          Teléfono
                          <span className="sr-only"> para {useItem.label}</span>
                        </label>
                        <div className="relative">
                          <select
                            id={phoneSelectId}
                            value={phoneSelectValue}
                            title={selectedPhoneText}
                            disabled={disabled}
                            onChange={(e) =>
                              handlePhoneUseChange(
                                useItem.codigo,
                                e.target.value,
                              )
                            }
                            className={CLIENT_SELECT_CLASS}
                          >
                            <option value="">{primaryPhoneText}</option>
                            {secondaryPhones.map((p) => (
                              <option key={p.clientKey} value={p.clientKey}>
                                {p.tipo} ·{" "}
                                {composePhoneNumber(p.prefijo, p.numeroLocal)}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            aria-hidden="true"
                            className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
                          />
                        </div>
                      </div>
                    )}

                    {hasEmails && (
                      <div
                        className={
                          hasPhones
                            ? "min-w-0 min-[900px]:col-span-7"
                            : "min-w-0 min-[900px]:col-span-12"
                        }
                      >
                        <label
                          htmlFor={emailSelectId}
                          className={CLIENT_LABEL_CLASS}
                        >
                          Correo
                          <span className="sr-only"> para {useItem.label}</span>
                        </label>
                        <div className="relative">
                          <select
                            id={emailSelectId}
                            value={emailSelectValue}
                            title={selectedEmailText}
                            disabled={disabled}
                            onChange={(e) =>
                              handleEmailUseChange(
                                useItem.codigo,
                                e.target.value,
                              )
                            }
                            className={CLIENT_SELECT_CLASS}
                          >
                            <option value="">{primaryEmailText}</option>
                            {secondaryEmails.map((c) => (
                              <option key={c.clientKey} value={c.clientKey}>
                                {c.tipo} · {c.correo}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            aria-hidden="true"
                            className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
