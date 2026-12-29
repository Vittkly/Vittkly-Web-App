import { z } from 'zod';
import {
  CLIENT_PHONE_PREFIXES,
  DEFAULT_CLIENT_CONFIG,
  DEFAULT_PHONE_PREFIX,
  buildClientDisplayName,
  composePhoneNumber,
  normalizeClientDocument,
  normalizePhoneDigits,
  parseGoogleMapsLocation,
  splitPhonePrefix,
  validateDocumentNumber,
  type ClientConfigCatalog,
  type ClientCustomFieldDef,
  type ClientPersonType,
} from './client.constants';
import { normalizeClientSearchText } from './client-search';
import type { ClientSegmentKey } from '../settings/client-settings.schema';

export const CLIENT_IMPORT_MAX_ROWS = 2000;

export const CLIENT_IMPORT_TEMPLATE_COLUMNS = [
  'Tipo',
  'Nombres',
  'Apellidos',
  'Razón social',
  'Nombre comercial',
  'Tipo de documento',
  'Número de documento',
  'Tipo de teléfono',
  'Código de país',
  'Teléfono',
  'Contacto del teléfono',
  'Tipo de teléfono 2',
  'Código de país 2',
  'Teléfono 2',
  'Tipo de correo',
  'Correo',
  'Contacto del correo',
  'Tipo de dirección',
  'Departamento',
  'Provincia',
  'Distrito',
  'Dirección',
  'Referencia',
  'Anillo de cobertura',
  'Enlace Google Maps',
  'Origen',
  'Segmento',
  'Notas',
] as const;

export type ClientImportTemplateColumn = (typeof CLIENT_IMPORT_TEMPLATE_COLUMNS)[number];

export const CLIENT_IMPORT_SEGMENT_OPTIONS = [
  'Automático',
  'VIP',
  'Recurrente',
  'Nuevo',
  'En riesgo',
  'Prospecto',
] as const;

function getSortedActiveCustomFields(config?: ClientConfigCatalog): ClientCustomFieldDef[] {
  return (config?.campos_personalizados ?? [])
    .filter((field) => field.activo !== false)
    .sort((a, b) => (a.orden ?? 999) - (b.orden ?? 999));
}

export function buildClientImportTemplateColumns(config?: ClientConfigCatalog): string[] {
  const customHeaders = getSortedActiveCustomFields(config).map((field) => field.nombre);
  return [...CLIENT_IMPORT_TEMPLATE_COLUMNS, ...customHeaders];
}

export type ClientImportCanonicalField =
  | 'tipo'
  | 'nombres'
  | 'apellidos'
  | 'razon_social'
  | 'nombre_comercial'
  | 'nombre_o_razon_social'
  | 'documento_tipo'
  | 'documento_numero'
  | 'telefono_tipo'
  | 'codigo_pais'
  | 'telefono'
  | 'telefono_contacto'
  | 'telefono_2_tipo'
  | 'codigo_pais_2'
  | 'telefono_2'
  | 'correo_tipo'
  | 'correo'
  | 'correo_contacto'
  | 'direccion_tipo'
  | 'departamento'
  | 'provincia'
  | 'distrito'
  | 'direccion'
  | 'referencia'
  | 'anillo_cobertura'
  | 'google_maps_url'
  | 'origen'
  | 'segmento'
  | 'notas';

export const ClientImportRawRowSchema = z.object({
  rowNumber: z.number().int().min(1),
  tipo: z.string().optional().default(''),
  nombres: z.string().optional().default(''),
  apellidos: z.string().optional().default(''),
  razon_social: z.string().optional().default(''),
  nombre_comercial: z.string().optional().default(''),
  nombre_o_razon_social: z.string().optional().default(''),
  documento_tipo: z.string().optional().default(''),
  documento_numero: z.string().optional().default(''),
  telefono_tipo: z.string().optional().default(''),
  codigo_pais: z.string().optional().default(''),
  telefono: z.string().optional().default(''),
  telefono_contacto: z.string().optional().default(''),
  telefono_2_tipo: z.string().optional().default(''),
  codigo_pais_2: z.string().optional().default(''),
  telefono_2: z.string().optional().default(''),
  correo_tipo: z.string().optional().default(''),
  correo: z.string().optional().default(''),
  correo_contacto: z.string().optional().default(''),
  direccion_tipo: z.string().optional().default(''),
  departamento: z.string().optional().default(''),
  provincia: z.string().optional().default(''),
  distrito: z.string().optional().default(''),
  direccion: z.string().optional().default(''),
  referencia: z.string().optional().default(''),
  anillo_cobertura: z.string().optional().default(''),
  google_maps_url: z.string().optional().default(''),
  origen: z.string().optional().default(''),
  segmento: z.string().optional().default(''),
  notas: z.string().optional().default(''),
  campos_personalizados: z.record(z.string(), z.string()).optional().default({}),
});

export type ClientImportRawRow = z.infer<typeof ClientImportRawRowSchema>;

export interface ClientImportNormalizedRow {
  rowNumber: number;
  tipo_persona: ClientPersonType;
  nombres: string;
  apellidos: string;
  razon_social: string;
  nombre_comercial: string;
  displayName: string;
  documento_tipo: string;
  documento_numero: string;
  documento_numero_normalizado: string;
  telefono_tipo: string;
  telefono: string;
  telefono_digitos: string;
  telefono_contacto: string;
  telefono_2_tipo: string;
  telefono_2: string;
  telefono_2_digitos: string;
  correo_tipo: string;
  correo: string;
  correo_contacto: string;
  direccion_tipo: string;
  departamento: string;
  provincia: string;
  distrito: string;
  direccion: string;
  referencia: string;
  anillo_cobertura: string;
  latitud: number | null;
  longitud: number | null;
  origen: string;
  segmento_manual: ClientSegmentKey | null;
  notas: string;
  campos_personalizados: Record<string, string | number | boolean>;
}

export type ClientImportRowStatus = 'create' | 'duplicate' | 'error';
export type ClientImportDuplicateReason = 'documento' | 'telefono';
export type ClientImportDuplicateStrategy = 'skip' | 'update';

export const ClientImportDuplicateStrategySchema = z.enum(['skip', 'update']);

export interface ClientImportPreviewRow {
  rowNumber: number;
  status: ClientImportRowStatus;
  displayName: string;
  raw: ClientImportRawRow;
  normalized: ClientImportNormalizedRow | null;
  errors: string[];
  duplicateReason?: ClientImportDuplicateReason;
  duplicateScope?: 'database' | 'file';
  existingClientId?: string;
  existingClientName?: string;
}

export interface ClientImportPreviewSummary {
  total: number;
  toCreate: number;
  duplicates: number;
  withErrors: number;
}

export interface ClientImportPreviewResult {
  summary: ClientImportPreviewSummary;
  rows: ClientImportPreviewRow[];
}

export interface ClientImportConfirmResult {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedRows: Array<{
    rowNumber: number;
    displayName: string;
    raw: ClientImportRawRow;
    errors: string[];
  }>;
}

