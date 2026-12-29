import { z } from 'zod';
import {
  ClientCoverageRingListSchema,
  cloneCoverageRings,
  DEFAULT_ANILLOS_COBERTURA,
  normalizeCoverageRings,
} from './coverage-rings.schema';

// ---------------------------------------------------------------------------
// 1. Option lists (teléfonos, correos, direcciones, orígenes de cliente)
// ---------------------------------------------------------------------------

export const OPTION_CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;

/**
 * Genera un código slug estable en snake_case a partir de una etiqueta legible.
 * Si se pasa `existingCodes`, asegura unicidad agregando sufijos `_2`, `_3`, etc.
 */
export function slugifyOptionCode(label: string, existingCodes?: Iterable<string>): string {
  const base =
    label
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'opcion';

  if (!existingCodes) {
    return base;
  }

  const taken = new Set<string>();
  for (const code of existingCodes) {
    const clean = code.trim().toLowerCase();
    if (clean) taken.add(clean);
  }

  if (!taken.has(base)) {
    return base;
  }

  let suffix = 2;
  while (taken.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export const ClientOptionItemSchema = z.object({
  codigo: z
    .string()
    .trim()
    .min(1, 'El código de la opción es obligatorio')
    .max(64, 'El código no puede superar los 64 caracteres')
    .regex(OPTION_CODE_REGEX, 'El código solo puede usar letras, números, guiones y guiones bajos'),
  nombre: z
    .string()
    .trim()
    .min(1, 'El nombre de la opción es obligatorio')
    .max(80, 'El nombre no puede superar los 80 caracteres'),
  orden: z.number().int().min(1, 'El orden debe ser mayor o igual a 1'),
  activo: z.boolean().default(true),
});

export type ClientOptionItem = z.infer<typeof ClientOptionItemSchema>;

export const ClientOptionListSchema = z
  .array(ClientOptionItemSchema)
  .min(1, 'Debe existir al menos una opción en la lista')
  .max(100, 'La lista no puede superar las 100 opciones')
  .superRefine((items, ctx) => {
    const activeCount = items.filter((item) => item.activo).length;
    if (activeCount < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Debe quedar al menos una opción activa en la lista.',
      });
    }

    const seenCodes = new Set<string>();
    const seenActiveNames = new Set<string>();

    items.forEach((item, index) => {
      const codeKey = item.codigo.trim().toLowerCase();
      if (seenCodes.has(codeKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `El código «${item.codigo}» está duplicado.`,
          path: [index, 'codigo'],
        });
      } else {
        seenCodes.add(codeKey);
      }

      if (item.activo) {
        const nameKey = item.nombre.trim().toLowerCase();
        if (seenActiveNames.has(nameKey)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Ya existe una opción activa llamada «${item.nombre}».`,
            path: [index, 'nombre'],
          });
        } else {
          seenActiveNames.add(nameKey);
        }
      }
    });
  })
  .transform((items) =>
    items.map((item, index) => ({
      ...item,
      orden: index + 1,
    })),
  );

export type ClientOptionList = z.infer<typeof ClientOptionListSchema>;

export const DEFAULT_TIPOS_TELEFONO: readonly ClientOptionItem[] = [
  { codigo: 'movil', nombre: 'Móvil', orden: 1, activo: true },
  { codigo: 'casa', nombre: 'Casa', orden: 2, activo: true },
  { codigo: 'oficina', nombre: 'Oficina', orden: 3, activo: true },
  { codigo: 'otro', nombre: 'Otro', orden: 4, activo: true },
] as const;

export const DEFAULT_TIPOS_CORREO: readonly ClientOptionItem[] = [
  { codigo: 'personal', nombre: 'Personal', orden: 1, activo: true },
  { codigo: 'oficina', nombre: 'Oficina', orden: 2, activo: true },
  { codigo: 'facturacion', nombre: 'Facturación', orden: 3, activo: true },
  { codigo: 'otro', nombre: 'Otro', orden: 4, activo: true },
] as const;

export const DEFAULT_TIPOS_DIRECCION: readonly ClientOptionItem[] = [
  { codigo: 'casa', nombre: 'Casa', orden: 1, activo: true },
  { codigo: 'oficina', nombre: 'Oficina', orden: 2, activo: true },
  { codigo: 'otra', nombre: 'Otra', orden: 3, activo: true },
] as const;

export const DEFAULT_ORIGENES_CLIENTE: readonly ClientOptionItem[] = [
  { codigo: 'whatsapp', nombre: 'WhatsApp', orden: 1, activo: true },
  { codigo: 'web', nombre: 'Web', orden: 2, activo: true },
  { codigo: 'redes_sociales', nombre: 'Redes sociales', orden: 3, activo: true },
  { codigo: 'referido', nombre: 'Referido', orden: 4, activo: true },
  { codigo: 'llamada', nombre: 'Llamada', orden: 5, activo: true },
  { codigo: 'otro', nombre: 'Otro', orden: 6, activo: true },
] as const;

// ---------------------------------------------------------------------------
// 2. Tipos de documento por país
// ---------------------------------------------------------------------------

export const CLIENT_DOCUMENT_COUNTRY_CODES = [
  'PE',
  'CO',
  'CL',
  'MX',
  'EC',
  'AR',
  'BO',
  'UY',
  'PY',
  'ES',
  'US',
  'OTRO',
] as const;

export type ClientDocumentCountryCode = (typeof CLIENT_DOCUMENT_COUNTRY_CODES)[number];

export interface ClientDocumentCountryOption {
  code: ClientDocumentCountryCode;
  name: string;
  label: string;
}

export const CLIENT_DOCUMENT_COUNTRIES: readonly ClientDocumentCountryOption[] = [
  { code: 'PE', name: 'Perú', label: 'PE · Perú' },
  { code: 'CO', name: 'Colombia', label: 'CO · Colombia' },
  { code: 'CL', name: 'Chile', label: 'CL · Chile' },
  { code: 'MX', name: 'México', label: 'MX · México' },
  { code: 'EC', name: 'Ecuador', label: 'EC · Ecuador' },
  { code: 'AR', name: 'Argentina', label: 'AR · Argentina' },
  { code: 'BO', name: 'Bolivia', label: 'BO · Bolivia' },
  { code: 'UY', name: 'Uruguay', label: 'UY · Uruguay' },
  { code: 'PY', name: 'Paraguay', label: 'PY · Paraguay' },
  { code: 'ES', name: 'España', label: 'ES · España' },
  { code: 'US', name: 'Estados Unidos', label: 'US · Estados Unidos' },
  { code: 'OTRO', name: 'Otro país', label: 'OTRO · Otro país' },
] as const;

const NESTED_QUANTIFIER_REGEX = /(\([^)]*[+*][^)]*\)[+*?])|(\[[^\]]*\][+*]{2,})/;

/**
 * Compila una expresión regular de manera segura evitando patrones inválidos o potencialmente
 * costosos por cuantificadores anidados.
 */
export function compileSafeRegex(pattern: string): RegExp | null {
  const trimmed = pattern.trim();
  if (!trimmed || trimmed.length > 200) {
    return null;
  }
  if (NESTED_QUANTIFIER_REGEX.test(trimmed)) {
    return null;
  }
  try {
    return new RegExp(trimmed);
  } catch {
    return null;
  }
}

export function isValidRegexPattern(pattern: string): boolean {
  const trimmed = pattern.trim();
  if (trimmed.length === 0) return true;
  return compileSafeRegex(trimmed) !== null;
}

export const ClientDocumentTypeSchema = z
  .object({
    codigo: z
      .string()
      .trim()
      .min(1, 'El código del tipo de documento es obligatorio')
      .max(40, 'El código no puede superar los 40 caracteres')
      .regex(
        OPTION_CODE_REGEX,
        'El código solo puede usar letras, números, guiones y guiones bajos',
      ),
    nombre: z
      .string()
      .trim()
      .min(1, 'El nombre del tipo de documento es obligatorio')
      .max(80, 'El nombre no puede superar los 80 caracteres'),
    pais: z.enum(CLIENT_DOCUMENT_COUNTRY_CODES, {
      message: 'Selecciona un país válido',
    }),
    patron_regex: z
      .string()
      .trim()
      .max(200, 'La expresión regular no puede superar los 200 caracteres')
      .optional()
      .default(''),
    longitud_min: z
      .number()
      .int('La longitud mínima debe ser un número entero')
      .min(1, 'La longitud mínima debe ser al menos 1')
      .max(40, 'La longitud mínima no puede superar 40'),
    longitud_max: z
      .number()
      .int('La longitud máxima debe ser un número entero')
      .min(1, 'La longitud máxima debe ser al menos 1')
      .max(40, 'La longitud máxima no puede superar 40'),
    solo_digitos: z.boolean().default(false),
    orden: z.number().int().min(1, 'El orden debe ser mayor o igual a 1'),
    activo: z.boolean().default(true),
  })
  .superRefine((doc, ctx) => {
    if (doc.longitud_min > doc.longitud_max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La longitud mínima no puede ser mayor que la longitud máxima.',
        path: ['longitud_min'],
      });
    }
    if (doc.patron_regex && !isValidRegexPattern(doc.patron_regex)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'La expresión regular del número de documento no es válida.',
        path: ['patron_regex'],
      });
    }
  });

export type ClientDocumentType = z.infer<typeof ClientDocumentTypeSchema>;

export const ClientDocumentTypeListSchema = z
  .array(ClientDocumentTypeSchema)
  .min(1, 'Debe existir al menos un tipo de documento')
  .max(100, 'No se pueden superar los 100 tipos de documento')
  .superRefine((items, ctx) => {
    const activeCount = items.filter((item) => item.activo).length;
    if (activeCount < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Debe quedar al menos un tipo de documento activo.',
      });
    }

    const seenCodes = new Set<string>();
    const seenActiveCountryNames = new Set<string>();

    items.forEach((item, index) => {
      const codeKey = item.codigo.trim().toLowerCase();
      if (seenCodes.has(codeKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `El código de documento «${item.codigo}» está duplicado.`,
          path: [index, 'codigo'],
        });
      } else {
        seenCodes.add(codeKey);
      }

      if (item.activo) {
        const pairKey = `${item.pais}::${item.nombre.trim().toLowerCase()}`;
        if (seenActiveCountryNames.has(pairKey)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Ya existe un tipo de documento activo llamado «${item.nombre}» para ${item.pais}.`,
            path: [index, 'nombre'],
          });
        } else {
          seenActiveCountryNames.add(pairKey);
        }
      }
    });
  })
  .transform((items) =>
    items.map((item, index) => ({
      ...item,
      orden: index + 1,
    })),
  );

