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
  parseGoogleMapsLocation,
  type ClientAddressInput,
  type ClientConfigCatalog,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { UbigeoSelectGroup } from "@/components/ui/UbigeoSelectGroup";
import {
  createEmptyAddressRow,
  getActiveCatalogOptionsWithCurrent,
} from "../utils/client-format";
import {
  CLIENT_CONTROL_CLASS,
  CLIENT_CONTROL_RAISED_CLASS,
  CLIENT_ERROR_TEXT_CLASS,
  CLIENT_LABEL_CLASS,
  CLIENT_LINK_CLASS,
  CLIENT_SECTION_HEADING_CLASS,
  CLIENT_SELECT_CLASS,
} from "./client-ui-classes";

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
      setMapsErrors((prev) => ({
        ...prev,
        [clientKey]:
          "No se encontraron coordenadas válidas. Pega un enlace de Google Maps o «lat, lng».",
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
          const latId = `${baseId}-dir-lat-${addr.clientKey}`;
          const lngId = `${baseId}-dir-lng-${addr.clientKey}`;

          const dirError = fieldErrors[`direcciones.${idx}.direccion`];
          const distError = fieldErrors[`direcciones.${idx}.distrito`];
          const latError = fieldErrors[`direcciones.${idx}.latitud`];
          const lngError = fieldErrors[`direcciones.${idx}.longitud`];
          const mapsError = mapsErrors[addr.clientKey];

          const tipoOptions = getActiveCatalogOptionsWithCurrent(
            config.tipos_direccion,
            addr.tipo,
          );
          const anilloOptions = getActiveCatalogOptionsWithCurrent(
            config.anillos_cobertura,
            addr.anillo_cobertura,
          );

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
                onChange={(nextUbigeo) =>
                  handleUpdate(addr.clientKey, {
                    departamento: nextUbigeo.departamento,
                    provincia: nextUbigeo.provincia,
                    distrito: nextUbigeo.distrito,
                  })
                }
              />

              {/* Anillo de cobertura y Referencia */}
              <div className="grid grid-cols-1 gap-4 min-[900px]:grid-cols-2">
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
                        onChange={(e) =>
                          handleUpdate(addr.clientKey, {
                            anillo_cobertura: e.target.value,
                          })
                        }
                        className={CLIENT_SELECT_CLASS}
                      >
                        <option value="">— Sin dato —</option>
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
                      onChange={(e) =>
                        handleUpdate(addr.clientKey, {
                          anillo_cobertura: e.target.value,
                        })
                      }
                      className={CLIENT_CONTROL_CLASS}
                    />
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
              <div className="border-line bg-surface-sunken flex flex-col gap-3 rounded-lg border p-3">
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

                <div className="flex flex-col gap-2 min-[900px]:flex-row">
                  <input
                    id={mapsId}
                    type="text"
                    placeholder="Pega el enlace de Maps o «lat, lng»"
                    value={mapsInputs[addr.clientKey] ?? ""}
                    disabled={disabled}
                    aria-invalid={mapsError ? "true" : undefined}
                    aria-describedby={mapsDescribedBy || undefined}
                    onChange={(e) =>
                      handleMapsPasteOrChange(addr.clientKey, e.target.value)
                    }
                    className={`${CLIENT_CONTROL_RAISED_CLASS} flex-1`}
                  />

                  <div className="flex flex-col gap-2 min-[480px]:flex-row">
                    <a
                      href={mapsSearchUrl ?? "https://www.google.com/maps"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="border-line bg-surface-raised text-ink hover:border-vitta hover:text-primary-ink rounded-pill focus-visible:outline-focus inline-flex min-h-11 items-center justify-center gap-1.5 border px-4 text-xs font-bold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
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
                      className="min-h-11"
                      disabled={disabled || geoLoadingKey === addr.clientKey}
                      loading={geoLoadingKey === addr.clientKey}
                      loadingText="Obteniendo ubicación…"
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

                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <label htmlFor={latId} className={CLIENT_LABEL_CLASS}>
                      Latitud
                      <span className="sr-only"> de la dirección {rowNum}</span>
                    </label>
                    <input
                      ref={(el) =>
                        registerFieldRef?.(`direcciones.${idx}.latitud`, el)
                      }
                      id={latId}
                      type="text"
                      inputMode="decimal"
                      placeholder="-12.046374"
                      value={addr.latitud}
                      disabled={disabled}
                      aria-invalid={latError ? "true" : undefined}
                      aria-describedby={latError ? `${latId}-error` : undefined}
                      onChange={(e) =>
                        handleUpdate(addr.clientKey, {
                          latitud: e.target.value,
                        })
                      }
                      className={`${CLIENT_CONTROL_RAISED_CLASS} font-mono tabular-nums`}
                    />
                    {latError && (
                      <p
                        id={`${latId}-error`}
                        role="alert"
                        className={CLIENT_ERROR_TEXT_CLASS}
                      >
                        <AlertCircle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{latError}</span>
                      </p>
                    )}
                  </div>

                  <div className="min-w-0">
                    <label htmlFor={lngId} className={CLIENT_LABEL_CLASS}>
                      Longitud
                      <span className="sr-only"> de la dirección {rowNum}</span>
                    </label>
                    <input
                      ref={(el) =>
                        registerFieldRef?.(`direcciones.${idx}.longitud`, el)
                      }
                      id={lngId}
                      type="text"
                      inputMode="decimal"
                      placeholder="-77.042793"
                      value={addr.longitud}
                      disabled={disabled}
                      aria-invalid={lngError ? "true" : undefined}
                      aria-describedby={lngError ? `${lngId}-error` : undefined}
                      onChange={(e) =>
                        handleUpdate(addr.clientKey, {
                          longitud: e.target.value,
                        })
                      }
                      className={`${CLIENT_CONTROL_RAISED_CLASS} font-mono tabular-nums`}
                    />
                    {lngError && (
                      <p
                        id={`${lngId}-error`}
                        role="alert"
                        className={CLIENT_ERROR_TEXT_CLASS}
                      >
                        <AlertCircle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{lngError}</span>
                      </p>
                    )}
                  </div>
                </div>

                {hasValidCoords ? (
                  <p className="text-ink flex flex-wrap items-center gap-1.5 text-xs">
                    <CheckCircle2
                      className="text-primary-ink h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Ubicación exacta guardada (
                      <span className="font-mono tabular-nums">
                        {parsedLat}, {parsedLng}
                      </span>
                      )
                    </span>
                    <span aria-hidden="true">·</span>
                    <a
                      href={
                        buildGoogleMapsUrl({
                          latitud: parsedLat,
                          longitud: parsedLng,
                        }) ?? "#"
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${CLIENT_LINK_CLASS} inline-flex min-h-11 items-center`}
                    >
                      Ver en Maps
                      <span className="sr-only">
                        {" "}
                        (se abre en una pestaña nueva)
                      </span>
                    </a>
                    <span aria-hidden="true">·</span>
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
                      }}
                      className="text-danger-ink focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center font-bold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
                    >
                      Quitar
                    </button>
                  </p>
                ) : (
                  <p id={mapsHintId} className="text-ink-muted text-xs">
                    Busca la dirección en Google Maps, haz clic derecho sobre el
                    punto, copia las coordenadas (o el enlace) y pégalas aquí.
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
