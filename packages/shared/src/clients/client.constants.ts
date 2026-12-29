import {
  cloneCoverageRings,
  DEFAULT_ANILLOS_COBERTURA,
  normalizeCoverageRings,
  type ClientCoverageRing,
} from '../settings/coverage-rings.schema';

export const CLIENT_PERSON_TYPES = ['persona', 'empresa'] as const;
export type ClientPersonType = (typeof CLIENT_PERSON_TYPES)[number];

export const CLIENT_COMMUNICATION_USE_CODES = [
  'cotizaciones',
  'cobros',
  'facturas_vencidas',
  'recordatorios',
  'seguimiento',
] as const;

export type ClientCommunicationUse = (typeof CLIENT_COMMUNICATION_USE_CODES)[number];

export interface ClientCommunicationUseDef {
  codigo: ClientCommunicationUse;
  label: string;
}

export const CLIENT_COMMUNICATION_USES: readonly ClientCommunicationUseDef[] = [
  { codigo: 'cotizaciones', label: 'Envío de cotizaciones' },
  { codigo: 'cobros', label: 'Cobros' },
  { codigo: 'facturas_vencidas', label: 'Facturas vencidas' },
  {
    codigo: 'recordatorios',
    label: 'Recordatorios de visitas y programación',
  },
  { codigo: 'seguimiento', label: 'Seguimiento y cierre de servicios' },
] as const;

export const CLIENT_FORM_CUSTOM_FIELD_TYPES = [
  'texto',
  'lista',
  'fecha',
  'numero',
  'booleano',
  'bool',
  'medida',
] as const;

export type ClientFormCustomFieldType = (typeof CLIENT_FORM_CUSTOM_FIELD_TYPES)[number];

export interface ClientCatalogOption {
  codigo: string;
  nombre: string;
  orden: number;
  activo: boolean;
}

export interface ClientDocumentTypeDef extends ClientCatalogOption {
  pais: string;
  patron_regex: string;
  longitud_min: number;
  longitud_max: number;
  solo_digitos: boolean;
}

export interface ClientCustomFieldDef {
  codigo: string;
  nombre: string;
  tipo: ClientFormCustomFieldType;
  obligatorio?: boolean;
  opciones?: string[];
  unidades?: string[];
  unidad_default?: string;
  orden?: number;
  activo?: boolean;
}

export interface ClientConfigCatalog {
  tipos_telefono: ClientCatalogOption[];
  tipos_correo: ClientCatalogOption[];
  tipos_direccion: ClientCatalogOption[];
  origenes_cliente: ClientCatalogOption[];
  tipos_documento: ClientDocumentTypeDef[];
  anillos_cobertura: ClientCoverageRing[];
  campos_personalizados: ClientCustomFieldDef[];
}

export interface ClientPhonePrefix {
  code: string;
  country: string;
  label: string;
}

export const DEFAULT_PHONE_PREFIX = '+51';

export const CLIENT_PHONE_PREFIXES: readonly ClientPhonePrefix[] = [
  { code: '+51', country: 'Perú', label: '+51 Perú' },
  { code: '+54', country: 'Argentina', label: '+54 Argentina' },
  { code: '+591', country: 'Bolivia', label: '+591 Bolivia' },
  { code: '+55', country: 'Brasil', label: '+55 Brasil' },
  { code: '+56', country: 'Chile', label: '+56 Chile' },
  { code: '+57', country: 'Colombia', label: '+57 Colombia' },
  { code: '+593', country: 'Ecuador', label: '+593 Ecuador' },
  { code: '+34', country: 'España', label: '+34 España' },
  { code: '+1', country: 'EE. UU. / Canadá', label: '+1 EE. UU.' },
  { code: '+52', country: 'México', label: '+52 México' },
  { code: '+595', country: 'Paraguay', label: '+595 Paraguay' },
  { code: '+598', country: 'Uruguay', label: '+598 Uruguay' },
  { code: '+58', country: 'Venezuela', label: '+58 Venezuela' },
] as const;

