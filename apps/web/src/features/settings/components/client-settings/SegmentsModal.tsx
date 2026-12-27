"use client";

import React, { useState } from "react";
import { Palette, RotateCcw, SlidersHorizontal, Sparkles } from "lucide-react";
import {
  CLIENT_SEGMENT_KEYS,
  ClientSegmentThresholdsSchema,
  DEFAULT_SEGMENT_NAMES,
  DEFAULT_UMBRALES_SEGMENTOS,
  SEGMENT_COLOR_PALETTE,
  type ClientSegmentKey,
  type ClientSegmentThresholds,
} from "@vittkly/shared";
import { ClientSettingsModalShell } from "./ClientSettingsModalShell";

export type SegmentsModalTab = "umbrales" | "nombres";

export interface SegmentsModalProps {
  isOpen: boolean;
  initialTab?: SegmentsModalTab;
  segments: ClientSegmentThresholds;
  isSaving: boolean;
  serverError: string | null;
  onClose: () => void;
  onSave: (nextSegments: ClientSegmentThresholds) => Promise<void>;
}

const SEGMENT_DESCRIPTIONS: Record<ClientSegmentKey, string> = {
  vip: "Alto valor: supera el monto o la cantidad de servicios VIP y sigue activo.",
  recurrente: "Cumple la cantidad mínima de servicios y sigue activo.",
  nuevo: "Compró por primera vez dentro de la ventana de días configurada.",
  en_riesgo: "Compró antes, pero lleva demasiados días sin un nuevo servicio.",
  prospecto: "Todavía no compra: solo cotizó o consultó por algún canal.",
};

interface SegmentDraftState {
  vipNombre: string;
  vipColor: string;
  vipMinCompras: string;
  vipMinMonto: string;
  recurrenteNombre: string;
  recurrenteColor: string;
  recurrenteMinCompras: string;
  nuevoNombre: string;
  nuevoColor: string;
  nuevoMaxDias: string;
  enRiesgoNombre: string;
  enRiesgoColor: string;
  enRiesgoDias: string;
  prospectoNombre: string;
  prospectoColor: string;
}

function toDraftState(seg: ClientSegmentThresholds): SegmentDraftState {
  return {
    vipNombre:
      seg.vip.nombre === DEFAULT_SEGMENT_NAMES.vip ? "" : seg.vip.nombre,
    vipColor: seg.vip.color,
    vipMinCompras: String(seg.vip.min_compras),
    vipMinMonto: String(seg.vip.min_monto_total),
    recurrenteNombre:
      seg.recurrente.nombre === DEFAULT_SEGMENT_NAMES.recurrente
        ? ""
        : seg.recurrente.nombre,
    recurrenteColor: seg.recurrente.color,
    recurrenteMinCompras: String(seg.recurrente.min_compras),
    nuevoNombre:
      seg.nuevo.nombre === DEFAULT_SEGMENT_NAMES.nuevo ? "" : seg.nuevo.nombre,
    nuevoColor: seg.nuevo.color,
    nuevoMaxDias: String(seg.nuevo.max_dias_primera_compra),
    enRiesgoNombre:
      seg.en_riesgo.nombre === DEFAULT_SEGMENT_NAMES.en_riesgo
        ? ""
        : seg.en_riesgo.nombre,
    enRiesgoColor: seg.en_riesgo.color,
    enRiesgoDias: String(seg.en_riesgo.dias_sin_servicio),
    prospectoNombre:
      seg.prospecto.nombre === DEFAULT_SEGMENT_NAMES.prospecto
        ? ""
        : seg.prospecto.nombre,
    prospectoColor: seg.prospecto.color,
  };
}

