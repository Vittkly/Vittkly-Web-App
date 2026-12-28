import { z } from 'zod';
import { ClientSegmentKeySchema } from './client-segments';
import type { ClientSegmentKey } from '../settings/client-settings.schema';

export const CLIENTS_PAGE_SIZE = 50;

export const CLIENT_FILTER_NO_ORIGIN = 'sin_origen' as const;
export const CLIENT_FILTER_NO_DISTRICT = 'sin_distrito' as const;

export const ClientDirectoryTypeFilterSchema = z.enum(['persona', 'empresa']);
export type ClientDirectoryTypeFilter = z.infer<typeof ClientDirectoryTypeFilterSchema>;

export const ClientDirectorySortSchema = z.enum([
  'recientes',
  'nombre_asc',
  'nombre_desc',
  'distrito_asc',
  'mayor_valor',
  'menor_valor',
  'mas_servicios',
  'menos_servicios',
  'servicio_reciente',
  'sin_servicio',
]);
export type ClientDirectorySort = z.infer<typeof ClientDirectorySortSchema>;

export const ClientLastServiceFilterSchema = z.enum([
  'nunca_compro',
  'ultimos_30d',
  '31_a_90d',
  '91_a_180d',
  'mas_180d',
]);
export type ClientLastServiceFilter = z.infer<typeof ClientLastServiceFilterSchema>;

export const ClientTotalSpentFilterSchema = z.enum([
  'sin_compras',
  'hasta_300',
  '300_a_1000',
  'mas_1000',
]);
export type ClientTotalSpentFilter = z.infer<typeof ClientTotalSpentFilterSchema>;

export const ClientFollowUpFilterSchema = z.enum([
  'vencido_o_hoy',
  'programado_futuro',
  'sin_seguimiento',
]);
export type ClientFollowUpFilter = z.infer<typeof ClientFollowUpFilterSchema>;

export const ClientMissingDataFilterSchema = z.enum([
  'sin_telefono',
  'sin_documento',
  'sin_correo',
  'sin_distrito',
]);
export type ClientMissingDataFilter = z.infer<typeof ClientMissingDataFilterSchema>;

export const ClientDirectoryFiltersSchema = z.object({
  q: z.string().trim().max(120).optional().default(''),
  origen: z.string().trim().max(80).optional().default(''),
  distrito: z.string().trim().max(120).optional().default(''),
  tipo: ClientDirectoryTypeFilterSchema.optional(),
  segmento: ClientSegmentKeySchema.optional(),
  orden: ClientDirectorySortSchema.optional().default('recientes'),
  ultimo_servicio: ClientLastServiceFilterSchema.optional(),
  total_comprado: ClientTotalSpentFilterSchema.optional(),
  seguimiento: ClientFollowUpFilterSchema.optional(),
  faltantes: ClientMissingDataFilterSchema.optional(),
  limit: z.number().int().min(1).max(100).optional().default(CLIENTS_PAGE_SIZE),
  offset: z.number().int().min(0).optional().default(0),
});

export type ClientDirectoryFilters = z.infer<typeof ClientDirectoryFiltersSchema>;

export interface RawClientDirectorySearchParams {
  q?: string | string[];
  origen?: string | string[];
  distrito?: string | string[];
  tipo?: string | string[];
  segmento?: string | string[];
  orden?: string | string[];
  ultimo_servicio?: string | string[];
  total_comprado?: string | string[];
  seguimiento?: string | string[];
  faltantes?: string | string[];
}

/**
 * Normaliza texto para búsquedas insensibles a mayúsculas y tildes
 * (e.g. "Núñez" y "nuñez" producen "nunez").
 */
export function normalizeClientSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extrae únicamente dígitos para búsquedas de teléfono
 * (e.g. "+51 987 654 321" -> "51987654321", "987 654" -> "987654").
 */
export function extractPhoneSearchDigits(input: string): string {
  return input.replace(/\D+/g, '');
}

/**
 * Escapa comodines especiales de SQL LIKE/ILIKE (`%`, `_`, `\`) para evitar
 * coincidencias accidentales al buscar texto ingresado por el usuario.
 */
export function escapeSqlLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, '\\$&');
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return (value[0] ?? '').trim();
  return (value ?? '').trim();
}

export interface SearchParamsLike {
  get(name: string): string | null;
}

/**
 * Parsea `searchParams` de Next.js / URLSearchParams a un objeto seguro `ClientDirectoryFilters`.
 */