export const DEFAULT_CLIENT_CONFIG: ClientConfigCatalog = {
  tipos_telefono: [
    { codigo: 'movil', nombre: 'Móvil', orden: 1, activo: true },
    { codigo: 'casa', nombre: 'Casa', orden: 2, activo: true },
    { codigo: 'oficina', nombre: 'Oficina', orden: 3, activo: true },
    { codigo: 'otro', nombre: 'Otro', orden: 4, activo: true },
  ],
  tipos_correo: [
    { codigo: 'personal', nombre: 'Personal', orden: 1, activo: true },
    { codigo: 'oficina', nombre: 'Oficina', orden: 2, activo: true },
    { codigo: 'facturacion', nombre: 'Facturación', orden: 3, activo: true },
    { codigo: 'otro', nombre: 'Otro', orden: 4, activo: true },
  ],
  tipos_direccion: [
    { codigo: 'casa', nombre: 'Casa', orden: 1, activo: true },
    { codigo: 'oficina', nombre: 'Oficina', orden: 2, activo: true },
    { codigo: 'otra', nombre: 'Otra', orden: 3, activo: true },
  ],
  origenes_cliente: [
    { codigo: 'whatsapp', nombre: 'WhatsApp', orden: 1, activo: true },
    { codigo: 'web', nombre: 'Web', orden: 2, activo: true },
    {
      codigo: 'redes_sociales',
      nombre: 'Redes sociales',
      orden: 3,
      activo: true,
    },
    { codigo: 'referido', nombre: 'Referido', orden: 4, activo: true },
    { codigo: 'llamada', nombre: 'Llamada', orden: 5, activo: true },
    { codigo: 'otro', nombre: 'Otro', orden: 6, activo: true },
  ],
  tipos_documento: [
    {
      codigo: 'DNI',
      nombre: 'DNI',
      pais: 'PE',
      patron_regex: '^[0-9]{8}$',
      longitud_min: 8,
      longitud_max: 8,
      solo_digitos: true,
      orden: 1,
      activo: true,
    },
    {
      codigo: 'RUC',
      nombre: 'RUC',
      pais: 'PE',
      patron_regex: '^(10|15|17|20)[0-9]{9}$',
      longitud_min: 11,
      longitud_max: 11,
      solo_digitos: true,
      orden: 2,
      activo: true,
    },
    {
      codigo: 'CE',
      nombre: 'Carné de extranjería',
      pais: 'PE',
      patron_regex: '^[A-Za-z0-9]{9,12}$',
      longitud_min: 9,
      longitud_max: 12,
      solo_digitos: false,
      orden: 3,
      activo: true,
    },
    {
      codigo: 'PASAPORTE',
      nombre: 'Pasaporte',
      pais: 'PE',
      patron_regex: '^[A-Za-z0-9]{6,15}$',
      longitud_min: 6,
      longitud_max: 15,
      solo_digitos: false,
      orden: 4,
      activo: true,
    },
  ],
  anillos_cobertura: cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA),
  campos_personalizados: [],
};

export function normalizeClientDocument(raw?: string | null): string {
  if (!raw) return '';
  return raw.replace(/[^A-Za-z0-9]+/g, '').toUpperCase();
}

export function normalizePhoneDigits(raw?: string | null): string {
  if (!raw) return '';
  return raw.replace(/\D+/g, '');
}

export function splitPhonePrefix(rawNumber?: string | null): {
  prefix: string;
  localNumber: string;
} {
  const clean = (rawNumber ?? '').trim();
  if (!clean) {
    return { prefix: DEFAULT_PHONE_PREFIX, localNumber: '' };
  }

  // Sort longest prefix first so +591/+593/+595/+598 match before +51/+5
  const sortedPrefixes = [...CLIENT_PHONE_PREFIXES].sort((a, b) => b.code.length - a.code.length);
  for (const item of sortedPrefixes) {
    if (clean.startsWith(item.code)) {
      return {
        prefix: item.code,
        localNumber: clean.slice(item.code.length).trim(),
      };
    }
  }

  const digitsOnly = normalizePhoneDigits(clean);
  if (digitsOnly.length === 11 && digitsOnly.startsWith('51')) {
    return {
      prefix: '+51',
      localNumber: digitsOnly.slice(2),
    };
  }

  return { prefix: DEFAULT_PHONE_PREFIX, localNumber: clean };
}

