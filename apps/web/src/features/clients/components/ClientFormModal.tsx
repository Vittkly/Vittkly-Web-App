"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Save, X } from "lucide-react";
import {
  buildClientDisplayName,
  CLIENT_SEGMENT_KEYS,
  composePhoneNumber,
  createClientFormSchema,
  getDefaultDocumentTypeCode,
  normalizePhoneDigits,
  validateDocumentNumber,
  type ClientConfigCatalog,
  type ClientCustomFieldValue,
  type ClientFormValues,
  type ClientPersonType,
  type ClientSegmentKey,
  type ClientSegmentThresholds,
  type ResolvedClientSegment,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import {
  checkClientDuplicatesAction,
  saveClientAction,
} from "../actions/clients.actions";
import { updateClientManualSegmentAction } from "../actions/client-profile.actions";
import type {
  ClientHistoryOrderItem,
  ClientHistoryQuoteItem,
} from "../services/clients-profile.repository";
import type { ClientAuditEventItem } from "../types/client-directory.types";
import type {
  ClientDetail,
  ClientDuplicateMatch,
  ClientListItem,
  ClientPhoneWarning,
  ClientSaveResult,
} from "../types/client.types";
import {
  buildEmptyClientFormValues,
  buildFormValuesFromClient,
  clearClientDraft,
  createClientDraftKey,
  loadClientDraft,
  saveClientDraft,
} from "../utils/client-format";
import { formatShortDateEsPe } from "../utils/client-format.utils";
import { ClientAddressesSection } from "./ClientAddressesSection";
import { ClientAuditLine } from "./ClientAuditLine";
import { ClientContactsSection } from "./ClientContactsSection";
import { ClientCustomFieldsSection } from "./ClientCustomFieldsSection";
import { ClientIdentificationSection } from "./ClientIdentificationSection";
import { CLIENT_LABEL_CLASS, CLIENT_SELECT_CLASS } from "./client-ui-classes";

export interface ClientFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  empresaId: string;
  config: ClientConfigCatalog;
  client?: ClientDetail | ClientListItem | null;
  segmentThresholds?: ClientSegmentThresholds;
  initialSegment?: ResolvedClientSegment | null;
  orders?: ClientHistoryOrderItem[];
  quotes?: ClientHistoryQuoteItem[];
  auditEvents?: ClientAuditEventItem[];
  readOnly?: boolean;
  onSaved?: (result: ClientSaveResult) => void;
}

interface UnifiedHistoryRow {
  id: string;
  kind: "order" | "quote";
  codigo: string;
  titulo: string;
  estado: string;
  dateIso: string;
  amount: number;
  moneda: string;
}

