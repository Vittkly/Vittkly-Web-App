"use client";

import React, { useId, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  LocateFixed,
  MapPin,
  Plus,
  Search,
} from "lucide-react";
import {
  buildGoogleMapsUrl,
  formatCoverageRingMobilitySummary,
  normalizeCoverageZoneKey,
  parseGoogleMapsLocation,
  resolveCoverageRingForDistrict,
  type ClientAddressInput,
  type ClientConfigCatalog,
  type ClientCoverageRing,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { UbigeoSelectGroup } from "@/components/ui/UbigeoSelectGroup";
import {
  createEmptyAddressRow,
  getActiveCatalogOptionsWithCurrent,
} from "../utils/client-format";
import {
  CLIENT_CONTROL_CLASS,
  CLIENT_ERROR_TEXT_CLASS,
  CLIENT_LABEL_CLASS,
  CLIENT_LINK_CLASS,
  CLIENT_SECTION_HEADING_CLASS,
  CLIENT_SELECT_CLASS,
} from "./client-ui-classes";

const SHORT_MAPS_LINK_RE = /(?:maps\.app\.goo\.gl|goo\.gl\/maps)/i;

interface ClientAddressesSectionProps {
  direcciones: ClientAddressInput[];
  config: ClientConfigCatalog;
  fieldErrors: Record<string, string>;
  disabled: boolean;
  onDireccionesChange: (next: ClientAddressInput[]) => void;
  registerFieldRef?: (key: string, el: HTMLElement | null) => void;
}

export function ClientAddressesSection({
  direcciones,
  config,
  fieldErrors,
  disabled,
  onDireccionesChange,
  registerFieldRef,
}: ClientAddressesSectionProps) {
  const baseId = useId();
  const headingId = `${baseId}-heading`;
  const addBtnRef = useRef<HTMLDivElement>(null);
  const addressInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [mapsInputs, setMapsInputs] = useState<Record<string, string>>({});
  const [mapsErrors, setMapsErrors] = useState<Record<string, string>>({});
  const [geoLoadingKey, setGeoLoadingKey] = useState<string | null>(null);
  const [selectedSubzones, setSelectedSubzones] = useState<
    Record<string, string>
  >({});
  const [manualOverrideKeys, setManualOverrideKeys] = useState<
    Record<string, boolean>
  >({});

  const handleUpdate = (
    clientKey: string,
    patch: Partial<ClientAddressInput>,
  ) => {
    const next = direcciones.map((addr) => {
      if (patch.es_principal) {
        return addr.clientKey === clientKey
          ? { ...addr, ...patch, es_principal: true }
          : { ...addr, es_principal: false };
      }
      return addr.clientKey === clientKey ? { ...addr, ...patch } : addr;
    });
    onDireccionesChange(next);
  };

  const handleAdd = () => {
    const row = createEmptyAddressRow(config, direcciones.length === 0);
    onDireccionesChange([...direcciones, row]);
    setTimeout(() => {
      addressInputRefs.current[row.clientKey]?.focus();
    }, 0);
  };

  const handleRemove = (clientKey: string) => {
    setSelectedSubzones((prev) => {
      if (!(clientKey in prev)) return prev;
      const copy = { ...prev };
      delete copy[clientKey];
      return copy;
    });
    setManualOverrideKeys((prev) => {
      if (!(clientKey in prev)) return prev;
      const copy = { ...prev };
      delete copy[clientKey];
      return copy;
    });
    const target = direcciones.find((d) => d.clientKey === clientKey);
    const remaining = direcciones.filter((d) => d.clientKey !== clientKey);
    if (remaining.length === 0) {
      onDireccionesChange([createEmptyAddressRow(config, true)]);
    } else {
      if (target?.es_principal && !remaining.some((r) => r.es_principal)) {
        remaining[0] = { ...remaining[0], es_principal: true };
      }
      onDireccionesChange(remaining);
    }
    setTimeout(() => {
      addBtnRef.current?.querySelector("button")?.focus();
    }, 0);
  };

  const handleMapsPasteOrChange = (clientKey: string, raw: string) => {
    setMapsInputs((prev) => ({ ...prev, [clientKey]: raw }));
    const trimmed = raw.trim();
    if (!trimmed) {
      setMapsErrors((prev) => {
        const copy = { ...prev };
        delete copy[clientKey];
        return copy;
      });
      return;
    }

    const parsed = parseGoogleMapsLocation(trimmed);
    if (parsed) {
      handleUpdate(clientKey, {
        latitud: String(parsed.lat),
        longitud: String(parsed.lng),
      });
      setMapsErrors((prev) => {
        const copy = { ...prev };
        delete copy[clientKey];
        return copy;
      });
    } else {
      const errorMessage = SHORT_MAPS_LINK_RE.test(trimmed)
        ? "Este enlace corto no incluye las coordenadas. Ábrelo en el navegador, copia el enlace completo de la barra de direcciones (o «lat, lng») y pégalo aquí."
        : "No se encontraron coordenadas válidas. Pega el enlace completo de Google Maps o «lat, lng».";
      setMapsErrors((prev) => ({
        ...prev,
        [clientKey]: errorMessage,
      }));
    }
  };

  const handleUseMyLocation = (clientKey: string) => {
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setMapsErrors((prev) => ({
        ...prev,
        [clientKey]:
          "La ubicación automática requiere HTTPS o localhost. Usa «Buscar en Maps» y pega el enlace o las coordenadas.",
      }));
      return;
    }

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setMapsErrors((prev) => ({
        ...prev,
        [clientKey]:
          "Tu navegador no permite obtener la ubicación actual. Usa «Buscar en Maps» y pega el enlace o las coordenadas.",
      }));
      return;
    }

    setGeoLoadingKey(clientKey);
    setMapsErrors((prev) => {
      const copy = { ...prev };
      delete copy[clientKey];
      return copy;
    });

    const handleSuccess = (position: GeolocationPosition) => {
      const lat = Number(position.coords.latitude.toFixed(7));
      const lng = Number(position.coords.longitude.toFixed(7));
      handleUpdate(clientKey, {
        latitud: String(lat),
        longitud: String(lng),
      });
      setMapsInputs((prev) => ({ ...prev, [clientKey]: `${lat}, ${lng}` }));
      setGeoLoadingKey(null);
    };

    const handleFinalError = (err: GeolocationPositionError) => {
      let message =
        "No se pudo obtener tu ubicación actual. Usa «Buscar en Maps» y pega el enlace o «lat, lng».";
      if (err.code === err.PERMISSION_DENIED) {
        message =
          "Permiso de ubicación denegado. Habilítalo en tu navegador o usa «Buscar en Maps» y pega el enlace o «lat, lng».";
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        message =
          "No se pudo determinar tu ubicación en este equipo (sin señal GPS o servicio de ubicación). Usa «Buscar en Maps» y pega el enlace o «lat, lng».";
      } else if (err.code === err.TIMEOUT) {
        message =
          "Tiempo de espera agotado al obtener tu ubicación. Usa «Buscar en Maps» y pega el enlace o «lat, lng».";
      }
      setMapsErrors((prev) => ({ ...prev, [clientKey]: message }));
      setGeoLoadingKey(null);
    };

    navigator.geolocation.getCurrentPosition(
      handleSuccess,
      (err) => {
        if (err.code === err.POSITION_UNAVAILABLE || err.code === err.TIMEOUT) {
          navigator.geolocation.getCurrentPosition(
            handleSuccess,
            handleFinalError,
            { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
          );
          return;
        }
        handleFinalError(err);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  };

  const handleUbigeoChange = (
    addr: ClientAddressInput,
    nextUbigeo: {
      departamento: string;
      provincia: string;
      distrito: string;
    },
  ) => {
    const patch: Partial<ClientAddressInput> = {
      departamento: nextUbigeo.departamento,
      provincia: nextUbigeo.provincia,
      distrito: nextUbigeo.distrito,
    };

    if (nextUbigeo.distrito !== addr.distrito) {
      const trimmedDist = nextUbigeo.distrito.trim();
      if (!trimmedDist) {
        if (!manualOverrideKeys[addr.clientKey]) {
          patch.anillo_cobertura = "";
        }
        setSelectedSubzones((prev) => {
          if (!(addr.clientKey in prev)) return prev;
          const copy = { ...prev };
          delete copy[addr.clientKey];
          return copy;
        });
      } else {
        const resolved = resolveCoverageRingForDistrict(
          trimmedDist,
          config.anillos_cobertura,
        );
        patch.anillo_cobertura = resolved.matchedRing?.nombre ?? "";
        setSelectedSubzones((prev) => {
          const copy = { ...prev };
          if (resolved.matchedZone) {
            copy[addr.clientKey] = resolved.matchedZone;
          } else {
            delete copy[addr.clientKey];
          }
          return copy;
        });
        setManualOverrideKeys((prev) => {
          if (!(addr.clientKey in prev)) return prev;
          const copy = { ...prev };
          delete copy[addr.clientKey];
          return copy;
        });
      }
    }

    handleUpdate(addr.clientKey, patch);
  };

  const handleManualRingChange = (clientKey: string, nextRing: string) => {
    setManualOverrideKeys((prev) => ({ ...prev, [clientKey]: true }));
    handleUpdate(clientKey, { anillo_cobertura: nextRing });
  };

  const handleRestoreAutoRing = (clientKey: string, ringName: string) => {
    setManualOverrideKeys((prev) => {
      if (!(clientKey in prev)) return prev;
      const copy = { ...prev };
      delete copy[clientKey];
      return copy;
    });
    handleUpdate(clientKey, { anillo_cobertura: ringName });
  };

  const handleSelectSubzone = (
    clientKey: string,
    zoneName: string,
    ringName: string,
  ) => {
    setSelectedSubzones((prev) => ({ ...prev, [clientKey]: zoneName }));
    setManualOverrideKeys((prev) => {
      if (!(clientKey in prev)) return prev;
      const copy = { ...prev };
      delete copy[clientKey];
      return copy;
    });
    handleUpdate(clientKey, { anillo_cobertura: ringName });
  };

  const onlyEmptyAddress =
    direcciones.length === 1 &&
    !direcciones[0].direccion.trim() &&
    !direcciones[0].distrito.trim() &&
    !direcciones[0].latitud.trim() &&
    !direcciones[0].longitud.trim();

  return (
    <section aria-labelledby={headingId} className="border-line border-t pt-5">
      <h3 id={headingId} className={CLIENT_SECTION_HEADING_CLASS}>
        Direcciones de atención
      </h3>

      <div className="flex flex-col gap-3">
        {direcciones.map((addr, idx) => {
          const rowNum = idx + 1;
          const tipoId = `${baseId}-dir-tipo-${addr.clientKey}`;
          const dirId = `${baseId}-dir-text-${addr.clientKey}`;
          const anilloId = `${baseId}-dir-anillo-${addr.clientKey}`;
          const refId = `${baseId}-dir-ref-${addr.clientKey}`;
          const mapsId = `${baseId}-dir-maps-${addr.clientKey}`;
          const mapsHintId = `${mapsId}-hint`;
          const mapsErrorId = `${mapsId}-error`;

          const dirError = fieldErrors[`direcciones.${idx}.direccion`];
          const distError = fieldErrors[`direcciones.${idx}.distrito`];
          const coordsError =
            fieldErrors[`direcciones.${idx}.latitud`] ||
            fieldErrors[`direcciones.${idx}.longitud`];
          const mapsError = mapsErrors[addr.clientKey] || coordsError;

          const tipoOptions = getActiveCatalogOptionsWithCurrent(
            config.tipos_direccion,
            addr.tipo,
          );
          const anilloOptions = getActiveCatalogOptionsWithCurrent(
            config.anillos_cobertura,
            addr.anillo_cobertura,
          );

          const trimmedDistrito = addr.distrito.trim();
          const ringResolution = trimmedDistrito
            ? resolveCoverageRingForDistrict(
                trimmedDistrito,
                config.anillos_cobertura,
              )
            : { matchedRing: null, matchedZone: null, candidateSubzones: [] };

          const chosenSubzoneName = selectedSubzones[addr.clientKey];
          const activeSubzone =
            (chosenSubzoneName
              ? ringResolution.candidateSubzones.find(
                  (item) => item.zone === chosenSubzoneName,
                )
              : undefined) ??
            (!manualOverrideKeys[addr.clientKey] && addr.anillo_cobertura.trim()
              ? ringResolution.candidateSubzones.find(
                  (item) =>
                    normalizeCoverageZoneKey(item.ring.nombre) ===
                    normalizeCoverageZoneKey(addr.anillo_cobertura),
                )
              : undefined);

          const autoRing: ClientCoverageRing | null =
            activeSubzone?.ring ?? ringResolution.matchedRing;
          const hasAutoMatch =
            Boolean(trimmedDistrito) &&
            autoRing !== null &&
            !manualOverrideKeys[addr.clientKey] &&
            Boolean(addr.anillo_cobertura.trim()) &&
            normalizeCoverageZoneKey(addr.anillo_cobertura) ===
              normalizeCoverageZoneKey(autoRing.nombre);

          const isManualRing =
            !hasAutoMatch &&
            ((Boolean(trimmedDistrito) &&
              (Boolean(autoRing) || Boolean(addr.anillo_cobertura.trim()))) ||
              (!trimmedDistrito && Boolean(addr.anillo_cobertura.trim())));

          const isUncoveredDistrict =
            Boolean(trimmedDistrito) &&
            !autoRing &&
            !addr.anillo_cobertura.trim();

          const anilloHelperId = `${anilloId}-helper`;
          const hasAnilloHelper =
            hasAutoMatch || isManualRing || isUncoveredDistrict;

          const parsedLat = addr.latitud.trim()
            ? Number(addr.latitud.replace(",", "."))
            : NaN;
          const parsedLng = addr.longitud.trim()
            ? Number(addr.longitud.replace(",", "."))
            : NaN;
          const hasValidCoords =
            Number.isFinite(parsedLat) &&
            parsedLat >= -90 &&
            parsedLat <= 90 &&
            Number.isFinite(parsedLng) &&
            parsedLng >= -180 &&
            parsedLng <= 180;

          const mapsSearchUrl = buildGoogleMapsUrl({
            latitud: hasValidCoords ? parsedLat : null,
            longitud: hasValidCoords ? parsedLng : null,
            direccion: addr.direccion,
            distrito: addr.distrito,
            provincia: addr.provincia,
            departamento: addr.departamento,
          });

          const mapsDescribedBy = [
            mapsError ? mapsErrorId : null,
            !hasValidCoords ? mapsHintId : null,
          ]
            .filter(Boolean)
            .join(" ");

          return (
            <div
              key={addr.clientKey}
              role="group"
              aria-label={`Dirección ${rowNum}`}
              className="border-line bg-surface-raised flex flex-col gap-4 rounded-lg border p-3 min-[900px]:p-4"
            >
              {/* Header row: Tipo, Principal, Quitar */}
              <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2 min-[900px]:items-end">
                <div className="min-w-0">
                  <label htmlFor={tipoId} className={CLIENT_LABEL_CLASS}>
                    Tipo
                    <span className="sr-only"> de la dirección {rowNum}</span>
                  </label>
                  <div className="relative">
                    <select
                      id={tipoId}
                      value={addr.tipo}
                      disabled={disabled}
                      onChange={(e) =>
                        handleUpdate(addr.clientKey, { tipo: e.target.value })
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

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-ink inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold">
                    <input
                      type="radio"
                      name="direccion-principal"
                      checked={addr.es_principal}
                      disabled={disabled}
                      onChange={() =>
                        handleUpdate(addr.clientKey, { es_principal: true })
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
                    disabled={disabled || onlyEmptyAddress}
                    aria-label={`Quitar dirección ${rowNum}`}
                    onClick={() => handleRemove(addr.clientKey)}
                  >
                    Quitar
                  </Button>
                </div>
              </div>

              {/* Dirección full-width */}
              <div className="min-w-0">
                <label htmlFor={dirId} className={CLIENT_LABEL_CLASS}>
                  Dirección
                  <span className="sr-only"> {rowNum}</span>
                </label>
                <input
                  ref={(el) => {
                    addressInputRefs.current[addr.clientKey] = el;
                    registerFieldRef?.(`direcciones.${idx}.direccion`, el);
                  }}
                  id={dirId}
                  type="text"
                  autoComplete="street-address"
                  placeholder="Dirección exacta de atención"
                  value={addr.direccion}
                  disabled={disabled}
                  aria-invalid={dirError ? "true" : undefined}
                  aria-describedby={dirError ? `${dirId}-error` : undefined}
                  onChange={(e) =>
                    handleUpdate(addr.clientKey, { direccion: e.target.value })
                  }
                  className={CLIENT_CONTROL_CLASS}
                />
                {dirError && (
                  <p
                    id={`${dirId}-error`}
                    role="alert"
                    className={CLIENT_ERROR_TEXT_CLASS}
                  >
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{dirError}</span>
                  </p>
                )}
              </div>

              {/* Ubigeo */}
              <UbigeoSelectGroup
                idPrefix={`dir-${addr.clientKey}`}
                departamento={addr.departamento}
                provincia={addr.provincia}
                distrito={addr.distrito}
                required={false}
                disabled={disabled}
                distritoError={distError}
                labelClassName={CLIENT_LABEL_CLASS}
                selectClassName={CLIENT_CONTROL_CLASS}
                errorClassName={CLIENT_ERROR_TEXT_CLASS}
                onChange={(nextUbigeo) => handleUbigeoChange(addr, nextUbigeo)}
              />

              {/* Anillo de cobertura y Referencia */}
              <div className="grid grid-cols-1 gap-4 min-[900px]:grid-cols-2 min-[900px]:items-start">
                <div className="min-w-0">
                  <label htmlFor={anilloId} className={CLIENT_LABEL_CLASS}>
                    Anillo de cobertura
                    <span className="sr-only"> de la dirección {rowNum}</span>
                  </label>
                  {anilloOptions.length > 0 ? (
                    <div className="relative">
                      <select
                        id={anilloId}
                        value={addr.anillo_cobertura}
                        disabled={disabled}
                        aria-describedby={
                          hasAnilloHelper ? anilloHelperId : undefined
                        }
                        onChange={(e) =>
                          handleManualRingChange(addr.clientKey, e.target.value)
                        }
                        className={CLIENT_SELECT_CLASS}
                      >
                        <option value="">— Sin anillo —</option>
                        {anilloOptions.map((opt) => (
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
                  ) : (
                    <input
                      id={anilloId}
                      type="text"
                      placeholder="Ej. Anillo 1"
                      value={addr.anillo_cobertura}
                      disabled={disabled}
                      aria-describedby={
                        hasAnilloHelper ? anilloHelperId : undefined
                      }
                      onChange={(e) =>
                        handleManualRingChange(addr.clientKey, e.target.value)
                      }
                      className={CLIENT_CONTROL_CLASS}
                    />
                  )}

                  {hasAutoMatch && autoRing && (
                    <p
                      id={anilloHelperId}
                      className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs"
                    >
                      <span className="border-primary/25 bg-primary-soft text-primary-ink rounded-pill inline-flex items-center border px-2.5 py-0.5 text-[11px] font-bold">
                        Automático según distrito ·{" "}
                        {formatCoverageRingMobilitySummary(autoRing)}
                      </span>
                    </p>
                  )}

                  {isManualRing && (
                    <div
                      id={anilloHelperId}
                      className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                    >
                      <span className="border-warning/35 bg-warning-soft text-warning-ink rounded-pill inline-flex items-center border px-2.5 py-0.5 text-[11px] font-bold">
                        Asignado manualmente
                      </span>
                      {autoRing && (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() =>
                            handleRestoreAutoRing(
                              addr.clientKey,
                              autoRing.nombre,
                            )
                          }
                          className={`${CLIENT_LINK_CLASS} cursor-pointer py-0.5 text-left text-xs disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                          Usar automático ({autoRing.nombre})
                        </button>
                      )}
                    </div>
                  )}

                  {isUncoveredDistrict && (
                    <p
                      id={anilloHelperId}
                      className="text-ink-muted mt-1.5 text-xs"
                    >
                      Distrito fuera de las zonas configuradas
                    </p>
                  )}

                  {ringResolution.candidateSubzones.length >= 2 && (
                    <div
                      role="group"
                      aria-label={`¿Qué zona de ${trimmedDistrito}?`}
                      className="border-line bg-surface-sunken mt-2 flex flex-col gap-1.5 rounded-lg border p-2.5"
                    >
                      <span className="text-ink-muted text-[11px] font-bold">
                        ¿Qué zona de {trimmedDistrito}?
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {ringResolution.candidateSubzones.map((sub) => {
                          const isSelectedSubzone =
                            !manualOverrideKeys[addr.clientKey] &&
                            activeSubzone?.zone === sub.zone &&
                            normalizeCoverageZoneKey(addr.anillo_cobertura) ===
                              normalizeCoverageZoneKey(sub.ring.nombre);
                          return (
                            <button
                              key={sub.zone}
                              type="button"
                              disabled={disabled}
                              aria-pressed={isSelectedSubzone}
                              onClick={() =>
                                handleSelectSubzone(
                                  addr.clientKey,
                                  sub.zone,
                                  sub.ring.nombre,
                                )
                              }
                              className={`focus-visible:outline-focus inline-flex min-w-0 cursor-pointer flex-wrap items-center gap-1 rounded-lg border px-2.5 py-1.5 text-left text-xs leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                                isSelectedSubzone
                                  ? "border-primary bg-primary-soft text-primary-ink font-bold"
                                  : "border-line bg-surface-raised text-ink hover:border-vitta font-medium"
                              }`}
                            >
                              <span className="break-words">{sub.zone}</span>
                              <span
                                className={`text-[11px] font-semibold ${
                                  isSelectedSubzone
                                    ? "text-primary-ink"
                                    : "text-ink-muted"
                                }`}
                              >
                                · {sub.ring.nombre}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="min-w-0">
                  <label htmlFor={refId} className={CLIENT_LABEL_CLASS}>
                    Referencia
                    <span className="sr-only"> de la dirección {rowNum}</span>
                  </label>
                  <input
                    id={refId}
                    type="text"
                    placeholder="Referencia (cerca de…, piso)"
                    value={addr.referencia}
                    disabled={disabled}
                    onChange={(e) =>
                      handleUpdate(addr.clientKey, {
                        referencia: e.target.value,
                      })
                    }
                    className={CLIENT_CONTROL_CLASS}
                  />
                </div>
              </div>

              {/* Widget Ubicación en Google Maps */}
              <div className="border-line bg-surface-raised flex flex-col gap-2.5 rounded-[10px] border p-3">
                <label
                  htmlFor={mapsId}
                  className="text-ink flex flex-wrap items-center gap-1.5 text-xs font-bold"
                >
                  <MapPin
                    className="text-primary-ink h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Ubicación en Google Maps
                    <span className="sr-only"> de la dirección {rowNum}</span>
                  </span>
                  <small className="text-ink-muted font-normal">
                    (opcional · afina las rutas)
                  </small>
                </label>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    id={mapsId}
                    type="text"
                    placeholder="Pega el enlace de Google Maps aquí"
                    value={mapsInputs[addr.clientKey] ?? ""}
                    disabled={disabled}
                    aria-invalid={mapsError ? "true" : undefined}
                    aria-describedby={mapsDescribedBy || undefined}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData("text") ?? "";
                      if (pasted.trim()) {
                        e.preventDefault();
                        handleMapsPasteOrChange(addr.clientKey, pasted);
                      }
                    }}
                    onChange={(e) =>
                      handleMapsPasteOrChange(addr.clientKey, e.target.value)
                    }
                    className="border-line bg-surface-raised text-ink placeholder:text-ink-muted focus:border-primary focus:ring-primary/20 focus-visible:outline-focus aria-[invalid=true]:border-danger aria-[invalid=true]:focus:border-danger aria-[invalid=true]:focus:ring-danger/25 min-h-11 w-full min-w-0 flex-1 rounded-[10px] border px-3 text-base transition-colors focus:ring-2 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10 sm:text-sm"
                  />

                  <div className="flex flex-col gap-2 min-[480px]:flex-row sm:shrink-0">
                    <a
                      href={mapsSearchUrl ?? "https://www.google.com/maps"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="border-line bg-surface-raised text-ink hover:bg-surface-sunken hover:border-primary/40 focus-visible:outline-focus inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] border px-3 text-xs font-bold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:min-h-10"
                    >
                      <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Buscar en Maps</span>
                      <span className="sr-only">
                        {" "}
                        (se abre en una pestaña nueva)
                      </span>
                    </a>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="border-line bg-surface-raised hover:bg-surface-sunken hover:border-primary/40 min-h-11 rounded-[10px] px-3 text-xs font-bold shadow-none sm:min-h-10"
                      disabled={disabled || geoLoadingKey === addr.clientKey}
                      loading={geoLoadingKey === addr.clientKey}
                      loadingText="Cargando..."
                      onClick={() => handleUseMyLocation(addr.clientKey)}
                    >
                      <LocateFixed
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Usar mi ubicación</span>
                    </Button>
                  </div>
                </div>

                {mapsError && (
                  <p
                    id={mapsErrorId}
                    role="alert"
                    className={CLIENT_ERROR_TEXT_CLASS}
                  >
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{mapsError}</span>
                  </p>
                )}

                {hasValidCoords ? (
                  <div className="border-line bg-surface-sunken flex flex-wrap items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-xs">
                    <span className="text-ink flex items-center gap-1.5 font-medium">
                      <CheckCircle2
                        className="text-primary-ink h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Ubicación guardada en el mapa</span>
                    </span>

                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href={
                          buildGoogleMapsUrl({
                            latitud: parsedLat,
                            longitud: parsedLng,
                          }) ?? "#"
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${CLIENT_LINK_CLASS} inline-flex min-h-11 items-center sm:min-h-9`}
                      >
                        Abrir en Maps
                        <span className="sr-only">
                          {" "}
                          (se abre en una pestaña nueva)
                        </span>
                      </a>
                      <button
                        type="button"
                        disabled={disabled}
                        aria-label={`Quitar ubicación de la dirección ${rowNum}`}
                        onClick={() => {
                          handleUpdate(addr.clientKey, {
                            latitud: "",
                            longitud: "",
                          });
                          setMapsInputs((prev) => ({
                            ...prev,
                            [addr.clientKey]: "",
                          }));
                          setMapsErrors((prev) => {
                            const copy = { ...prev };
                            delete copy[addr.clientKey];
                            return copy;
                          });
                        }}
                        className="text-danger-ink focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center font-bold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 sm:min-h-9"
                      >
                        Quitar
                      </button>
                    </div>
                  </div>
                ) : (
                  <p id={mapsHintId} className="text-ink-muted text-xs">
                    Busca la dirección en Google Maps, copia el enlace de la
                    barra y pégalo aquí.
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div ref={addBtnRef} className="mt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
          disabled={disabled}
          onClick={handleAdd}
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Agregar dirección</span>
        </Button>
      </div>
    </section>
  );
}
