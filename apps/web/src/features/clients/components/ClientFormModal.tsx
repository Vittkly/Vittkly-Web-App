"use client";

import React, { useCallback, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";
import {
  buildClientDisplayName,
  composePhoneNumber,
  createClientFormSchema,
  getDefaultDocumentTypeCode,
  normalizePhoneDigits,
  validateDocumentNumber,
  type ClientConfigCatalog,
  type ClientCustomFieldValue,
  type ClientFormValues,
  type ClientPersonType,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import {
  checkClientDuplicatesAction,
  saveClientAction,
} from "../actions/clients.actions";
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
import { ClientAddressesSection } from "./ClientAddressesSection";
import { ClientAuditLine } from "./ClientAuditLine";
import { ClientContactsSection } from "./ClientContactsSection";
import { ClientCustomFieldsSection } from "./ClientCustomFieldsSection";
import { ClientIdentificationSection } from "./ClientIdentificationSection";

export interface ClientFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  empresaId: string;
  config: ClientConfigCatalog;
  client?: ClientDetail | ClientListItem | null;
  onSaved?: (result: ClientSaveResult) => void;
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
  onSaved,
}: ClientFormModalProps) {
  const router = useRouter();
  const formId = useId();
  const titleId = useId();
  const isEditing = Boolean(client?.id);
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

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      subtitle={modalSubtitle}
      titleId={titleId}
      maxWidthClassName="min-[900px]:max-w-4xl"
      disableClose={isSaving}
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
          <div className="border-line border-b pb-3">
            <ClientAuditLine {...auditInfo} />
          </div>
        )}

        <ClientIdentificationSection
          values={values}
          config={config}
          fieldErrors={fieldErrors}
          duplicateDocument={duplicateDocument}
          disabled={isSaving}
          onPersonTypeChange={handlePersonTypeChange}
          onFieldChange={handleFieldChange}
          onDocumentBlur={() => void handleDocumentBlur()}
          registerFieldRef={registerFieldRef}
        />

        <ClientContactsSection
          telefonos={values.telefonos}
          correos={values.correos}
          config={config}
          fieldErrors={fieldErrors}
          phoneWarnings={phoneWarnings}
          disabled={isSaving}
          onTelefonosChange={(next) => handleFieldChange("telefonos", next)}
          onCorreosChange={(next) => handleFieldChange("correos", next)}
          onPhoneBlur={() => void handlePhoneBlur()}
          registerFieldRef={registerFieldRef}
        />

        <ClientAddressesSection
          direcciones={values.direcciones}
          config={config}
          fieldErrors={fieldErrors}
          disabled={isSaving}
          onDireccionesChange={(next) => handleFieldChange("direcciones", next)}
          registerFieldRef={registerFieldRef}
        />

        <ClientCustomFieldsSection
          config={config}
          customValues={values.campos_personalizados}
          notas={values.notas}
          fieldErrors={fieldErrors}
          disabled={isSaving}
          onCustomFieldChange={handleCustomFieldChange}
          onNotasChange={(val) => handleFieldChange("notas", val)}
          registerFieldRef={registerFieldRef}
        />
      </form>
    </ResponsiveModal>
  );
}
