import { z } from 'zod';
import {
  DEFAULT_CLIENT_CONFIG,
  DEFAULT_PHONE_PREFIX,
  buildClientDisplayName,
  composePhoneNumber,
  normalizeClientDocument,
  normalizePhoneDigits,
  splitPhonePrefix,
  validateDocumentNumber,
  type ClientConfigCatalog,
  type ClientPersonType,
} from './client.constants';
import { normalizeClientSearchText } from './client-search';

export const CLIENT_IMPORT_MAX_ROWS = 2000;

export const CLIENT_IMPORT_TEMPLATE_COLUMNS = [
  'Tipo',
  'Nombres',
  'Apellidos',
  'Nombre o Razón social',
  'Tipo de documento',
  'Número de documento',
  'Teléfono',
  'Correo',
  'Distrito',
  'Dirección',
  'Referencia',
  'Origen',
  'Notas',
] as const;

export type ClientImportTemplateColumn = (typeof CLIENT_IMPORT_TEMPLATE_COLUMNS)[number];

export type ClientImportCanonicalField =
  | 'tipo'
  | 'nombres'
  | 'apellidos'
  | 'nombre_o_razon_social'
  | 'documento_tipo'
  | 'documento_numero'
  | 'telefono'
  | 'correo'
  | 'distrito'
  | 'direccion'
  | 'referencia'
  | 'origen'
  | 'notas';