export function SegmentsModal({
  isOpen,
  initialTab = "umbrales",
  segments,
  isSaving,
  serverError,
  onClose,
  onSave,
}: SegmentsModalProps) {
  const [activeTab, setActiveTab] = useState<SegmentsModalTab>(initialTab);
  const [draft, setDraft] = useState<SegmentDraftState>(() =>
    toDraftState(segments),
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const resolvedName = (key: ClientSegmentKey): string => {
    const raw =
      key === "vip"
        ? draft.vipNombre
        : key === "recurrente"
          ? draft.recurrenteNombre
          : key === "nuevo"
            ? draft.nuevoNombre
            : key === "en_riesgo"
              ? draft.enRiesgoNombre
              : draft.prospectoNombre;
    return raw.trim() || DEFAULT_SEGMENT_NAMES[key];
  };

  const resolvedColor = (key: ClientSegmentKey): string => {
    switch (key) {
      case "vip":
        return draft.vipColor;
      case "recurrente":
        return draft.recurrenteColor;
      case "nuevo":
        return draft.nuevoColor;
      case "en_riesgo":
        return draft.enRiesgoColor;
      case "prospecto":
        return draft.prospectoColor;
    }
  };

  const setSegmentName = (key: ClientSegmentKey, value: string) => {
    setLocalError(null);
    setDraft((prev) => {
      switch (key) {
        case "vip":
          return { ...prev, vipNombre: value };
        case "recurrente":
          return { ...prev, recurrenteNombre: value };
        case "nuevo":
          return { ...prev, nuevoNombre: value };
        case "en_riesgo":
          return { ...prev, enRiesgoNombre: value };
        case "prospecto":
          return { ...prev, prospectoNombre: value };
      }
    });
  };

  const setSegmentColor = (key: ClientSegmentKey, hex: string) => {
    setLocalError(null);
    setDraft((prev) => {
      switch (key) {
        case "vip":
          return { ...prev, vipColor: hex };
        case "recurrente":
          return { ...prev, recurrenteColor: hex };
        case "nuevo":
          return { ...prev, nuevoColor: hex };
        case "en_riesgo":
          return { ...prev, enRiesgoColor: hex };
        case "prospecto":
          return { ...prev, prospectoColor: hex };
      }
    });
  };

  const handleResetDefaults = () => {
    setLocalError(null);
    setDraft(toDraftState(DEFAULT_UMBRALES_SEGMENTOS));
  };

  const handleConfirmSave = async () => {
    setLocalError(null);

    const candidate = {
      vip: {
        nombre: draft.vipNombre,
        color: draft.vipColor,
        min_compras: Number(draft.vipMinCompras),
        min_monto_total: Number(draft.vipMinMonto),
      },
      recurrente: {
        nombre: draft.recurrenteNombre,
        color: draft.recurrenteColor,
        min_compras: Number(draft.recurrenteMinCompras),
      },
      nuevo: {
        nombre: draft.nuevoNombre,
        color: draft.nuevoColor,
        max_dias_primera_compra: Number(draft.nuevoMaxDias),
      },
      en_riesgo: {
        nombre: draft.enRiesgoNombre,
        color: draft.enRiesgoColor,
        dias_sin_servicio: Number(draft.enRiesgoDias),
      },
      prospecto: {
        nombre: draft.prospectoNombre,
        color: draft.prospectoColor,
      },
    };

    const parsed = ClientSegmentThresholdsSchema.safeParse(candidate);
    if (!parsed.success) {
      setLocalError(
        parsed.error.issues[0]?.message ||
          "Revisa los valores de segmentación antes de guardar.",
      );
      return;
    }

    await onSave(parsed.data);
  };

  return (
    <ClientSettingsModalShell
      isOpen={isOpen}
      title="Reglas y nombres de segmentos"
      subtitle="Personaliza cuándo un cliente cambia de segmento y cómo se muestra en tu CRM."
      maxWidthClass="sm:max-w-2xl"
      onClose={onClose}
      onSave={handleConfirmSave}
      isSaving={isSaving}
      errorMessage={localError || serverError}
      footerExtra={
        <button
          type="button"
          onClick={handleResetDefaults}
          disabled={isSaving}
          className="text-ink-muted hover:text-primary-ink focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors focus-visible:outline-2"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Restablecer originales</span>
        </button>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Pestañas internas */}
        <div
          role="tablist"
          aria-label="Secciones de segmentación"
          className="border-line bg-surface-sunken grid grid-cols-2 gap-1 rounded-lg border p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "umbrales"}
            onClick={() => setActiveTab("umbrales")}
            className={`focus-visible:outline-focus flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold transition-all focus-visible:outline-2 ${
              activeTab === "umbrales"
                ? "bg-surface-raised text-ink shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Umbrales automáticos</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "nombres"}
            onClick={() => setActiveTab("nombres")}
            className={`focus-visible:outline-focus flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-xs font-bold transition-all focus-visible:outline-2 ${
              activeTab === "nombres"
                ? "bg-surface-raised text-ink shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nombres y colores</span>
          </button>
        </div>

        {/* TAB 1: UMBRALES AUTOMÁTICOS */}
        {activeTab === "umbrales" && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div className="border-line bg-surface flex flex-col gap-1.5 rounded-lg border p-3.5">
                <label
                  htmlFor="seg-en-riesgo-dias"
                  className="text-ink text-xs font-extrabold"
                >
                  Días para «{resolvedName("en_riesgo")}»
                </label>
                <p className="text-ink-muted text-[11px] leading-snug">
                  Días sin servicio después de haber comprado para pasar a
                  reactivación.
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id="seg-en-riesgo-dias"
                    type="number"
                    min={1}
                    max={3650}
                    value={draft.enRiesgoDias}
                    disabled={isSaving}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        enRiesgoDias: e.target.value,
                      }))
                    }
                    className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-bold tabular-nums outline-none sm:text-sm"
                  />
                  <span className="text-ink-muted shrink-0 text-xs font-semibold">
                    días
                  </span>
                </div>
              </div>

              <div className="border-line bg-surface flex flex-col gap-1.5 rounded-lg border p-3.5">
                <label
                  htmlFor="seg-vip-monto"
                  className="text-ink text-xs font-extrabold"
                >
                  Monto mínimo para «{resolvedName("vip")}» (S/)
                </label>
                <p className="text-ink-muted text-[11px] leading-snug">
                  Total vendido acumulado a partir del cual un cliente activo es
                  VIP.
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="text-ink-muted shrink-0 text-xs font-bold">
                    S/
                  </span>
                  <input
                    id="seg-vip-monto"
                    type="number"
                    min={0}
                    step={50}
                    value={draft.vipMinMonto}
                    disabled={isSaving}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        vipMinMonto: e.target.value,
                      }))
                    }
                    className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-bold tabular-nums outline-none sm:text-sm"
                  />
                </div>
              </div>

              <div className="border-line bg-surface flex flex-col gap-1.5 rounded-lg border p-3.5">
                <label
                  htmlFor="seg-vip-compras"
                  className="text-ink text-xs font-extrabold"
                >
                  Servicios para «{resolvedName("vip")}»
                </label>
                <p className="text-ink-muted text-[11px] leading-snug">
                  Cantidad de servicios vendidos para ser VIP aunque no llegue
                  al monto.
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id="seg-vip-compras"
                    type="number"
                    min={1}
                    max={9999}
                    value={draft.vipMinCompras}
                    disabled={isSaving}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        vipMinCompras: e.target.value,
                      }))
                    }
                    className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-bold tabular-nums outline-none sm:text-sm"
                  />
                  <span className="text-ink-muted shrink-0 text-xs font-semibold">
                    servicios
                  </span>
                </div>
              </div>

              <div className="border-line bg-surface flex flex-col gap-1.5 rounded-lg border p-3.5">
                <label
                  htmlFor="seg-recurrente-compras"
                  className="text-ink text-xs font-extrabold"
                >
                  Servicios para «{resolvedName("recurrente")}»
                </label>
                <p className="text-ink-muted text-[11px] leading-snug">
                  Cantidad mínima de servicios para considerar recurrente a un
                  cliente activo.
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id="seg-recurrente-compras"
                    type="number"
                    min={1}
                    max={9999}
                    value={draft.recurrenteMinCompras}
                    disabled={isSaving}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        recurrenteMinCompras: e.target.value,
                      }))
                    }
                    className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-bold tabular-nums outline-none sm:text-sm"
                  />
                  <span className="text-ink-muted shrink-0 text-xs font-semibold">
                    servicios
                  </span>
                </div>
              </div>

              <div className="border-line bg-surface flex flex-col gap-1.5 rounded-lg border p-3.5 sm:col-span-2">
                <label
                  htmlFor="seg-nuevo-dias"
                  className="text-ink text-xs font-extrabold"
                >
                  Días para considerar «{resolvedName("nuevo")}»
                </label>
                <p className="text-ink-muted text-[11px] leading-snug">
                  Ventana desde la primera compra durante la cual el cliente
                  mantiene la etiqueta de nuevo.
                </p>
                <div className="mt-1 flex items-center gap-2 sm:max-w-xs">
                  <input
                    id="seg-nuevo-dias"
                    type="number"
                    min={1}
                    max={3650}
                    value={draft.nuevoMaxDias}
                    disabled={isSaving}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        nuevoMaxDias: e.target.value,
                      }))
                    }
                    className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-bold tabular-nums outline-none sm:text-sm"
                  />
                  <span className="text-ink-muted shrink-0 text-xs font-semibold">
                    días
                  </span>
                </div>
              </div>
            </div>

            {/* Resumen interactivo en lenguaje natural */}
            <div className="border-primary/30 bg-primary-soft/40 flex flex-col gap-2 rounded-lg border p-4">
              <div className="text-primary-ink flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider uppercase">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resumen de reglas en vivo</span>
              </div>
              <p className="text-ink text-xs leading-relaxed">
                Un cliente activo será <strong>{resolvedName("vip")}</strong> al
                alcanzar{" "}
                <strong className="tabular-nums">
                  S/ {draft.vipMinMonto || "0"}
                </strong>{" "}
                o{" "}
                <strong className="tabular-nums">
                  {draft.vipMinCompras || "0"} servicios
                </strong>
                ; <strong>{resolvedName("recurrente")}</strong> desde{" "}
                <strong className="tabular-nums">
                  {draft.recurrenteMinCompras || "0"} servicios
                </strong>
                ; <strong>{resolvedName("nuevo")}</strong> durante sus primeros{" "}
                <strong className="tabular-nums">
                  {draft.nuevoMaxDias || "0"} días
                </strong>
                ; y pasará a <strong>{resolvedName("en_riesgo")}</strong> tras{" "}
                <strong className="tabular-nums">
                  {draft.enRiesgoDias || "0"} días
                </strong>{" "}
                sin servicio.
              </p>
            </div>
          </div>
        )}

        {/* TAB 2: NOMBRES Y COLORES */}
        {activeTab === "nombres" && (
          <div className="flex flex-col gap-3">
            {CLIENT_SEGMENT_KEYS.map((key) => {
              const rawName =
                key === "vip"
                  ? draft.vipNombre
                  : key === "recurrente"
                    ? draft.recurrenteNombre
                    : key === "nuevo"
                      ? draft.nuevoNombre
                      : key === "en_riesgo"
                        ? draft.enRiesgoNombre
                        : draft.prospectoNombre;
              const displayName = resolvedName(key);
              const activeColor = resolvedColor(key);
              const isOriginal =
                rawName.trim() === "" ||
                rawName.trim() === DEFAULT_SEGMENT_NAMES[key];

              return (
                <div
                  key={key}
                  className="border-line bg-surface flex flex-col gap-3 rounded-lg border p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: activeColor }}
                      />
                      <span className="text-ink text-xs font-extrabold">
                        Segmento «{DEFAULT_SEGMENT_NAMES[key]}»
                      </span>
                    </div>

                    <span className="border-line bg-surface-raised text-ink inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: activeColor }}
                      />
                      <span>{displayName}</span>
                    </span>
                  </div>

                  <p className="text-ink-muted text-[11px] leading-snug">
                    {SEGMENT_DESCRIPTIONS[key]}
                  </p>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label
                        htmlFor={`seg-name-${key}`}
                        className="text-ink-muted mb-1 block text-[11px] font-bold"
                      >
                        Nombre visible
                      </label>
                      <input
                        id={`seg-name-${key}`}
                        type="text"
                        value={rawName}
                        disabled={isSaving}
                        maxLength={40}
                        placeholder={DEFAULT_SEGMENT_NAMES[key]}
                        onChange={(e) => setSegmentName(key, e.target.value)}
                        className="border-line bg-surface-raised text-ink focus:border-primary min-h-11 w-full rounded-lg border px-3 text-base font-medium outline-none sm:text-sm"
                      />
                      <span className="text-ink-muted mt-1 block text-[11px]">
                        {isOriginal
                          ? "Nombre original · Déjalo vacío para volver al original"
                          : `Personalizado · Original: ${DEFAULT_SEGMENT_NAMES[key]}`}
                      </span>
                    </div>

                    <div className="sm:col-span-6">
                      <span className="text-ink-muted mb-1.5 block text-[11px] font-bold">
                        Color de insignia
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {SEGMENT_COLOR_PALETTE.map((swatch) => {
                          const selected =
                            activeColor.toUpperCase() ===
                            swatch.hex.toUpperCase();
                          return (
                            <button
                              key={swatch.hex}
                              type="button"
                              disabled={isSaving}
                              onClick={() => setSegmentColor(key, swatch.hex)}
                              title={swatch.label}
                              aria-label={`Color ${swatch.label} para ${DEFAULT_SEGMENT_NAMES[key]}`}
                              aria-pressed={selected}
                              className={`focus-visible:outline-focus flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-transform focus-visible:outline-2 ${
                                selected
                                  ? "border-ink scale-110 ring-2 ring-offset-1"
                                  : "border-line hover:scale-105"
                              }`}
                              style={{ backgroundColor: swatch.hex }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ClientSettingsModalShell>
  );
}
