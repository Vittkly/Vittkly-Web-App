"use client";

import React, {
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { CLIENT_PHONE_PREFIXES } from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import type { AvisoItem } from "@/features/dashboard/services/avisos.service";
import {
  loadCrmAvisoQuickFixAction,
  quickFixClientOriginAction,
  quickFixClientPhoneAction,
  quickFixObsoleteCatalogValueAction,
  type CrmAvisoAffectedClient,
  type CrmAvisoQuickFixBundle,
} from "../actions/client-avisos.actions";

export interface ClientAvisoQuickFixModalProps {
  aviso: AvisoItem | null;
  empresaId: string;
  onClose: () => void;
  onUpdated: () => void;
}

const INPUT_BASE_CLASS =
  "border-line bg-surface-raised text-ink placeholder:text-ink-muted focus:border-primary focus:ring-primary/20 focus-visible:outline-focus min-h-11 min-w-0 rounded-lg border px-3 text-sm transition-colors focus:ring-2 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10";

const SELECT_BASE_CLASS =
  "border-line bg-surface-raised text-ink focus:border-primary focus:ring-primary/20 focus-visible:outline-focus min-h-11 min-w-0 cursor-pointer rounded-lg border px-2.5 text-sm transition-colors focus:ring-2 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10";

const SELECT_CLASS = `${SELECT_BASE_CLASS} w-full`;

export const NO_PHONE_UPDATED_EVENT = "vittkly:no-phone-updated";

function getNoPhoneStorageKey(empresaId: string): string {
  return `vittkly_no_phone_clients_${empresaId || "default"}`;
}

export function readNoPhoneIds(empresaId: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getNoPhoneStorageKey(empresaId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

function persistNoPhoneIds(empresaId: string, ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getNoPhoneStorageKey(empresaId),
      JSON.stringify(ids),
    );
    window.dispatchEvent(new CustomEvent(NO_PHONE_UPDATED_EVENT));
  } catch {
    // Ignorar errores en modo privado restringido
  }
}

export function adjustAvisosForNoPhoneClients(
  avisos: AvisoItem[],
  noPhoneIds: ReadonlySet<string>,
): AvisoItem[] {
  if (noPhoneIds.size === 0) return avisos;

  const result: AvisoItem[] = [];
  for (const aviso of avisos) {
    if (
      aviso.actionKind !== "crm_missing_phone" ||
      !Array.isArray(aviso.meta?.affectedClients)
    ) {
      result.push(aviso);
      continue;
    }

    const remaining = aviso.meta.affectedClients.filter(
      (c) => !noPhoneIds.has(c.id),
    );
    if (remaining.length === 0) {
      continue;
    }

    const n = remaining.length;
    const names = remaining.slice(0, 3).map((c) => c.nombre);
    const extra = n - names.length;
    const namesPart =
      extra > 0 ? `${names.join(", ")} y ${extra} más` : names.join(", ");

    result.push({
      ...aviso,
      count: n,
      title:
        n === 1
          ? "1 cliente activo sin celular válido"
          : `${n} clientes activos sin celular válido`,
      description: `${namesPart}. Toca para ver la lista y completar el número.`,
      meta: {
        ...aviso.meta,
        affectedClients: remaining,
      },
    });
  }

  return result;
}

export function useNoPhoneClientIds(empresaId: string): ReadonlySet<string> {
  const raw = useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === "undefined") return () => {};
      window.addEventListener(NO_PHONE_UPDATED_EVENT, onStoreChange);
      window.addEventListener("storage", onStoreChange);
      return () => {
        window.removeEventListener(NO_PHONE_UPDATED_EVENT, onStoreChange);
        window.removeEventListener("storage", onStoreChange);
      };
    },
    () => JSON.stringify(readNoPhoneIds(empresaId)),
    () => "[]",
  );

  return useMemo(() => {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed)
        ? new Set(parsed.filter((id): id is string => typeof id === "string"))
        : new Set<string>();
    } catch {
      return new Set<string>();
    }
  }, [raw]);
}

interface PhoneDraft {
  prefijo: string;
  numeroLocal: string;
}