const HEADER_ALIASES: Record<ClientImportCanonicalField, readonly string[]> = {
  tipo: [
    'tipo',
    'tipo persona',
    'tipo de persona',
    'tipo cliente',
    'tipo de cliente',
    'persona o empresa',
  ],
  nombres: ['nombres', 'nombre', 'primer nombre'],
  apellidos: ['apellidos', 'apellido'],
  razon_social: ['razon social', 'denominacion social', 'empresa'],
  nombre_comercial: ['nombre comercial', 'nombre de fantasia', 'marca comercial'],
  nombre_o_razon_social: ['nombre o razon social', 'nombre completo', 'cliente'],
  documento_tipo: ['tipo de documento', 'tipo documento', 'tipo doc', 'doc tipo', 'tipo dni ruc'],
  documento_numero: [
    'numero de documento',
    'numero documento',
    'nro documento',
    'nro de documento',
    'documento',
    'dni ruc',
    'dni/ruc',
    'dni',
    'ruc',
  ],
  telefono_tipo: [
    'tipo de telefono',
    'tipo telefono',
    'tipo de celular',
    'tipo celular',
    'tipo fono',
  ],
  codigo_pais: [
    'codigo de pais',
    'codigo pais',
    'prefijo',
    'prefijo pais',
    'prefijo telefonico',
    'indicativo',
    'indicativo pais',
  ],
  telefono: [
    'telefono',
    'celular',
    'movil',
    'whatsapp',
    'telefono principal',
    'celular principal',
    'fono',
  ],
  telefono_contacto: [
    'contacto del telefono',
    'contacto telefono',
    'nombre contacto telefono',
    'persona contacto telefono',
  ],
  telefono_2_tipo: [
    'tipo de telefono 2',
    'tipo telefono 2',
    'tipo de celular 2',
    'tipo celular 2',
    'tipo fono 2',
  ],
  codigo_pais_2: [
    'codigo de pais 2',
    'codigo pais 2',
    'prefijo 2',
    'prefijo pais 2',
    'indicativo 2',
    'indicativo pais 2',
  ],
  telefono_2: [
    'telefono 2',
    'celular 2',
    'movil 2',
    'whatsapp 2',
    'telefono secundario',
    'celular secundario',
    'otro telefono',
  ],
  correo_tipo: ['tipo de correo', 'tipo correo', 'tipo de email', 'tipo email'],
  correo: ['correo', 'correo electronico', 'email', 'e mail', 'e-mail', 'mail'],
  correo_contacto: [
    'contacto del correo',
    'contacto correo',
    'nombre contacto correo',
    'persona contacto correo',
  ],
  direccion_tipo: ['tipo de direccion', 'tipo direccion', 'tipo de domicilio', 'tipo domicilio'],
  departamento: ['departamento', 'region', 'estado'],
  provincia: ['provincia', 'municipio'],
  distrito: ['distrito', 'zona', 'ciudad'],
  direccion: ['direccion', 'domicilio', 'direccion principal'],
  referencia: ['referencia', 'referencia de direccion'],
  anillo_cobertura: [
    'anillo de cobertura',
    'anillo cobertura',
    'anillo',
    'zona cobertura',
    'zona de cobertura',
  ],
  google_maps_url: [
    'enlace google maps',
    'google maps',
    'link google maps',
    'url google maps',
    'ubicacion google maps',
    'enlace mapa',
    'coordenadas',
    'mapa',
  ],
  origen: ['origen', 'fuente', 'canal', 'como nos conocio'],
  segmento: ['segmento', 'segmento cliente', 'segmento manual', 'categoria', 'clasificacion'],
  notas: ['notas', 'nota', 'observaciones', 'comentarios'],
};