export function composePhoneNumber(prefix: string, localNumber: string): string {
  const trimmedLocal = localNumber.trim();
  if (!trimmedLocal) return '';
  if (trimmedLocal.startsWith('+')) return trimmedLocal;
  const normalizedPrefix = prefix.trim() || DEFAULT_PHONE_PREFIX;
  return `${normalizedPrefix} ${trimmedLocal}`;
}

export function buildTelHref(rawNumber?: string | null): string | null {
  const clean = (rawNumber ?? '').trim();
  if (!clean) return null;
  const digits = normalizePhoneDigits(clean);
  if (digits.length < 6) return null;
  if (clean.startsWith('+')) return `tel:+${digits}`;
  if (digits.length === 9 && digits.startsWith('9')) {
    return `tel:+51${digits}`;
  }
  return `tel:${digits}`;
}

export function isValidMobileForWhatsApp(rawNumber?: string | null): boolean {
  const digits = normalizePhoneDigits(rawNumber);
  if (digits.length === 9 && digits.startsWith('9')) {
    return true;
  }
  if (digits.length === 11 && digits.startsWith('519')) {
    return true;
  }
  // International mobile number with country code (10-15 digits)
  return Boolean(
    rawNumber?.trim().startsWith('+') &&
    !digits.startsWith('51') &&
    digits.length >= 10 &&
    digits.length <= 15,
  );
}

export function buildWhatsAppHref(rawNumber?: string | null): string | null {
  if (!isValidMobileForWhatsApp(rawNumber)) return null;
  const digits = normalizePhoneDigits(rawNumber);
  const waNumber = digits.length === 9 && digits.startsWith('9') ? `51${digits}` : digits;
  return `https://wa.me/${waNumber}`;
}

