"use client";

import React, { useMemo } from "react";
import { ChevronDown } from "lucide-react";
import {
  formatUbigeoCiudad,
  getPeruDepartments,
  getPeruDistricts,
  getPeruProvinces,
} from "@vittkly/shared";

export interface UbigeoValue {
  departamento: string;
  provincia: string;
  distrito: string;
}

interface UbigeoSelectGroupProps {
  departamento: string;
  provincia: string;
  distrito: string;
  onChange: (next: UbigeoValue & { ciudad: string }) => void;
  disabled?: boolean;
  required?: boolean;
  distritoError?: string;
  labelClassName?: string;
  selectClassName?: string;
  errorClassName?: string;
  includeHiddenCiudadInput?: boolean;
  idPrefix?: string;
  compact?: boolean;
}

export function UbigeoSelectGroup({
  departamento,
  provincia,
  distrito,
  onChange,
  disabled = false,
  required = true,
  distritoError,
  labelClassName = "mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-muted",
  selectClassName = "w-full rounded-lg border border-line bg-surface-sunken px-3 py-2.5 text-sm text-ink focus:border-primary focus:outline-none disabled:opacity-50",
  errorClassName = "mt-1 block text-[11px] font-semibold text-danger",
  includeHiddenCiudadInput = false,
  idPrefix = "ubigeo",
  compact = false,
}: UbigeoSelectGroupProps) {
  const departments = useMemo(() => getPeruDepartments(), []);
  const provinces = useMemo(
    () => getPeruProvinces(departamento),
    [departamento],
  );
  const districts = useMemo(
    () => getPeruDistricts(departamento, provincia),
    [departamento, provincia],
  );

  const handleDepChange = (nextDep: string) => {
    const nextProvs = getPeruProvinces(nextDep);
    const nextProv = nextProvs[0] ?? "";
    const nextDist = "";
    onChange({
      departamento: nextDep,
      provincia: nextProv,
      distrito: nextDist,
      ciudad: formatUbigeoCiudad(nextDep, nextProv, nextDist),
    });
  };

  const handleProvChange = (nextProv: string) => {
    const nextDist = "";
    onChange({
      departamento,
      provincia: nextProv,
      distrito: nextDist,
      ciudad: formatUbigeoCiudad(departamento, nextProv, nextDist),
    });
  };

  const handleDistChange = (nextDist: string) => {
    onChange({
      departamento,
      provincia,
      distrito: nextDist,
      ciudad: formatUbigeoCiudad(departamento, provincia, nextDist),
    });
  };

  const formattedCiudad = formatUbigeoCiudad(departamento, provincia, distrito);

  return (
    <div
      className={
        compact
          ? "grid grid-cols-1 gap-2 sm:grid-cols-2"
          : "grid grid-cols-1 gap-3 sm:grid-cols-3"
      }
    >
      {includeHiddenCiudadInput && (
        <>
          <input type="hidden" name="ciudad" value={formattedCiudad} />
          <input type="hidden" name="departamento" value={departamento} />
          <input type="hidden" name="provincia" value={provincia} />
          <input type="hidden" name="distrito" value={distrito} />
        </>
      )}

      <div>
        <label htmlFor={`${idPrefix}-departamento`} className={labelClassName}>
          DEPARTAMENTO
        </label>
        <div className="relative">
          <select
            id={`${idPrefix}-departamento`}
            value={departamento}
            onChange={(e) => handleDepChange(e.target.value)}
            disabled={disabled}
            required={required}
            className={`${selectClassName} appearance-none pr-9`}
          >
            {departments.map((dep) => (
              <option key={dep} value={dep}>
                {dep}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
          />
        </div>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-provincia`} className={labelClassName}>
          PROVINCIA
        </label>
        <div className="relative">
          <select
            id={`${idPrefix}-provincia`}
            value={provincia}
            onChange={(e) => handleProvChange(e.target.value)}
            disabled={disabled || provinces.length === 0}
            required={required}
            className={`${selectClassName} appearance-none pr-9`}
          >
            {provinces.map((prov) => (
              <option key={prov} value={prov}>
                {prov}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
          />
        </div>
      </div>

      <div className={compact ? "sm:col-span-2" : undefined}>
        <label htmlFor={`${idPrefix}-distrito`} className={labelClassName}>
          DISTRITO
        </label>
        <div className="relative">
          <select
            id={`${idPrefix}-distrito`}
            value={distrito}
            onChange={(e) => handleDistChange(e.target.value)}
            disabled={disabled || districts.length === 0}
            required={required}
            aria-invalid={distritoError ? "true" : undefined}
            aria-describedby={
              distritoError ? `${idPrefix}-distrito-error` : undefined
            }
            className={`${selectClassName} appearance-none pr-9`}
          >
            <option value="" disabled={required}>
              Elegir distrito
            </option>
            {districts.map((dist) => (
              <option key={dist} value={dist}>
                {dist}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="text-ink-muted pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
          />
        </div>
        {distritoError && (
          <small
            id={`${idPrefix}-distrito-error`}
            role="alert"
            className={errorClassName}
          >
            {distritoError}
          </small>
        )}
      </div>
    </div>
  );
}
