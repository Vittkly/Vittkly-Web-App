import {
  composePhoneNumber,
  DEFAULT_PHONE_PREFIX,
  DEFAULT_UBIGEO_DEPARTAMENTO,
  DEFAULT_UBIGEO_PROVINCIA,
  getDefaultDocumentTypeCode,
  splitPhonePrefix,
  type ClientAddressInput,
  type ClientCatalogOption,
  type ClientConfigCatalog,
  type ClientCustomFieldDef,
  type ClientCustomFieldValue,
  type ClientEmailInput,
  type ClientFormValues,
  type ClientPhoneInput,
} from "@vittkly/shared";
import type { ClientDetail, ClientListItem } from "../types/client.types";

const auditDateTimeFormatter = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  dateStyle: "medium",
  timeStyle: "short",
});

const shortDateFormatter = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima",
  dateStyle: "medium",
});

export function formatAuditDateTimeLima(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return auditDateTimeFormatter.format(date);
}

export function formatShortDateLima(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return shortDateFormatter.format(date);
}

export function wasClientEdited(
  createdAtIso: string,
  updatedAtIso: string,
): boolean {
  const created = new Date(createdAtIso).getTime();
  const updated = new Date(updatedAtIso).getTime();
  if (Number.isNaN(created) || Number.isNaN(updated)) return false;
  return updated > created + 1000;
}

export function createClientDraftKey(
  empresaId: string,
  clientId?: string | null,
): string {
  return `vittkly:client-draft:${empresaId}:${clientId || "new"}`;
}

export function loadClientDraft(key: string): ClientFormValues | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as ClientFormValues;
  } catch {
    return null;
  }
}

export function saveClientDraft(key: string, values: ClientFormValues): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function clearClientDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export function resolveCatalogLabel(
  options: readonly ClientCatalogOption[],
  rawValue?: string | null,
): string {
  const clean = (rawValue ?? "").trim();
  if (!clean) return "";
  const lower = clean.toLowerCase();
  const match = options.find(
    (opt) =>
      opt.codigo.toLowerCase() === lower || opt.nombre.toLowerCase() === lower,
  );
  return match?.nombre ?? clean;
}

export function getActiveCatalogOptionsWithCurrent(
  options: readonly ClientCatalogOption[],
  currentValue?: string | null,
): ClientCatalogOption[] {
  const active = options.filter((o) => o.activo !== false);
  const cleanCurrent = (currentValue ?? "").trim();
  if (!cleanCurrent) return active;

  const lower = cleanCurrent.toLowerCase();
  const alreadyPresent = active.some(
    (o) => o.codigo.toLowerCase() === lower || o.nombre.toLowerCase() === lower,
  );
  if (alreadyPresent) return active;

  const historical = options.find(
    (o) => o.codigo.toLowerCase() === lower || o.nombre.toLowerCase() === lower,
  );
  if (historical) return [...active, historical];

  return [
    ...active,
    {
      codigo: cleanCurrent,
      nombre: cleanCurrent,
      orden: active.length + 1,
      activo: false,
    },
  ];
}

let keyCounter = 0;
export function nextClientRowKey(prefix: string): string {
  keyCounter += 1;
  return `${prefix}-${Date.now()}-${keyCounter}`;
}

export function createEmptyPhoneRow(
  config: ClientConfigCatalog,
  isPrincipal: boolean,
): ClientPhoneInput {
  const defaultType =
    config.tipos_telefono.find((t) => t.activo !== false)?.nombre ?? "Móvil";
  return {
    clientKey: nextClientRowKey("tel"),
    prefijo: DEFAULT_PHONE_PREFIX,
    numeroLocal: "",
    tipo: defaultType,
    etiqueta_contacto: "",
    es_principal: isPrincipal,
    usos: [],
  };
}

export function createEmptyEmailRow(
  config: ClientConfigCatalog,
  isPrincipal: boolean,
): ClientEmailInput {
  const defaultType =
    config.tipos_correo.find((t) => t.activo !== false)?.nombre ?? "Personal";
  return {
    clientKey: nextClientRowKey("mail"),
    correo: "",
    tipo: defaultType,
    etiqueta_contacto: "",
    es_principal: isPrincipal,
    usos: [],
  };
}

export function createEmptyAddressRow(
  config: ClientConfigCatalog,
  isPrincipal: boolean,
): ClientAddressInput {
  const defaultType =
    config.tipos_direccion.find((t) => t.activo !== false)?.nombre ?? "Casa";
  return {
    clientKey: nextClientRowKey("dir"),
    tipo: defaultType,
    direccion: "",
    departamento: DEFAULT_UBIGEO_DEPARTAMENTO,
    provincia: DEFAULT_UBIGEO_PROVINCIA,
    distrito: "",
    anillo_cobertura: "",
    referencia: "",
    latitud: "",
    longitud: "",
    es_principal: isPrincipal,
  };
}

