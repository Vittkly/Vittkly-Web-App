"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronRight, Users, X } from "lucide-react";
import {
  CLIENT_SEGMENT_KEYS,
  DEFAULT_SEGMENT_NAMES,
  type ClientCoverageRing,
  type ClientCustomField,
  type ClientDocumentType,
  type ClientOptionItem,
  type ClientSegmentKey,
  type ClientSegmentThresholds,
  type ClientSettingsOptionSection,
  type UpdateClientSettingsSectionInput,
} from "@vittkly/shared";
import { updateClientSettingsSectionAction } from "../actions/client-settings.actions";
import type { ClientSettingsBundle } from "../services/client-settings.repository";
import { OptionListModal } from "./client-settings/OptionListModal";
import { DocumentTypesModal } from "./client-settings/DocumentTypesModal";
import { CustomFieldsModal } from "./client-settings/CustomFieldsModal";
import { CoverageRingsModal } from "./client-settings/CoverageRingsModal";
import {
  SegmentsModal,
  type SegmentsModalTab,
} from "./client-settings/SegmentsModal";

export interface ClientSettingsViewProps {
  initialBundle: ClientSettingsBundle;
  companyName?: string;
}

type ActiveModalState =
  | { kind: "none" }
  | { kind: "option-list"; section: ClientSettingsOptionSection }
  | { kind: "coverage-rings" }
  | { kind: "document-types" }
  | { kind: "custom-fields" }
  | { kind: "segments"; tab: SegmentsModalTab };

interface OptionSectionMeta {
  section: ClientSettingsOptionSection;
  title: string;
  subtitle: string;
}

const OPTION_SECTIONS_META: readonly OptionSectionMeta[] = [
  {
    section: "tipos_telefono",
    title: "Tipos de teléfono",
    subtitle: "Móvil, casa, oficina...",
  },
  {
    section: "tipos_correo",
    title: "Tipos de correo",
    subtitle: "Personal, oficina, facturación...",
  },
  {
    section: "tipos_direccion",
    title: "Tipos de dirección",
    subtitle: "Casa, oficina, otra...",
  },
  {
    section: "origenes_cliente",
    title: "Origen del cliente",
    subtitle: "De dónde salió el lead: WhatsApp, web, redes sociales...",
  },
] as const;

const SEGMENT_ROW_DESCRIPTIONS: Record<ClientSegmentKey, string> = {
  vip: "Alto valor: pasa el monto o la cantidad de servicios VIP y sigue activo. Escribe otro nombre si prefieres (déjalo vacío para volver al original).",
  recurrente:
    "Dos o más servicios y sigue activo. Escribe otro nombre si prefieres (déjalo vacío para volver al original).",
  nuevo:
    "Compró una sola vez y sigue activo. Escribe otro nombre si prefieres (déjalo vacío para volver al original).",
  en_riesgo:
    "Compró antes, pero lleva mucho sin servicio. Escribe otro nombre si prefieres (déjalo vacío para volver al original).",
  prospecto:
    "Todavía no compra: solo cotizó o escribió. Escribe otro nombre si prefieres (déjalo vacío para volver al original).",
};

function formatCurrencyPen(amount: number): string {
  return `S/ ${amount.toLocaleString("es-PE")}`;
}

function summarizeLabels(labels: string[], maxVisible = 4): string {
  if (labels.length === 0) return "";
  const visible = labels.slice(0, maxVisible).join(" · ");
  const extra = labels.length - maxVisible;
  return extra > 0 ? `${visible} · +${extra}` : visible;
}

interface ParameterRowProps {
  title: string;
  subtitle: string;
  valuePrimary: React.ReactNode;
  valueSecondary?: React.ReactNode;
  actionLabel: string;
  onEdit: () => void;
}