function normalizeHeaderKey(raw: string): string {
  return normalizeClientSearchText(raw)
    .replace(/[/._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveImportHeaderField(header: string): ClientImportCanonicalField | null {
  const key = normalizeHeaderKey(header);
  if (!key) return null;

  for (const [field, aliases] of Object.entries(HEADER_ALIASES) as Array<
    [ClientImportCanonicalField, readonly string[]]
  >) {
    if (aliases.includes(key)) {
      return field;
    }
  }
  return null;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizePersonTypeValue(
  raw: string,
  hasRazonSocial: boolean,
  docType: string,
): ClientPersonType {
  const norm = normalizeClientSearchText(raw);
  if (
    norm === 'empresa' ||
    norm === 'juridica' ||
    norm === 'persona juridica' ||
    norm === 'compania' ||
    norm === 'negocio'
  ) {
    return 'empresa';
  }
  if (
    norm === 'persona' ||
    norm === 'natural' ||
    norm === 'persona natural' ||
    norm === 'particular'
  ) {
    return 'persona';
  }
  if (docType.toUpperCase() === 'RUC') {
    return 'empresa';
  }
  if (hasRazonSocial) {
    return 'empresa';
  }
  return 'persona';
}

function splitFullName(fullName: string): { nombres: string; apellidos: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { nombres: '', apellidos: '' };
  if (parts.length === 1) return { nombres: parts[0], apellidos: '' };
  if (parts.length === 2) return { nombres: parts[0], apellidos: parts[1] };
  return {
    nombres: parts.slice(0, parts.length - 2).join(' '),
    apellidos: parts.slice(parts.length - 2).join(' '),
  };
}

function getActiveOptions<T extends { activo?: boolean }>(items: readonly T[]): T[] {
  return items.filter((item) => item.activo !== false);
}

function matchActiveCatalogOption(
  rawValue: string,
  options: ReadonlyArray<{ codigo: string; nombre: string; activo?: boolean }>,
): { codigo: string; nombre: string } | null {
  const target = normalizeClientSearchText(rawValue);
  if (!target) return null;
  return (
    getActiveOptions(options).find(
      (opt) =>
        normalizeClientSearchText(opt.codigo) === target ||
        normalizeClientSearchText(opt.nombre) === target,
    ) ?? null
  );
}

function extractPhonePrefix(rawPrefix: string): string | null {
  const trimmed = rawPrefix.trim();
  if (!trimmed) return null;
  const match = /^\+(\d{1,4})\b/.exec(trimmed);
  if (!match) return null;
  const candidate = `+${match[1]}`;
  if (CLIENT_PHONE_PREFIXES.some((p) => p.code === candidate) || /^\+\d{1,4}$/.test(candidate)) {
    return candidate;
  }
  return null;
}

function inferDocumentTypeCode(
  rawDocNumber: string,
  personType: ClientPersonType,
  config: ClientConfigCatalog,
): string {
  const normalizedDoc = normalizeClientDocument(rawDocNumber);
  if (!normalizedDoc) return '';
  const activeDocs = getActiveOptions(config.tipos_documento);
  const preferred = /^\d{11}$/.test(normalizedDoc)
    ? 'RUC'
    : /^\d{8}$/.test(normalizedDoc)
      ? 'DNI'
      : personType === 'empresa'
        ? 'RUC'
        : 'DNI';
  const found = activeDocs.find((d) => d.codigo.toUpperCase() === preferred);
  return found?.codigo ?? preferred;
}

const SEGMENT_IMPORT_MAP: ReadonlyArray<{
  key: ClientSegmentKey;
  aliases: readonly string[];
}> = [
  { key: 'vip', aliases: ['vip'] },
  { key: 'recurrente', aliases: ['recurrente'] },
  { key: 'nuevo', aliases: ['nuevo'] },
  { key: 'en_riesgo', aliases: ['en_riesgo', 'en riesgo'] },
  { key: 'prospecto', aliases: ['prospecto'] },
];

function validateAndComposePhone(
  rawPhone: string,
  rawPrefix: string,
  label: string,
  errors: string[],
): { telefono: string; telefono_digitos: string } {
  if (!rawPhone) return { telefono: '', telefono_digitos: '' };

  let prefix = DEFAULT_PHONE_PREFIX;
  let localNumber = rawPhone;
  let prefixValid = true;

  if (rawPhone.startsWith('+')) {
    const split = splitPhonePrefix(rawPhone);
    prefix = split.prefix || DEFAULT_PHONE_PREFIX;
    localNumber = split.localNumber;
  } else {
    if (rawPrefix) {
      const extracted = extractPhonePrefix(rawPrefix);
      if (!extracted) {
        errors.push(
          label === 'teléfono'
            ? `Código de país inválido («${rawPrefix}»). Ejemplo: +51.`
            : `Código de país del ${label} inválido («${rawPrefix}»). Ejemplo: +51.`,
        );
        prefixValid = false;
      } else {
        prefix = extracted;
      }
    }
    localNumber = rawPhone;
  }

  if (!prefixValid) return { telefono: '', telefono_digitos: '' };

  const composed = composePhoneNumber(prefix, localNumber);
  const digits = normalizePhoneDigits(composed);
  if (digits.length < 6 || digits.length > 15) {
    errors.push(`El ${label} debe tener entre 6 y 15 dígitos válidos.`);
    return { telefono: '', telefono_digitos: '' };
  }
  return { telefono: composed, telefono_digitos: digits };
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export interface ClientImportRowValidationResult {
  valid: boolean;
  errors: string[];
  displayName: string;
  normalized: ClientImportNormalizedRow | null;
}

/**
 * Valida y normaliza una fila importada usando las reglas de @vittkly/shared
 * y la configuración activa de catálogos/documentos/orígenes/anillos/campos de la empresa.
 */
export function validateClientImportRow(
  raw: ClientImportRawRow,
  config: ClientConfigCatalog = DEFAULT_CLIENT_CONFIG,
): ClientImportRowValidationResult {
  const errors: string[] = [];

  const rawTipo = (raw.tipo ?? '').trim();
  const rawNombres = (raw.nombres ?? '').trim();
  const rawApellidos = (raw.apellidos ?? '').trim();
  const rawRazonSocial = (raw.razon_social ?? '').trim();
  const rawNombreComercial = (raw.nombre_comercial ?? '').trim();
  const rawNombreORazon = (raw.nombre_o_razon_social ?? '').trim();
  const rawDocTipo = (raw.documento_tipo ?? '').trim();
  const rawDocNum = (raw.documento_numero ?? '').trim();
  const rawTelefonoTipo = (raw.telefono_tipo ?? '').trim();
  const rawCodigoPais = (raw.codigo_pais ?? '').trim();
  const rawTelefono = (raw.telefono ?? '').trim();
  const rawTelefonoContacto = (raw.telefono_contacto ?? '').trim();
  const rawTelefono2Tipo = (raw.telefono_2_tipo ?? '').trim();
  const rawCodigoPais2 = (raw.codigo_pais_2 ?? '').trim();
  const rawTelefono2 = (raw.telefono_2 ?? '').trim();
  const rawCorreoTipo = (raw.correo_tipo ?? '').trim();
  const rawCorreo = (raw.correo ?? '').trim();
  const rawCorreoContacto = (raw.correo_contacto ?? '').trim();
  const rawDireccionTipo = (raw.direccion_tipo ?? '').trim();
  const rawDepartamento = (raw.departamento ?? '').trim();
  const rawProvincia = (raw.provincia ?? '').trim();
  const rawDistrito = (raw.distrito ?? '').trim();
  const rawDireccion = (raw.direccion ?? '').trim();
  const rawReferencia = (raw.referencia ?? '').trim();
  const rawAnilloCobertura = (raw.anillo_cobertura ?? '').trim();
  const rawGoogleMapsUrl = (raw.google_maps_url ?? '').trim();
  const rawOrigen = (raw.origen ?? '').trim();
  const rawSegmento = (raw.segmento ?? '').trim();
  const rawNotas = (raw.notas ?? '').trim();

  if (rawTipo) {
    const normTipo = normalizeClientSearchText(rawTipo);
    const validTypeValues = [
      'persona',
      'natural',
      'persona natural',
      'particular',
      'empresa',
      'juridica',
      'persona juridica',
      'compania',
      'negocio',
    ];
    if (!validTypeValues.includes(normTipo)) {
      errors.push(`Tipo de cliente inválido («${rawTipo}»). Usa «Persona» o «Empresa».`);
    }
  }

  const activeDocTypes = getActiveOptions(config.tipos_documento);
  let matchedDocTypeCode = '';
  if (rawDocTipo) {
    const matched = matchActiveCatalogOption(rawDocTipo, activeDocTypes);
    if (!matched) {
      const optionsLabel = activeDocTypes.map((d) => d.codigo).join(', ') || 'ninguno activo';
      errors.push(
        `Tipo de documento inválido («${rawDocTipo}»). Opciones disponibles: ${optionsLabel}.`,
      );
    } else {
      matchedDocTypeCode = matched.codigo;
    }
  }

  const inferredDocType = matchedDocTypeCode || inferDocumentTypeCode(rawDocNum, 'persona', config);
  const tipo_persona = normalizePersonTypeValue(
    rawTipo,
    Boolean(rawRazonSocial || (rawNombreORazon && !rawNombres && !rawApellidos)),
    inferredDocType,
  );

  let nombres = rawNombres;
  let apellidos = rawApellidos;
  let razon_social = '';
  const nombre_comercial = rawNombreComercial;

  if (tipo_persona === 'empresa') {
    razon_social =
      rawRazonSocial ||
      rawNombreORazon ||
      [rawNombres, rawApellidos].filter(Boolean).join(' ').trim();
    nombres = '';
    apellidos = '';
    if (!razon_social) {
      errors.push('Falta la razón social de la empresa.');
    }
  } else {
    if (!nombres && !apellidos && rawNombreORazon) {
      const split = splitFullName(rawNombreORazon);
      nombres = split.nombres;
      apellidos = split.apellidos;
    }
    razon_social = rawRazonSocial;
    if (!nombres) {
      errors.push('Falta el nombre del cliente.');
    }
  }

  const displayName =
    buildClientDisplayName({
      tipo_persona,
      nombres,
      apellidos,
      razon_social,
      nombre_comercial,
    }) ||
    rawRazonSocial ||
    rawNombreORazon ||
    rawNombreComercial ||
    `Fila ${raw.rowNumber}`;

  // Documento
  const documento_tipo = rawDocNum
    ? matchedDocTypeCode || inferDocumentTypeCode(rawDocNum, tipo_persona, config)
    : matchedDocTypeCode;
  const documento_numero_normalizado = normalizeClientDocument(rawDocNum);

  if (rawDocNum && documento_tipo) {
    const docDef = activeDocTypes.find(
      (d) => d.codigo.toUpperCase() === documento_tipo.toUpperCase(),
    );
    const docError = validateDocumentNumber(rawDocNum, docDef);
    if (docError) {
      errors.push(docError);
    }
  }

  // Tipo de teléfono
  const activePhoneTypes = getActiveOptions(config.tipos_telefono);
  let telefono_tipo = activePhoneTypes[0]?.codigo ?? 'movil';
  if (rawTelefonoTipo) {
    const matchedPhoneType = matchActiveCatalogOption(rawTelefonoTipo, activePhoneTypes);
    if (!matchedPhoneType) {
      const optionsLabel = activePhoneTypes.map((t) => t.nombre).join(', ') || 'ninguno activo';
      errors.push(
        `Tipo de teléfono inválido («${rawTelefonoTipo}»). Opciones disponibles: ${optionsLabel}.`,
      );
    } else {
      telefono_tipo = matchedPhoneType.codigo;
    }
  }

  // Teléfono + Código de país
  const { telefono, telefono_digitos } = validateAndComposePhone(
    rawTelefono,
    rawCodigoPais,
    'teléfono',
    errors,
  );

  // Teléfono 2 (opcional)
  let telefono_2_tipo = '';
  let telefono_2 = '';
  let telefono_2_digitos = '';
  if (rawTelefono2) {
    telefono_2_tipo = activePhoneTypes[0]?.codigo ?? 'movil';
    if (rawTelefono2Tipo) {
      const matchedPhone2Type = matchActiveCatalogOption(rawTelefono2Tipo, activePhoneTypes);
      if (!matchedPhone2Type) {
        const optionsLabel = activePhoneTypes.map((t) => t.nombre).join(', ') || 'ninguno activo';
        errors.push(
          `Tipo de teléfono 2 inválido («${rawTelefono2Tipo}»). Opciones disponibles: ${optionsLabel}.`,
        );
      } else {
        telefono_2_tipo = matchedPhone2Type.codigo;
      }
    }
    const phone2 = validateAndComposePhone(rawTelefono2, rawCodigoPais2, 'teléfono 2', errors);
    telefono_2 = phone2.telefono;
    telefono_2_digitos = phone2.telefono_digitos;
  }

  // Tipo de correo y correo
  const activeEmailTypes = getActiveOptions(config.tipos_correo);
  let correo_tipo = activeEmailTypes[0]?.codigo ?? 'personal';
  if (rawCorreoTipo) {
    const matchedEmailType = matchActiveCatalogOption(rawCorreoTipo, activeEmailTypes);
    if (!matchedEmailType) {
      const optionsLabel = activeEmailTypes.map((t) => t.nombre).join(', ') || 'ninguno activo';
      errors.push(
        `Tipo de correo inválido («${rawCorreoTipo}»). Opciones disponibles: ${optionsLabel}.`,
      );
    } else {
      correo_tipo = matchedEmailType.codigo;
    }
  }

  if (rawCorreo && !EMAIL_REGEX.test(rawCorreo)) {
    errors.push(`El correo «${rawCorreo}» no tiene un formato válido.`);
  }

  // Tipo de dirección
  const activeAddressTypes = getActiveOptions(config.tipos_direccion);
  let direccion_tipo = activeAddressTypes[0]?.codigo ?? 'casa';
  if (rawDireccionTipo) {
    const matchedAddressType = matchActiveCatalogOption(rawDireccionTipo, activeAddressTypes);
    if (!matchedAddressType) {
      const optionsLabel = activeAddressTypes.map((t) => t.nombre).join(', ') || 'ninguno activo';
      errors.push(
        `Tipo de dirección inválido («${rawDireccionTipo}»). Opciones disponibles: ${optionsLabel}.`,
      );
    } else {
      direccion_tipo = matchedAddressType.codigo;
    }
  }

  // Anillo de cobertura
  const activeRings = getActiveOptions(config.anillos_cobertura ?? []);
  let anillo_cobertura = '';
  if (rawAnilloCobertura) {
    if (activeRings.length > 0) {
      const matchedRing = matchActiveCatalogOption(rawAnilloCobertura, activeRings);
      if (!matchedRing) {
        const optionsLabel = activeRings.map((r) => r.nombre).join(', ');
        errors.push(
          `Anillo de cobertura inválido («${rawAnilloCobertura}»). Opciones disponibles: ${optionsLabel}.`,
        );
      } else {
        anillo_cobertura = matchedRing.codigo;
      }
    } else {
      anillo_cobertura = rawAnilloCobertura;
    }
  }

  // Enlace Google Maps / coordenadas
  let latitud: number | null = null;
  let longitud: number | null = null;
  if (rawGoogleMapsUrl) {
    const parsedCoords = parseGoogleMapsLocation(rawGoogleMapsUrl);
    if (!parsedCoords) {
      errors.push('Enlace de Google Maps o coordenadas inválidas.');
    } else {
      latitud = parsedCoords.lat;
      longitud = parsedCoords.lng;
    }
  }

  // Origen
  const activeOrigins = getActiveOptions(config.origenes_cliente);
  let origen = '';
  if (rawOrigen) {
    const matchedOrigin = matchActiveCatalogOption(rawOrigen, activeOrigins);
    if (!matchedOrigin) {
      const optionsLabel = activeOrigins.map((o) => o.nombre).join(', ') || 'ninguno activo';
      errors.push(`Origen inválido («${rawOrigen}»). Opciones disponibles: ${optionsLabel}.`);
    } else {
      origen = matchedOrigin.codigo;
    }
  }

  // Segmento
  let segmento_manual: ClientSegmentKey | null = null;
  if (rawSegmento) {
    const normSeg = normalizeClientSearchText(rawSegmento);
    if (normSeg === 'automatico') {
      segmento_manual = null;
    } else {
      const matchedSeg = SEGMENT_IMPORT_MAP.find((entry) => entry.aliases.includes(normSeg));
      if (!matchedSeg) {
        errors.push(
          `Segmento inválido («${rawSegmento}»). Opciones disponibles: ${CLIENT_IMPORT_SEGMENT_OPTIONS.join(', ')}.`,
        );
      } else {
        segmento_manual = matchedSeg.key;
      }
    }
  }

  // Campos personalizados dinámicos
  const campos_personalizados: Record<string, string | number | boolean> = {};
  const rawCustomEntries = Object.entries(raw.campos_personalizados ?? {});
  const normalizedCustomLookup = new Map<string, string>();
  for (const [key, val] of rawCustomEntries) {
    const normKey = normalizeClientSearchText(key);
    const trimmedVal = typeof val === 'string' ? val.trim() : '';
    if (normKey && trimmedVal && !normalizedCustomLookup.has(normKey)) {
      normalizedCustomLookup.set(normKey, trimmedVal);
    }
  }

  for (const field of getSortedActiveCustomFields(config)) {
    const rawVal =
      normalizedCustomLookup.get(normalizeClientSearchText(field.codigo)) ??
      normalizedCustomLookup.get(normalizeClientSearchText(field.nombre)) ??
      '';

    if (!rawVal) {
      if (field.obligatorio) {
        errors.push(`Falta el campo personalizado obligatorio «${field.nombre}».`);
      }
      continue;
    }

    if (field.tipo === 'numero') {
      const numericCandidate = rawVal.replace(',', '.');
      if (!/^-?\d+(?:\.\d+)?$/.test(numericCandidate)) {
        errors.push(`El campo «${field.nombre}» debe ser un número válido («${rawVal}»).`);
      } else {
        const parsedNum = Number(numericCandidate);
        if (!Number.isFinite(parsedNum)) {
          errors.push(`El campo «${field.nombre}» debe ser un número válido («${rawVal}»).`);
        } else {
          campos_personalizados[field.codigo] = parsedNum;
        }
      }
    } else if (field.tipo === 'booleano' || field.tipo === 'bool') {
      const normBool = normalizeClientSearchText(rawVal);
      if (normBool === 'si' || normBool === 'true' || normBool === '1') {
        campos_personalizados[field.codigo] = true;
      } else if (normBool === 'no' || normBool === 'false' || normBool === '0') {
        campos_personalizados[field.codigo] = false;
      } else {
        errors.push(`El campo «${field.nombre}» debe ser «Sí» o «No» («${rawVal}»).`);
      }
    } else if (field.tipo === 'lista') {
      const opts = field.opciones ?? [];
      if (opts.length > 0) {
        const target = normalizeClientSearchText(rawVal);
        const matchedOpt = opts.find((opt) => normalizeClientSearchText(opt) === target);
        if (!matchedOpt) {
          errors.push(
            `Valor inválido para «${field.nombre}» («${rawVal}»). Opciones disponibles: ${opts.join(', ')}.`,
          );
        } else {
          campos_personalizados[field.codigo] = matchedOpt;
        }
      } else {
        campos_personalizados[field.codigo] = rawVal;
      }
    } else if (field.tipo === 'fecha') {
      if (!isValidIsoDate(rawVal)) {
        errors.push(
          `El campo «${field.nombre}» debe tener formato de fecha YYYY-MM-DD («${rawVal}»).`,
        );
      } else {
        campos_personalizados[field.codigo] = rawVal;
      }
    } else {
      campos_personalizados[field.codigo] = rawVal;
    }
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      displayName,
      normalized: null,
    };
  }

  return {
    valid: true,
    errors: [],
    displayName,
    normalized: {
      rowNumber: raw.rowNumber,
      tipo_persona,
      nombres,
      apellidos,
      razon_social,
      nombre_comercial,
      displayName,
      documento_tipo,
      documento_numero: rawDocNum,
      documento_numero_normalizado,
      telefono_tipo,
      telefono,
      telefono_digitos,
      telefono_contacto: rawTelefonoContacto,
      telefono_2_tipo,
      telefono_2,
      telefono_2_digitos,
      correo_tipo,
      correo: rawCorreo,
      correo_contacto: rawCorreoContacto,
      direccion_tipo,
      departamento: rawDepartamento,
      provincia: rawProvincia,
      distrito: rawDistrito,
      direccion: rawDireccion,
      referencia: rawReferencia,
      anillo_cobertura,
      latitud,
      longitud,
      origen,
      segmento_manual,
      notas: rawNotas,
      campos_personalizados,
    },
  };
}

// ---------------------------------------------------------------------------
// CSV helpers (parsing + template + errors export)
// ---------------------------------------------------------------------------

function escapeCsvCell(value: string): string {
  const safe = value ?? '';
  if (/[",\r\n;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export const CLIENT_IMPORT_TEMPLATE_SAMPLE_ROWS: readonly (readonly string[])[] = [
  [
    'Persona',
    'María',
    'García López',
    '',
    '',
    'DNI',
    '71234568',
    'Móvil',
    '+51',
    '987 654 321',
    'María García',
    'Casa',
    '+51',
    '01 445 6789',
    'Personal',
    'maria.garcia@ejemplo.com',
    'María García',
    'Casa',
    'Lima',
    'Lima',
    'Miraflores',
    'Av. Larco 450',
    'Frente al parque',
    '',
    '-12.1219,-77.0297',
    'WhatsApp',
    'Automático',
    'Prefiere atención en la mañana',
  ],
  [
    'Empresa',
    '',
    '',
    'Inmobiliaria Sur SAC',
    'InmoSur',
    'RUC',
    '20123456789',
    'Oficina',
    '+51',
    '911 222 333',
    'Carlos Mendoza',
    'Móvil',
    '+51',
    '988 111 222',
    'Facturación',
    'contacto@inmobiliariasur.pe',
    'Área de Finanzas',
    'Oficina',
    'Lima',
    'Lima',
    'San Isidro',
    'Av. Javier Prado Este 1200',
    'Torre B Piso 4',
    '',
    'https://maps.google.com/?q=-12.0912,-77.0273',
    'Referido',
    'VIP',
    'Solicitar orden de compra antes de visitar',
  ],
] as const;

export function buildClientImportTemplateCsv(config?: ClientConfigCatalog): string {
  const headers = buildClientImportTemplateColumns(config);
  const extraCount = Math.max(0, headers.length - CLIENT_IMPORT_TEMPLATE_COLUMNS.length);
  const extraPad = extraCount > 0 ? Array.from({ length: extraCount }, () => '') : [];
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = CLIENT_IMPORT_TEMPLATE_SAMPLE_ROWS.map((row) =>
    [...row, ...extraPad].map(escapeCsvCell).join(','),
  );
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}\r\n`;
}

export function buildClientImportErrorsCsv(
  errorRows: ReadonlyArray<{
    rowNumber: number;
    raw: ClientImportRawRow;
    errors: string[];
  }>,
  config?: ClientConfigCatalog,
): string {
  const customFields = getSortedActiveCustomFields(config);
  const headers = ['Fila', ...buildClientImportTemplateColumns(config), 'Errores'];
  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const item of errorRows) {
    const r = item.raw;
    const customMap = r.campos_personalizados ?? {};
    const customCells = customFields.map((field) => {
      if (customMap[field.nombre] !== undefined) return customMap[field.nombre];
      if (customMap[field.codigo] !== undefined) return customMap[field.codigo];
      const targetName = normalizeClientSearchText(field.nombre);
      const targetCode = normalizeClientSearchText(field.codigo);
      for (const [k, v] of Object.entries(customMap)) {
        const nk = normalizeClientSearchText(k);
        if (nk === targetName || nk === targetCode) return v;
      }
      return '';
    });

    const cells = [
      String(item.rowNumber),
      r.tipo,
      r.nombres,
      r.apellidos,
      r.razon_social || r.nombre_o_razon_social || '',
      r.nombre_comercial || '',
      r.documento_tipo,
      r.documento_numero,
      r.telefono_tipo || '',
      r.codigo_pais || '',
      r.telefono,
      r.telefono_contacto || '',
      r.telefono_2_tipo || '',
      r.codigo_pais_2 || '',
      r.telefono_2 || '',
      r.correo_tipo || '',
      r.correo,
      r.correo_contacto || '',
      r.direccion_tipo || '',
      r.departamento || '',
      r.provincia || '',
      r.distrito,
      r.direccion,
      r.referencia,
      r.anillo_cobertura || '',
      r.google_maps_url || '',
      r.origen,
      r.segmento || '',
      r.notas,
      ...customCells,
      item.errors.join(' | '),
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function detectCsvDelimiter(firstLine: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas += 1;
      if (ch === ';') semicolons += 1;
    }
  }
  return semicolons > commas ? ';' : ',';
}

export function parseCsvMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const firstNewline = text.search(/\r?\n/);
  const firstLine = firstNewline === -1 ? text : text.slice(0, firstNewline);
  const delimiter = detectCsvDelimiter(firstLine);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0));
}

// ---------------------------------------------------------------------------
// Native zero-dependency OOXML (.xlsx) writer & reader (Browser / Node / CF Workers)
// ---------------------------------------------------------------------------

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlUnescape(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&');
}

function colIndexToLetter(index: number): string {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function colLetterToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface MinimalDecompressionStreamCtor {
  new (format: string): unknown;
}

interface MinimalBlobCtor {
  new (parts: unknown[]): {
    stream(): {
      pipeThrough(transform: unknown): unknown;
    };
  };
}

interface MinimalResponseCtor {
  new (body: unknown): {
    arrayBuffer(): Promise<ArrayBuffer>;
  };
}

function encodeUtf8(str: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i += 1;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

function decodeUtf8(bytes: Uint8Array): string {
  const chunks: string[] = [];
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      chunks.push(String.fromCharCode(b0));
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++];
      chunks.push(String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f)));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      chunks.push(String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f)));
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const cp =
        (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
      chunks.push(String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)));
    } else {
      chunks.push('\uFFFD');
    }
  }
  return chunks.join('');
}

function buildZipStore(entries: Array<{ name: string; content: string }>): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encodeUtf8(entry.name);
    const dataBytes = encodeUtf8(entry.content);
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + endRecord.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, endRecord]) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

export interface FormattedXlsxDropdown {
  colIndex: number;
  values: readonly string[];
}

export interface FormattedXlsxOptions {
  sheetName: string;
  headers: readonly string[];
  rows: ReadonlyArray<readonly (string | number)[]>;
  dropdowns?: ReadonlyArray<FormattedXlsxDropdown>;
}

function sanitizeSheetName(raw: string): string {
  const cleaned = raw.replace(/[\\/?*[\]:]/g, ' ').trim();
  return (cleaned || 'Datos').slice(0, 31);
}

function buildColumnsXml(
  headers: readonly string[],
  rows: ReadonlyArray<readonly (string | number)[]>,
): string {
  const colCount = headers.reduce(
    (max, _, idx) => Math.max(max, idx + 1),
    rows.reduce((max, row) => Math.max(max, row.length), 0),
  );
  if (colCount === 0) return '';

  const cols: string[] = [];
  for (let c = 0; c < colCount; c += 1) {
    let maxLen = String(headers[c] ?? '').length;
    for (const row of rows) {
      const cellLen = String(row[c] ?? '').length;
      if (cellLen > maxLen) maxLen = cellLen;
    }
    const width = Math.min(45, Math.max(15, maxLen + 5));
    cols.push(`<col min="${c + 1}" max="${c + 1}" width="${width}" customWidth="1"/>`);
  }
  return `<cols>${cols.join('')}</cols>`;
}

function buildStylesXml(): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
    '<font><sz val="11"/><color rgb="FF1F2937"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FF0F354C"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="3">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFE6F2F8"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border>' +
    '<left style="thin"><color rgb="FFCBD5E1"/></left>' +
    '<right style="thin"><color rgb="FFCBD5E1"/></right>' +
    '<top style="thin"><color rgb="FFCBD5E1"/></top>' +
    '<bottom style="thin"><color rgb="FFB6D4E3"/></bottom>' +
    '<diagonal/>' +
    '</border>' +
    '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="3">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>'
  );
}

function buildWorksheetCellXml(ref: string, value: string | number, styleIndex: number): string {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}" s="${styleIndex}"><v>${value}</v></c>`;
  }
  return `<c r="${ref}" s="${styleIndex}" t="inlineStr"><is><t>${xmlEscape(String(value ?? ''))}</t></is></c>`;
}

/**
 * Genera un archivo .xlsx OOXML estilizado sin dependencias externas:
 * cabecera en negrita con fondo suave, columnas auto-ajustadas, fila 1 congelada,
 * autofiltro y desplegables nativos en hoja `Catalogos`.
 */
export function buildFormattedXlsx(options: FormattedXlsxOptions): Uint8Array {
  const safeSheetName = sanitizeSheetName(options.sheetName);
  const { headers, rows } = options;
  const validDropdowns = (options.dropdowns ?? []).filter(
    (dd) => dd.colIndex >= 0 && dd.values.length > 0,
  );
  const hasCatalogSheet = validDropdowns.length > 0;

  const headerCellsXml = headers
    .map((cell, colIndex) => buildWorksheetCellXml(`${colIndexToLetter(colIndex)}1`, cell, 1))
    .join('');
  const dataRowsXml = rows
    .map((row, rowIndex) => {
      const rNum = rowIndex + 2;
      const cellsXml = row
        .map((cell, colIndex) =>
          buildWorksheetCellXml(`${colIndexToLetter(colIndex)}${rNum}`, cell, 2),
        )
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');
  const sheetRowsXml = `<row r="1" ht="24" customHeight="1">${headerCellsXml}</row>${dataRowsXml}`;

  const colsXml = buildColumnsXml(headers, rows);
  const lastColLetter = colIndexToLetter(Math.max(0, headers.length - 1));
  const autoFilterXml = headers.length > 0 ? `<autoFilter ref="A1:${lastColLetter}1"/>` : '';

  let dataValidationsXml = '';
  let sheet2Xml: string | null = null;

  if (hasCatalogSheet) {
    const dvItems = validDropdowns.map((dd, ddIdx) => {
      const colLetter = colIndexToLetter(dd.colIndex);
      const catCol = colIndexToLetter(ddIdx);
      const lastRow = dd.values.length + 1;
      return (
        `<dataValidation type="list" allowBlank="1" showDropDown="0" sqref="${colLetter}2:${colLetter}2001">` +
        `<formula1>Catalogos!$${catCol}$2:$${catCol}$${lastRow}</formula1>` +
        '</dataValidation>'
      );
    });
    dataValidationsXml = `<dataValidations count="${dvItems.length}">${dvItems.join('')}</dataValidations>`;

    const catHeaders = validDropdowns.map(
      (dd) => headers[dd.colIndex] ?? `Lista ${dd.colIndex + 1}`,
    );
    const maxValuesLen = validDropdowns.reduce((max, dd) => Math.max(max, dd.values.length), 0);
    const catHeaderCellsXml = catHeaders
      .map((cell, colIdx) => buildWorksheetCellXml(`${colIndexToLetter(colIdx)}1`, cell, 1))
      .join('');
    const catRows: string[][] = [];
    let catBodyXml = '';
    for (let r = 0; r < maxValuesLen; r += 1) {
      const rowValues: string[] = [];
      const rowCells = validDropdowns
        .map((dd, colIdx) => {
          const val = dd.values[r];
          if (val === undefined) return '';
          rowValues[colIdx] = val;
          return buildWorksheetCellXml(`${colIndexToLetter(colIdx)}${r + 2}`, val, 2);
        })
        .join('');
      catRows.push(rowValues);
      catBodyXml += `<row r="${r + 2}">${rowCells}</row>`;
    }
    const catColsXml = buildColumnsXml(catHeaders, catRows);
    sheet2Xml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      catColsXml +
      `<sheetData><row r="1" ht="22" customHeight="1">${catHeaderCellsXml}</row>${catBodyXml}</sheetData>` +
      '</worksheet>';
  }

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    (hasCatalogSheet
      ? '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      : '') +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets>' +
    `<sheet name="${xmlEscape(safeSheetName)}" sheetId="1" r:id="rId1"/>` +
    (hasCatalogSheet ? '<sheet name="Catalogos" sheetId="2" r:id="rId2"/>' : '') +
    '</sheets>' +
    '</workbook>';

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    (hasCatalogSheet
      ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
      : '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>') +
    '</Relationships>';

  const sheet1 =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '</sheetView></sheetViews>' +
    colsXml +
    `<sheetData>${sheetRowsXml}</sheetData>` +
    autoFilterXml +
    dataValidationsXml +
    '</worksheet>';

  const entries: Array<{ name: string; content: string }> = [
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbook },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRels },
    { name: 'xl/styles.xml', content: buildStylesXml() },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1 },
  ];

  if (sheet2Xml) {
    entries.push({ name: 'xl/worksheets/sheet2.xml', content: sheet2Xml });
  }

  return buildZipStore(entries);
}

/**
 * Genera un archivo .xlsx OOXML válido con la plantilla de importación de clientes,
 * columnas auto-ajustadas, estilos, desplegables nativos y 2 filas de ejemplo (Persona y Empresa).
 * Incluye las 28 columnas base más las columnas dinámicas de campos personalizados activos.
 */
export function buildClientImportTemplateXlsx(
  arg?:
    | ReadonlyArray<readonly string[]>
    | {
        config?: ClientConfigCatalog;
        rows?: ReadonlyArray<readonly string[]>;
      },
): Uint8Array {
  const isLegacyArray = Array.isArray(arg);
  const config = isLegacyArray
    ? DEFAULT_CLIENT_CONFIG
    : ((arg as { config?: ClientConfigCatalog } | undefined)?.config ?? DEFAULT_CLIENT_CONFIG);
  const activeCustomFields = getSortedActiveCustomFields(config);
  const customHeaders = activeCustomFields.map((field) => field.nombre);
  const defaultHeaders = [...CLIENT_IMPORT_TEMPLATE_COLUMNS, ...customHeaders];
  const extraPad = activeCustomFields.map(() => '');
  const matrix: ReadonlyArray<readonly string[]> = isLegacyArray
    ? arg
    : ((arg as { rows?: ReadonlyArray<readonly string[]> } | undefined)?.rows ?? [
        defaultHeaders,
        ...CLIENT_IMPORT_TEMPLATE_SAMPLE_ROWS.map((row) => [...row, ...extraPad]),
      ]);

  const headers = matrix[0] ?? defaultHeaders;
  const rows = matrix.slice(1);

  const activePhoneTypeNames = getActiveOptions(config.tipos_telefono).map((t) => t.nombre);
  const phonePrefixCodes = CLIENT_PHONE_PREFIXES.map((p) => p.code);
  const activeRingNames = getActiveOptions(config.anillos_cobertura ?? []).map((r) => r.nombre);

  const dropdowns: FormattedXlsxDropdown[] = [
    { colIndex: 0, values: ['Persona', 'Empresa'] },
    {
      colIndex: 5,
      values: getActiveOptions(config.tipos_documento).map((d) => d.codigo),
    },
    { colIndex: 7, values: activePhoneTypeNames },
    { colIndex: 8, values: phonePrefixCodes },
    { colIndex: 11, values: activePhoneTypeNames },
    { colIndex: 12, values: phonePrefixCodes },
    {
      colIndex: 14,
      values: getActiveOptions(config.tipos_correo).map((t) => t.nombre),
    },
    {
      colIndex: 17,
      values: getActiveOptions(config.tipos_direccion).map((t) => t.nombre),
    },
    ...(activeRingNames.length > 0 ? [{ colIndex: 23, values: activeRingNames }] : []),
    {
      colIndex: 25,
      values: getActiveOptions(config.origenes_cliente).map((o) => o.nombre),
    },
    { colIndex: 26, values: CLIENT_IMPORT_SEGMENT_OPTIONS },
  ];

  if (!isLegacyArray) {
    activeCustomFields.forEach((field, idx) => {
      const colIndex = CLIENT_IMPORT_TEMPLATE_COLUMNS.length + idx;
      if (field.tipo === 'lista' && field.opciones && field.opciones.length > 0) {
        dropdowns.push({ colIndex, values: field.opciones });
      } else if (field.tipo === 'booleano' || field.tipo === 'bool') {
        dropdowns.push({ colIndex, values: ['Sí', 'No'] });
      }
    });
  }

  return buildFormattedXlsx({
    sheetName: 'Clientes',
    headers,
    rows,
    dropdowns,
  });
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  const g = globalThis as unknown as {
    DecompressionStream?: MinimalDecompressionStreamCtor;
    Blob?: MinimalBlobCtor;
    Response?: MinimalResponseCtor;
  };
  if (!g.DecompressionStream || !g.Blob || !g.Response) {
    throw new Error(
      'Este navegador no soporta descompresión .xlsx nativa. Guarda tu archivo como CSV (.csv) e inténtalo nuevamente.',
    );
  }
  const stream = new g.Blob([compressed])
    .stream()
    .pipeThrough(new g.DecompressionStream('deflate-raw'));
  const buffer = await new g.Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

async function readZipEntries(bytes: Uint8Array): Promise<Map<string, string>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map<string, string>();

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the end
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('El archivo Excel (.xlsx) no tiene un formato válido o está dañado.');
  }

  const centralCount = view.getUint16(eocdOffset + 10, true);
  const centralOffset = view.getUint32(eocdOffset + 16, true);
  let cursor = centralOffset;

  for (let i = 0; i < centralCount; i += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
      break;
    }
    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const fileNameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const fileName = decodeUtf8(bytes.subarray(cursor + 46, cursor + 46 + fileNameLength));
    cursor += 46 + fileNameLength + extraLength + commentLength;

    if (!fileName.endsWith('.xml') && !fileName.endsWith('.rels')) continue;

    if (localHeaderOffset + 30 > bytes.length) continue;
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    let unpacked: Uint8Array;
    if (compressionMethod === 0) {
      unpacked = rawSlice;
    } else if (compressionMethod === 8) {
      unpacked = await inflateRawBytes(rawSlice);
    } else {
      continue;
    }
    entries.set(fileName.toLowerCase(), decodeUtf8(unpacked));
  }

  return entries;
}

function parseSharedStringsXml(xml: string | undefined): string[] {
  if (!xml) return [];
  const results: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const inner = siMatch[1];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
    let combined = '';
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(inner)) !== null) {
      combined += xmlUnescape(tMatch[1]);
    }
    results.push(combined);
  }
  return results;
}