export function parseClientDirectorySearchParams(
  raw: RawClientDirectorySearchParams | SearchParamsLike,
): ClientDirectoryFilters {
  const get = (key: keyof RawClientDirectorySearchParams): string => {
    if (typeof (raw as SearchParamsLike).get === 'function') {
      return ((raw as SearchParamsLike).get(key) ?? '').trim();
    }
    return firstParam((raw as RawClientDirectorySearchParams)[key]);
  };

  const q = get('q').slice(0, 120);
  const origen = get('origen').slice(0, 80);
  const distrito = get('distrito').slice(0, 120);

  const rawTipo = get('tipo').toLowerCase();
  const tipoParsed = ClientDirectoryTypeFilterSchema.safeParse(rawTipo);
  const tipo = tipoParsed.success ? tipoParsed.data : undefined;

  const rawSegmento = get('segmento').toLowerCase();
  const segParsed = ClientSegmentKeySchema.safeParse(rawSegmento);
  const segmento: ClientSegmentKey | undefined = segParsed.success ? segParsed.data : undefined;

  const ordenParsed = ClientDirectorySortSchema.safeParse(get('orden').toLowerCase());
  const orden: ClientDirectorySort = ordenParsed.success ? ordenParsed.data : 'recientes';

  const lastServiceParsed = ClientLastServiceFilterSchema.safeParse(
    get('ultimo_servicio').toLowerCase(),
  );
  const ultimo_servicio = lastServiceParsed.success ? lastServiceParsed.data : undefined;

  const totalSpentParsed = ClientTotalSpentFilterSchema.safeParse(
    get('total_comprado').toLowerCase(),
  );
  const total_comprado = totalSpentParsed.success ? totalSpentParsed.data : undefined;

  const followUpParsed = ClientFollowUpFilterSchema.safeParse(get('seguimiento').toLowerCase());
  const seguimiento = followUpParsed.success ? followUpParsed.data : undefined;

  const missingParsed = ClientMissingDataFilterSchema.safeParse(get('faltantes').toLowerCase());
  const faltantes = missingParsed.success ? missingParsed.data : undefined;

  return {
    q,
    origen,
    distrito,
    tipo,
    segmento,
    orden,
    ultimo_servicio,
    total_comprado,
    seguimiento,
    faltantes,
    limit: CLIENTS_PAGE_SIZE,
    offset: 0,
  };
}

/**
 * Construye el query string limpio (`q=...&origen=...`) para sincronizar la URL
 * y conservar búsqueda y filtros al ir y volver de la ficha del cliente (VIT-107 AC #4).
 */
export function buildClientDirectoryQueryString(
  filters: Partial<
    Pick<
      ClientDirectoryFilters,
      | 'q'
      | 'origen'
      | 'distrito'
      | 'tipo'
      | 'segmento'
      | 'orden'
      | 'ultimo_servicio'
      | 'total_comprado'
      | 'seguimiento'
      | 'faltantes'
    >
  >,
): string {
  const pairs: string[] = [];
  const q = (filters.q ?? '').trim();
  const origen = (filters.origen ?? '').trim();
  const distrito = (filters.distrito ?? '').trim();

  if (q) pairs.push(`q=${encodeURIComponent(q)}`);
  if (origen) pairs.push(`origen=${encodeURIComponent(origen)}`);
  if (distrito) pairs.push(`distrito=${encodeURIComponent(distrito)}`);
  if (filters.tipo) pairs.push(`tipo=${encodeURIComponent(filters.tipo)}`);
  if (filters.segmento) {
    pairs.push(`segmento=${encodeURIComponent(filters.segmento)}`);
  }
  if (filters.orden && filters.orden !== 'recientes') {
    pairs.push(`orden=${encodeURIComponent(filters.orden)}`);
  }
  if (filters.ultimo_servicio) {
    pairs.push(`ultimo_servicio=${encodeURIComponent(filters.ultimo_servicio)}`);
  }
  if (filters.total_comprado) {
    pairs.push(`total_comprado=${encodeURIComponent(filters.total_comprado)}`);
  }
  if (filters.seguimiento) {
    pairs.push(`seguimiento=${encodeURIComponent(filters.seguimiento)}`);
  }
  if (filters.faltantes) {
    pairs.push(`faltantes=${encodeURIComponent(filters.faltantes)}`);
  }

  return pairs.join('&');
}

/**
 * Sanitiza un parámetro `from` recibido en la ficha del cliente para garantizar
 * que solo redirija de vuelta a `/dashboard/clientes` (evita open-redirect).
 */
export function sanitizeClientsReturnHref(rawFrom: string | null | undefined): string {
  if (!rawFrom || !rawFrom.trim()) return '/dashboard/clientes';
  const trimmed = rawFrom.trim();
  if (trimmed === '/dashboard/clientes') return trimmed;
  if (trimmed.startsWith('/dashboard/clientes?')) return trimmed;
  return '/dashboard/clientes';
}