export function ClientAvisoQuickFixModal({
  aviso,
  empresaId,
  onClose,
  onUpdated,
}: ClientAvisoQuickFixModalProps) {
  if (!aviso?.actionKind) return null;

  return (
    <ClientAvisoQuickFixModalContent
      key={`${empresaId}-${aviso.id}`}
      aviso={aviso}
      empresaId={empresaId}
      onClose={onClose}
      onUpdated={onUpdated}
    />
  );
}

function ClientAvisoQuickFixModalContent({
  aviso,
  empresaId,
  onClose,
  onUpdated,
}: {
  aviso: AvisoItem;
  empresaId: string;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const titleId = useId();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [bundle, setBundle] = useState<CrmAvisoQuickFixBundle | null>(null);
  const [clients, setClients] = useState<CrmAvisoAffectedClient[]>([]);

  const [phoneDrafts, setPhoneDrafts] = useState<Record<string, PhoneDraft>>(
    {},
  );
  const [selectDrafts, setSelectDrafts] = useState<Record<string, string>>({});
  const [bulkValue, setBulkValue] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [applyingAll, setApplyingAll] = useState(false);
  const [noPhoneIds, setNoPhoneIds] = useState<string[]>(() =>
    readNoPhoneIds(empresaId),
  );
  const [showNoPhoneList, setShowNoPhoneList] = useState(false);

  const isOpen = true;
  const actionKind = aviso.actionKind;
  const avisoMeta = aviso.meta;

  useEffect(() => {
    if (!actionKind) return;

    let cancelled = false;

    void loadCrmAvisoQuickFixAction(actionKind, avisoMeta).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setLoadError(res.error);
        setBundle(null);
        setClients([]);
        return;
      }

      const data = res.data;
      setBundle(data);
      setClients(data.clients);

      const defaultOpt = data.options[0]?.codigo ?? "";
      const initialPhones: Record<string, PhoneDraft> = {};
      const initialSelects: Record<string, string> = {};
      for (const c of data.clients) {
        initialPhones[c.id] = { prefijo: "+51", numeroLocal: "" };
        initialSelects[c.id] = defaultOpt;
      }
      setPhoneDrafts(initialPhones);
      setSelectDrafts(initialSelects);
      setBulkValue(defaultOpt);
    });

    return () => {
      cancelled = true;
    };
  }, [actionKind, avisoMeta]);

  const activeClients = useMemo(() => {
    if (bundle?.kind !== "crm_missing_phone") return clients;
    const hiddenSet = new Set(noPhoneIds);
    return clients.filter((c) => !hiddenSet.has(c.id));
  }, [bundle?.kind, clients, noPhoneIds]);

  const markedNoPhoneClients = useMemo(() => {
    if (bundle?.kind !== "crm_missing_phone") return [];
    const hiddenSet = new Set(noPhoneIds);
    return clients.filter((c) => hiddenSet.has(c.id));
  }, [bundle?.kind, clients, noPhoneIds]);

  const handleMarkNoPhone = (clienteId: string) => {
    if (noPhoneIds.includes(clienteId)) return;
    const next = [...noPhoneIds, clienteId];
    setNoPhoneIds(next);
    persistNoPhoneIds(empresaId, next);
  };

  const handleRestoreNoPhone = (clienteId: string) => {
    const next = noPhoneIds.filter((id) => id !== clienteId);
    setNoPhoneIds(next);
    persistNoPhoneIds(empresaId, next);
  };

  const handleSavePhone = async (client: CrmAvisoAffectedClient) => {
    const draft = phoneDrafts[client.id] ?? { prefijo: "+51", numeroLocal: "" };
    setActionError(null);
    setSuccessMsg(null);
    setSavingId(client.id);

    const res = await quickFixClientPhoneAction({
      clienteId: client.id,
      prefijo: draft.prefijo,
      numeroLocal: draft.numeroLocal,
    });
    setSavingId(null);

    if (!res.ok) {
      setActionError(res.error);
      return;
    }

    setClients((prev) => prev.filter((c) => c.id !== client.id));
    setSuccessMsg(`Celular actualizado para ${client.nombreCompleto}.`);
    onUpdated();
  };

  const handleSaveOrigin = async (client: CrmAvisoAffectedClient) => {
    const origenCodigo = selectDrafts[client.id] ?? "";
    if (!origenCodigo) {
      setActionError("Selecciona un origen válido.");
      return;
    }

    setActionError(null);
    setSuccessMsg(null);
    setSavingId(client.id);

    const res = await quickFixClientOriginAction({
      clienteId: client.id,
      origenCodigo,
    });
    setSavingId(null);

    if (!res.ok) {
      setActionError(res.error);
      return;
    }

    setClients((prev) => prev.filter((c) => c.id !== client.id));
    setSuccessMsg(`Origen actualizado para ${client.nombreCompleto}.`);
    onUpdated();
  };

  const handleSaveObsoleteSingle = async (client: CrmAvisoAffectedClient) => {
    if (!bundle?.catalogSection || !bundle.obsoleteValue) return;
    const newValue = selectDrafts[client.id] ?? "";
    if (!newValue) {
      setActionError("Selecciona una opción activa.");
      return;
    }

    setActionError(null);
    setSuccessMsg(null);
    setSavingId(client.id);

    const res = await quickFixObsoleteCatalogValueAction({
      catalogSection: bundle.catalogSection,
      oldValue: bundle.obsoleteValue,
      newValue,
      clienteIds: [client.id],
    });
    setSavingId(null);

    if (!res.ok) {
      setActionError(res.error);
      return;
    }

    setClients((prev) => prev.filter((c) => c.id !== client.id));
    setSuccessMsg(`Valor actualizado para ${client.nombreCompleto}.`);
    onUpdated();
  };

  const handleApplyAllObsolete = async () => {
    if (!bundle?.catalogSection || !bundle.obsoleteValue) return;
    if (!bulkValue) {
      setActionError("Selecciona una opción activa para aplicar a todos.");
      return;
    }
    const targetIds = activeClients.map((c) => c.id);
    if (targetIds.length === 0) return;

    setActionError(null);
    setSuccessMsg(null);
    setApplyingAll(true);

    const res = await quickFixObsoleteCatalogValueAction({
      catalogSection: bundle.catalogSection,
      oldValue: bundle.obsoleteValue,
      newValue: bulkValue,
      clienteIds: targetIds,
    });
    setApplyingAll(false);

    if (!res.ok) {
      setActionError(res.error);
      return;
    }

    setClients([]);
    setSuccessMsg(
      `Se actualizaron ${res.updatedCount} cliente(s) correctamente.`,
    );
    onUpdated();
  };

  const isMissingPhoneKind =
    (bundle?.kind ?? aviso?.actionKind) === "crm_missing_phone";
  const modalTitle = isMissingPhoneKind
    ? "Clientes sin celular"
    : (bundle?.title ?? aviso?.title ?? "Corrección rápida");
  const modalSubtitle = isMissingPhoneKind
    ? `${activeClients.length} cliente(s) activo(s) no tienen un celular válido. Escribe el número con su país (por defecto Perú +51) y guarda.`
    : (bundle?.subtitle ?? aviso?.description);

  const renderFooter = () => {
    const isMissingPhone = bundle?.kind === "crm_missing_phone";
    const isAtRisk = bundle?.kind === "crm_at_risk";

    return (
      <div className="flex flex-col gap-3">
        {isMissingPhone && markedNoPhoneClients.length > 0 && (
          <div className="border-line bg-surface-sunken rounded-xl border p-3">
            <button
              type="button"
              onClick={() => setShowNoPhoneList((prev) => !prev)}
              aria-expanded={showNoPhoneList}
              className="text-ink flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 text-left text-xs font-bold"
            >
              <span>
                Marcados como «No tiene» ({markedNoPhoneClients.length})
              </span>
              {showNoPhoneList ? (
                <ChevronUp className="text-ink-muted h-4 w-4 shrink-0" />
              ) : (
                <ChevronDown className="text-ink-muted h-4 w-4 shrink-0" />
              )}
            </button>
            {showNoPhoneList && (
              <div className="border-line mt-2 flex flex-col gap-2 border-t pt-2.5">
                {markedNoPhoneClients.map((client) => (
                  <div
                    key={client.id}
                    className="border-line bg-surface-raised flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
                  >
                    <span className="text-ink min-w-0 truncate text-xs font-semibold">
                      {client.nombreCompleto}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRestoreNoPhone(client.id)}
                      className="border-line bg-surface-sunken text-primary-ink hover:border-primary inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold transition-colors"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Volver a avisar</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-ink-muted text-[11px] leading-relaxed">
            {isMissingPhone
              ? "Los clientes marcados como «No tiene» dejan de aparecer en este aviso en este navegador."
              : "Los cambios se guardan al instante en la ficha del cliente."}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isAtRisk && (
              <Link
                href="/dashboard/clientes?segmento=en_riesgo"
                onClick={onClose}
                className="bg-primary text-on-primary hover:bg-primary-hover inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors"
              >
                <span>Ver todos en Clientes</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              className="min-h-11"
            >
              Cerrar
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      subtitle={modalSubtitle}
      titleId={titleId}
      maxWidthClassName="min-[900px]:max-w-2xl"
      footer={renderFooter()}
    >
      <div className="flex flex-col gap-3">
        {loading && (
          <div className="text-ink-muted flex min-h-40 flex-col items-center justify-center gap-2 text-xs font-semibold">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Cargando clientes afectados...</span>
          </div>
        )}

        {!loading && loadError && (
          <FeedbackBanner variant="danger" role="alert">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{loadError}</span>
            </div>
          </FeedbackBanner>
        )}

        {!loading && !loadError && actionError && (
          <FeedbackBanner variant="danger" role="alert">
            {actionError}
          </FeedbackBanner>
        )}

        {!loading && !loadError && successMsg && (
          <FeedbackBanner variant="success" role="status">
            {successMsg}
          </FeedbackBanner>
        )}

        {!loading &&
          !loadError &&
          bundle &&
          !bundle.canEdit &&
          bundle.kind !== "crm_at_risk" && (
            <FeedbackBanner variant="warning" role="status">
              Modo solo lectura: no tienes permisos para editar clientes en esta
              empresa.
            </FeedbackBanner>
          )}

        {!loading &&
          !loadError &&
          bundle?.kind === "crm_obsolete_catalog" &&
          bundle.canEdit &&
          activeClients.length > 1 && (
            <div className="border-line bg-surface-raised flex flex-col gap-2.5 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <label
                htmlFor={`${titleId}-bulk-select`}
                className="text-ink shrink-0 text-xs font-bold"
              >
                Reemplazar todos por
              </label>
              <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                <select
                  id={`${titleId}-bulk-select`}
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  disabled={applyingAll}
                  className={`${SELECT_CLASS} sm:max-w-xs`}
                >
                  {bundle.options.map((opt) => (
                    <option key={opt.codigo} value={opt.codigo}>
                      {opt.nombre}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  onClick={() => void handleApplyAllObsolete()}
                  loading={applyingAll}
                  disabled={!bulkValue || applyingAll}
                  className="min-h-11 shrink-0"
                >
                  Aplicar a todos
                </Button>
              </div>
            </div>
          )}

        {!loading && !loadError && bundle && activeClients.length === 0 && (
          <div className="border-line bg-surface-sunken rounded-xl border p-6 text-center">
            <p className="text-ink text-sm font-bold">
              No quedan clientes pendientes en este aviso.
            </p>
            <p className="text-ink-muted mt-1 text-xs">
              Puedes cerrar esta ventana o revisar la lista de Clientes.
            </p>
          </div>
        )}

        {!loading &&
          !loadError &&
          bundle &&
          activeClients.map((client) => {
            const isSaving = savingId === client.id;
            const phoneDraft = phoneDrafts[client.id] ?? {
              prefijo: "+51",
              numeroLocal: "",
            };
            const selectedValue =
              selectDrafts[client.id] ?? bundle.options[0]?.codigo ?? "";
            const obsoleteBadgeText =
              client.currentValue ??
              bundle.obsoleteLabel ??
              bundle.obsoleteValue ??
              "Obsoleto";

            return (
              <div
                key={client.id}
                className="bg-surface-sunken border-line flex flex-col gap-3 rounded-xl border p-3.5"
              >
                {bundle.kind === "crm_missing_phone" ? (
                  <>
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <p className="text-ink text-sm font-bold">
                          {client.nombreCompleto}
                        </p>
                        <p className="text-ink-muted mt-0.5 text-xs">
                          {client.telefono
                            ? `Registrado: ${client.telefono}`
                            : "Sin celular válido registrado"}
                        </p>
                      </div>

                      <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                        <select
                          aria-label={`Prefijo para ${client.nombreCompleto}`}
                          value={phoneDraft.prefijo}
                          disabled={!bundle.canEdit || isSaving}
                          onChange={(e) =>
                            setPhoneDrafts((prev) => ({
                              ...prev,
                              [client.id]: {
                                ...phoneDraft,
                                prefijo: e.target.value,
                              },
                            }))
                          }
                          className={`${SELECT_BASE_CLASS} w-32 shrink-0`}
                        >
                          {CLIENT_PHONE_PREFIXES.map((p) => (
                            <option key={p.code} value={p.code}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="tel"
                          inputMode="tel"
                          aria-label={`Celular para ${client.nombreCompleto}`}
                          placeholder="987 654 321"
                          value={phoneDraft.numeroLocal}
                          disabled={!bundle.canEdit || isSaving}
                          onChange={(e) =>
                            setPhoneDrafts((prev) => ({
                              ...prev,
                              [client.id]: {
                                ...phoneDraft,
                                numeroLocal: e.target.value,
                              },
                            }))
                          }
                          className={`${INPUT_BASE_CLASS} flex-1 tabular-nums sm:w-44 sm:flex-none`}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      {bundle.canEdit && (
                        <Button
                          type="button"
                          onClick={() => void handleSavePhone(client)}
                          loading={isSaving}
                          disabled={isSaving}
                          className="min-h-11 sm:min-h-9"
                        >
                          Guardar
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleMarkNoPhone(client.id)}
                        disabled={isSaving}
                        className="text-primary-ink hover:text-primary inline-flex min-h-11 cursor-pointer items-center gap-1 text-xs font-semibold transition-colors hover:underline disabled:opacity-50 sm:min-h-9"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>No tiene</span>
                      </button>
                      <Link
                        href={`/dashboard/clientes?cliente=${encodeURIComponent(client.id)}`}
                        onClick={onClose}
                        className="text-primary-ink hover:text-primary inline-flex min-h-11 items-center gap-1 text-xs font-semibold transition-colors hover:underline sm:min-h-9"
                      >
                        <span>Ver ficha</span>
                      </Link>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-ink text-sm font-bold">
                          {client.nombreCompleto}
                        </p>
                        {bundle.kind === "crm_obsolete_catalog" && (
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="bg-warning-soft text-warning-ink border-warning/30 inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold">
                              {obsoleteBadgeText}
                            </span>
                          </div>
                        )}
                        {bundle.kind === "crm_at_risk" && (
                          <p className="text-ink-muted mt-0.5 text-xs">
                            {[
                              client.telefono ?? "Sin teléfono",
                              client.segmentoLabel ?? "En riesgo",
                            ].join(" · ")}
                          </p>
                        )}
                      </div>

                      <Link
                        href={`/dashboard/clientes?cliente=${encodeURIComponent(client.id)}`}
                        onClick={onClose}
                        className="text-primary-ink hover:text-primary inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold transition-colors hover:underline sm:min-h-9"
                      >
                        <span>Ver ficha</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>

                    {(bundle.kind === "crm_missing_origin" ||
                      bundle.kind === "crm_obsolete_catalog") && (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <select
                          aria-label={`Nueva opción para ${client.nombreCompleto}`}
                          value={selectedValue}
                          disabled={!bundle.canEdit || isSaving || applyingAll}
                          onChange={(e) =>
                            setSelectDrafts((prev) => ({
                              ...prev,
                              [client.id]: e.target.value,
                            }))
                          }
                          className={`${SELECT_CLASS} flex-1`}
                        >
                          {bundle.options.map((opt) => (
                            <option key={opt.codigo} value={opt.codigo}>
                              {opt.nombre}
                            </option>
                          ))}
                        </select>
                        {bundle.canEdit && (
                          <Button
                            type="button"
                            onClick={() =>
                              void (bundle.kind === "crm_missing_origin"
                                ? handleSaveOrigin(client)
                                : handleSaveObsoleteSingle(client))
                            }
                            loading={isSaving}
                            disabled={isSaving || applyingAll || !selectedValue}
                            className="min-h-11 shrink-0 sm:min-h-9"
                          >
                            Guardar
                          </Button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
      </div>
    </ResponsiveModal>
  );
}

export default ClientAvisoQuickFixModal;