export type ClientDocumentTypeList = z.infer<typeof ClientDocumentTypeListSchema>;

export const DEFAULT_TIPOS_DOCUMENTO: readonly ClientDocumentType[] = [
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
] as const;

export interface DocumentNumberValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

/**
 * Valida un «número de documento» contra las reglas del tipo de documento configurado.
 * Todos los mensajes de error usan consistentemente «número de documento».
 */
export function validateClientDocumentNumber(
  numeroDocumento: string,
  docType: ClientDocumentType,
): DocumentNumberValidationResult {
  const normalized = numeroDocumento.trim();

  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'Ingresa el número de documento.',
    };
  }

  if (docType.solo_digitos && !/^\d+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: `El número de documento para ${docType.nombre} solo puede contener dígitos numéricos.`,
    };
  }

  const unitLabel = docType.solo_digitos ? 'dígitos' : 'caracteres';
  if (docType.longitud_min === docType.longitud_max) {
    if (normalized.length !== docType.longitud_min) {
      return {
        valid: false,
        normalized,
        error: `El número de documento para ${docType.nombre} debe tener exactamente ${docType.longitud_min} ${unitLabel}.`,
      };
    }
  } else if (normalized.length < docType.longitud_min || normalized.length > docType.longitud_max) {
    return {
      valid: false,
      normalized,
      error: `El número de documento para ${docType.nombre} debe tener entre ${docType.longitud_min} y ${docType.longitud_max} ${unitLabel}.`,
    };
  }

  const pattern = docType.patron_regex?.trim() ?? '';
  if (pattern.length > 0) {
    const regex = compileSafeRegex(pattern);
    if (!regex) {
      return {
        valid: false,
        normalized,
        error: 'La expresión regular configurada para validar el número de documento no es válida.',
      };
    }

    if (!regex.test(normalized)) {
      return {
        valid: false,
        normalized,
        error: `El número de documento no cumple con el formato requerido para ${docType.nombre}.`,
      };
    }
  }

  return { valid: true, normalized };
}

