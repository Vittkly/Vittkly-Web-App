import { describe, expect, it } from 'vitest';
import {
  buildDefaultRingDescription,
  ClientCoverageRingListSchema,
  ClientCoverageRingSchema,
  cloneCoverageRings,
  COVERAGE_RING_MOBILITY_LABELS,
  COVERAGE_RING_MOBILITY_TYPES,
  DEFAULT_ANILLOS_COBERTURA,
  formatCoverageRingMobilitySummary,
  getUbigeoDistrictSuggestions,
  normalizeCoverageRings,
  normalizeCoverageZoneKey,
  resolveCoverageRingForDistrict,
} from '../settings/coverage-rings.schema';
import {
  DEFAULT_CLIENT_SETTINGS,
  getDefaultClientSettingsSection,
  normalizeClientSettings,
  UpdateClientSettingsSectionSchema,
} from '../settings/client-settings.schema';
import { DEFAULT_CLIENT_CONFIG, normalizeClientConfigFromJson } from '../clients/client.constants';
import { getPeruDistricts } from '../ubigeo/peru-ubigeo';

describe('coverage-rings.schema (Zonas y anillos de cobertura)', () => {
  describe('DEFAULT_ANILLOS_COBERTURA (56 zonas en 5 anillos)', () => {
    it('contains 5 active rings with exact per-ring zone counts (16 + 13 + 10 + 15 + 2 = 56)', () => {
      expect(DEFAULT_ANILLOS_COBERTURA).toHaveLength(5);
      expect(
        DEFAULT_ANILLOS_COBERTURA.map((r) => [r.codigo, r.nombre, r.distritos.length]),
      ).toEqual([
        ['anillo_1', 'Anillo 1', 16],
        ['anillo_2', 'Anillo 2', 13],
        ['anillo_3', 'Anillo 3', 10],
        ['anillo_4', 'Anillo 4', 15],
        ['anillo_5', 'Anillo 5', 2],
      ]);

      const totalZones = DEFAULT_ANILLOS_COBERTURA.reduce((acc, r) => acc + r.distritos.length, 0);
      expect(totalZones).toBe(56);
    });

    it('has zero duplicate zone names across all 5 default rings and passes Zod list schema', () => {
      const seen = new Set<string>();
      for (const ring of DEFAULT_ANILLOS_COBERTURA) {
        for (const zone of ring.distritos) {
          const key = normalizeCoverageZoneKey(zone);
          expect(seen.has(key), `duplicate zone found: ${zone}`).toBe(false);
          seen.add(key);
        }
      }
      expect(seen.size).toBe(56);

      const parsed = ClientCoverageRingListSchema.safeParse(
        cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA),
      );
      expect(parsed.success).toBe(true);
    });

    it('exposes canonical mobility types, labels, and description helpers', () => {
      expect(COVERAGE_RING_MOBILITY_TYPES).toEqual(['sin_recargo', 'recargo', 'a_cotizar']);
      expect(COVERAGE_RING_MOBILITY_LABELS).toEqual({
        sin_recargo: 'Sin recargo',
        recargo: 'Recargo de movilidad',
        a_cotizar: 'A cotizar',
      });

      expect(buildDefaultRingDescription('sin_recargo', 50, 200)).toBe('Sin recargo');
      expect(buildDefaultRingDescription('recargo', 0, 0)).toBe('Recargo de movilidad');
      expect(buildDefaultRingDescription('recargo', 20, 0)).toBe('Recargo S/ 20');
      expect(buildDefaultRingDescription('recargo', 20, 200)).toBe(
        'Recargo S/ 20 (sin costo > S/ 200)',
      );
      expect(buildDefaultRingDescription('a_cotizar', 0, 0)).toBe('Sujeto a cotización');
      expect(buildDefaultRingDescription('a_cotizar', 0, 300)).toBe(
        'Sujeto a cotización (sin costo > S/ 300)',
      );

      expect(
        formatCoverageRingMobilitySummary({
          movilidad_tipo: 'sin_recargo',
          monto_sugerido: 0,
          sin_cobro_desde: 0,
        }),
      ).toBe('Sin recargo');
      expect(
        formatCoverageRingMobilitySummary({
          movilidad_tipo: 'recargo',
          monto_sugerido: 25,
          sin_cobro_desde: 200,
        }),
      ).toBe('Recargo S/ 25');
      expect(
        formatCoverageRingMobilitySummary({
          movilidad_tipo: 'a_cotizar',
          monto_sugerido: 0,
          sin_cobro_desde: 300,
        }),
      ).toBe('A cotizar');
    });
  });

  describe('ClientCoverageRingSchema & ClientCoverageRingListSchema validation', () => {
    it('normalizes irrelevant numeric fields by mobility type and populates default description when omitted', () => {
      const sinRecargo = ClientCoverageRingSchema.parse({
        codigo: 'anillo_1',
        nombre: 'Anillo 1',
        movilidad_tipo: 'sin_recargo',
        monto_sugerido: 45,
        sin_cobro_desde: 250,
        distritos: ['  Miraflores  ', 'San Isidro'],
        orden: 1,
        activo: true,
      });
      expect(sinRecargo.monto_sugerido).toBe(0);
      expect(sinRecargo.sin_cobro_desde).toBe(0);
      expect(sinRecargo.descripcion).toBe('Sin recargo');
      expect(sinRecargo.distritos).toEqual(['Miraflores', 'San Isidro']);

      const aCotizar = ClientCoverageRingSchema.parse({
        codigo: 'anillo_5',
        nombre: 'Anillo 5',
        movilidad_tipo: 'a_cotizar',
        monto_sugerido: 99,
        sin_cobro_desde: 300,
        distritos: ['Playas del Sur'],
      });
      expect(aCotizar.monto_sugerido).toBe(0);
      expect(aCotizar.sin_cobro_desde).toBe(300);
      expect(aCotizar.descripcion).toBe('Sujeto a cotización (sin costo > S/ 300)');
    });

    it('rejects duplicate case/accent-normalized districts within a ring or across active rings', () => {
      const dupInSameRing = ClientCoverageRingSchema.safeParse({
        codigo: 'anillo_1',
        nombre: 'Anillo 1',
        movilidad_tipo: 'sin_recargo',
        distritos: ['Jesús María', '  jesus maria '],
      });
      expect(dupInSameRing.success).toBe(false);

      const dupAcrossActiveRings = ClientCoverageRingListSchema.safeParse([
        {
          codigo: 'anillo_1',
          nombre: 'Anillo 1',
          movilidad_tipo: 'sin_recargo',
          distritos: ['Miraflores', 'Surquillo'],
          orden: 1,
          activo: true,
        },
        {
          codigo: 'anillo_2',
          nombre: 'Anillo 2',
          movilidad_tipo: 'recargo',
          monto_sugerido: 15,
          sin_cobro_desde: 150,
          distritos: ['  MIRAFLORES '],
          orden: 2,
          activo: true,
        },
      ]);
      expect(dupAcrossActiveRings.success).toBe(false);
    });

    it('enforces 1..20 rings, at least 1 active ring, and re-indexes orden sequentially', () => {
      expect(ClientCoverageRingListSchema.safeParse([]).success).toBe(false);

      const singleRing = ClientCoverageRingListSchema.safeParse([
        {
          codigo: 'anillo_unico',
          nombre: 'Cobertura General',
          movilidad_tipo: 'sin_recargo',
          distritos: ['Miraflores'],
          orden: 7,
          activo: true,
        },
      ]);
      expect(singleRing.success).toBe(true);
      if (singleRing.success) {
        expect(singleRing.data[0]?.orden).toBe(1);
      }

      const twentyOneRings = Array.from({ length: 21 }, (_, idx) => ({
        codigo: `anillo_${idx + 1}`,
        nombre: `Anillo ${idx + 1}`,
        movilidad_tipo: 'sin_recargo' as const,
        distritos: [],
        orden: idx + 1,
        activo: true,
      }));
      expect(ClientCoverageRingListSchema.safeParse(twentyOneRings).success).toBe(false);
    });
  });

  describe('resolveCoverageRingForDistrict', () => {
    it('resolves exact case/accent-insensitive matches directly', () => {
      const miraflores = resolveCoverageRingForDistrict('miraflores', DEFAULT_ANILLOS_COBERTURA);
      expect(miraflores.matchedRing?.nombre).toBe('Anillo 1');
      expect(miraflores.matchedZone).toBe('Miraflores');
      expect(miraflores.candidateSubzones).toEqual([]);

      const jesusMaria = resolveCoverageRingForDistrict('JESUS MARIA', DEFAULT_ANILLOS_COBERTURA);
      expect(jesusMaria.matchedRing?.nombre).toBe('Anillo 1');
      expect(jesusMaria.matchedZone).toBe('Jesús María');

      const exactSubzone = resolveCoverageRingForDistrict(
        'La Molina (Rotonda - Musa)',
        DEFAULT_ANILLOS_COBERTURA,
      );
      expect(exactSubzone.matchedRing?.nombre).toBe('Anillo 2');
      expect(exactSubzone.matchedZone).toBe('La Molina (Rotonda - Musa)');
      expect(exactSubzone.candidateSubzones).toEqual([]);
    });

    it('resolves multi-zone base districts to lowest-order ring and collects all candidateSubzones', () => {
      const laMolina = resolveCoverageRingForDistrict('La Molina', DEFAULT_ANILLOS_COBERTURA);
      expect(laMolina.matchedRing?.nombre).toBe('Anillo 1');
      expect(laMolina.matchedZone).toBe('La Molina (hasta Javier Prado / La Molina)');
      expect(laMolina.candidateSubzones.map((c) => [c.zone, c.ring.nombre])).toEqual([
        ['La Molina (hasta Javier Prado / La Molina)', 'Anillo 1'],
        ['La Molina (Rotonda - Musa)', 'Anillo 2'],
      ]);

      const ate = resolveCoverageRingForDistrict('Ate', DEFAULT_ANILLOS_COBERTURA);
      expect(ate.matchedRing?.nombre).toBe('Anillo 2');
      expect(ate.candidateSubzones.map((c) => c.ring.nombre)).toEqual([
        'Anillo 2',
        'Anillo 3',
        'Anillo 4',
      ]);

      const sjl = resolveCoverageRingForDistrict(
        'San Juan de Lurigancho',
        DEFAULT_ANILLOS_COBERTURA,
      );
      expect(sjl.matchedRing?.nombre).toBe('Anillo 3');
      expect(sjl.candidateSubzones.map((c) => [c.zone, c.ring.nombre])).toEqual([
        ['San Juan de Lurigancho (Zárate)', 'Anillo 3'],
        ['San Juan de Lurigancho (resto urbanizaciones)', 'Anillo 4'],
      ]);
    });

    it('resolves all 43 official Lima districts, all 7 official Callao districts, and Chilca cleanly', () => {
      const limaDistricts = getPeruDistricts('Lima', 'Lima');
      const callaoDistricts = getPeruDistricts('Callao', 'Callao');

      expect(limaDistricts).toHaveLength(43);
      expect(callaoDistricts).toHaveLength(7);

      for (const dist of [...limaDistricts, ...callaoDistricts, 'Chilca']) {
        const res = resolveCoverageRingForDistrict(dist, DEFAULT_ANILLOS_COBERTURA);
        expect(
          res.matchedRing,
          `expected ring match for official district "${dist}"`,
        ).not.toBeNull();
      }

      // Specific official INEI aliases & grouped beach zones
      expect(
        resolveCoverageRingForDistrict('Lima', DEFAULT_ANILLOS_COBERTURA).matchedRing?.nombre,
      ).toBe('Anillo 1');
      expect(
        resolveCoverageRingForDistrict('Callao', DEFAULT_ANILLOS_COBERTURA).matchedRing?.nombre,
      ).toBe('Anillo 2');
      expect(
        resolveCoverageRingForDistrict('Punta Hermosa', DEFAULT_ANILLOS_COBERTURA).matchedRing
          ?.nombre,
      ).toBe('Anillo 5');
      expect(
        resolveCoverageRingForDistrict('Chilca', DEFAULT_ANILLOS_COBERTURA).matchedRing?.nombre,
      ).toBe('Anillo 5');

      // Out-of-coverage province returns null
      const unconfigured = resolveCoverageRingForDistrict('Trujillo', DEFAULT_ANILLOS_COBERTURA);
      expect(unconfigured).toEqual({
        matchedRing: null,
        matchedZone: null,
        candidateSubzones: [],
      });
    });
  });

  describe('getUbigeoDistrictSuggestions', () => {
    it('prioritizes Lima & Callao districts and excludes exact already-assigned zone names', () => {
      const suggestions = getUbigeoDistrictSuggestions('Mira', [], 10);
      expect(suggestions.length).toBeGreaterThan(0);
      expect(suggestions[0]).toMatchObject({
        distrito: 'Miraflores',
        departamento: 'Lima',
        isLimaCallao: true,
      });

      // Excluding Miraflores removes Lima's Miraflores if exact name is assigned
      const withoutMiraflores = getUbigeoDistrictSuggestions('Miraflores', ['miraflores'], 10);
      expect(
        withoutMiraflores.some((s) => normalizeCoverageZoneKey(s.distrito) === 'miraflores'),
      ).toBe(false);

      // Base districts that only have subzones assigned (e.g. "La Molina (...)") remain suggestible
      const assignedDefaults = DEFAULT_ANILLOS_COBERTURA.flatMap((r) => r.distritos);
      const laMolinaSuggestions = getUbigeoDistrictSuggestions('La Mol', assignedDefaults, 8);
      expect(laMolinaSuggestions[0]?.distrito).toBe('La Molina');
    });
  });

  describe('Integration with client-settings.schema and client.constants', () => {
    it('integrates anillos_cobertura into ClientSettingsData, section schema, and ClientConfigCatalog', () => {
      expect(DEFAULT_CLIENT_SETTINGS.anillos_cobertura).toHaveLength(5);
      expect(getDefaultClientSettingsSection('anillos_cobertura')).toHaveLength(5);

      const sectionCheck = UpdateClientSettingsSectionSchema.safeParse({
        section: 'anillos_cobertura',
        data: cloneCoverageRings(DEFAULT_ANILLOS_COBERTURA),
      });
      expect(sectionCheck.success).toBe(true);

      // Empty [] in DB falls back to DEFAULT_ANILLOS_COBERTURA
      const hydratedFromEmpty = normalizeClientSettings({ anillos_cobertura: [] });
      expect(hydratedFromEmpty.anillos_cobertura).toHaveLength(5);
      expect(
        hydratedFromEmpty.anillos_cobertura.reduce((acc, r) => acc + r.distritos.length, 0),
      ).toBe(56);

      // DEFAULT_CLIENT_CONFIG & normalizeClientConfigFromJson
      expect(DEFAULT_CLIENT_CONFIG.anillos_cobertura).toHaveLength(5);
      const hydratedLegacyConfig = normalizeClientConfigFromJson({
        anillos_cobertura: [
          { codigo: 'anillo_1', nombre: 'Anillo 1' },
          { codigo: 'zona_norte', nombre: 'Zona Norte' },
        ],
      });
      expect(hydratedLegacyConfig.anillos_cobertura).toHaveLength(2);
      expect(hydratedLegacyConfig.anillos_cobertura[0]?.distritos).toHaveLength(16);
      expect(hydratedLegacyConfig.anillos_cobertura[1]).toMatchObject({
        codigo: 'zona_norte',
        nombre: 'Zona Norte',
        movilidad_tipo: 'sin_recargo',
        descripcion: 'Sin recargo',
        distritos: [],
      });

      expect(normalizeCoverageRings(null)).toHaveLength(5);
    });
  });
});