export function buildEmptyClientFormValues(
  config: ClientConfigCatalog,
): ClientFormValues {
  return {
    tipo_persona: "persona",
    nombres: "",
    apellidos: "",
    razon_social: "",
    nombre_comercial: "",
    documento_tipo: getDefaultDocumentTypeCode(
      "persona",
      config.tipos_documento,
    ),
    documento_numero: "",
    origen: "",
    notas: "",
    telefonos: [createEmptyPhoneRow(config, true)],
    correos: [createEmptyEmailRow(config, true)],
    direcciones: [createEmptyAddressRow(config, true)],
    campos_personalizados: {},
  };
}

export function buildFormValuesFromClient(
  client: ClientDetail | ClientListItem,
  config: ClientConfigCatalog,
): ClientFormValues {
  const telefonos: ClientPhoneInput[] =
    client.telefonos.length > 0
      ? client.telefonos.map((tel, idx) => {
          const { prefix, localNumber } = splitPhonePrefix(tel.numero);
          return {
            id: tel.id,
            clientKey: tel.id || `tel-init-${idx}`,
            prefijo: prefix,
            numeroLocal: localNumber,
            tipo: tel.tipo || "Móvil",
            etiqueta_contacto: tel.etiqueta_contacto ?? "",
            es_principal: tel.es_principal,
            usos: tel.usos ?? [],
          };
        })
      : [createEmptyPhoneRow(config, true)];

  if (!telefonos.some((t) => t.es_principal)) {
    telefonos[0].es_principal = true;
  }

  const correos: ClientEmailInput[] =
    client.correos.length > 0
      ? client.correos.map((mail, idx) => ({
          id: mail.id,
          clientKey: mail.id || `mail-init-${idx}`,
          correo: mail.correo,
          tipo: mail.tipo || "Personal",
          etiqueta_contacto: mail.etiqueta_contacto ?? "",
          es_principal: mail.es_principal,
          usos: mail.usos ?? [],
        }))
      : [createEmptyEmailRow(config, true)];

  if (!correos.some((c) => c.es_principal)) {
    correos[0].es_principal = true;
  }

  const direcciones: ClientAddressInput[] =
    client.direcciones.length > 0
      ? client.direcciones.map((dir, idx) => ({
          id: dir.id,
          clientKey: dir.id || `dir-init-${idx}`,
          tipo: dir.tipo || "Casa",
          direccion: dir.direccion,
          departamento: dir.departamento || DEFAULT_UBIGEO_DEPARTAMENTO,
          provincia: dir.provincia || DEFAULT_UBIGEO_PROVINCIA,
          distrito: dir.distrito ?? "",
          anillo_cobertura: dir.anillo_cobertura ?? "",
          referencia: dir.referencia ?? "",
          latitud:
            typeof dir.latitud === "number" && Number.isFinite(dir.latitud)
              ? String(dir.latitud)
              : "",
          longitud:
            typeof dir.longitud === "number" && Number.isFinite(dir.longitud)
              ? String(dir.longitud)
              : "",
          es_principal: dir.es_principal,
        }))
      : [createEmptyAddressRow(config, true)];

  if (!direcciones.some((d) => d.es_principal)) {
    direcciones[0].es_principal = true;
  }

  return {
    clienteId: client.id,
    tipo_persona: client.tipo_persona,
    nombres: client.nombres ?? "",
    apellidos: client.apellidos ?? "",
    razon_social: client.razon_social ?? "",
    nombre_comercial: client.nombre_comercial ?? "",
    documento_tipo:
      client.documento_tipo ||
      getDefaultDocumentTypeCode(client.tipo_persona, config.tipos_documento),
    documento_numero: client.documento_numero ?? "",
    origen: client.origen ?? "",
    notas: client.notas ?? "",
    telefonos,
    correos,
    direcciones,
    campos_personalizados: { ...(client.campos_personalizados ?? {}) },
  };
}

export function formatCustomFieldDisplayValue(
  field: ClientCustomFieldDef,
  rawValue: ClientCustomFieldValue | undefined,
): string | null {
  if (rawValue === undefined || rawValue === null) return null;
  if (field.tipo === "booleano" || field.tipo === "bool") {
    if (typeof rawValue === "boolean") return rawValue ? "Sí" : "No";
    if (rawValue === "true") return "Sí";
    if (rawValue === "false") return "No";
    return null;
  }
  if (field.tipo === "medida") {
    if (typeof rawValue === "object" && rawValue !== null) {
      const val = rawValue.valor;
      if (val === null || val === undefined || String(val).trim() === "") {
        return null;
      }
      const unit = rawValue.unidad || field.unidad_default || "";
      return unit ? `${val} ${unit}` : String(val);
    }
    const str = String(rawValue).trim();
    if (!str) return null;
    return field.unidad_default ? `${str} ${field.unidad_default}` : str;
  }
  const str = String(rawValue).trim();
  return str || null;
}

export function formatComposedPhoneForDisplay(phone: ClientPhoneInput): string {
  return composePhoneNumber(phone.prefijo, phone.numeroLocal);
}