// ---------------------------------------------------------------------------
// 3. Campos personalizados
// ---------------------------------------------------------------------------

export const CLIENT_CUSTOM_FIELD_TYPES = [
  'texto',
  'lista',
  'fecha',
  'numero',
  'booleano',
  'medida',
] as const;

export type ClientCustomFieldType = (typeof CLIENT_CUSTOM_FIELD_TYPES)[number];

export interface ClientCustomFieldTypeOption {
  value: ClientCustomFieldType;
  label: string;
  description: string;
}

export const CLIENT_CUSTOM_FIELD_TYPE_OPTIONS: readonly ClientCustomFieldTypeOption[] = [
  { value: 'texto', label: 'Texto', description: 'Texto libre corto o mediano' },
  { value: 'lista', label: 'Lista desplegable', description: 'Selección de opciones fijas' },
  { value: 'fecha', label: 'Fecha', description: 'Fecha de calendario (AAAA-MM-DD)' },
  { value: 'numero', label: 'Número', description: 'Cantidad numérica entera o decimal' },
  { value: 'booleano', label: 'Sí / No', description: 'Interruptor verdadero o falso' },
  { value: 'medida', label: 'Medida', description: 'Número acompañado de unidad (m², kg, cm)' },
] as const;

export const CUSTOM_FIELD_UNIT_PRESETS = ['m²', 'm', 'cm', 'kg', 'g', 'L', 'mL', 'h'] as const;

export interface ClientCustomField {
  codigo: string;
  nombre: string;
  tipo: ClientCustomFieldType;
  opciones?: string[];
  unidad?: string;
  obligatorio: boolean;
  orden: number;
  activo: boolean;
}

export const ClientCustomFieldSchema = z
  .object({
    codigo: z
      .string()
      .trim()
      .min(1, 'El código del campo es obligatorio')
      .max(64, 'El código no puede superar los 64 caracteres')
      .regex(
        OPTION_CODE_REGEX,
        'El código solo puede usar letras, números, guiones y guiones bajos',
      ),
    nombre: z
      .string()
      .trim()
      .min(1, 'El nombre del campo es obligatorio')
      .max(80, 'El nombre no puede superar los 80 caracteres'),
    tipo: z.enum(CLIENT_CUSTOM_FIELD_TYPES, {
      message: 'Selecciona un tipo de campo válido',
    }),
    opciones: z.array(z.string().trim().max(80)).optional(),
    unidad: z.string().trim().max(24, 'La unidad no puede superar los 24 caracteres').optional(),
    obligatorio: z.boolean().default(false),
    orden: z.number().int().min(1, 'El orden debe ser mayor o igual a 1'),
    activo: z.boolean().default(true),
  })
  .superRefine((field, ctx) => {
    if (field.tipo === 'lista') {
      const cleaned = (field.opciones ?? []).map((opt) => opt.trim()).filter(Boolean);
      if (cleaned.length < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Los campos de tipo lista deben incluir al menos una opción no vacía.',
          path: ['opciones'],
        });
      }
      const seen = new Set<string>();
      cleaned.forEach((opt) => {
        const key = opt.toLowerCase();
        if (seen.has(key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `La opción «${opt}» está repetida en la lista.`,
            path: ['opciones'],
          });
        } else {
          seen.add(key);
        }
      });
    }

    if (field.tipo === 'medida') {
      const unit = (field.unidad ?? '').trim();
      if (unit.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Los campos de tipo medida requieren especificar una unidad (ej. m², kg, cm).',
          path: ['unidad'],
        });
      }
    }
  })
  .transform((field): ClientCustomField => {
    const base: ClientCustomField = {
      codigo: field.codigo,
      nombre: field.nombre,
      tipo: field.tipo,
      obligatorio: field.obligatorio,
      orden: field.orden,
      activo: field.activo,
    };

    if (field.tipo === 'lista') {
      base.opciones = (field.opciones ?? []).map((opt) => opt.trim()).filter(Boolean);
    }

    if (field.tipo === 'medida') {
      base.unidad = (field.unidad ?? '').trim();
    }

    return base;
  });