function parseWorksheetXml(xml: string, sharedStrings: string[]): string[][] {
  const matrix: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowContent = rowMatch[1];
    const rowCells: string[] = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
    let cellMatch: RegExpExecArray | null;
    let fallbackCol = 0;

    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2];

      const refMatch = /\br="([A-Z]+)\d+"/i.exec(attrs);
      const colIdx = refMatch ? colLetterToIndex(refMatch[1].toUpperCase()) : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = /\bt="([^"]+)"/i.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : '';

      let value = '';
      if (cellType === 'inlineStr') {
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRegex.exec(body)) !== null) {
          value += xmlUnescape(tMatch[1]);
        }
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(body);
        const rawV = vMatch ? xmlUnescape(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = Number(rawV);
          value =
            Number.isInteger(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else if (cellType === 'b') {
          value = rawV === '1' ? 'Sí' : 'No';
        } else {
          value = rawV;
        }
      }

      while (rowCells.length <= colIdx) {
        rowCells.push('');
      }
      rowCells[colIdx] = value.trim();
    }

    if (rowCells.some((cell) => cell.length > 0)) {
      matrix.push(rowCells);
    }
  }

  return matrix;
}

export async function parseXlsxMatrix(input: ArrayBuffer | Uint8Array): Promise<string[][]> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const entries = await readZipEntries(bytes);

  const sharedStrings = parseSharedStringsXml(entries.get('xl/sharedstrings.xml'));
  const sheetXml =
    entries.get('xl/worksheets/sheet1.xml') ??
    Array.from(entries.entries()).find(([name]) => name.startsWith('xl/worksheets/sheet'))?.[1];

  if (!sheetXml) {
    throw new Error('No encontramos ninguna hoja de cálculo dentro del archivo .xlsx.');
  }

  return parseWorksheetXml(sheetXml, sharedStrings);
}