function formatHistoryAmount(amount: number, moneda: string): string {
  const prefix = moneda === "USD" ? "$ " : "S/ ";
  return `${prefix}${amount.toLocaleString("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getHistoryStatusClass(estado: string): string {
  const normalized = estado.toLowerCase();
  if (
    normalized === "completada" ||
    normalized === "pagada" ||
    normalized === "aprobada" ||
    normalized === "convertida"
  ) {
    return "border-success/30 bg-success-soft text-success-ink";
  }
  if (
    normalized === "cancelada" ||
    normalized === "rechazada" ||
    normalized === "vencida"
  ) {
    return "border-danger/30 bg-danger-soft text-danger-ink";
  }
  if (
    normalized === "en_progreso" ||
    normalized === "en_camino" ||
    normalized === "pendiente" ||
    normalized === "enviada"
  ) {
    return "border-warning/30 bg-warning-soft text-warning-ink";
  }
  return "border-line bg-surface-raised text-ink-muted";
}

function buildUnifiedHistory(
  orders: ReadonlyArray<ClientHistoryOrderItem>,
  quotes: ReadonlyArray<ClientHistoryQuoteItem>,
): UnifiedHistoryRow[] {
  const items: UnifiedHistoryRow[] = [
    ...orders.map((o) => ({
      id: `order-${o.id}`,
      kind: "order" as const,
      codigo: o.codigo,
      titulo: o.titulo || "Orden de trabajo",
      estado: o.estado,
      dateIso: o.completadoEn || o.fechaProgramada,
      amount: o.montoTotal,
      moneda: o.moneda,
    })),
    ...quotes.map((q) => ({
      id: `quote-${q.id}`,
      kind: "quote" as const,
      codigo: q.codigo,
      titulo: q.titulo || "Cotización",
      estado: q.estado,
      dateIso: q.fechaEmision,
      amount: q.total,
      moneda: q.moneda,
    })),
  ];

  return items.sort((a, b) => {
    const msA = new Date(a.dateIso).getTime();
    const msB = new Date(b.dateIso).getTime();
    const safeA = Number.isNaN(msA) ? 0 : msA;
    const safeB = Number.isNaN(msB) ? 0 : msB;
    return safeB - safeA;
  });
}

const NETWORK_ERROR_MESSAGE =
  "No se pudo guardar: revisa tu conexión. Tus datos siguen aquí.";

export function ClientFormModal(props: ClientFormModalProps) {
  const { isOpen, client } = props;
  if (!isOpen) return null;
  return <ClientFormModalInner key={client?.id ?? "new-client"} {...props} />;
}

function ClientFormModalInner({
  isOpen,
  onClose,
  empresaId,
  config,
  client,
  segmentThresholds,
  initialSegment,
  orders = [],
  quotes = [],
  auditEvents = [],
  readOnly = false,
  onSaved,
}: ClientFormModalProps) {
  const router = useRouter();
  const formId = useId();
  const titleId = useId();
  const segmentSelectId = useId();
  const auditModalTitleId = useId();
  const [isAuditHistoryOpen, setIsAuditHistoryOpen] = useState(false);
  const isEditing = Boolean(client?.id);
  const initialSegmentValue = initialSegment?.isManual
    ? initialSegment.key
    : "auto";
  const [selectedSegment, setSelectedSegment] =
    useState<string>(initialSegmentValue);
  const draftKey = createClientDraftKey(empresaId, client?.id);

  const buildBaseValues = () =>
    client
      ? buildFormValuesFromClient(client, config)
      : buildEmptyClientFormValues(config);

  const [initialState] = useState<{
    values: ClientFormValues;
    recoveredDraft: boolean;
  }>(() => {
    const draft = loadClientDraft(draftKey);
    if (draft && typeof draft === "object") {
      return { values: draft, recoveredDraft: true };
    }
    return { values: buildBaseValues(), recoveredDraft: false };
  });

  const [values, setValues] = useState<ClientFormValues>(initialState.values);
  const [recoveredDraft, setRecoveredDraft] = useState<boolean>(
    initialState.recoveredDraft,
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [duplicateDocument, setDuplicateDocument] =
    useState<ClientDuplicateMatch | null>(null);
  const [phoneWarnings, setPhoneWarnings] = useState<ClientPhoneWarning[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isNetworkError, setIsNetworkError] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!isAuditHistoryOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setIsAuditHistoryOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isAuditHistoryOpen]);

  const fieldRefs = useRef<Record<string, HTMLElement | null>>({});

  const registerFieldRef = useCallback(
    (key: string, el: HTMLElement | null) => {
      if (el) {
        fieldRefs.current[key] = el;
      } else {
        delete fieldRefs.current[key];
      }
    },
    [],
  );

  const focusField = useCallback((key: string) => {
    setTimeout(() => {
      const el = fieldRefs.current[key];
      if (!el) return;
      el.focus();
      if (typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ block: "center" });
      }
    }, 0);
  }, []);

  const handleFieldChange = <K extends keyof ClientFormValues>(
    field: K,
    value: ClientFormValues[K],
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (field === "documento_numero" || field === "documento_tipo") {
      setDuplicateDocument(null);
    }
    setFieldErrors((prev) => {
      const key = String(field);
      const next = { ...prev };
      let changed = false;
      for (const errKey of Object.keys(next)) {
        if (errKey === key || errKey.startsWith(`${key}.`)) {
          delete next[errKey];
          changed = true;
        }
      }
      if (field === "documento_tipo" && "documento_numero" in next) {
        delete next.documento_numero;
        changed = true;
      }
      return changed ? next : prev;
    });
    if (submitError) {
      setSubmitError(null);
      setIsNetworkError(false);
    }
  };

  const handlePersonTypeChange = (nextType: ClientPersonType) => {
    setValues((prev) => {
      const shouldSwitchDocType = !prev.documento_numero.trim();
      return {
        ...prev,
        tipo_persona: nextType,
        documento_tipo: shouldSwitchDocType
          ? getDefaultDocumentTypeCode(nextType, config.tipos_documento)
          : prev.documento_tipo,
      };
    });
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.nombres;
      delete next.apellidos;
      delete next.razon_social;
      return next;
    });
  };

  const handleCustomFieldChange = (
    code: string,
    val: ClientCustomFieldValue,
  ) => {
    setValues((prev) => ({
      ...prev,
      campos_personalizados: {
        ...prev.campos_personalizados,
        [code]: val,
      },
    }));
    const errorKey = `campos_personalizados.${code}`;
    setFieldErrors((prev) => {
      if (!prev[errorKey]) return prev;
      const next = { ...prev };
      delete next[errorKey];
      return next;
    });
  };

  const handleDocumentBlur = async () => {
    const trimmed = values.documento_numero.trim();
    if (!trimmed) {
      setDuplicateDocument(null);
      return;
    }

    const docDef = config.tipos_documento.find(
      (d) => d.codigo.toUpperCase() === values.documento_tipo.toUpperCase(),
    );
    const localError = validateDocumentNumber(trimmed, docDef);
    if (localError) {
      setFieldErrors((prev) => ({ ...prev, documento_numero: localError }));
      setDuplicateDocument(null);
      return;
    }

    setFieldErrors((prev) => {
      if (!prev.documento_numero) return prev;
      const next = { ...prev };
      delete next.documento_numero;
      return next;
    });

    try {
      const res = await checkClientDuplicatesAction({
        documentNumber: trimmed,
        excludeClientId: client?.id,
      });
      setDuplicateDocument(res.duplicateDocument);
    } catch {
      // Ignore silent pre-check errors
    }
  };

  const handlePhoneBlur = async () => {
    const checkTargets = values.telefonos
      .map((p) => ({
        clientKey: p.clientKey,
        numero: composePhoneNumber(p.prefijo, p.numeroLocal),
      }))
      .filter((p) => normalizePhoneDigits(p.numero).length >= 6);

    if (checkTargets.length === 0) {
      setPhoneWarnings([]);
      return;
    }

    try {
      const res = await checkClientDuplicatesAction({
        phones: checkTargets,
        excludeClientId: client?.id,
      });
      setPhoneWarnings(res.phoneWarnings);
    } catch {
      // Ignore silent pre-check errors
    }
  };

  const handleDiscardDraft = () => {
    clearClientDraft(draftKey);
    setValues(buildBaseValues());
    setRecoveredDraft(false);
    setFieldErrors({});
    setDuplicateDocument(null);
    setSubmitError(null);
    setIsNetworkError(false);
  };

  const performSave = async () => {
    if (readOnly) return;
    setSubmitError(null);
    setIsNetworkError(false);

    const schema = createClientFormSchema(config);
    const parsed = schema.safeParse(values);

    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join(".");
        if (!errors[key]) {
          errors[key] = issue.message;
        }
      }
      setFieldErrors(errors);
      setSubmitError("Revisa los campos marcados.");
      const firstKey = Object.keys(errors)[0];
      if (firstKey) focusField(firstKey);
      return;
    }

    if (duplicateDocument) {
      setSubmitError("Revisa los campos marcados.");
      focusField("documento_numero");
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      saveClientDraft(draftKey, values);
      setSubmitError(NETWORK_ERROR_MESSAGE);
      setIsNetworkError(true);
      return;
    }

    setIsSaving(true);
    try {
      const result = await saveClientAction(parsed.data);

      if (result.duplicateDocument) {
        setDuplicateDocument(result.duplicateDocument);
        setFieldErrors((prev) => ({
          ...prev,
          documento_numero:
            result.fieldErrors?.documento_numero ||
            `Ya existe un cliente con ese ${result.duplicateDocument?.documento_tipo || values.documento_tipo}: ${result.duplicateDocument?.nombre_completo}.`,
        }));
        setSubmitError("Revisa los campos marcados.");
        focusField("documento_numero");
        return;
      }

      if (!result.success) {
        if (result.fieldErrors && Object.keys(result.fieldErrors).length > 0) {
          setFieldErrors(result.fieldErrors);
          const firstKey = Object.keys(result.fieldErrors)[0];
          if (firstKey) focusField(firstKey);
        }
        setSubmitError(result.error || "Ocurrió un error al guardar.");
        return;
      }

      const targetId = result.clienteId ?? client?.id;
      if (
        isEditing &&
        targetId &&
        initialSegment &&
        segmentThresholds &&
        selectedSegment !== initialSegmentValue
      ) {
        const nextManual: ClientSegmentKey | null =
          selectedSegment === "auto"
            ? null
            : (selectedSegment as ClientSegmentKey);
        const segRes = await updateClientManualSegmentAction({
          clientId: targetId,
          segmentoManual: nextManual,
        });
        if (!segRes.ok) {
          saveClientDraft(draftKey, values);
          setSubmitError(
            `Se guardaron los datos del cliente, pero no se pudo actualizar el segmento: ${segRes.error}`,
          );
          return;
        }
      }

      clearClientDraft(draftKey);
      setRecoveredDraft(false);
      onSaved?.(result);
      onClose();
      router.refresh();
    } catch {
      saveClientDraft(draftKey, values);
      setSubmitError(NETWORK_ERROR_MESSAGE);
      setIsNetworkError(true);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void performSave();
  };

  const liveName = buildClientDisplayName(values);
  const historyItems = isEditing ? buildUnifiedHistory(orders, quotes) : [];
  const modalTitle = isEditing
    ? liveName || client?.nombre_completo || "Cliente"
    : liveName || "Nuevo cliente";
  const modalSubtitle = isEditing
    ? `Registrado el ${client?.registrado_fecha_corta ?? ""}`
    : "Se podrá elegir al armar una cotización.";

  const auditInfo =
    client && "creado_por_nombre" in client
      ? {
          creadoPorNombre: client.creado_por_nombre,
          creadoEnFormatted: client.creado_en_formatted,
          actualizadoPorNombre: client.actualizado_por_nombre,
          actualizadoEnFormatted: client.actualizado_en_formatted,
          fueEditado: client.fue_editado,
        }
      : client
        ? {
            creadoPorNombre: client.creado_por?.nombre ?? null,
            creadoEnFormatted: client.creado_en_formatted,
            actualizadoPorNombre: client.actualizado_por?.nombre ?? null,
            actualizadoEnFormatted: client.actualizado_en_formatted,
            fueEditado: client.fue_editado,
          }
        : null;

  const resolvedAuditEvents: ClientAuditEventItem[] =
    auditEvents.length > 0
      ? auditEvents
      : auditInfo?.creadoPorNombre
        ? [
            ...(auditInfo.fueEditado
              ? [
                  {
                    id: "fallback-edited",
                    actorNombre:
                      auditInfo.actualizadoPorNombre ||
                      auditInfo.creadoPorNombre,
                    accion: "Editado",
                    resumen: "Última actualización registrada",
                    camposModificados: [],
                    creadoEnFormatted: auditInfo.actualizadoEnFormatted,
                  },
                ]
              : []),
            {
              id: "fallback-created",
              actorNombre: auditInfo.creadoPorNombre,
              accion: "Creado",
              resumen: "Cliente creado",
              camposModificados: [],
              creadoEnFormatted: auditInfo.creadoEnFormatted,
            },
          ]
        : [];

  return (
    <>
      <ResponsiveModal
        isOpen={isOpen}
        onClose={onClose}
        title={modalTitle}
        subtitle={modalSubtitle}
        titleId={titleId}
        maxWidthClassName="min-[900px]:max-w-4xl"
        disableClose={isSaving || isAuditHistoryOpen}
        footer={
          <div className="flex flex-col gap-3">
            {submitError && (
              <FeedbackBanner
                variant="danger"
                message={submitError}
                action={
                  isNetworkError ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      disabled={isSaving}
                      onClick={() => void performSave()}
                    >
                      Reintentar
                    </Button>
                  ) : undefined
                }
              />
            )}

            {!readOnly && (
              <Button
                type="submit"
                form={formId}
                variant="primary"
                className="min-h-11 w-full min-[900px]:w-auto min-[900px]:self-start"
                loading={isSaving}
                loadingText="Guardando…"
              >
                <Save className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{isEditing ? "Guardar cambios" : "Guardar cliente"}</span>
              </Button>
            )}
          </div>
        }
      >
        <form
          id={formId}
          noValidate
          onSubmit={handleSubmit}
          className="flex flex-col gap-6"
        >
          {recoveredDraft && (
            <FeedbackBanner
              variant="info"
              message="Recuperamos un borrador sin guardar."
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  disabled={isSaving}
                  onClick={handleDiscardDraft}
                >
                  Descartar
                </Button>
              }
            />
          )}

          {isEditing && auditInfo && (
            <ClientAuditLine
              {...auditInfo}
              onOpenAuditHistory={() => setIsAuditHistoryOpen(true)}
            />
          )}

          <ClientIdentificationSection
            values={values}
            config={config}
            fieldErrors={fieldErrors}
            duplicateDocument={duplicateDocument}
            disabled={isSaving || readOnly}
            onPersonTypeChange={handlePersonTypeChange}
            onFieldChange={handleFieldChange}
            onDocumentBlur={() => void handleDocumentBlur()}
            registerFieldRef={registerFieldRef}
          />

          {isEditing && segmentThresholds && initialSegment && (
            <div className="min-w-0">
              <label htmlFor={segmentSelectId} className={CLIENT_LABEL_CLASS}>
                Segmento
              </label>
              <div className="relative">
                <select
                  id={segmentSelectId}
                  value={selectedSegment}
                  disabled={isSaving || readOnly}
                  onChange={(e) => setSelectedSegment(e.target.value)}
                  className={CLIENT_SELECT_CLASS}
                >
                  <option value="auto">Automático (según sus compras)</option>
                  {CLIENT_SEGMENT_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {segmentThresholds[key].nombre}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
                />
              </div>
              <p className="text-ink-muted mt-1 text-xs">
                Si eliges uno, se queda fijo aunque cambien sus compras.
                «Automático» lo calcula la plataforma.
              </p>
            </div>
          )}

          <ClientContactsSection
            telefonos={values.telefonos}
            correos={values.correos}
            config={config}
            fieldErrors={fieldErrors}
            phoneWarnings={phoneWarnings}
            disabled={isSaving || readOnly}
            onTelefonosChange={(next) => handleFieldChange("telefonos", next)}
            onCorreosChange={(next) => handleFieldChange("correos", next)}
            onPhoneBlur={() => void handlePhoneBlur()}
            registerFieldRef={registerFieldRef}
          />

          <ClientAddressesSection
            direcciones={values.direcciones}
            config={config}
            fieldErrors={fieldErrors}
            disabled={isSaving || readOnly}
            onDireccionesChange={(next) =>
              handleFieldChange("direcciones", next)
            }
            registerFieldRef={registerFieldRef}
          />

          <ClientCustomFieldsSection
            config={config}
            customValues={values.campos_personalizados}
            notas={values.notas}
            fieldErrors={fieldErrors}
            disabled={isSaving || readOnly}
            onCustomFieldChange={handleCustomFieldChange}
            onNotasChange={(val) => handleFieldChange("notas", val)}
            registerFieldRef={registerFieldRef}
          />

          {isEditing && (
            <section
              aria-label="Cotizaciones y órdenes"
              className="border-line mt-4 space-y-3 border-t pt-4"
            >
              <h3 className="text-ink text-sm font-bold tabular-nums">
                Cotizaciones y órdenes ({historyItems.length})
              </h3>

              {historyItems.length === 0 ? (
                <p className="border-line bg-surface-sunken text-ink-muted rounded-lg border px-3 py-3 text-xs">
                  Todavía no hay cotizaciones ni órdenes registradas.
                </p>
              ) : (
                <ul className="space-y-2">
                  {historyItems.map((item) => (
                    <li
                      key={item.id}
                      className="bg-surface-sunken border-line flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-primary-ink font-mono text-xs font-bold">
                            {item.codigo}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${getHistoryStatusClass(item.estado)}`}
                          >
                            {item.estado.replace(/_/g, " ")}
                          </span>
                        </div>
                        <p className="text-ink-muted truncate text-xs">
                          <span className="tabular-nums">
                            {formatShortDateEsPe(item.dateIso)}
                          </span>
                          {" · "}
                          <span className="text-ink font-medium">
                            {item.titulo}
                          </span>
                        </p>
                      </div>
                      <span className="text-ink shrink-0 font-mono text-xs font-bold tabular-nums">
                        {formatHistoryAmount(item.amount, item.moneda)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </form>
      </ResponsiveModal>

      {isAuditHistoryOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={auditModalTitleId}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsAuditHistoryOpen(false);
            }
          }}
          className="bg-ink/50 fixed inset-0 z-[60] flex items-center justify-center p-4 backdrop-blur-xs"
        >
          <div className="bg-surface-raised border-line shadow-2 flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border">
            <div className="border-line flex items-start justify-between gap-3 border-b px-5 py-4">
              <div className="min-w-0 flex-1">
                <h2
                  id={auditModalTitleId}
                  className="text-ink font-sans text-base font-extrabold tracking-tight"
                >
                  Historial de cambios
                </h2>
                <p className="text-ink-muted mt-0.5 truncate text-xs">
                  {modalTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAuditHistoryOpen(false)}
                aria-label="Cerrar historial de cambios"
                className="text-ink-muted hover:text-ink hover:bg-surface-sunken flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-xl transition-colors"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {auditInfo?.creadoPorNombre ? (
                <p className="text-ink-muted text-xs">
                  Creado por{" "}
                  <strong className="text-ink font-semibold">
                    {auditInfo.creadoPorNombre}
                  </strong>{" "}
                  ·{" "}
                  <span className="tabular-nums">
                    {auditInfo.creadoEnFormatted}
                  </span>
                </p>
              ) : (
                <p className="text-ink-muted text-xs">
                  Sin registro de quién lo creó (es anterior a esta función).
                </p>
              )}

              {resolvedAuditEvents.length === 0 ? (
                <p className="border-line bg-surface-sunken text-ink-muted rounded-lg border px-3.5 py-3 text-xs">
                  Todavía no hay cambios registrados en el historial.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {resolvedAuditEvents.map((event) => (
                    <li
                      key={event.id}
                      className="bg-surface-sunken border-line space-y-1 rounded-lg border px-3.5 py-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-ink font-semibold">
                          {event.actorNombre}
                        </span>
                        <span className="text-ink-muted tabular-nums">
                          {event.creadoEnFormatted}
                        </span>
                      </div>
                      <p className="text-ink-muted text-xs">{event.resumen}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-line flex justify-end border-t px-5 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-10 px-4"
                onClick={() => setIsAuditHistoryOpen(false)}
              >
                Cerrar
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