export const ClientCustomFieldListSchema = z
  .array(ClientCustomFieldSchema)
  .max(50, 'No se pueden superar los 50 campos personalizados')
  .superRefine((items, ctx) => {
    const seenCodes = new Set<string>();
    const seenActiveNames = new Set<string>();

    items.forEach((item, index) => {
      const codeKey = item.codigo.trim().toLowerCase();
      if (seenCodes.has(codeKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `El código de campo «${item.codigo}» está duplicado.`,
          path: [index, 'codigo'],
        });
      } else {
        seenCodes.add(codeKey);
      }

      if (item.activo) {
        const nameKey = item.nombre.trim().toLowerCase();
        if (seenActiveNames.has(nameKey)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Ya existe un campo activo llamado «${item.nombre}».`,
            path: [index, 'nombre'],
          });
        } else {
          seenActiveNames.add(nameKey);
        }
      }
    });
  })
  .transform((items) =>
    items.map((item, index) => ({
      ...item,
      orden: index + 1,
    })),
  );

export type ClientCustomFieldList = z.infer<typeof ClientCustomFieldListSchema>;

export const DEFAULT_CAMPOS_PERSONALIZADOS: readonly ClientCustomField[] = [] as const;

export interface CustomFieldValidationResult {
  valid: boolean;
  normalized: string | number | boolean | null;
  error?: string;
}

function isValidIsoDateString(raw: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Valida un valor ingresado por el usuario en un campo personalizado del formulario de clientes.
 */
export function validateCustomFieldValue(
  field: ClientCustomField,
  value: unknown,
): CustomFieldValidationResult {
  const isEmpty =
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim().length === 0);

  if (isEmpty) {
    if (field.obligatorio) {
      return {
        valid: false,
        normalized: null,
        error: `El campo «${field.nombre}» es obligatorio.`,
      };
    }
    return { valid: true, normalized: null };
  }

  switch (field.tipo) {
    case 'texto': {
      if (typeof value !== 'string') {
        return {
          valid: false,
          normalized: null,
          error: `Ingresa un texto válido para «${field.nombre}».`,
        };
      }
      const trimmed = value.trim();
      if (trimmed.length > 500) {
        return {
          valid: false,
          normalized: trimmed,
          error: `El campo «${field.nombre}» no puede superar los 500 caracteres.`,
        };
      }
      return { valid: true, normalized: trimmed };
    }

    case 'lista': {
      if (typeof value !== 'string') {
        return {
          valid: false,
          normalized: null,
          error: `Selecciona una opción válida para «${field.nombre}».`,
        };
      }
      const trimmed = value.trim();
      const allowed = field.opciones ?? [];
      const matched = allowed.find((opt) => opt.trim().toLowerCase() === trimmed.toLowerCase());
      if (!matched) {
        return {
          valid: false,
          normalized: trimmed,
          error: `Selecciona una opción válida para «${field.nombre}».`,
        };
      }
      return { valid: true, normalized: matched };
    }

    case 'fecha': {
      let iso = '';
      if (value instanceof Date && !Number.isNaN(value.getTime())) {
        iso = value.toISOString().slice(0, 10);
      } else if (typeof value === 'string') {
        iso = value.trim();
      }
      if (!isValidIsoDateString(iso)) {
        return {
          valid: false,
          normalized: null,
          error: `Ingresa una fecha válida (AAAA-MM-DD) para «${field.nombre}».`,
        };
      }
      return { valid: true, normalized: iso };
    }

    case 'numero':
    case 'medida': {
      let parsed: number;
      if (typeof value === 'number') {
        parsed = value;
      } else if (typeof value === 'string') {
        const cleaned = value.trim().replace(',', '.');
        if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
          return {
            valid: false,
            normalized: null,
            error:
              field.tipo === 'medida'
                ? `Ingresa un valor numérico válido en ${field.unidad || 'la unidad configurada'} para «${field.nombre}».`
                : `Ingresa un valor numérico válido para «${field.nombre}».`,
          };
        }
        parsed = Number(cleaned);
      } else {
        return {
          valid: false,
          normalized: null,
          error:
            field.tipo === 'medida'
              ? `Ingresa un valor numérico válido en ${field.unidad || 'la unidad configurada'} para «${field.nombre}».`
              : `Ingresa un valor numérico válido para «${field.nombre}».`,
        };
      }

      if (!Number.isFinite(parsed)) {
        return {
          valid: false,
          normalized: null,
          error: `Ingresa un número válido para «${field.nombre}».`,
        };
      }
      return { valid: true, normalized: parsed };
    }

    case 'booleano': {
      if (typeof value === 'boolean') {
        return { valid: true, normalized: value };
      }
      if (typeof value === 'string') {
        const normalizedStr = value
          .trim()
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (normalizedStr === 'true' || normalizedStr === 'si' || normalizedStr === '1') {
          return { valid: true, normalized: true };
        }
        if (normalizedStr === 'false' || normalizedStr === 'no' || normalizedStr === '0') {
          return { valid: true, normalized: false };
        }
      }
      return {
        valid: false,
        normalized: null,
        error: `Selecciona Sí o No para «${field.nombre}».`,
      };
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Umbrales y nombres de segmentos
// ---------------------------------------------------------------------------

export const CLIENT_SEGMENT_KEYS = [
  'vip',
  'recurrente',
  'nuevo',
  'en_riesgo',
  'prospecto',
] as const;

export type ClientSegmentKey = (typeof CLIENT_SEGMENT_KEYS)[number];

export interface SegmentColorSwatch {
  hex: string;
  label: string;
}

export const SEGMENT_COLOR_PALETTE: readonly SegmentColorSwatch[] = [
  { hex: '#F2A93B', label: 'Ámbar dorado' },
  { hex: '#2AA8DE', label: 'Azul Vittkly' },
  { hex: '#3EC49B', label: 'Verde menta' },
  { hex: '#E05A47', label: 'Coral alerta' },
  { hex: '#778B97', label: 'Gris pizarra' },
  { hex: '#157AA8', label: 'Azul profundo' },
  { hex: '#7C5CFC', label: 'Violeta índigo' },
  { hex: '#D9468F', label: 'Magenta' },
  { hex: '#1F9D75', label: 'Esmeralda' },
  { hex: '#C97A16', label: 'Ocre' },
] as const;

export const DEFAULT_SEGMENT_NAMES: Record<ClientSegmentKey, string> = {
  vip: 'VIP',
  recurrente: 'Recurrente',
  nuevo: 'Nuevo',
  en_riesgo: 'En riesgo',
  prospecto: 'Prospecto',
};

function createSegmentNameSchema(defaultName: string) {
  return z
    .string()
    .trim()
    .max(40, 'El nombre del segmento no puede superar los 40 caracteres')
    .optional()
    .nullable()
    .transform((val) => {
      const clean = (val ?? '').trim();
      return clean.length > 0 ? clean : defaultName;
    });
}

const segmentColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, 'El color debe estar en formato hexadecimal (#RRGGBB)')
  .transform((val) => val.toUpperCase());

export const ClientSegmentVipSchema = z.object({
  nombre: createSegmentNameSchema(DEFAULT_SEGMENT_NAMES.vip),
  color: segmentColorSchema,
  min_compras: z
    .number()
    .int('La cantidad mínima de servicios debe ser un entero')
    .min(1, 'El mínimo de servicios para VIP debe ser al menos 1')
    .max(9999, 'Valor demasiado alto'),
  min_monto_total: z
    .number()
    .min(0, 'El monto mínimo para VIP no puede ser negativo')
    .max(100_000_000, 'Valor demasiado alto'),
});

export const ClientSegmentRecurrenteSchema = z.object({
  nombre: createSegmentNameSchema(DEFAULT_SEGMENT_NAMES.recurrente),
  color: segmentColorSchema,
  min_compras: z
    .number()
    .int('La cantidad mínima de servicios debe ser un entero')
    .min(1, 'El mínimo de servicios para Recurrente debe ser al menos 1')
    .max(9999, 'Valor demasiado alto'),
});

export const ClientSegmentNuevoSchema = z.object({
  nombre: createSegmentNameSchema(DEFAULT_SEGMENT_NAMES.nuevo),
  color: segmentColorSchema,
  max_dias_primera_compra: z
    .number()
    .int('Los días deben ser un número entero')
    .min(1, 'Los días para Nuevo deben ser al menos 1')
    .max(3650, 'No puede superar los 3650 días'),
});

export const ClientSegmentEnRiesgoSchema = z.object({
  nombre: createSegmentNameSchema(DEFAULT_SEGMENT_NAMES.en_riesgo),
  color: segmentColorSchema,
  dias_sin_servicio: z
    .number()
    .int('Los días sin servicio deben ser un número entero')
    .min(1, 'Los días para En riesgo deben ser al menos 1')
    .max(3650, 'No puede superar los 3650 días'),
});

export const ClientSegmentProspectoSchema = z.object({
  nombre: createSegmentNameSchema(DEFAULT_SEGMENT_NAMES.prospecto),
  color: segmentColorSchema,
});

export const ClientSegmentThresholdsSchema = z.object({
  vip: ClientSegmentVipSchema,
  recurrente: ClientSegmentRecurrenteSchema,
  nuevo: ClientSegmentNuevoSchema,
  en_riesgo: ClientSegmentEnRiesgoSchema,
  prospecto: ClientSegmentProspectoSchema,
});

export type ClientSegmentThresholds = z.infer<typeof ClientSegmentThresholdsSchema>;
export type ClientSegmentThresholdsInput = z.input<typeof ClientSegmentThresholdsSchema>;

export const DEFAULT_UMBRALES_SEGMENTOS: ClientSegmentThresholds = {
  vip: {
    nombre: 'VIP',
    color: '#F2A93B',
    min_compras: 3,
    min_monto_total: 1500,
  },
  recurrente: {
    nombre: 'Recurrente',
    color: '#2AA8DE',
    min_compras: 2,
  },
  nuevo: {
    nombre: 'Nuevo',
    color: '#3EC49B',
    max_dias_primera_compra: 90,
  },
  en_riesgo: {
    nombre: 'En riesgo',
    color: '#E05A47',
    dias_sin_servicio: 150,
  },
  prospecto: {
    nombre: 'Prospecto',
    color: '#778B97',
  },
};

// ---------------------------------------------------------------------------
// 5. Bundle completo, secciones, mapa de uso y utilidades de preservación
// ---------------------------------------------------------------------------

export const CLIENT_SETTINGS_SECTIONS = [
  'tipos_telefono',
  'tipos_correo',
  'tipos_direccion',
  'anillos_cobertura',
  'origenes_cliente',
  'tipos_documento',
  'campos_personalizados',
  'umbrales_segmentos',
] as const;

export type ClientSettingsSection = (typeof CLIENT_SETTINGS_SECTIONS)[number];

export const ClientSettingsSectionSchema = z.enum(CLIENT_SETTINGS_SECTIONS, {
  message: 'Sección de configuración de clientes inválida',
});

export const CLIENT_SETTINGS_OPTION_SECTIONS = [
  'tipos_telefono',
  'tipos_correo',
  'tipos_direccion',
  'origenes_cliente',
] as const;

export type ClientSettingsOptionSection = (typeof CLIENT_SETTINGS_OPTION_SECTIONS)[number];

export const CLIENT_SETTINGS_SECTION_SCHEMAS = {
  tipos_telefono: ClientOptionListSchema,
  tipos_correo: ClientOptionListSchema,
  tipos_direccion: ClientOptionListSchema,
  anillos_cobertura: ClientCoverageRingListSchema,
  origenes_cliente: ClientOptionListSchema,
  tipos_documento: ClientDocumentTypeListSchema,
  campos_personalizados: ClientCustomFieldListSchema,
  umbrales_segmentos: ClientSegmentThresholdsSchema,
} as const;

export const ClientSettingsSchema = z.object({
  tipos_telefono: ClientOptionListSchema,
  tipos_correo: ClientOptionListSchema,
  tipos_direccion: ClientOptionListSchema,
  anillos_cobertura: ClientCoverageRingListSchema,
  origenes_cliente: ClientOptionListSchema,
  tipos_documento: ClientDocumentTypeListSchema,
  campos_personalizados: ClientCustomFieldListSchema,
  umbrales_segmentos: ClientSegmentThresholdsSchema,
});

export type ClientSettingsData = z.infer<typeof ClientSettingsSchema>;
export type ClientSettingsInput = z.input<typeof ClientSettingsSchema>;

export const UpdateClientSettingsSectionSchema = z.discriminatedUnion('section', [
  z.object({ section: z.literal('tipos_telefono'), data: ClientOptionListSchema }),
  z.object({ section: z.literal('tipos_correo'), data: ClientOptionListSchema }),
  z.object({ section: z.literal('tipos_direccion'), data: ClientOptionListSchema }),
  z.object({ section: z.literal('anillos_cobertura'), data: ClientCoverageRingListSchema }),
  z.object({ section: z.literal('origenes_cliente'), data: ClientOptionListSchema }),
  z.object({ section: z.literal('tipos_documento'), data: ClientDocumentTypeListSchema }),
  z.object({ section: z.literal('campos_personalizados'), data: ClientCustomFieldListSchema }),
  z.object({ section: z.literal('umbrales_segmentos'), data: ClientSegmentThresholdsSchema }),
]);

export type UpdateClientSettingsSectionPayload = z.infer<typeof UpdateClientSettingsSectionSchema>;
export type UpdateClientSettingsSectionInput = z.input<typeof UpdateClientSettingsSectionSchema>;

export const ClientSettingsUsageCountsSchema = z.record(z.string(), z.number().int().nonnegative());

export const ClientSettingsInUseMapSchema = z.object({
  tipos_telefono: ClientSettingsUsageCountsSchema.default({}),
  tipos_correo: ClientSettingsUsageCountsSchema.default({}),
  tipos_direccion: ClientSettingsUsageCountsSchema.default({}),
  anillos_cobertura: ClientSettingsUsageCountsSchema.default({}),
  origenes_cliente: ClientSettingsUsageCountsSchema.default({}),
  tipos_documento: ClientSettingsUsageCountsSchema.default({}),
  campos_personalizados: ClientSettingsUsageCountsSchema.default({}),
});

export type ClientSettingsInUseMap = z.infer<typeof ClientSettingsInUseMapSchema>;

export const EMPTY_CLIENT_SETTINGS_IN_USE: ClientSettingsInUseMap = {
  tipos_telefono: {},
  tipos_correo: {},
  tipos_direccion: {},
  anillos_cobertura: {},
  origenes_cliente: {},
  tipos_documento: {},
  campos_personalizados: {},
};

export const DEFAULT_CLIENT_SETTINGS: ClientSettingsData = {
  tipos_telefono: DEFAULT_TIPOS_TELEFONO.map((item) => ({ ...item })),
  tipos_correo: DEFAULT_TIPOS_CORREO.map((item) => ({ ...item })),
  tipos_direccion: DEFAULT_TIPOS_DIRECCION.map((item) => ({ ...item })),
  anillos_cobertura: cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA),
  origenes_cliente: DEFAULT_ORIGENES_CLIENTE.map((item) => ({ ...item })),
  tipos_documento: DEFAULT_TIPOS_DOCUMENTO.map((item) => ({ ...item })),
  campos_personalizados: [],
  umbrales_segmentos: {
    vip: { ...DEFAULT_UMBRALES_SEGMENTOS.vip },
    recurrente: { ...DEFAULT_UMBRALES_SEGMENTOS.recurrente },
    nuevo: { ...DEFAULT_UMBRALES_SEGMENTOS.nuevo },
    en_riesgo: { ...DEFAULT_UMBRALES_SEGMENTOS.en_riesgo },
    prospecto: { ...DEFAULT_UMBRALES_SEGMENTOS.prospecto },
  },
};

export function getDefaultClientSettingsSection<S extends ClientSettingsSection>(
  section: S,
): ClientSettingsData[S] {
  switch (section) {
    case 'tipos_telefono':
      return DEFAULT_TIPOS_TELEFONO.map((item) => ({ ...item })) as ClientSettingsData[S];
    case 'tipos_correo':
      return DEFAULT_TIPOS_CORREO.map((item) => ({ ...item })) as ClientSettingsData[S];
    case 'tipos_direccion':
      return DEFAULT_TIPOS_DIRECCION.map((item) => ({ ...item })) as ClientSettingsData[S];
    case 'anillos_cobertura':
      return cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA) as ClientSettingsData[S];
    case 'origenes_cliente':
      return DEFAULT_ORIGENES_CLIENTE.map((item) => ({ ...item })) as ClientSettingsData[S];
    case 'tipos_documento':
      return DEFAULT_TIPOS_DOCUMENTO.map((item) => ({ ...item })) as ClientSettingsData[S];
    case 'campos_personalizados':
      return [] as unknown as ClientSettingsData[S];
    case 'umbrales_segmentos':
      return {
        vip: { ...DEFAULT_UMBRALES_SEGMENTOS.vip },
        recurrente: { ...DEFAULT_UMBRALES_SEGMENTOS.recurrente },
        nuevo: { ...DEFAULT_UMBRALES_SEGMENTOS.nuevo },
        en_riesgo: { ...DEFAULT_UMBRALES_SEGMENTOS.en_riesgo },
        prospecto: { ...DEFAULT_UMBRALES_SEGMENTOS.prospecto },
      } as ClientSettingsData[S];
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeOptionListRaw(
  raw: unknown,
  fallback: readonly ClientOptionItem[],
): ClientOptionItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return fallback.map((item) => ({ ...item }));
  }

  const parsed: ClientOptionItem[] = [];
  const seenCodes = new Set<string>();

  raw.forEach((entry, index) => {
    if (!isPlainRecord(entry)) return;
    const rawName = typeof entry.nombre === 'string' ? entry.nombre.trim() : '';
    const rawCode =
      typeof entry.codigo === 'string' && entry.codigo.trim().length > 0
        ? entry.codigo.trim()
        : rawName
          ? slugifyOptionCode(rawName, seenCodes)
          : '';

    const candidate = ClientOptionItemSchema.safeParse({
      codigo: rawCode,
      nombre: rawName || rawCode,
      orden:
        typeof entry.orden === 'number' && Number.isFinite(entry.orden)
          ? Math.max(1, Math.trunc(entry.orden))
          : index + 1,
      activo: typeof entry.activo === 'boolean' ? entry.activo : true,
    });

    if (!candidate.success) return;
    const codeKey = candidate.data.codigo.toLowerCase();
    if (seenCodes.has(codeKey)) return;
    seenCodes.add(codeKey);
    parsed.push(candidate.data);
  });

  if (parsed.length === 0) {
    return fallback.map((item) => ({ ...item }));
  }

  parsed.sort((a, b) => a.orden - b.orden);
  if (!parsed.some((item) => item.activo)) {
    parsed[0] = { ...parsed[0], activo: true };
  }

  return parsed.map((item, index) => ({ ...item, orden: index + 1 }));
}

function normalizeDocumentTypesRaw(raw: unknown): ClientDocumentType[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_TIPOS_DOCUMENTO.map((item) => ({ ...item }));
  }

  const parsed: ClientDocumentType[] = [];
  const seenCodes = new Set<string>();

  raw.forEach((entry, index) => {
    if (!isPlainRecord(entry)) return;
    const rawName = typeof entry.nombre === 'string' ? entry.nombre.trim() : '';
    const rawCode =
      typeof entry.codigo === 'string' && entry.codigo.trim().length > 0
        ? entry.codigo.trim()
        : rawName
          ? slugifyOptionCode(rawName, seenCodes).toUpperCase()
          : '';

    const rawCountry =
      typeof entry.pais === 'string' &&
      (CLIENT_DOCUMENT_COUNTRY_CODES as readonly string[]).includes(entry.pais.trim().toUpperCase())
        ? entry.pais.trim().toUpperCase()
        : 'PE';

    const rawMin =
      typeof entry.longitud_min === 'number' && Number.isFinite(entry.longitud_min)
        ? Math.min(40, Math.max(1, Math.trunc(entry.longitud_min)))
        : 1;
    const rawMax =
      typeof entry.longitud_max === 'number' && Number.isFinite(entry.longitud_max)
        ? Math.min(40, Math.max(rawMin, Math.trunc(entry.longitud_max)))
        : Math.max(rawMin, 20);

    const rawPattern =
      typeof entry.patron_regex === 'string' && isValidRegexPattern(entry.patron_regex)
        ? entry.patron_regex.trim()
        : '';

    const candidate = ClientDocumentTypeSchema.safeParse({
      codigo: rawCode,
      nombre: rawName || rawCode,
      pais: rawCountry,
      patron_regex: rawPattern,
      longitud_min: rawMin,
      longitud_max: rawMax,
      solo_digitos: typeof entry.solo_digitos === 'boolean' ? entry.solo_digitos : false,
      orden:
        typeof entry.orden === 'number' && Number.isFinite(entry.orden)
          ? Math.max(1, Math.trunc(entry.orden))
          : index + 1,
      activo: typeof entry.activo === 'boolean' ? entry.activo : true,
    });

    if (!candidate.success) return;
    const codeKey = candidate.data.codigo.toLowerCase();
    if (seenCodes.has(codeKey)) return;
    seenCodes.add(codeKey);
    parsed.push(candidate.data);
  });

  if (parsed.length === 0) {
    return DEFAULT_TIPOS_DOCUMENTO.map((item) => ({ ...item }));
  }

  parsed.sort((a, b) => a.orden - b.orden);
  if (!parsed.some((item) => item.activo)) {
    parsed[0] = { ...parsed[0], activo: true };
  }

  return parsed.map((item, index) => ({ ...item, orden: index + 1 }));
}

function normalizeCustomFieldsRaw(raw: unknown): ClientCustomField[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return [];
  }

  const parsed: ClientCustomField[] = [];
  const seenCodes = new Set<string>();

  raw.forEach((entry, index) => {
    if (!isPlainRecord(entry)) return;
    const rawName = typeof entry.nombre === 'string' ? entry.nombre.trim() : '';
    const rawCode =
      typeof entry.codigo === 'string' && entry.codigo.trim().length > 0
        ? entry.codigo.trim()
        : rawName
          ? slugifyOptionCode(rawName, seenCodes)
          : '';

    const candidate = ClientCustomFieldSchema.safeParse({
      codigo: rawCode,
      nombre: rawName,
      tipo: entry.tipo,
      opciones: Array.isArray(entry.opciones)
        ? entry.opciones.filter((v): v is string => typeof v === 'string')
        : undefined,
      unidad: typeof entry.unidad === 'string' ? entry.unidad : undefined,
      obligatorio: typeof entry.obligatorio === 'boolean' ? entry.obligatorio : false,
      orden:
        typeof entry.orden === 'number' && Number.isFinite(entry.orden)
          ? Math.max(1, Math.trunc(entry.orden))
          : index + 1,
      activo: typeof entry.activo === 'boolean' ? entry.activo : true,
    });

    if (!candidate.success) return;
    const codeKey = candidate.data.codigo.toLowerCase();
    if (seenCodes.has(codeKey)) return;
    seenCodes.add(codeKey);
    parsed.push(candidate.data);
  });

  parsed.sort((a, b) => a.orden - b.orden);
  return parsed.map((item, index) => ({ ...item, orden: index + 1 }));
}

function readValidColor(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && HEX_COLOR_REGEX.test(raw.trim())) {
    return raw.trim().toUpperCase();
  }
  return fallback;
}

function readValidName(raw: unknown, fallback: string): string {
  if (typeof raw === 'string') {
    const clean = raw.trim().slice(0, 40);
    if (clean.length > 0) return clean;
  }
  return fallback;
}

function readValidInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const rounded = Math.trunc(raw);
    if (rounded >= min && rounded <= max) return rounded;
  }
  return fallback;
}

function readValidNumber(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= min && raw <= max) {
    return raw;
  }
  return fallback;
}

function normalizeSegmentThresholdsRaw(raw: unknown): ClientSegmentThresholds {
  const source = isPlainRecord(raw) ? raw : {};
  const rawVip = isPlainRecord(source.vip) ? source.vip : {};
  const rawRecurrente = isPlainRecord(source.recurrente) ? source.recurrente : {};
  const rawNuevo = isPlainRecord(source.nuevo) ? source.nuevo : {};
  const rawEnRiesgo = isPlainRecord(source.en_riesgo) ? source.en_riesgo : {};
  const rawProspecto = isPlainRecord(source.prospecto) ? source.prospecto : {};

  return {
    vip: {
      nombre: readValidName(rawVip.nombre, DEFAULT_UMBRALES_SEGMENTOS.vip.nombre),
      color: readValidColor(rawVip.color, DEFAULT_UMBRALES_SEGMENTOS.vip.color),
      min_compras: readValidInt(
        rawVip.min_compras,
        1,
        9999,
        DEFAULT_UMBRALES_SEGMENTOS.vip.min_compras,
      ),
      min_monto_total: readValidNumber(
        rawVip.min_monto_total,
        0,
        100_000_000,
        DEFAULT_UMBRALES_SEGMENTOS.vip.min_monto_total,
      ),
    },
    recurrente: {
      nombre: readValidName(rawRecurrente.nombre, DEFAULT_UMBRALES_SEGMENTOS.recurrente.nombre),
      color: readValidColor(rawRecurrente.color, DEFAULT_UMBRALES_SEGMENTOS.recurrente.color),
      min_compras: readValidInt(
        rawRecurrente.min_compras,
        1,
        9999,
        DEFAULT_UMBRALES_SEGMENTOS.recurrente.min_compras,
      ),
    },
    nuevo: {
      nombre: readValidName(rawNuevo.nombre, DEFAULT_UMBRALES_SEGMENTOS.nuevo.nombre),
      color: readValidColor(rawNuevo.color, DEFAULT_UMBRALES_SEGMENTOS.nuevo.color),
      max_dias_primera_compra: readValidInt(
        rawNuevo.max_dias_primera_compra,
        1,
        3650,
        DEFAULT_UMBRALES_SEGMENTOS.nuevo.max_dias_primera_compra,
      ),
    },
    en_riesgo: {
      nombre: readValidName(rawEnRiesgo.nombre, DEFAULT_UMBRALES_SEGMENTOS.en_riesgo.nombre),
      color: readValidColor(rawEnRiesgo.color, DEFAULT_UMBRALES_SEGMENTOS.en_riesgo.color),
      dias_sin_servicio: readValidInt(
        rawEnRiesgo.dias_sin_servicio,
        1,
        3650,
        DEFAULT_UMBRALES_SEGMENTOS.en_riesgo.dias_sin_servicio,
      ),
    },
    prospecto: {
      nombre: readValidName(rawProspecto.nombre, DEFAULT_UMBRALES_SEGMENTOS.prospecto.nombre),
      color: readValidColor(rawProspecto.color, DEFAULT_UMBRALES_SEGMENTOS.prospecto.color),
    },
  };
}

/**
 * Hidrata de forma segura cualquier fila parcial o legada de `public.clientes_configuracion`
 * completando con los valores de fábrica de VIT-104/VIT-105.
 */
export function normalizeClientSettings(raw: unknown): ClientSettingsData {
  const row = isPlainRecord(raw) ? raw : {};

  return {
    tipos_telefono: normalizeOptionListRaw(row.tipos_telefono, DEFAULT_TIPOS_TELEFONO),
    tipos_correo: normalizeOptionListRaw(row.tipos_correo, DEFAULT_TIPOS_CORREO),
    tipos_direccion: normalizeOptionListRaw(row.tipos_direccion, DEFAULT_TIPOS_DIRECCION),
    anillos_cobertura: normalizeCoverageRings(row.anillos_cobertura, DEFAULT_ANILLOS_COBERTURA),
    origenes_cliente: normalizeOptionListRaw(row.origenes_cliente, DEFAULT_ORIGENES_CLIENTE),
    tipos_documento: normalizeDocumentTypesRaw(row.tipos_documento),
    campos_personalizados: normalizeCustomFieldsRaw(row.campos_personalizados),
    umbrales_segmentos: normalizeSegmentThresholdsRaw(row.umbrales_segmentos),
  };
}

export interface OrderableOption {
  codigo: string;
  nombre: string;
  orden: number;
  activo: boolean;
}

export type SelectableClientOption<T extends OrderableOption> = T & {
  historical: boolean;
};

/**
 * Devuelve las opciones activas ordenadas por `orden`, y si `currentValue` corresponde a
 * una opción archivada (`activo: false`) o a un valor legado no presente en la lista,
 * la agrega al final marcada con `historical: true` para no perder datos existentes
 * sin permitir seleccionarla en clientes nuevos (VIT-105 AC #1 y #2).
 */
export function getSelectableOptions<T extends OrderableOption>(
  items: readonly T[],
  currentValue?: string | null,
  buildLegacyItem?: (code: string, nextOrden: number) => T,
): SelectableClientOption<T>[] {
  const activeSorted: SelectableClientOption<T>[] = items
    .filter((item) => item.activo)
    .slice()
    .sort((a, b) => a.orden - b.orden)
    .map((item) => ({ ...item, historical: false }));

  const trimmedCurrent = (currentValue ?? '').trim();
  if (!trimmedCurrent) {
    return activeSorted;
  }

  const targetKey = trimmedCurrent.toLowerCase();
  if (activeSorted.some((item) => item.codigo.trim().toLowerCase() === targetKey)) {
    return activeSorted;
  }

  const inactiveMatch = items.find(
    (item) => !item.activo && item.codigo.trim().toLowerCase() === targetKey,
  );
  if (inactiveMatch) {
    return [...activeSorted, { ...inactiveMatch, historical: true }];
  }

  const nextOrden = activeSorted.length > 0 ? activeSorted[activeSorted.length - 1].orden + 1 : 1;
  const legacyItem = buildLegacyItem
    ? buildLegacyItem(trimmedCurrent, nextOrden)
    : ({
        codigo: trimmedCurrent,
        nombre: trimmedCurrent,
        orden: nextOrden,
        activo: false,
      } as T);

  return [...activeSorted, { ...legacyItem, historical: true }];
}

export interface MergePreservingInUseResult<
  T extends { codigo: string; orden: number; activo: boolean },
> {
  items: T[];
  preservedInUseCodes: string[];
}

function toInUseCodeSet(inUseCodes: Iterable<string> | Record<string, number>): Set<string> {
  const set = new Set<string>();
  if (typeof inUseCodes === 'object' && inUseCodes !== null && !(Symbol.iterator in inUseCodes)) {
    for (const [code, count] of Object.entries(inUseCodes)) {
      if (typeof count === 'number' && count > 0) {
        const clean = code.trim().toLowerCase();
        if (clean) set.add(clean);
      }
    }
    return set;
  }

  for (const code of inUseCodes as Iterable<string>) {
    const clean = code.trim().toLowerCase();
    if (clean) set.add(clean);
  }
  return set;
}

/**
 * Combina una lista nueva con la lista existente garantizando que ningún elemento cuyo `codigo`
 * esté en uso (`inUseCodes`) sea eliminado: si fue quitado de `nextItems`, se preserva al final
 * con `activo: false` y se reporta en `preservedInUseCodes` (VIT-105 AC #2).
 */
export function mergeOptionsPreservingInUse<
  T extends { codigo: string; orden: number; activo: boolean },
>(
  nextItems: readonly T[],
  existingItems: readonly T[],
  inUseCodes: Iterable<string> | Record<string, number>,
): MergePreservingInUseResult<T> {
  const inUseSet = toInUseCodeSet(inUseCodes);
  const nextCodeSet = new Set(nextItems.map((item) => item.codigo.trim().toLowerCase()));

  const merged: T[] = nextItems.map((item) => ({ ...item }));
  const preservedInUseCodes: string[] = [];
  const preservedSet = new Set<string>();

  for (const existing of existingItems) {
    const key = existing.codigo.trim().toLowerCase();
    if (inUseSet.has(key) && !nextCodeSet.has(key) && !preservedSet.has(key)) {
      merged.push({ ...existing, activo: false });
      preservedInUseCodes.push(existing.codigo);
      preservedSet.add(key);
    }
  }

  return {
    items: merged.map((item, index) => ({ ...item, orden: index + 1 })),
    preservedInUseCodes,
  };
}