export interface ParsedCoordinates {
  lat: number;
  lng: number;
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function parseGoogleMapsLocation(raw: string): ParsedCoordinates | null {
  const text = raw.trim();
  if (!text) return null;

  const patterns: RegExp[] = [
    // !3d-12.046374!4d-77.042793
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i,
    // @-12.046374,-77.042793
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    // ?q=-12.046374,-77.042793 or &query=-12.046374,-77.042793 or &ll=...
    /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    // Direct "lat, lng"
    /^\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];

  for (const regex of patterns) {
    const match = text.match(regex);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (isValidLatLng(lat, lng)) {
      return {
        lat: Number(lat.toFixed(7)),
        lng: Number(lng.toFixed(7)),
      };
    }
  }

  return null;
}

export function buildGoogleMapsUrl(input: {
  latitud?: number | null;
  longitud?: number | null;
  direccion?: string | null;
  distrito?: string | null;
  provincia?: string | null;
  departamento?: string | null;
}): string | null {
  if (
    typeof input.latitud === 'number' &&
    typeof input.longitud === 'number' &&
    isValidLatLng(input.latitud, input.longitud)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${input.latitud},${input.longitud}`,
    )}`;
  }

  const parts = [
    input.direccion?.trim(),
    input.distrito?.trim(),
    input.provincia?.trim(),
    input.departamento?.trim(),
  ].filter((part): part is string => Boolean(part));

  if (parts.length === 0) return null;
  parts.push('Perú');

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(', '))}`;
}

export function buildClientDisplayName(input: {
  tipo_persona: ClientPersonType | string;
  nombres?: string | null;
  apellidos?: string | null;
  razon_social?: string | null;
  nombre_comercial?: string | null;
}): string {
  if (input.tipo_persona === 'empresa') {
    const razon = (input.razon_social ?? '').trim();
    if (razon) return razon;
    return (input.nombre_comercial ?? '').trim();
  }
  return [input.nombres?.trim(), input.apellidos?.trim()].filter(Boolean).join(' ');
}

export function formatDocumentRuleHint(def?: ClientDocumentTypeDef): string {
  if (!def) return '';
  if (def.longitud_min === def.longitud_max) {
    return def.solo_digitos
      ? `${def.nombre}: ${def.longitud_min} dígitos`
      : `${def.nombre}: ${def.longitud_min} caracteres`;
  }
  return def.solo_digitos
    ? `${def.nombre}: ${def.longitud_min} a ${def.longitud_max} dígitos`
    : `${def.nombre}: ${def.longitud_min} a ${def.longitud_max} caracteres`;
}

export function validateDocumentNumber(
  rawValue: string,
  def?: ClientDocumentTypeDef,
): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const normalized = normalizeClientDocument(trimmed);
  if (!def) {
    return normalized.length >= 4 ? null : 'Ingresa un número de documento válido.';
  }

  const label = def.nombre || def.codigo;

  if (def.solo_digitos && /\D/.test(trimmed.replace(/\s+/g, ''))) {
    return def.longitud_min === def.longitud_max
      ? `El ${label} debe tener exactamente ${def.longitud_min} dígitos numéricos.`
      : `El ${label} debe contener solo dígitos (${def.longitud_min} a ${def.longitud_max}).`;
  }

  if (normalized.length < def.longitud_min || normalized.length > def.longitud_max) {
    return def.longitud_min === def.longitud_max
      ? def.solo_digitos
        ? `El ${label} debe tener exactamente ${def.longitud_min} dígitos numéricos.`
        : `El ${label} debe tener exactamente ${def.longitud_min} caracteres.`
      : def.solo_digitos
        ? `El ${label} debe tener entre ${def.longitud_min} y ${def.longitud_max} dígitos numéricos.`
        : `El ${label} debe tener entre ${def.longitud_min} y ${def.longitud_max} caracteres.`;
  }

  if (def.patron_regex) {
    try {
      const regex = new RegExp(def.patron_regex);
      if (!regex.test(normalized)) {
        if (def.codigo === 'RUC') {
          return 'El RUC debe tener 11 dígitos e iniciar con 10, 15, 17 o 20.';
        }
        return def.longitud_min === def.longitud_max
          ? `El ${label} debe tener exactamente ${def.longitud_min} ${
              def.solo_digitos ? 'dígitos numéricos' : 'caracteres alfanuméricos'
            }.`
          : `El formato de ${label} no es válido.`;
      }
    } catch {
      // Ignore malformed tenant regex
    }
  }

  return null;
}

export function getDefaultDocumentTypeCode(
  personType: ClientPersonType,
  tiposDocumento: readonly ClientDocumentTypeDef[],
): string {
  const active = tiposDocumento.filter((d) => d.activo !== false);
  const pool = active.length > 0 ? active : tiposDocumento;
  const preferred = personType === 'empresa' ? 'RUC' : 'DNI';
  const found = pool.find((d) => d.codigo.toUpperCase() === preferred);
  return found?.codigo ?? pool[0]?.codigo ?? preferred;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function parseCatalogOptions(raw: unknown, fallback: ClientCatalogOption[]): ClientCatalogOption[] {
  const items = asArray(raw)
    .map((entry, idx): ClientCatalogOption | null => {
      if (typeof entry === 'string') {
        const name = entry.trim();
        if (!name) return null;
        return {
          codigo: name.toLowerCase().replace(/\s+/g, '_'),
          nombre: name,
          orden: idx + 1,
          activo: true,
        };
      }
      if (!entry || typeof entry !== 'object') return null;
      const obj = entry as Record<string, unknown>;
      const nombre = typeof obj.nombre === 'string' ? obj.nombre.trim() : '';
      const codigo =
        typeof obj.codigo === 'string' && obj.codigo.trim()
          ? obj.codigo.trim()
          : nombre.toLowerCase().replace(/\s+/g, '_');
      if (!nombre && !codigo) return null;
      return {
        codigo,
        nombre: nombre || codigo,
        orden: typeof obj.orden === 'number' ? obj.orden : idx + 1,
        activo: typeof obj.activo === 'boolean' ? obj.activo : true,
      };
    })
    .filter((item): item is ClientCatalogOption => item !== null)
    .sort((a, b) => a.orden - b.orden);

  return items.length > 0 ? items : fallback;
}

function parseDocumentTypes(raw: unknown): ClientDocumentTypeDef[] {
  const items = asArray(raw)
    .map((entry, idx): ClientDocumentTypeDef | null => {
      if (!entry || typeof entry !== 'object') return null;
      const obj = entry as Record<string, unknown>;
      const codigo = typeof obj.codigo === 'string' ? obj.codigo.trim() : '';
      const nombre = typeof obj.nombre === 'string' ? obj.nombre.trim() : '';
      if (!codigo && !nombre) return null;
      return {
        codigo: codigo || nombre.toUpperCase(),
        nombre: nombre || codigo,
        pais: typeof obj.pais === 'string' ? obj.pais : 'PE',
        patron_regex: typeof obj.patron_regex === 'string' ? obj.patron_regex : '',
        longitud_min: typeof obj.longitud_min === 'number' ? obj.longitud_min : 4,
        longitud_max: typeof obj.longitud_max === 'number' ? obj.longitud_max : 20,
        solo_digitos: Boolean(obj.solo_digitos),
        orden: typeof obj.orden === 'number' ? obj.orden : idx + 1,
        activo: typeof obj.activo === 'boolean' ? obj.activo : true,
      };
    })
    .filter((item): item is ClientDocumentTypeDef => item !== null)
    .sort((a, b) => a.orden - b.orden);

  return items.length > 0 ? items : DEFAULT_CLIENT_CONFIG.tipos_documento;
}

function parseCustomFields(raw: unknown): ClientCustomFieldDef[] {
  return asArray(raw)
    .map((entry, idx): ClientCustomFieldDef | null => {
      if (!entry || typeof entry !== 'object') return null;
      const obj = entry as Record<string, unknown>;
      const nombre = typeof obj.nombre === 'string' ? obj.nombre.trim() : '';
      const codigo =
        typeof obj.codigo === 'string' && obj.codigo.trim()
          ? obj.codigo.trim()
          : nombre
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_|_$/g, '');
      const rawTipo = typeof obj.tipo === 'string' ? obj.tipo.trim() : 'texto';
      const tipo = CLIENT_FORM_CUSTOM_FIELD_TYPES.includes(rawTipo as ClientFormCustomFieldType)
        ? (rawTipo as ClientFormCustomFieldType)
        : 'texto';
      if (!codigo || !nombre) return null;
      const opciones = asArray(obj.opciones)
        .filter((o): o is string => typeof o === 'string' && Boolean(o.trim()))
        .map((o) => o.trim());
      const unidades = asArray(obj.unidades)
        .filter((u): u is string => typeof u === 'string' && Boolean(u.trim()))
        .map((u) => u.trim());
      return {
        codigo,
        nombre,
        tipo,
        obligatorio: Boolean(obj.obligatorio),
        opciones: opciones.length > 0 ? opciones : undefined,
        unidades: unidades.length > 0 ? unidades : undefined,
        unidad_default:
          typeof obj.unidad_default === 'string' && obj.unidad_default.trim()
            ? obj.unidad_default.trim()
            : unidades[0],
        orden: typeof obj.orden === 'number' ? obj.orden : idx + 1,
        activo: typeof obj.activo === 'boolean' ? obj.activo : true,
      };
    })
    .filter((item): item is ClientCustomFieldDef => item !== null)
    .sort((a, b) => (a.orden ?? 999) - (b.orden ?? 999));
}

export function normalizeClientConfigFromJson(
  raw?: {
    tipos_telefono?: unknown;
    tipos_correo?: unknown;
    tipos_direccion?: unknown;
    origenes_cliente?: unknown;
    tipos_documento?: unknown;
    anillos_cobertura?: unknown;
    campos_personalizados?: unknown;
  } | null,
): ClientConfigCatalog {
  if (!raw) return DEFAULT_CLIENT_CONFIG;
  return {
    tipos_telefono: parseCatalogOptions(raw.tipos_telefono, DEFAULT_CLIENT_CONFIG.tipos_telefono),
    tipos_correo: parseCatalogOptions(raw.tipos_correo, DEFAULT_CLIENT_CONFIG.tipos_correo),
    tipos_direccion: parseCatalogOptions(
      raw.tipos_direccion,
      DEFAULT_CLIENT_CONFIG.tipos_direccion,
    ),
    origenes_cliente: parseCatalogOptions(
      raw.origenes_cliente,
      DEFAULT_CLIENT_CONFIG.origenes_cliente,
    ),
    tipos_documento: parseDocumentTypes(raw.tipos_documento),
    anillos_cobertura: normalizeCoverageRings(raw.anillos_cobertura, DEFAULT_ANILLOS_COBERTURA),
    campos_personalizados: parseCustomFields(raw.campos_personalizados),
  };
}
