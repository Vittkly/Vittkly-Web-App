import { z } from 'zod';
import {
  CLIENT_COMMUNICATION_USE_CODES,
  CLIENT_PERSON_TYPES,
  type ClientConfigCatalog,
  type ClientCustomFieldDef,
  normalizePhoneDigits,
  validateDocumentNumber,
} from './client.constants';

export const clientCommunicationUseSchema = z.enum(CLIENT_COMMUNICATION_USE_CODES);

export const clientPersonTypeSchema = z.enum(CLIENT_PERSON_TYPES);

export const clientCustomFieldValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.object({
    valor: z.union([z.string(), z.number()]).nullable(),
    unidad: z.string(),
  }),
  z.null(),
]);

export type ClientCustomFieldValue = z.infer<typeof clientCustomFieldValueSchema>;

export const clientPhoneInputSchema = z.object({
  id: z.string().optional(),
  clientKey: z.string().min(1),
  prefijo: z.string().trim().min(1).max(8),
  numeroLocal: z.string().trim().max(40),
  tipo: z.string().trim().min(1).max(60),
  etiqueta_contacto: z.string().trim().max(120).optional().default(''),
  es_principal: z.boolean(),
  usos: z.array(clientCommunicationUseSchema).default([]),
});

export type ClientPhoneInput = z.infer<typeof clientPhoneInputSchema>;

export const clientEmailInputSchema = z.object({
  id: z.string().optional(),
  clientKey: z.string().min(1),
  correo: z.string().trim().max(254),
  tipo: z.string().trim().min(1).max(60),
  etiqueta_contacto: z.string().trim().max(120).optional().default(''),
  es_principal: z.boolean(),
  usos: z.array(clientCommunicationUseSchema).default([]),
});

export type ClientEmailInput = z.infer<typeof clientEmailInputSchema>;

export const clientAddressInputSchema = z.object({
  id: z.string().optional(),
  clientKey: z.string().min(1),
  tipo: z.string().trim().min(1).max(60),
  direccion: z.string().trim().max(280),
  departamento: z.string().trim().max(120).optional().default(''),
  provincia: z.string().trim().max(120).optional().default(''),
  distrito: z.string().trim().max(120).optional().default(''),
  anillo_cobertura: z.string().trim().max(120).optional().default(''),
  referencia: z.string().trim().max(280).optional().default(''),
  latitud: z.string().trim().max(32).optional().default(''),
  longitud: z.string().trim().max(32).optional().default(''),
  es_principal: z.boolean(),
});

export type ClientAddressInput = z.infer<typeof clientAddressInputSchema>;

export const clientPayloadSchema = z.object({
  clienteId: z.string().uuid().optional(),
  tipo_persona: clientPersonTypeSchema,
  nombres: z.string().trim().max(160).default(''),
  apellidos: z.string().trim().max(160).default(''),
  razon_social: z.string().trim().max(240).default(''),
  nombre_comercial: z.string().trim().max(240).default(''),
  documento_tipo: z.string().trim().max(40).default('DNI'),
  documento_numero: z.string().trim().max(40).default(''),
  origen: z.string().trim().max(120).default(''),
  notas: z.string().trim().max(4000).default(''),
  telefonos: z.array(clientPhoneInputSchema).default([]),
  correos: z.array(clientEmailInputSchema).default([]),
  direcciones: z.array(clientAddressInputSchema).default([]),
  campos_personalizados: z.record(z.string(), clientCustomFieldValueSchema).default({}),
});

export type ClientFormValues = z.infer<typeof clientPayloadSchema>;

function isEmptyCustomValue(
  field: ClientCustomFieldDef,
  val: ClientCustomFieldValue | undefined,
): boolean {
  if (val === undefined || val === null) return true;
  if (typeof val === 'boolean') return false;
  if (typeof val === 'number') return !Number.isFinite(val);
  if (typeof val === 'string') return val.trim() === '';
  if (field.tipo === 'medida' && typeof val === 'object') {
    const raw = val.valor;
    return raw === null || raw === undefined || String(raw).trim() === '';
  }
  return true;
}

const simpleEmailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createClientFormSchema(config: ClientConfigCatalog) {
  return clientPayloadSchema.superRefine((data, ctx) => {
    // 1. Persona vs Empresa identification
    if (data.tipo_persona === 'persona') {
      if (!data.nombres.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['nombres'],
          message: 'Ingresa los nombres del cliente.',
        });
      }
      if (!data.apellidos.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['apellidos'],
          message: 'Ingresa los apellidos del cliente.',
        });
      }
    } else if (!data.razon_social.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['razon_social'],
        message: 'Ingresa la razón social de la empresa.',
      });
    }

    // 2. Dynamic document validation
    if (data.documento_numero.trim()) {
      const docDef = config.tipos_documento.find(
        (d) => d.codigo.toUpperCase() === data.documento_tipo.trim().toUpperCase(),
      );
      const docError = validateDocumentNumber(data.documento_numero, docDef);
      if (docError) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['documento_numero'],
          message: docError,
        });
      }
    }

    // 3. Phones
    data.telefonos.forEach((phone, idx) => {
      const local = phone.numeroLocal.trim();
      if (!local) return;
      const digits = normalizePhoneDigits(local);
      if (digits.length < 6) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['telefonos', idx, 'numeroLocal'],
          message: 'Ingresa al menos 6 dígitos para el teléfono.',
        });
      }
    });

    // 4. Emails
    data.correos.forEach((emailRow, idx) => {
      const correo = emailRow.correo.trim();
      if (!correo) return;
      if (!simpleEmailRegex.test(correo)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['correos', idx, 'correo'],
          message: 'Ingresa un correo electrónico válido.',
        });
      }
    });

    // 5. Addresses & coordinates
    data.direcciones.forEach((addr, idx) => {
      const hasAnyData = Boolean(
        addr.direccion.trim() ||
        addr.distrito.trim() ||
        addr.referencia.trim() ||
        addr.anillo_cobertura.trim() ||
        addr.latitud.trim() ||
        addr.longitud.trim(),
      );
      if (!hasAnyData) return;

      if (addr.direccion.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['direcciones', idx, 'direccion'],
          message: 'Ingresa la dirección exacta de atención.',
        });
      }

      if (addr.latitud.trim()) {
        const lat = Number(addr.latitud.replace(',', '.'));
        if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['direcciones', idx, 'latitud'],
            message: 'La latitud debe estar entre -90 y 90.',
          });
        }
      }

      if (addr.longitud.trim()) {
        const lng = Number(addr.longitud.replace(',', '.'));
        if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['direcciones', idx, 'longitud'],
            message: 'La longitud debe estar entre -180 y 180.',
          });
        }
      }
    });

    // 6. Custom fields
    for (const field of config.campos_personalizados) {
      if (field.activo === false) continue;
      const val = data.campos_personalizados[field.codigo];
      if (field.obligatorio && isEmptyCustomValue(field, val)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['campos_personalizados', field.codigo],
          message: `Completa ${field.nombre}.`,
        });
        continue;
      }

      if ((field.tipo === 'numero' || field.tipo === 'medida') && !isEmptyCustomValue(field, val)) {
        const rawNum = field.tipo === 'medida' && val && typeof val === 'object' ? val.valor : val;
        const parsed = Number(String(rawNum).replace(',', '.'));
        if (!Number.isFinite(parsed)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['campos_personalizados', field.codigo],
            message: `Ingresa un número válido para ${field.nombre}.`,
          });
        }
      }
    }
  });
}
