"use client";

import React, { useMemo, useState } from "react";
import { Plus, RotateCcw, Search, Trash2, X } from "lucide-react";
import {
  COVERAGE_RING_MOBILITY_OPTIONS,
  ClientCoverageRingListSchema,
  DEFAULT_ANILLOS_COBERTURA,
  buildDefaultRingDescription,
  cloneCoverageRings,
  getUbigeoDistrictSuggestions,
  normalizeCoverageZoneKey,
  slugifyOptionCode,
  type ClientCoverageRing,
  type CoverageRingMobilityType,
} from "@vittkly/shared";
import { ClientSettingsModalShell } from "./ClientSettingsModalShell";

export interface CoverageRingsModalProps {
  isOpen: boolean;
  rings: ClientCoverageRing[];
  usageCounts: Record<string, number>;
  isSaving: boolean;
  serverError: string | null;
  onClose: () => void;
  onSave: (nextRings: ClientCoverageRing[]) => Promise<void>;
}

interface DraftCoverageRing {
  _draftKey: string;
  _isNew?: boolean;
  codigo: string;
  nombre: string;
  descripcion: string;
  movilidad_tipo: CoverageRingMobilityType;
  monto_sugerido: string;
  sin_cobro_desde: string;
  distritos: string[];
  orden: number;
  activo: boolean;
}

interface DuplicateZoneNotice {
  ringKey: string;
  message: string;
  moveCandidate?: {
    zone: string;
    fromRingKey: string;
    toRingKey: string;
  };
}

function parseNonNegativeAmount(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
}

function getZoneUsageCount(
  usageCounts: Record<string, number>,
  zoneName: string,
): number {
  const direct = usageCounts[zoneName];
  if (typeof direct === "number" && direct > 0) return direct;

  const targetKey = normalizeCoverageZoneKey(zoneName);
  if (!targetKey) return 0;

  for (const [rawKey, count] of Object.entries(usageCounts)) {
    if (count > 0 && normalizeCoverageZoneKey(rawKey) === targetKey) {
      return count;
    }
  }
  return 0;
}

function buildInitialDraft(
  rings: readonly ClientCoverageRing[],
): DraftCoverageRing[] {
  const source =
    rings.length > 0 ? rings : cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA);

  return source
    .filter((ring) => ring.activo !== false)
    .slice()
    .sort((a, b) => a.orden - b.orden)
    .map((ring, idx) => ({
      _draftKey: `ring-${ring.codigo}-${idx}`,
      _isNew: false,
      codigo: ring.codigo,
      nombre: ring.nombre,
      descripcion: ring.descripcion,
      movilidad_tipo: ring.movilidad_tipo,
      monto_sugerido: String(ring.monto_sugerido ?? 0),
      sin_cobro_desde: String(ring.sin_cobro_desde ?? 0),
      distritos: [...ring.distritos],
      orden: idx + 1,
      activo: true,
    }));
}

function computeNextDescriptionOnMobilityEdit(
  ring: DraftCoverageRing,
  nextTipo: CoverageRingMobilityType,
  nextMontoRaw: string,
  nextSinCobroRaw: string,
): string {
  const prevDefault = buildDefaultRingDescription(
    ring.movilidad_tipo,
    parseNonNegativeAmount(ring.monto_sugerido),
    parseNonNegativeAmount(ring.sin_cobro_desde),
  );
  const nextDefault = buildDefaultRingDescription(
    nextTipo,
    nextTipo === "recargo" ? parseNonNegativeAmount(nextMontoRaw) : 0,
    nextTipo === "sin_recargo" ? 0 : parseNonNegativeAmount(nextSinCobroRaw),
  );

  const currentDesc = ring.descripcion.trim();
  if (!currentDesc || currentDesc === prevDefault.trim()) {
    return nextDefault;
  }
  return ring.descripcion;
}

