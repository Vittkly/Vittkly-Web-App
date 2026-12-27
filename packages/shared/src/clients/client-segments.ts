import { z } from 'zod';
import {
  CLIENT_SEGMENT_KEYS,
  DEFAULT_UMBRALES_SEGMENTOS,
  type ClientSegmentKey,
  type ClientSegmentThresholds,
} from '../settings/client-settings.schema';

export const ClientSegmentKeySchema = z.enum(CLIENT_SEGMENT_KEYS);

export const UpdateClientManualSegmentSchema = z.object({
  clientId: z.string().uuid('Identificador de cliente inválido.'),
  segmentoManual: ClientSegmentKeySchema.nullable(),
});

export type UpdateClientManualSegmentInput = z.infer<typeof UpdateClientManualSegmentSchema>;

export interface ClientSegmentMetrics {
  /** Cantidad de compras / órdenes válidas (no canceladas). */
  comprasCount: number;
  /** Monto acumulado en moneda de la empresa. */
  montoTotal: number;
  /** Fecha ISO o Date de la primera compra (opcional). */
  primeraCompraEn?: string | Date | null;
  /** Fecha ISO o Date del último servicio/compra (opcional). */
  ultimoServicioEn?: string | Date | null;
}

export interface ResolvedClientSegment {
  key: ClientSegmentKey;
  label: string;
  color: string;
  isManual: boolean;
  automaticKey: ClientSegmentKey;
  automaticLabel: string;
  automaticColor: string;
}

export interface ClientSegmentCounts {
  total: number;
  counts: Record<ClientSegmentKey, number>;
}

const MS_PER_DAY = 86_400_000;

function toValidDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function calculateDaysBetween(
  from: string | Date | null | undefined,
  now: Date = new Date(),
): number | null {
  const fromDate = toValidDate(from);
  if (!fromDate) return null;
  const diffMs = now.getTime() - fromDate.getTime();
  return Math.max(0, Math.floor(diffMs / MS_PER_DAY));
}

export function normalizeClientSegmentKey(
  value: string | null | undefined,
): ClientSegmentKey | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if ((CLIENT_SEGMENT_KEYS as readonly string[]).includes(normalized as ClientSegmentKey)) {
    return normalized as ClientSegmentKey;
  }
  return null;
}

/**
 * Calcula el segmento automático de un cliente a partir de sus compras,
 * monto acumulado y recencia del último servicio usando los umbrales de la empresa.
 *
 * Prioridad de reglas (alineada con VIT-108 y Central v275):
 * 1. Sin compras -> `prospecto`.
 * 2. Compró antes, pero lleva >= `en_riesgo.dias_sin_servicio` días sin servicio -> `en_riesgo`.
 * 3. Activo con >= `vip.min_compras` o >= `vip.min_monto_total` -> `vip`.
 * 4. Activo con >= `recurrente.min_compras` -> `recurrente`.
 * 5. Compró una sola vez (o menos que `recurrente`) y sigue activo -> `nuevo`.
 */
export function calculateClientSegment(
  metrics: ClientSegmentMetrics,
  thresholds: ClientSegmentThresholds = DEFAULT_UMBRALES_SEGMENTOS,
  now: Date = new Date(),
): ClientSegmentKey {
  const comprasCount = Math.max(0, Math.floor(metrics.comprasCount || 0));
  const montoTotal = Math.max(0, Number(metrics.montoTotal || 0));

  if (comprasCount === 0) {
    return 'prospecto';
  }

  const daysSinceLastService = calculateDaysBetween(
    metrics.ultimoServicioEn ?? metrics.primeraCompraEn,
    now,
  );

  if (
    daysSinceLastService !== null &&
    daysSinceLastService >= thresholds.en_riesgo.dias_sin_servicio
  ) {
    return 'en_riesgo';
  }

  if (comprasCount >= thresholds.vip.min_compras || montoTotal >= thresholds.vip.min_monto_total) {
    return 'vip';
  }

  if (comprasCount >= thresholds.recurrente.min_compras) {
    return 'recurrente';
  }

  return 'nuevo';
}

/**
 * Resuelve el segmento efectivo (manual si existe, automático en caso contrario)
 * junto con su nombre personalizado y color configurado para la empresa.
 */
export function resolveEffectiveClientSegment(
  client: {
    segmento_manual?: string | null;
    segmento_calculado?: string | null;
  },
  thresholds: ClientSegmentThresholds = DEFAULT_UMBRALES_SEGMENTOS,
): ResolvedClientSegment {
  const automaticKey = normalizeClientSegmentKey(client.segmento_calculado) ?? 'prospecto';
  const manualKey = normalizeClientSegmentKey(client.segmento_manual);
  const effectiveKey = manualKey ?? automaticKey;

  const effectiveCfg = thresholds[effectiveKey];
  const automaticCfg = thresholds[automaticKey];

  return {
    key: effectiveKey,
    label: effectiveCfg.nombre,
    color: effectiveCfg.color,
    isManual: manualKey !== null,
    automaticKey,
    automaticLabel: automaticCfg.nombre,
    automaticColor: automaticCfg.color,
  };
}

/**
 * Cuenta clientes por segmento efectivo para los chips del directorio.
 */
export function countClientsBySegment(
  clients: ReadonlyArray<{
    segmento_manual?: string | null;
    segmento_calculado?: string | null;
  }>,
  thresholds: ClientSegmentThresholds = DEFAULT_UMBRALES_SEGMENTOS,
): ClientSegmentCounts {
  const counts: Record<ClientSegmentKey, number> = {
    vip: 0,
    recurrente: 0,
    nuevo: 0,
    en_riesgo: 0,
    prospecto: 0,
  };

  for (const client of clients) {
    const resolved = resolveEffectiveClientSegment(client, thresholds);
    counts[resolved.key] += 1;
  }

  return {
    total: clients.length,
    counts,
  };
}