export interface ParsedClientImportSpreadsheet {
  ok: true;
  headers: string[];
  rows: ClientImportRawRow[];
}

export interface ParsedClientImportSpreadsheetError {
  ok: false;
  error: string;
}

export function mapMatrixToClientImportRows(
  matrix: string[][],
): ParsedClientImportSpreadsheet | ParsedClientImportSpreadsheetError {
  if (matrix.length === 0) {
    return {
      ok: false,
      error: 'El archivo está vacío. Descarga la plantilla y agrega al menos un cliente.',
    };
  }

  const headerRow = matrix[0];
  const columnMap = new Map<number, ClientImportCanonicalField>();
  const customColumnMap = new Map<number, string>();
  headerRow.forEach((header, idx) => {
    const trimmedHeader = header.trim();
    if (!trimmedHeader) return;
    const field = resolveImportHeaderField(trimmedHeader);
    if (field && !Array.from(columnMap.values()).includes(field)) {
      columnMap.set(idx, field);
    } else if (!field) {
      customColumnMap.set(idx, trimmedHeader);
    }
  });

  if (columnMap.size === 0) {
    return {
      ok: false,
      error:
        'No reconocimos las columnas esperadas (Tipo, Nombres, Apellidos, Razón social, Documento, Teléfono, Correo, Distrito, Dirección, Origen). Descarga la plantilla para usar el formato correcto.',
    };
  }

  const dataRows = matrix.slice(1);
  if (dataRows.length === 0) {
    return {
      ok: false,
      error: 'El archivo solo contiene encabezados y no tiene filas de clientes para importar.',
    };
  }

  if (dataRows.length > CLIENT_IMPORT_MAX_ROWS) {
    return {
      ok: false,
      error: `El archivo supera el máximo permitido de ${CLIENT_IMPORT_MAX_ROWS} filas por importación.`,
    };
  }

  const rows: ClientImportRawRow[] = dataRows.map((cells, idx) => {
    const record: ClientImportRawRow = {
      rowNumber: idx + 2,
      tipo: '',
      nombres: '',
      apellidos: '',
      razon_social: '',
      nombre_comercial: '',
      nombre_o_razon_social: '',
      documento_tipo: '',
      documento_numero: '',
      telefono_tipo: '',
      codigo_pais: '',
      telefono: '',
      telefono_contacto: '',
      telefono_2_tipo: '',
      codigo_pais_2: '',
      telefono_2: '',
      correo_tipo: '',
      correo: '',
      correo_contacto: '',
      direccion_tipo: '',
      departamento: '',
      provincia: '',
      distrito: '',
      direccion: '',
      referencia: '',
      anillo_cobertura: '',
      google_maps_url: '',
      origen: '',
      segmento: '',
      notas: '',
      campos_personalizados: {},
    };

    for (const [colIdx, field] of columnMap.entries()) {
      record[field] = (cells[colIdx] ?? '').trim();
    }

    for (const [colIdx, headerName] of customColumnMap.entries()) {
      const cellValue = (cells[colIdx] ?? '').trim();
      if (cellValue) {
        record.campos_personalizados[headerName] = cellValue;
      }
    }

    return record;
  });

  return {
    ok: true,
    headers: headerRow,
    rows,
  };
}