export function CoverageRingsModal({
  isOpen,
  rings,
  usageCounts,
  isSaving,
  serverError,
  onClose,
  onSave,
}: CoverageRingsModalProps) {
  const [draft, setDraft] = useState<DraftCoverageRing[]>(() =>
    buildInitialDraft(rings),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [zoneInputs, setZoneInputs] = useState<Record<string, string>>({});
  const [focusedAddRingKey, setFocusedAddRingKey] = useState<string | null>(
    null,
  );
  const [duplicateNotice, setDuplicateNotice] =
    useState<DuplicateZoneNotice | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [ringCounter, setRingCounter] = useState(0);

  const normalizedSearch = normalizeCoverageZoneKey(searchQuery);

  const allAssignedZones = useMemo(
    () => draft.flatMap((ring) => ring.distritos),
    [draft],
  );

  const matchingZonesCount = useMemo(() => {
    if (!normalizedSearch) return 0;
    let total = 0;
    for (const ring of draft) {
      for (const zone of ring.distritos) {
        if (normalizeCoverageZoneKey(zone).includes(normalizedSearch)) {
          total += 1;
        }
      }
    }
    return total;
  }, [draft, normalizedSearch]);

  const handleRingNameChange = (draftKey: string, value: string) => {
    setLocalError(null);
    setDraft((prev) =>
      prev.map((ring) =>
        ring._draftKey === draftKey ? { ...ring, nombre: value } : ring,
      ),
    );
  };

  const handleRingDescriptionChange = (draftKey: string, value: string) => {
    setLocalError(null);
    setDraft((prev) =>
      prev.map((ring) =>
        ring._draftKey === draftKey ? { ...ring, descripcion: value } : ring,
      ),
    );
  };

  const handleMobilityTypeChange = (
    draftKey: string,
    nextTipo: CoverageRingMobilityType,
  ) => {
    setLocalError(null);
    setDraft((prev) =>
      prev.map((ring) => {
        if (ring._draftKey !== draftKey) return ring;
        const nextDesc = computeNextDescriptionOnMobilityEdit(
          ring,
          nextTipo,
          ring.monto_sugerido,
          ring.sin_cobro_desde,
        );
        return {
          ...ring,
          movilidad_tipo: nextTipo,
          descripcion: nextDesc,
        };
      }),
    );
  };

  const handleMontoChange = (draftKey: string, value: string) => {
    setLocalError(null);
    setDraft((prev) =>
      prev.map((ring) => {
        if (ring._draftKey !== draftKey) return ring;
        const nextDesc = computeNextDescriptionOnMobilityEdit(
          ring,
          ring.movilidad_tipo,
          value,
          ring.sin_cobro_desde,
        );
        return {
          ...ring,
          monto_sugerido: value,
          descripcion: nextDesc,
        };
      }),
    );
  };

  const handleSinCobroChange = (draftKey: string, value: string) => {
    setLocalError(null);
    setDraft((prev) =>
      prev.map((ring) => {
        if (ring._draftKey !== draftKey) return ring;
        const nextDesc = computeNextDescriptionOnMobilityEdit(
          ring,
          ring.movilidad_tipo,
          ring.monto_sugerido,
          value,
        );
        return {
          ...ring,
          sin_cobro_desde: value,
          descripcion: nextDesc,
        };
      }),
    );
  };

  const handleDeleteRing = (draftKey: string) => {
    setLocalError(null);
    setDuplicateNotice(null);

    if (draft.length <= 1) {
      setLocalError("Debe existir al menos un anillo de cobertura.");
      return;
    }

    const target = draft.find((ring) => ring._draftKey === draftKey);
    if (!target) return;

    setDraft((prev) => prev.filter((ring) => ring._draftKey !== draftKey));
    if (target.distritos.length > 0) {
      setInfoNotice(
        `Se quitó «${target.nombre || "Anillo"}» (${target.distritos.length} zona(s) quedaron sin anillo asignado).`,
      );
    } else {
      setInfoNotice(null);
    }
  };

  const handleMoveZone = (
    fromIndex: number,
    toIndex: number,
    zoneName: string,
  ) => {
    if (fromIndex === toIndex || toIndex < 0 || toIndex >= draft.length) return;
    setLocalError(null);
    setDuplicateNotice(null);
    setInfoNotice(null);

    setDraft((prev) =>
      prev.map((ring, idx) => {
        if (idx === fromIndex) {
          return {
            ...ring,
            distritos: ring.distritos.filter((z) => z !== zoneName),
          };
        }
        if (idx === toIndex) {
          return {
            ...ring,
            distritos: [...ring.distritos, zoneName],
          };
        }
        return ring;
      }),
    );
  };

  const handleMoveZoneByKey = (
    fromRingKey: string,
    toRingKey: string,
    zoneName: string,
  ) => {
    if (fromRingKey === toRingKey) return;
    setLocalError(null);
    setDuplicateNotice(null);
    setInfoNotice(null);

    const targetKey = normalizeCoverageZoneKey(zoneName);
    setDraft((prev) =>
      prev.map((ring) => {
        if (ring._draftKey === fromRingKey) {
          return {
            ...ring,
            distritos: ring.distritos.filter(
              (z) => normalizeCoverageZoneKey(z) !== targetKey,
            ),
          };
        }
        if (ring._draftKey === toRingKey) {
          return {
            ...ring,
            distritos: [...ring.distritos, zoneName],
          };
        }
        return ring;
      }),
    );
    setZoneInputs((prev) => ({ ...prev, [toRingKey]: "" }));
  };

  const handleRemoveZone = (draftKey: string, zoneName: string) => {
    setLocalError(null);
    setDuplicateNotice(null);
    setDraft((prev) =>
      prev.map((ring) =>
        ring._draftKey === draftKey
          ? {
              ...ring,
              distritos: ring.distritos.filter((z) => z !== zoneName),
            }
          : ring,
      ),
    );
  };

  const handleZoneInputChange = (draftKey: string, value: string) => {
    setLocalError(null);
    if (duplicateNotice?.ringKey === draftKey) {
      setDuplicateNotice(null);
    }
    setZoneInputs((prev) => ({ ...prev, [draftKey]: value }));
  };

  const handleAddZone = (draftKey: string, rawValue: string) => {
    setLocalError(null);
    setInfoNotice(null);
    const trimmed = rawValue.trim();
    if (!trimmed) return;

    const normCandidate = normalizeCoverageZoneKey(trimmed);
    if (!normCandidate) return;

    const targetRing = draft.find((r) => r._draftKey === draftKey);
    if (!targetRing) return;
    const targetRingName = targetRing.nombre.trim() || "este anillo";

    for (const ring of draft) {
      const existingMatch = ring.distritos.find(
        (z) => normalizeCoverageZoneKey(z) === normCandidate,
      );
      if (existingMatch) {
        if (ring._draftKey === draftKey) {
          setDuplicateNotice({
            ringKey: draftKey,
            message: `«${existingMatch}» ya está asignada a «${targetRingName}».`,
          });
        } else {
          setDuplicateNotice({
            ringKey: draftKey,
            message: `«${existingMatch}» ya pertenece a «${ring.nombre.trim() || "otro anillo"}».`,
            moveCandidate: {
              zone: existingMatch,
              fromRingKey: ring._draftKey,
              toRingKey: draftKey,
            },
          });
        }
        return;
      }
    }

    setDuplicateNotice(null);
    setDraft((prev) =>
      prev.map((ring) =>
        ring._draftKey === draftKey
          ? { ...ring, distritos: [...ring.distritos, trimmed] }
          : ring,
      ),
    );
    setZoneInputs((prev) => ({ ...prev, [draftKey]: "" }));
  };

  const handleAddRing = () => {
    setLocalError(null);
    setDuplicateNotice(null);
    setInfoNotice(null);

    if (draft.length >= 20) {
      setLocalError("No se pueden configurar más de 20 anillos de cobertura.");
      return;
    }

    const nextSeq = ringCounter + 1;
    setRingCounter(nextSeq);

    const existingNames = new Set(
      draft.map((r) => normalizeCoverageZoneKey(r.nombre)),
    );
    let ringNumber = draft.length + 1;
    while (
      existingNames.has(normalizeCoverageZoneKey(`Anillo ${ringNumber}`))
    ) {
      ringNumber += 1;
    }

    const nextName = `Anillo ${ringNumber}`;
    const nextCode = slugifyOptionCode(
      nextName,
      draft.map((r) => r.codigo),
    );

    const newRing: DraftCoverageRing = {
      _draftKey: `new-ring-${nextSeq}`,
      _isNew: true,
      codigo: nextCode,
      nombre: nextName,
      descripcion: buildDefaultRingDescription("sin_recargo", 0, 0),
      movilidad_tipo: "sin_recargo",
      monto_sugerido: "0",
      sin_cobro_desde: "0",
      distritos: [],
      orden: draft.length + 1,
      activo: true,
    };

    setDraft((prev) => [...prev, newRing]);
  };

  const handleResetToOriginalTable = () => {
    setLocalError(null);
    setDuplicateNotice(null);
    setSearchQuery("");
    setZoneInputs({});
    setDraft(buildInitialDraft(cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA)));
    setInfoNotice(
      "Se restauró la tabla original (56 zonas en 5 anillos). Pulsa «Guardar zonas» para aplicar los cambios.",
    );
  };

  const handleConfirmSave = async () => {
    setLocalError(null);
    setDuplicateNotice(null);

    const takenCodes = new Set<string>();
    for (const ring of draft) {
      if (!ring._isNew && ring.codigo.trim()) {
        takenCodes.add(ring.codigo.trim().toLowerCase());
      }
    }

    const prepared: ClientCoverageRing[] = [];
    for (let idx = 0; idx < draft.length; idx += 1) {
      const ring = draft[idx]!;
      const trimmedName = ring.nombre.trim();

      const rawMonto = ring.monto_sugerido.trim();
      const parsedMonto = rawMonto === "" ? 0 : Number(rawMonto);
      if (!Number.isFinite(parsedMonto) || parsedMonto < 0) {
        setLocalError(
          `Ingresa un monto sugerido válido (0 o mayor) en «${trimmedName || `Anillo ${idx + 1}`}».`,
        );
        return;
      }

      const rawSinCobro = ring.sin_cobro_desde.trim();
      const parsedSinCobro = rawSinCobro === "" ? 0 : Number(rawSinCobro);
      if (!Number.isFinite(parsedSinCobro) || parsedSinCobro < 0) {
        setLocalError(
          `Ingresa un consumo mínimo válido (0 o mayor) en «${trimmedName || `Anillo ${idx + 1}`}».`,
        );
        return;
      }

      const codigo = ring._isNew
        ? slugifyOptionCode(trimmedName || `anillo_${idx + 1}`, takenCodes)
        : ring.codigo.trim();
      takenCodes.add(codigo.toLowerCase());

      prepared.push({
        codigo,
        nombre: trimmedName,
        descripcion: ring.descripcion.trim(),
        movilidad_tipo: ring.movilidad_tipo,
        monto_sugerido: ring.movilidad_tipo === "recargo" ? parsedMonto : 0,
        sin_cobro_desde:
          ring.movilidad_tipo === "sin_recargo" ? 0 : parsedSinCobro,
        distritos: ring.distritos.map((z) => z.trim()).filter(Boolean),
        orden: idx + 1,
        activo: true,
      });
    }

    const parsed = ClientCoverageRingListSchema.safeParse(prepared);
    if (!parsed.success) {
      setLocalError(
        parsed.error.issues[0]?.message ||
          "Revisa los anillos y zonas antes de guardar.",
      );
      return;
    }

    await onSave(parsed.data);
  };

  return (
    <ClientSettingsModalShell
      isOpen={isOpen}
      title="Zonas y anillos de cobertura"
      subtitle="Cada distrito o zona pertenece a un anillo. Cada anillo tiene su regla de movilidad: sin recargo, con recargo (monto sugerido) o a cotizar, y desde qué consumo deja de cobrarse. Se usa al registrar clientes, en la cotización, en la citación del equipo y en los reportes por zona."
      maxWidthClass="sm:max-w-3xl"
      saveLabel="Guardar zonas"
      onClose={onClose}
      onSave={handleConfirmSave}
      isSaving={isSaving}
      errorMessage={localError || serverError}
    >
      <div className="flex flex-col gap-3.5">
        {/* Buscador superior de distritos */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search
              className="text-ink-muted pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              disabled={isSaving}
              aria-label="Buscar distrito"
              placeholder="Buscar distrito..."
              onChange={(e) => setSearchQuery(e.target.value)}
              className="border-line bg-surface text-ink focus:border-primary min-h-10 w-full rounded-lg border pr-8 pl-8 text-base font-normal transition-colors outline-none sm:text-sm"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpiar búsqueda de distrito"
                className="text-ink-muted hover:text-ink focus-visible:outline-focus absolute top-1/2 right-1.5 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {normalizedSearch.length > 0 && (
            <p
              aria-live="polite"
              className="text-ink-muted text-xs font-medium tabular-nums"
            >
              {matchingZonesCount === 0
                ? `0 zonas coinciden con «${searchQuery.trim()}»`
                : `${matchingZonesCount} zona(s) coinciden con «${searchQuery.trim()}»`}
            </p>
          )}
        </div>

        {infoNotice && (
          <div
            role="status"
            className="border-primary/35 bg-primary-soft text-primary-ink flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold"
          >
            <span>{infoNotice}</span>
            <button
              type="button"
              onClick={() => setInfoNotice(null)}
              aria-label="Cerrar aviso informativo"
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-80 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {normalizedSearch.length > 0 && matchingZonesCount === 0 && (
          <div className="border-line bg-surface flex flex-col items-start gap-2 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-ink-muted text-xs">
              Ningún distrito o zona asignada coincide con{" "}
              <strong className="text-ink">«{searchQuery.trim()}»</strong>.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-primary-ink hover:text-primary-hover focus-visible:outline-focus inline-flex min-h-9 cursor-pointer items-center text-xs font-bold hover:underline focus-visible:outline-2"
            >
              Limpiar búsqueda
            </button>
          </div>
        )}

        {/* Tarjetas de anillos 1..N */}
        <div className="flex flex-col gap-3.5">
          {draft.map((ring, ringIndex) => {
            const ringDisplayName =
              ring.nombre.trim() || `Anillo ${ringIndex + 1}`;
            const ringMatchesName =
              normalizedSearch.length > 0 &&
              normalizeCoverageZoneKey(ringDisplayName).includes(
                normalizedSearch,
              );
            const visibleDistritos =
              normalizedSearch.length > 0 && !ringMatchesName
                ? ring.distritos.filter((zone) =>
                    normalizeCoverageZoneKey(zone).includes(normalizedSearch),
                  )
                : ring.distritos;

            if (
              normalizedSearch.length > 0 &&
              !ringMatchesName &&
              visibleDistritos.length === 0
            ) {
              return null;
            }

            const zoneInputValue = zoneInputs[ring._draftKey] ?? "";
            const showSuggestions =
              focusedAddRingKey === ring._draftKey ||
              zoneInputValue.trim().length > 0;
            const ubigeoSuggestions = showSuggestions
              ? getUbigeoDistrictSuggestions(
                  zoneInputValue,
                  allAssignedZones,
                  8,
                )
              : [];

            return (
              <section
                key={ring._draftKey}
                data-testid={`coverage-ring-card-${ringIndex + 1}`}
                aria-label={ringDisplayName}
                className="border-line bg-surface-sunken/35 flex flex-col gap-3 rounded-xl border p-3.5 sm:p-4"
              >
                {/* Cabecera del anillo: número + nombre + descripción + eliminar */}
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <span
                    aria-hidden="true"
                    className="border-line bg-surface-sunken text-ink flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums"
                  >
                    {ringIndex + 1}
                  </span>

                  <input
                    type="text"
                    value={ring.nombre}
                    disabled={isSaving}
                    maxLength={80}
                    aria-label={`Nombre del anillo ${ringIndex + 1}`}
                    placeholder={`Anillo ${ringIndex + 1}`}
                    onChange={(e) =>
                      handleRingNameChange(ring._draftKey, e.target.value)
                    }
                    className="border-line bg-surface text-ink focus:border-primary min-h-10 min-w-0 flex-1 rounded-lg border px-3 text-base font-semibold outline-none sm:w-44 sm:flex-none sm:text-sm"
                  />

                  <button
                    type="button"
                    onClick={() => handleDeleteRing(ring._draftKey)}
                    disabled={isSaving || draft.length <= 1}
                    aria-label={`Eliminar ${ringDisplayName}`}
                    title={
                      draft.length <= 1
                        ? "Debe quedar al menos un anillo"
                        : `Eliminar ${ringDisplayName}`
                    }
                    className="text-primary-ink hover:text-danger-ink hover:bg-danger-soft focus-visible:outline-focus order-2 inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-35 sm:order-last"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <input
                    type="text"
                    value={ring.descripcion}
                    disabled={isSaving}
                    maxLength={160}
                    aria-label={`Descripción de ${ringDisplayName}`}
                    placeholder="Regla visible (ej. Sin recargo)"
                    onChange={(e) =>
                      handleRingDescriptionChange(
                        ring._draftKey,
                        e.target.value,
                      )
                    }
                    className="border-line bg-surface text-ink focus:border-primary order-3 min-h-10 w-full min-w-0 basis-full rounded-lg border px-3 text-base font-normal outline-none sm:order-0 sm:w-auto sm:flex-1 sm:basis-auto sm:text-sm"
                  />
                </div>

                {/* Controles condicionales de movilidad */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label
                      htmlFor={`ring-movilidad-${ring._draftKey}`}
                      className="text-ink-muted mb-1 block text-xs font-medium"
                    >
                      Movilidad
                    </label>
                    <select
                      id={`ring-movilidad-${ring._draftKey}`}
                      value={ring.movilidad_tipo}
                      disabled={isSaving}
                      onChange={(e) =>
                        handleMobilityTypeChange(
                          ring._draftKey,
                          e.target.value as CoverageRingMobilityType,
                        )
                      }
                      className="border-line bg-surface text-ink focus:border-primary min-h-10 w-full cursor-pointer rounded-lg border px-3 text-base font-medium outline-none sm:text-sm"
                    >
                      {COVERAGE_RING_MOBILITY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {ring.movilidad_tipo === "recargo" && (
                    <div className="min-w-0">
                      <label
                        htmlFor={`ring-monto-${ring._draftKey}`}
                        className="text-ink-muted mb-1 block text-xs font-medium"
                      >
                        Monto sugerido (S/)
                      </label>
                      <input
                        id={`ring-monto-${ring._draftKey}`}
                        type="number"
                        min={0}
                        step="any"
                        inputMode="decimal"
                        value={ring.monto_sugerido}
                        disabled={isSaving}
                        onChange={(e) =>
                          handleMontoChange(ring._draftKey, e.target.value)
                        }
                        className="border-line bg-surface text-ink focus:border-primary min-h-10 w-full rounded-lg border px-3 text-base font-medium tabular-nums outline-none sm:text-sm"
                      />
                    </div>
                  )}

                  {(ring.movilidad_tipo === "recargo" ||
                    ring.movilidad_tipo === "a_cotizar") && (
                    <div className="min-w-0">
                      <label
                        htmlFor={`ring-sincobro-${ring._draftKey}`}
                        className="text-ink-muted mb-1 block text-xs font-medium"
                      >
                        Sin cobro desde un consumo de (S/)
                      </label>
                      <input
                        id={`ring-sincobro-${ring._draftKey}`}
                        type="number"
                        min={0}
                        step="any"
                        inputMode="decimal"
                        value={ring.sin_cobro_desde}
                        disabled={isSaving}
                        onChange={(e) =>
                          handleSinCobroChange(ring._draftKey, e.target.value)
                        }
                        className="border-line bg-surface text-ink focus:border-primary min-h-10 w-full rounded-lg border px-3 text-base font-medium tabular-nums outline-none sm:text-sm"
                      />
                    </div>
                  )}
                </div>

                {/* Pastillas de distritos y subzonas */}
                {visibleDistritos.length === 0 ? (
                  <p className="text-ink-muted py-1 text-xs">
                    Todavía no hay distritos asignados a este anillo.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {visibleDistritos.map((zone) => {
                      const clientCount = getZoneUsageCount(usageCounts, zone);
                      const isHighlighted =
                        normalizedSearch.length > 0 &&
                        normalizeCoverageZoneKey(zone).includes(
                          normalizedSearch,
                        );

                      return (
                        <div
                          key={zone}
                          className={`border-line bg-surface inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border py-1.5 pr-2 pl-3.5 text-xs transition-colors ${
                            isHighlighted
                              ? "border-primary bg-primary-soft/50"
                              : ""
                          }`}
                        >
                          <span className="text-ink min-w-0 font-semibold wrap-break-word">
                            {zone}
                          </span>

                          {clientCount > 0 && (
                            <span className="text-ink-muted shrink-0 text-[11px] tabular-nums">
                              · {clientCount} cliente(s)
                            </span>
                          )}

                          <select
                            value={String(ringIndex + 1)}
                            disabled={isSaving || draft.length <= 1}
                            aria-label={`Mover ${zone} a otro anillo`}
                            onChange={(e) => {
                              const targetIdx = Number(e.target.value) - 1;
                              handleMoveZone(ringIndex, targetIdx, zone);
                            }}
                            className="border-line bg-surface-raised text-ink focus:border-primary ml-0.5 h-6 shrink-0 cursor-pointer rounded-md border px-1.5 text-xs font-semibold tabular-nums outline-none disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {draft.map((targetRing, targetIdx) => (
                              <option
                                key={targetRing._draftKey}
                                value={String(targetIdx + 1)}
                              >
                                {targetIdx + 1}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isSaving}
                            aria-label={`Quitar zona ${zone}`}
                            onClick={() =>
                              handleRemoveZone(ring._draftKey, zone)
                            }
                            className="text-primary-ink hover:text-danger-ink hover:bg-danger-soft focus-visible:outline-focus inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Agregar distrito o subzona con autocompletado Ubigeo */}
                <div className="flex flex-col gap-2">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={zoneInputValue}
                      disabled={isSaving}
                      maxLength={140}
                      aria-label={`Agregar distrito o zona a «${ringDisplayName}»`}
                      placeholder={`Agregar distrito o zona a «${ringDisplayName}»`}
                      onFocus={() => setFocusedAddRingKey(ring._draftKey)}
                      onBlur={() =>
                        setFocusedAddRingKey((prev) =>
                          prev === ring._draftKey ? null : prev,
                        )
                      }
                      onChange={(e) =>
                        handleZoneInputChange(ring._draftKey, e.target.value)
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddZone(ring._draftKey, zoneInputValue);
                        } else if (e.key === "Escape") {
                          e.stopPropagation();
                          setFocusedAddRingKey(null);
                        }
                      }}
                      className="border-line bg-surface text-ink focus:border-primary min-h-10 min-w-0 flex-1 rounded-lg border px-3 text-base font-normal outline-none sm:text-sm"
                    />

                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() =>
                        handleAddZone(ring._draftKey, zoneInputValue)
                      }
                      className="border-line bg-surface hover:bg-surface-sunken text-ink focus-visible:outline-focus inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3.5 text-xs font-bold transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Agregar</span>
                    </button>
                  </div>

                  {duplicateNotice?.ringKey === ring._draftKey && (
                    <div
                      role="alert"
                      className="border-warning/40 bg-warning-soft text-warning-ink flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium"
                    >
                      <span>{duplicateNotice.message}</span>
                      {duplicateNotice.moveCandidate && (
                        <button
                          type="button"
                          onClick={() =>
                            handleMoveZoneByKey(
                              duplicateNotice.moveCandidate!.fromRingKey,
                              duplicateNotice.moveCandidate!.toRingKey,
                              duplicateNotice.moveCandidate!.zone,
                            )
                          }
                          className="border-warning/50 bg-surface-raised text-ink hover:border-primary hover:text-primary-ink focus-visible:outline-focus inline-flex min-h-7 cursor-pointer items-center rounded-md border px-2.5 text-xs font-bold transition-colors focus-visible:outline-2"
                        >
                          Mover a «{ringDisplayName}»
                        </button>
                      )}
                    </div>
                  )}

                  {showSuggestions && ubigeoSuggestions.length > 0 && (
                    <div
                      role="listbox"
                      aria-label={`Sugerencias Ubigeo para ${ringDisplayName}`}
                      className="border-line bg-surface-raised flex flex-wrap items-center gap-1.5 rounded-lg border p-2"
                    >
                      <span className="text-ink-muted mr-1 text-[11px] font-semibold">
                        Ubigeo sugerido:
                      </span>
                      {ubigeoSuggestions.map((sug) => (
                        <button
                          key={`${sug.departamento}-${sug.provincia}-${sug.distrito}`}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            handleAddZone(ring._draftKey, sug.distrito)
                          }
                          className="border-line bg-surface hover:border-primary hover:bg-primary-soft hover:text-primary-ink text-ink focus-visible:outline-focus inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2"
                        >
                          <Plus
                            className="h-3 w-3 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{sug.distrito}</span>
                          {!sug.isLimaCallao && (
                            <span className="text-ink-muted text-[10px]">
                              ({sug.ubicacion})
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {/* Barra inferior: + Agregar anillo y ↺ Volver a la tabla original */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleAddRing}
            disabled={isSaving || draft.length >= 20}
            className="border-line bg-surface hover:bg-surface-sunken text-ink focus-visible:outline-focus inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3.5 text-xs font-bold transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Agregar anillo</span>
          </button>

          <button
            type="button"
            onClick={handleResetToOriginalTable}
            disabled={isSaving}
            className="text-primary-ink hover:text-primary-hover focus-visible:outline-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors hover:underline focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Volver a la tabla original</span>
          </button>
        </div>

        {/* Nota de tranquilidad verbatim */}
        <p className="text-ink-muted text-xs leading-relaxed">
          Si quitas una zona o le cambias el nombre, los clientes que ya la
          tienen conservan el texto, pero quedan sin anillo hasta que la vuelvas
          a agregar. Las cotizaciones ya guardadas no cambian su movilidad.
        </p>
      </div>
    </ClientSettingsModalShell>
  );
}
