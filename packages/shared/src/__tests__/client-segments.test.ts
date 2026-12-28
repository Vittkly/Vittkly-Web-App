import { describe, expect, it } from 'vitest';
import {
  ClientSegmentKeySchema,
  DEFAULT_UMBRALES_SEGMENTOS,
  UpdateClientManualSegmentSchema,
  calculateClientSegment,
  calculateDaysBetween,
  countClientsBySegment,
  normalizeClientSegmentKey,
  resolveEffectiveClientSegment,
  type ClientSegmentThresholds,
} from '../index';

const FIXED_NOW = new Date('2026-12-26T12:00:00Z');

function daysAgoIso(days: number): string {
  return new Date(FIXED_NOW.getTime() - days * 86_400_000).toISOString();
}

describe('client-segments (VIT-108)', () => {
  it('classifies a client without purchases as prospecto', () => {
    expect(
      calculateClientSegment(
        { comprasCount: 0, montoTotal: 0 },
        DEFAULT_UMBRALES_SEGMENTOS,
        FIXED_NOW,
      ),
    ).toBe('prospecto');
  });

  it('classifies a client with 1 recent purchase as nuevo', () => {
    expect(
      calculateClientSegment(
        {
          comprasCount: 1,
          montoTotal: 150,
          primeraCompraEn: daysAgoIso(10),
          ultimoServicioEn: daysAgoIso(10),
        },
        DEFAULT_UMBRALES_SEGMENTOS,
        FIXED_NOW,
      ),
    ).toBe('nuevo');
  });

  it('classifies a client with 2 active purchases as recurrente', () => {
    expect(
      calculateClientSegment(
        {
          comprasCount: 2,
          montoTotal: 320,
          primeraCompraEn: daysAgoIso(60),
          ultimoServicioEn: daysAgoIso(12),
        },
        DEFAULT_UMBRALES_SEGMENTOS,
        FIXED_NOW,
      ),
    ).toBe('recurrente');
  });

  it('classifies as vip when reaching min_compras OR min_monto_total', () => {
    expect(
      calculateClientSegment(
        {
          comprasCount: 3,
          montoTotal: 400,
          ultimoServicioEn: daysAgoIso(5),
        },
        DEFAULT_UMBRALES_SEGMENTOS,
        FIXED_NOW,
      ),
    ).toBe('vip');

    expect(
      calculateClientSegment(
        {
          comprasCount: 1,
          montoTotal: 1500,
          ultimoServicioEn: daysAgoIso(5),
        },
        DEFAULT_UMBRALES_SEGMENTOS,
        FIXED_NOW,
      ),
    ).toBe('vip');
  });

  it('classifies as en_riesgo when days since last service >= threshold even if previously VIP', () => {
    expect(
      calculateClientSegment(
        {
          comprasCount: 5,
          montoTotal: 3500,
          ultimoServicioEn: daysAgoIso(150),
        },
        DEFAULT_UMBRALES_SEGMENTOS,
        FIXED_NOW,
      ),
    ).toBe('en_riesgo');
  });

  it('recalculates segment when company thresholds change', () => {
    const metrics = {
      comprasCount: 2,
      montoTotal: 900,
      ultimoServicioEn: daysAgoIso(95),
    };

    // With default thresholds (VIP >= 3 or 1500, en_riesgo >= 150) -> recurrente
    expect(calculateClientSegment(metrics, DEFAULT_UMBRALES_SEGMENTOS, FIXED_NOW)).toBe(
      'recurrente',
    );

    // Lowering VIP monto threshold to 800 -> becomes vip
    const lowerVip: ClientSegmentThresholds = {
      ...DEFAULT_UMBRALES_SEGMENTOS,
      vip: { ...DEFAULT_UMBRALES_SEGMENTOS.vip, min_monto_total: 800 },
    };
    expect(calculateClientSegment(metrics, lowerVip, FIXED_NOW)).toBe('vip');

    // Lowering en_riesgo days to 90 -> becomes en_riesgo
    const stricterRisk: ClientSegmentThresholds = {
      ...DEFAULT_UMBRALES_SEGMENTOS,
      en_riesgo: {
        ...DEFAULT_UMBRALES_SEGMENTOS.en_riesgo,
        dias_sin_servicio: 90,
      },
    };
    expect(calculateClientSegment(metrics, stricterRisk, FIXED_NOW)).toBe('en_riesgo');
  });

  it('distinguishes manual segment override from automatic and uses custom company names', () => {
    const customThresholds: ClientSegmentThresholds = {
      ...DEFAULT_UMBRALES_SEGMENTOS,
      vip: { ...DEFAULT_UMBRALES_SEGMENTOS.vip, nombre: 'Cliente Oro' },
    };

    const autoResolved = resolveEffectiveClientSegment(
      { segmento_calculado: 'nuevo', segmento_manual: null },
      customThresholds,
    );
    expect(autoResolved.key).toBe('nuevo');
    expect(autoResolved.isManual).toBe(false);
    expect(autoResolved.label).toBe('Nuevo');

    const manualResolved = resolveEffectiveClientSegment(
      { segmento_calculado: 'nuevo', segmento_manual: 'vip' },
      customThresholds,
    );
    expect(manualResolved.key).toBe('vip');
    expect(manualResolved.isManual).toBe(true);
    expect(manualResolved.label).toBe('Cliente Oro');
    expect(manualResolved.automaticKey).toBe('nuevo');
  });

  it('counts clients accurately by effective segment', () => {
    const summary = countClientsBySegment([
      { segmento_calculado: 'prospecto', segmento_manual: null },
      { segmento_calculado: 'nuevo', segmento_manual: null },
      { segmento_calculado: 'nuevo', segmento_manual: 'vip' },
      { segmento_calculado: 'en_riesgo', segmento_manual: null },
    ]);

    expect(summary.total).toBe(4);
    expect(summary.counts).toEqual({
      vip: 1,
      recurrente: 0,
      nuevo: 1,
      en_riesgo: 1,
      prospecto: 1,
    });
  });

  it('validates UpdateClientManualSegmentSchema and handles edge cases in helper functions', () => {
    expect(ClientSegmentKeySchema.safeParse('vip').success).toBe(true);
    expect(ClientSegmentKeySchema.safeParse('inexistente').success).toBe(false);

    expect(
      UpdateClientManualSegmentSchema.safeParse({
        clientId: '11111111-1111-4111-8111-111111111111',
        segmentoManual: 'recurrente',
      }).success,
    ).toBe(true);
    expect(
      UpdateClientManualSegmentSchema.safeParse({
        clientId: '11111111-1111-4111-8111-111111111111',
        segmentoManual: null,
      }).success,
    ).toBe(true);
    expect(
      UpdateClientManualSegmentSchema.safeParse({
        clientId: 'not-a-uuid',
        segmentoManual: 'vip',
      }).success,
    ).toBe(false);

    expect(calculateDaysBetween(null, FIXED_NOW)).toBeNull();
    expect(calculateDaysBetween('invalid-date', FIXED_NOW)).toBeNull();
    expect(calculateDaysBetween(daysAgoIso(-5), FIXED_NOW)).toBe(0);
    expect(calculateDaysBetween(daysAgoIso(12), FIXED_NOW)).toBe(12);

    expect(normalizeClientSegmentKey('  VIP ')).toBe('vip');
    expect(normalizeClientSegmentKey('desconocido')).toBeNull();
    expect(normalizeClientSegmentKey(null)).toBeNull();

    // Negative/fractional counts and missing ultimoServicioEn fallback to primeraCompraEn
    expect(
      calculateClientSegment(
        { comprasCount: -2, montoTotal: 5000 },
        DEFAULT_UMBRALES_SEGMENTOS,
        FIXED_NOW,
      ),
    ).toBe('prospecto');
    expect(
      calculateClientSegment(
        { comprasCount: 1, montoTotal: 100, primeraCompraEn: daysAgoIso(200) },
        DEFAULT_UMBRALES_SEGMENTOS,
        FIXED_NOW,
      ),
    ).toBe('en_riesgo');

    const fallback = resolveEffectiveClientSegment({
      segmento_calculado: 'legacy_unknown',
      segmento_manual: 'invalid_manual',
    });
    expect(fallback.key).toBe('prospecto');
    expect(fallback.isManual).toBe(false);
  });
});