export async function parseClientImportFile(
  data: ArrayBuffer | Uint8Array | string,
  fileName: string,
): Promise<ParsedClientImportSpreadsheet | ParsedClientImportSpreadsheetError> {
  const lower = fileName.trim().toLowerCase();

  try {
    if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
      const text =
        typeof data === 'string'
          ? data
          : decodeUtf8(data instanceof Uint8Array ? data : new Uint8Array(data));
      const matrix = parseCsvMatrix(text);
      return mapMatrixToClientImportRows(matrix);
    }

    if (lower.endsWith('.xlsx')) {
      if (typeof data === 'string') {
        return {
          ok: false,
          error: 'No se pudo leer el archivo .xlsx. Intenta seleccionarlo nuevamente.',
        };
      }
      const matrix = await parseXlsxMatrix(data);
      return mapMatrixToClientImportRows(matrix);
    }

    if (lower.endsWith('.xls')) {
      return {
        ok: false,
        error:
          'El formato antiguo .xls no es compatible directamente. Guárdalo como Excel (.xlsx) o CSV (.csv) e inténtalo de nuevo.',
      };
    }

    return {
      ok: false,
      error: 'Formato de archivo no compatible. Sube un archivo .xlsx o .csv.',
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No pudimos leer el archivo. Verifica que sea un Excel (.xlsx) o CSV (.csv) válido.',
    };
  }
}