export const ClientImportRawRowSchema = z.object({
  rowNumber: z.number().int().min(1),
  tipo: z.string().optional().default(''),
  nombres: z.string().optional().default(''),
  apellidos: z.string().optional().default(''),
  nombre_o_razon_social: z.string().optional().default(''),
  documento_tipo: z.string().optional().default(''),
  documento_numero: z.string().optional().default(''),
  telefono: z.string().optional().default(''),
  correo: z.string().optional().default(''),
  distrito: z.string().optional().default(''),
  direccion: z.string().optional().default(''),
  referencia: z.string().optional().default(''),
  origen: z.string().optional().default(''),
  notas: z.string().optional().default(''),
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
  telefono: string;
  telefono_digitos: string;
  correo: string;
  distrito: string;
  direccion: string;
  referencia: string;
  origen: string;
  notas: string;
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
  nombre_o_razon_social: [
    'nombre o razon social',
    'razon social',
    'nombre completo',
    'cliente',
    'empresa',
    'nombre comercial',
  ],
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
  telefono: [
    'telefono',
    'celular',
    'movil',
    'whatsapp',
    'telefono principal',
    'celular principal',
    'fono',
  ],
  correo: ['correo', 'correo electronico', 'email', 'e mail', 'e-mail', 'mail'],
  distrito: ['distrito', 'zona', 'ciudad'],
  direccion: ['direccion', 'domicilio', 'direccion principal'],
  referencia: ['referencia', 'referencia de direccion'],
  origen: ['origen', 'fuente', 'canal', 'como nos conocio'],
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

function resolveOriginCode(rawOrigin: string, config: ClientConfigCatalog): string {
  const trimmed = rawOrigin.trim();
  if (!trimmed) return '';
  const target = normalizeClientSearchText(trimmed);
  const match = config.origenes_cliente.find(
    (opt) =>
      normalizeClientSearchText(opt.codigo) === target ||
      normalizeClientSearchText(opt.nombre) === target,
  );
  return match ? match.codigo : trimmed;
}

function resolveDocumentTypeCode(
  rawDocType: string,
  rawDocNumber: string,
  personType: ClientPersonType,
  config: ClientConfigCatalog,
): string {
  const trimmedType = rawDocType.trim();
  if (trimmedType) {
    const target = normalizeClientSearchText(trimmedType);
    const match = config.tipos_documento.find(
      (d) =>
        normalizeClientSearchText(d.codigo) === target ||
        normalizeClientSearchText(d.nombre) === target,
    );
    return match ? match.codigo : trimmedType.toUpperCase();
  }

  const normalizedDoc = normalizeClientDocument(rawDocNumber);
  if (!normalizedDoc) return '';
  if (/^\d{11}$/.test(normalizedDoc)) return 'RUC';
  if (/^\d{8}$/.test(normalizedDoc)) return 'DNI';
  return personType === 'empresa' ? 'RUC' : 'DNI';
}

export interface ClientImportRowValidationResult {
  valid: boolean;
  errors: string[];
  displayName: string;
  normalized: ClientImportNormalizedRow | null;
}

/**
 * Valida y normaliza una fila importada usando las reglas de @vittkly/shared
 * y la configuración de documentos/orígenes de la empresa.
 */
export function validateClientImportRow(
  raw: ClientImportRawRow,
  config: ClientConfigCatalog = DEFAULT_CLIENT_CONFIG,
): ClientImportRowValidationResult {
  const errors: string[] = [];

  const rawTipo = raw.tipo.trim();
  const rawNombres = raw.nombres.trim();
  const rawApellidos = raw.apellidos.trim();
  const rawNombreORazon = raw.nombre_o_razon_social.trim();
  const rawDocTipo = raw.documento_tipo.trim();
  const rawDocNum = raw.documento_numero.trim();
  const rawTelefono = raw.telefono.trim();
  const rawCorreo = raw.correo.trim();
  const rawDistrito = raw.distrito.trim();
  const rawDireccion = raw.direccion.trim();
  const rawReferencia = raw.referencia.trim();
  const rawOrigen = raw.origen.trim();
  const rawNotas = raw.notas.trim();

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

  const inferredDocType = resolveDocumentTypeCode(rawDocTipo, rawDocNum, 'persona', config);
  const tipo_persona = normalizePersonTypeValue(
    rawTipo,
    Boolean(rawNombreORazon && !rawNombres && !rawApellidos),
    inferredDocType,
  );

  let nombres = rawNombres;
  let apellidos = rawApellidos;
  let razon_social = '';
  const nombre_comercial = '';

  if (tipo_persona === 'empresa') {
    razon_social = rawNombreORazon || [rawNombres, rawApellidos].filter(Boolean).join(' ').trim();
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
    rawNombreORazon ||
    `Fila ${raw.rowNumber}`;

  // Documento
  const documento_tipo = rawDocNum
    ? resolveDocumentTypeCode(rawDocTipo, rawDocNum, tipo_persona, config)
    : '';
  const documento_numero_normalizado = normalizeClientDocument(rawDocNum);

  if (rawDocNum) {
    const docDef = config.tipos_documento.find(
      (d) => d.codigo.toUpperCase() === documento_tipo.toUpperCase(),
    );
    const docError = validateDocumentNumber(rawDocNum, docDef);
    if (docError) {
      errors.push(docError);
    }
  }

  // Teléfono
  let telefono = '';
  let telefono_digitos = '';
  if (rawTelefono) {
    const { prefix, localNumber } = splitPhonePrefix(rawTelefono);
    const composed = composePhoneNumber(prefix || DEFAULT_PHONE_PREFIX, localNumber);
    const digits = normalizePhoneDigits(composed);
    if (digits.length < 6 || digits.length > 15) {
      errors.push('El teléfono debe tener entre 6 y 15 dígitos válidos.');
    } else {
      telefono = composed;
      telefono_digitos = digits;
    }
  }

  // Correo
  if (rawCorreo && !EMAIL_REGEX.test(rawCorreo)) {
    errors.push(`El correo «${rawCorreo}» no tiene un formato válido.`);
  }

  const origen = resolveOriginCode(rawOrigen, config);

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
      telefono,
      telefono_digitos,
      correo: rawCorreo,
      distrito: rawDistrito,
      direccion: rawDireccion,
      referencia: rawReferencia,
      origen,
      notas: rawNotas,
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
    'DNI',
    '71234568',
    '+51 987 654 321',
    'maria.garcia@ejemplo.com',
    'Miraflores',
    'Av. Larco 450',
    'Frente al parque',
    'WhatsApp',
    'Prefiere atención en la mañana',
  ],
  [
    'Empresa',
    '',
    '',
    'Inmobiliaria Sur SAC',
    'RUC',
    '20123456789',
    '+51 911 222 333',
    'contacto@inmobiliariasur.pe',
    'San Isidro',
    'Av. Javier Prado Este 1200',
    'Torre B Piso 4',
    'Referido',
    'Solicitar orden de compra antes de visitar',
  ],
] as const;

export function buildClientImportTemplateCsv(): string {
  const headerLine = CLIENT_IMPORT_TEMPLATE_COLUMNS.map(escapeCsvCell).join(',');
  const bodyLines = CLIENT_IMPORT_TEMPLATE_SAMPLE_ROWS.map((row) =>
    row.map(escapeCsvCell).join(','),
  );
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}\r\n`;
}

export function buildClientImportErrorsCsv(
  errorRows: ReadonlyArray<{
    rowNumber: number;
    raw: ClientImportRawRow;
    errors: string[];
  }>,
): string {
  const headers = ['Fila', ...CLIENT_IMPORT_TEMPLATE_COLUMNS, 'Errores'];
  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const item of errorRows) {
    const r = item.raw;
    const cells = [
      String(item.rowNumber),
      r.tipo,
      r.nombres,
      r.apellidos,
      r.nombre_o_razon_social,
      r.documento_tipo,
      r.documento_numero,
      r.telefono,
      r.correo,
      r.distrito,
      r.direccion,
      r.referencia,
      r.origen,
      r.notas,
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

/**
 * Genera un archivo .xlsx OOXML válido con la plantilla de importación de clientes
 * y 2 filas de ejemplo (Persona y Empresa).
 */
export function buildClientImportTemplateXlsx(
  rows: ReadonlyArray<readonly string[]> = [
    CLIENT_IMPORT_TEMPLATE_COLUMNS,
    ...CLIENT_IMPORT_TEMPLATE_SAMPLE_ROWS,
  ],
): Uint8Array {
  const sheetRowsXml = rows
    .map((row, rowIndex) => {
      const rNum = rowIndex + 1;
      const cellsXml = row
        .map((cell, colIndex) => {
          const ref = `${colIndexToLetter(colIndex)}${rNum}`;
          return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(cell)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets><sheet name="Clientes" sheetId="1" r:id="rId1"/></sheets>' +
    '</workbook>';

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '</Relationships>';

  const sheet1 =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${sheetRowsXml}</sheetData>` +
    '</worksheet>';

  return buildZipStore([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbook },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRels },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1 },
  ]);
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
  headerRow.forEach((header, idx) => {
    const field = resolveImportHeaderField(header);
    if (field && !Array.from(columnMap.values()).includes(field)) {
      columnMap.set(idx, field);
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
      nombre_o_razon_social: '',
      documento_tipo: '',
      documento_numero: '',
      telefono: '',
      correo: '',
      distrito: '',
      direccion: '',
      referencia: '',
      origen: '',
      notas: '',
    };

    for (const [colIdx, field] of columnMap.entries()) {
      record[field] = (cells[colIdx] ?? '').trim();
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