function ParameterRow({
  title,
  subtitle,
  valuePrimary,
  valueSecondary,
  actionLabel,
  onEdit,
}: ParameterRowProps) {
  return (
    <div className="hover:bg-surface/40 flex flex-col gap-2.5 py-4 transition-colors md:grid md:grid-cols-12 md:items-center md:gap-4">
      <div className="min-w-0 md:col-span-5">
        <h2 className="text-ink text-sm font-bold">{title}</h2>
        <p className="text-ink-muted mt-0.5 text-xs leading-relaxed">
          {subtitle}
        </p>
      </div>

      <div className="min-w-0 md:col-span-5">
        <div className="text-ink text-sm font-bold">{valuePrimary}</div>
        {valueSecondary && (
          <div className="text-ink-muted mt-0.5 text-xs leading-relaxed">
            {valueSecondary}
          </div>
        )}
      </div>

      <div className="flex md:col-span-2 md:justify-end">
        <button
          type="button"
          onClick={onEdit}
          aria-label={actionLabel}
          className="text-primary-ink hover:text-primary-hover focus-visible:outline-focus inline-flex min-h-10 cursor-pointer items-center gap-0.5 text-xs font-semibold transition-colors hover:underline focus-visible:outline-2"
        >
          <span>Editar</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function ClientSettingsView({ initialBundle }: ClientSettingsViewProps) {
  const router = useRouter();
  const [bundle, setBundle] = useState<ClientSettingsBundle>(initialBundle);
  const [activeModal, setActiveModal] = useState<ActiveModalState>({
    kind: "none",
  });
  const [isSaving, setIsSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: "success" | "info";
    message: string;
  } | null>(null);

  const activeDocTypes = bundle.settings.tipos_documento
    .filter((d) => d.activo)
    .slice()
    .sort((a, b) => a.orden - b.orden);

  const activeCustomFields = bundle.settings.campos_personalizados
    .filter((f) => f.activo)
    .slice()
    .sort((a, b) => a.orden - b.orden);

  const activeCoverageRings = (bundle.settings.anillos_cobertura ?? [])
    .filter((r) => r.activo)
    .slice()
    .sort((a, b) => a.orden - b.orden);

  const totalCoverageZones = activeCoverageRings.reduce(
    (sum, ring) => sum + ring.distritos.length,
    0,
  );

  const closeModal = () => {
    if (isSaving) return;
    setModalError(null);
    setActiveModal({ kind: "none" });
  };

  const persistSection = async (
    input: UpdateClientSettingsSectionInput,
    archivedInDraft: boolean,
  ) => {
    setIsSaving(true);
    setModalError(null);

    try {
      const response = await updateClientSettingsSectionAction(input);
      if (!response.ok) {
        setModalError(response.error || "No se pudieron guardar los cambios.");
        return;
      }

      setBundle(response.data);
      setActiveModal({ kind: "none" });
      setModalError(null);

      if (response.preservedInUseCodes.length > 0 || archivedInDraft) {
        setFeedbackBanner({
          tone: "info",
          message:
            "Cambios guardados. Las opciones en uso se archivaron para conservar el historial de clientes existentes.",
        });
      } else {
        setFeedbackBanner({
          tone: "success",
          message:
            "Cambios guardados. Las nuevas opciones ya están disponibles en el formulario de clientes.",
        });
      }

      router.refresh();
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveOptionList = async (
    section: ClientSettingsOptionSection,
    nextItems: ClientOptionItem[],
  ) => {
    const prevArchivedCount = bundle.settings[section].filter(
      (i) => !i.activo,
    ).length;
    const nextArchivedCount = nextItems.filter((i) => !i.activo).length;
    await persistSection(
      { section, data: nextItems },
      nextArchivedCount > prevArchivedCount,
    );
  };

  const handleSaveDocumentTypes = async (nextItems: ClientDocumentType[]) => {
    const prevArchivedCount = bundle.settings.tipos_documento.filter(
      (i) => !i.activo,
    ).length;
    const nextArchivedCount = nextItems.filter((i) => !i.activo).length;
    await persistSection(
      { section: "tipos_documento", data: nextItems },
      nextArchivedCount > prevArchivedCount,
    );
  };

  const handleSaveCustomFields = async (nextItems: ClientCustomField[]) => {
    const prevArchivedCount = bundle.settings.campos_personalizados.filter(
      (i) => !i.activo,
    ).length;
    const nextArchivedCount = nextItems.filter((i) => !i.activo).length;
    await persistSection(
      { section: "campos_personalizados", data: nextItems },
      nextArchivedCount > prevArchivedCount,
    );
  };

  const handleSaveSegments = async (nextSegments: ClientSegmentThresholds) => {
    await persistSection(
      { section: "umbrales_segmentos", data: nextSegments },
      false,
    );
  };

  const handleSaveCoverageRings = async (nextRings: ClientCoverageRing[]) => {
    await persistSection(
      { section: "anillos_cobertura", data: nextRings },
      false,
    );
  };

  const activeOptionModalMeta =
    activeModal.kind === "option-list"
      ? (OPTION_SECTIONS_META.find((m) => m.section === activeModal.section) ??
        null)
      : null;

  const seg = bundle.settings.umbrales_segmentos;

  return (
    <div className="flex w-full max-w-none flex-col gap-4 pb-12">
      {feedbackBanner && (
        <div
          role="status"
          data-testid="client-settings-feedback"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-semibold ${
            feedbackBanner.tone === "success"
              ? "border-success/40 bg-success-soft text-success-ink"
              : "border-primary/35 bg-primary-soft text-primary-ink"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Cerrar aviso"
            className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-80 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <section className="border-line bg-surface-raised shadow-1 w-full rounded-[14px] border px-5 py-5 sm:px-6 sm:py-6">
        {/* Cabecera estilo Central */}
        <div className="pb-3">
          <div className="flex items-center gap-2">
            <Users
              className="text-ink-muted h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <h1 className="text-ink text-base font-bold tracking-tight">
              CRM &amp; Clientes
            </h1>
          </div>
          <p className="text-ink-muted mt-1 text-xs leading-relaxed">
            Elige un parámetro para ver y editar sus opciones. Cada cambio se
            guarda al confirmar.
          </p>
        </div>

        {/* Lista de parámetros */}
        <div className="divide-line divide-y">
          {/* 1-4. Listas editables: teléfono, correo, dirección, origen */}
          {OPTION_SECTIONS_META.map((meta) => {
            const allItems = bundle.settings[meta.section];
            const activeItems = allItems
              .filter((i) => i.activo)
              .slice()
              .sort((a, b) => a.orden - b.orden);
            const archivedCount = allItems.length - activeItems.length;

            return (
              <React.Fragment key={meta.section}>
                <ParameterRow
                  title={meta.title}
                  subtitle={meta.subtitle}
                  valuePrimary={
                    <span className="tabular-nums">
                      {activeItems.length} opción(es)
                      {archivedCount > 0 ? (
                        <span className="text-ink-muted ml-2 text-xs font-normal">
                          ({archivedCount} archivada(s))
                        </span>
                      ) : null}
                    </span>
                  }
                  valueSecondary={summarizeLabels(
                    activeItems.map((i) => i.nombre),
                  )}
                  actionLabel={`Editar ${meta.title}`}
                  onEdit={() => {
                    setModalError(null);
                    setActiveModal({
                      kind: "option-list",
                      section: meta.section,
                    });
                  }}
                />

                {meta.section === "tipos_direccion" && (
                  <ParameterRow
                    title="Zonas y anillos de cobertura"
                    subtitle="Qué distritos van en cada anillo: se usa al registrar clientes, en la movilidad de la cotización, la citación y los reportes por zona"
                    valuePrimary={
                      totalCoverageZones === 0 ? (
                        "Sin zonas configuradas"
                      ) : (
                        <span className="tabular-nums">
                          {totalCoverageZones} zonas en{" "}
                          {activeCoverageRings.length} anillos
                        </span>
                      )
                    }
                    valueSecondary={
                      activeCoverageRings.length > 0
                        ? summarizeLabels(
                            activeCoverageRings.map(
                              (ring) =>
                                `${ring.nombre}: ${ring.distritos.length}`,
                            ),
                            8,
                          )
                        : undefined
                    }
                    actionLabel="Editar Zonas y anillos de cobertura"
                    onEdit={() => {
                      setModalError(null);
                      setActiveModal({ kind: "coverage-rings" });
                    }}
                  />
                )}
              </React.Fragment>
            );
          })}

          {/* 5. Tipos de documento por país (número de documento) */}
          <ParameterRow
            title="Tipos de documento por país"
            subtitle="Reglas de validación para el número de documento (DNI, RUC, Carné de extranjería, Pasaporte...)"
            valuePrimary={
              <span className="tabular-nums">
                {activeDocTypes.length} tipo(s)
              </span>
            }
            valueSecondary={summarizeLabels(
              activeDocTypes.map((d) => `${d.pais}: ${d.nombre}`),
            )}
            actionLabel="Editar Tipos de documento por país"
            onEdit={() => {
              setModalError(null);
              setActiveModal({ kind: "document-types" });
            }}
          />

          {/* 6. Campos personalizados */}
          <ParameterRow
            title="Campos personalizados"
            subtitle="Texto, lista, fecha, número, verdadero/falso o medida"
            valuePrimary={
              activeCustomFields.length === 0 ? (
                "Sin campos"
              ) : (
                <span className="tabular-nums">
                  {activeCustomFields.length} campo(s)
                </span>
              )
            }
            valueSecondary={
              activeCustomFields.length === 0
                ? "Todavía no creaste ninguno"
                : summarizeLabels(activeCustomFields.map((f) => f.nombre))
            }
            actionLabel="Gestionar Campos personalizados"
            onEdit={() => {
              setModalError(null);
              setActiveModal({ kind: "custom-fields" });
            }}
          />

          {/* 7-11. Umbrales de segmentos */}
          <ParameterRow
            title="Días para considerar «En riesgo»"
            subtitle="Un cliente que compró antes y lleva estos días sin servicio pasa al segmento En riesgo"
            valuePrimary={
              <span className="tabular-nums">
                {seg.en_riesgo.dias_sin_servicio} días
              </span>
            }
            actionLabel="Editar Días para considerar En riesgo"
            onEdit={() => {
              setModalError(null);
              setActiveModal({ kind: "segments", tab: "umbrales" });
            }}
          />

          <ParameterRow
            title="Monto para ser cliente VIP"
            subtitle="Total vendido a partir del cual un cliente activo es VIP"
            valuePrimary={
              <span className="tabular-nums">
                {formatCurrencyPen(seg.vip.min_monto_total)}
              </span>
            }
            actionLabel="Editar Monto para ser cliente VIP"
            onEdit={() => {
              setModalError(null);
              setActiveModal({ kind: "segments", tab: "umbrales" });
            }}
          />

          <ParameterRow
            title="Servicios para ser cliente VIP"
            subtitle="Cantidad de servicios vendidos a partir de la cual un cliente activo es VIP (aunque no llegue al monto)"
            valuePrimary={
              <span className="tabular-nums">
                {seg.vip.min_compras} servicios
              </span>
            }
            actionLabel="Editar Servicios para ser cliente VIP"
            onEdit={() => {
              setModalError(null);
              setActiveModal({ kind: "segments", tab: "umbrales" });
            }}
          />

          <ParameterRow
            title="Servicios para ser cliente «Recurrente»"
            subtitle="Cantidad mínima de servicios para que un cliente activo sea considerado recurrente"
            valuePrimary={
              <span className="tabular-nums">
                {seg.recurrente.min_compras} servicios
              </span>
            }
            actionLabel="Editar Servicios para ser cliente Recurrente"
            onEdit={() => {
              setModalError(null);
              setActiveModal({ kind: "segments", tab: "umbrales" });
            }}
          />

          <ParameterRow
            title="Ventana para cliente «Nuevo»"
            subtitle="Días desde la primera compra durante los cuales el cliente permanece en el segmento Nuevo"
            valuePrimary={
              <span className="tabular-nums">
                {seg.nuevo.max_dias_primera_compra} días
              </span>
            }
            actionLabel="Editar Ventana para cliente Nuevo"
            onEdit={() => {
              setModalError(null);
              setActiveModal({ kind: "segments", tab: "umbrales" });
            }}
          />

          {/* 12-16. Nombres de los 5 segmentos */}
          {CLIENT_SEGMENT_KEYS.map((key) => {
            const segmentConfig = seg[key];
            const defaultName = DEFAULT_SEGMENT_NAMES[key];
            const isOriginal = segmentConfig.nombre.trim() === defaultName;

            return (
              <ParameterRow
                key={key}
                title={`Nombre del segmento «${defaultName}»`}
                subtitle={SEGMENT_ROW_DESCRIPTIONS[key]}
                valuePrimary={
                  <span className="inline-flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: segmentConfig.color }}
                    />
                    <span>{segmentConfig.nombre}</span>
                  </span>
                }
                valueSecondary={
                  isOriginal ? "Nombre original" : "Personalizado"
                }
                actionLabel={`Editar Nombre del segmento ${defaultName}`}
                onEdit={() => {
                  setModalError(null);
                  setActiveModal({ kind: "segments", tab: "nombres" });
                }}
              />
            );
          })}
        </div>
      </section>

      {/* Modales */}
      {activeOptionModalMeta && (
        <OptionListModal
          key={activeOptionModalMeta.section}
          isOpen={true}
          title={activeOptionModalMeta.title}
          subtitle={activeOptionModalMeta.subtitle}
          items={bundle.settings[activeOptionModalMeta.section]}
          usageCounts={bundle.inUse[activeOptionModalMeta.section]}
          isSaving={isSaving}
          serverError={modalError}
          onClose={closeModal}
          onSave={(nextItems) =>
            handleSaveOptionList(activeOptionModalMeta.section, nextItems)
          }
        />
      )}

      {activeModal.kind === "coverage-rings" && (
        <CoverageRingsModal
          isOpen={true}
          rings={bundle.settings.anillos_cobertura}
          usageCounts={bundle.inUse.anillos_cobertura ?? {}}
          isSaving={isSaving}
          serverError={modalError}
          onClose={closeModal}
          onSave={handleSaveCoverageRings}
        />
      )}

      {activeModal.kind === "document-types" && (
        <DocumentTypesModal
          isOpen={true}
          items={bundle.settings.tipos_documento}
          usageCounts={bundle.inUse.tipos_documento}
          isSaving={isSaving}
          serverError={modalError}
          onClose={closeModal}
          onSave={handleSaveDocumentTypes}
        />
      )}

      {activeModal.kind === "custom-fields" && (
        <CustomFieldsModal
          isOpen={true}
          items={bundle.settings.campos_personalizados}
          usageCounts={bundle.inUse.campos_personalizados}
          isSaving={isSaving}
          serverError={modalError}
          onClose={closeModal}
          onSave={handleSaveCustomFields}
        />
      )}

      {activeModal.kind === "segments" && (
        <SegmentsModal
          key={activeModal.tab}
          isOpen={true}
          initialTab={activeModal.tab}
          segments={bundle.settings.umbrales_segmentos}
          isSaving={isSaving}
          serverError={modalError}
          onClose={closeModal}
          onSave={handleSaveSegments}
        />
      )}
    </div>
  );
}
