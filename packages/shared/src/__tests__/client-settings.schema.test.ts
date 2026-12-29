import { describe, expect, it } from 'vitest';
import {
  CLIENT_DOCUMENT_COUNTRIES,
  CLIENT_DOCUMENT_COUNTRY_CODES,
  ClientCustomFieldListSchema,
  ClientCustomFieldSchema,
  ClientDocumentTypeListSchema,
  ClientDocumentTypeSchema,
  ClientOptionListSchema,
  ClientSegmentThresholdsSchema,
  ClientSettingsInUseMapSchema,
  ClientSettingsSchema,
  compileSafeRegex,
  DEFAULT_CLIENT_SETTINGS,
  DEFAULT_ORIGENES_CLIENTE,
  DEFAULT_TIPOS_CORREO,
  DEFAULT_TIPOS_DIRECCION,
  DEFAULT_TIPOS_DOCUMENTO,
  DEFAULT_TIPOS_TELEFONO,
  DEFAULT_UMBRALES_SEGMENTOS,
  getDefaultClientSettingsSection,
  getSelectableOptions,
  mergeOptionsPreservingInUse,
  normalizeClientSettings,
  SEGMENT_COLOR_PALETTE,
  slugifyOptionCode,
  UpdateClientSettingsSectionSchema,
  validateClientDocumentNumber,
  validateCustomFieldValue,
  type ClientCustomField,
  type ClientDocumentType,
  type ClientOptionItem,
} from '../settings/client-settings.schema';

describe('client-settings.schema (VIT-105)', () => {
  describe('Option lists & factory defaults', () => {
    it('matches VIT-104 factory defaults verbatim', () => {
      expect(DEFAULT_TIPOS_TELEFONO.map((o) => [o.codigo, o.nombre])).toEqual([
        ['movil', 'Móvil'],
        ['casa', 'Casa'],
        ['oficina', 'Oficina'],
        ['otro', 'Otro'],
      ]);
      expect(DEFAULT_TIPOS_CORREO.map((o) => [o.codigo, o.nombre])).toEqual([
        ['personal', 'Personal'],
        ['oficina', 'Oficina'],
        ['facturacion', 'Facturación'],
        ['otro', 'Otro'],
      ]);
      expect(DEFAULT_TIPOS_DIRECCION.map((o) => [o.codigo, o.nombre])).toEqual([
        ['casa', 'Casa'],
        ['oficina', 'Oficina'],
        ['otra', 'Otra'],
      ]);
      expect(DEFAULT_ORIGENES_CLIENTE.map((o) => [o.codigo, o.nombre])).toEqual([
        ['whatsapp', 'WhatsApp'],
        ['web', 'Web'],
        ['redes_sociales', 'Redes sociales'],
        ['referido', 'Referido'],
        ['llamada', 'Llamada'],
        ['otro', 'Otro'],
      ]);
    });

    it('slugifies new option labels and guarantees uniqueness', () => {
      expect(slugifyOptionCode('Redes sociales')).toBe('redes_sociales');
      expect(slugifyOptionCode('  Facturación electrónica! ')).toBe('facturacion_electronica');
      expect(slugifyOptionCode('Móvil', ['movil'])).toBe('movil_2');
      expect(slugifyOptionCode('Móvil', ['MOVIL', 'movil_2'])).toBe('movil_3');
      expect(slugifyOptionCode('   ')).toBe('opcion');
    });

    it('enforces at least 1 active option, unique codes, unique active names, and normalizes orden', () => {
      const parsed = ClientOptionListSchema.safeParse([
        { codigo: 'whatsapp', nombre: 'WhatsApp', orden: 9, activo: true },
        { codigo: 'fax', nombre: 'Fax', orden: 3, activo: false },
      ]);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.map((i) => i.orden)).toEqual([1, 2]);
      }

      const allInactive = ClientOptionListSchema.safeParse([
        { codigo: 'movil', nombre: 'Móvil', orden: 1, activo: false },
      ]);
      expect(allInactive.success).toBe(false);

      const duplicateCode = ClientOptionListSchema.safeParse([
        { codigo: 'movil', nombre: 'Móvil', orden: 1, activo: true },
        { codigo: 'MOVIL', nombre: 'Celular', orden: 2, activo: true },
      ]);
      expect(duplicateCode.success).toBe(false);

      const duplicateActiveName = ClientOptionListSchema.safeParse([
        { codigo: 'movil', nombre: 'Móvil', orden: 1, activo: true },
        { codigo: 'celular', nombre: '  móvil ', orden: 2, activo: true },
      ]);
      expect(duplicateActiveName.success).toBe(false);

      // Inactive option sharing name with active option is allowed so archived history does not block re-adding
      const archivedSameName = ClientOptionListSchema.safeParse([
        { codigo: 'movil_v2', nombre: 'Móvil', orden: 1, activo: true },
        { codigo: 'movil', nombre: 'Móvil', orden: 2, activo: false },
      ]);
      expect(archivedSameName.success).toBe(true);
    });
  });

  describe('Document types & «número de documento» validation', () => {
    it('exposes Peru defaults and all supported countries', () => {
      expect(DEFAULT_TIPOS_DOCUMENTO.map((d) => [d.codigo, d.pais, d.solo_digitos])).toEqual([
        ['DNI', 'PE', true],
        ['RUC', 'PE', true],
        ['CE', 'PE', false],
        ['PASAPORTE', 'PE', false],
      ]);
      expect(CLIENT_DOCUMENT_COUNTRY_CODES).toEqual([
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
      ]);
      expect(CLIENT_DOCUMENT_COUNTRIES).toHaveLength(12);
    });

    it('validates Peru DNI, RUC, CE, and Pasaporte accurately', () => {
      const [dni, ruc, ce, pasaporte] = DEFAULT_TIPOS_DOCUMENTO;

      expect(validateClientDocumentNumber('45678901', dni).valid).toBe(true);
      expect(validateClientDocumentNumber('20609000008', ruc).valid).toBe(true);
      expect(validateClientDocumentNumber('AB12345678', ce).valid).toBe(true);
      expect(validateClientDocumentNumber('PE998877', pasaporte).valid).toBe(true);

      const badRucPrefix = validateClientDocumentNumber('30609000008', ruc);
      expect(badRucPrefix.valid).toBe(false);
      expect(badRucPrefix.error).toContain('número de documento');

      const emptyNum = validateClientDocumentNumber('   ', dni);
      expect(emptyNum.valid).toBe(false);
      expect(emptyNum.error).toContain('número de documento');

      const nonDigits = validateClientDocumentNumber('1234ABCD', dni);
      expect(nonDigits.valid).toBe(false);
      expect(nonDigits.error).toContain('número de documento');

      const wrongLength = validateClientDocumentNumber('12345', dni);
      expect(wrongLength.valid).toBe(false);
      expect(wrongLength.error).toContain('número de documento');
    });

    it('guards safely against invalid or dangerous regex patterns without throwing', () => {
      const badRegexDoc: ClientDocumentType = {
        codigo: 'RUT',
        nombre: 'RUT',
        pais: 'CL',
        patron_regex: '[unclosed(',
        longitud_min: 7,
        longitud_max: 12,
        solo_digitos: false,
        orden: 1,
        activo: true,
      };

      expect(ClientDocumentTypeSchema.safeParse(badRegexDoc).success).toBe(false);

      const validation = validateClientDocumentNumber('12345678', badRegexDoc);
      expect(validation.valid).toBe(false);
      expect(validation.error).toContain('número de documento');

      const reversedLengths = ClientDocumentTypeSchema.safeParse({
        ...badRegexDoc,
        patron_regex: '',
        longitud_min: 12,
        longitud_max: 8,
      });
      expect(reversedLengths.success).toBe(false);

      // Guards against nested quantifier ReDoS patterns and overly long regexes
      expect(compileSafeRegex('(a+)+')).toBeNull();
      expect(compileSafeRegex('a'.repeat(201))).toBeNull();
      expect(compileSafeRegex('^[0-9]{8}$')).toBeInstanceOf(RegExp);
    });

    it('rejects duplicate document codes and requires at least 1 active document type', () => {
      const noActive = ClientDocumentTypeListSchema.safeParse([
        { ...DEFAULT_TIPOS_DOCUMENTO[0], activo: false },
      ]);
      expect(noActive.success).toBe(false);

      const duplicate = ClientDocumentTypeListSchema.safeParse([
        DEFAULT_TIPOS_DOCUMENTO[0],
        { ...DEFAULT_TIPOS_DOCUMENTO[0], nombre: 'DNI duplicado', orden: 2 },
      ]);
      expect(duplicate.success).toBe(false);
    });
  });

  describe('Custom fields & form value validation', () => {
    it('requires non-empty options for lista and non-empty unidad for medida', () => {
      expect(
        ClientCustomFieldSchema.safeParse({
          codigo: 'tipo_local',
          nombre: 'Tipo de local',
          tipo: 'lista',
          opciones: ['  ', ''],
          obligatorio: false,
          orden: 1,
          activo: true,
        }).success,
      ).toBe(false);

      const validLista = ClientCustomFieldSchema.safeParse({
        codigo: 'tipo_local',
        nombre: 'Tipo de local',
        tipo: 'lista',
        opciones: ['Departamento', 'Casa', 'Oficina'],
        obligatorio: true,
        orden: 1,
        activo: true,
      });
      expect(validLista.success).toBe(true);

      expect(
        ClientCustomFieldSchema.safeParse({
          codigo: 'area',
          nombre: 'Área aproximada',
          tipo: 'medida',
          unidad: '   ',
          obligatorio: false,
          orden: 2,
          activo: true,
        }).success,
      ).toBe(false);

      const validMedida = ClientCustomFieldSchema.safeParse({
        codigo: 'area',
        nombre: 'Área aproximada',
        tipo: 'medida',
        unidad: 'm²',
        obligatorio: false,
        orden: 2,
        activo: true,
      });
      expect(validMedida.success).toBe(true);
    });

    it('validates custom field values across all 6 field types', () => {
      const listaField: ClientCustomField = {
        codigo: 'frecuencia',
        nombre: 'Frecuencia',
        tipo: 'lista',
        opciones: ['Semanal', 'Mensual'],
        obligatorio: true,
        orden: 1,
        activo: true,
      };
      expect(validateCustomFieldValue(listaField, '').valid).toBe(false);
      expect(validateCustomFieldValue(listaField, 'semanal')).toEqual({
        valid: true,
        normalized: 'Semanal',
      });
      expect(validateCustomFieldValue(listaField, 'Anual').valid).toBe(false);

      const fechaField: ClientCustomField = {
        codigo: 'cumple',
        nombre: 'Fecha de aniversario',
        tipo: 'fecha',
        obligatorio: false,
        orden: 2,
        activo: true,
      };
      expect(validateCustomFieldValue(fechaField, '2026-05-15')).toEqual({
        valid: true,
        normalized: '2026-05-15',
      });
      expect(validateCustomFieldValue(fechaField, '2026-02-30').valid).toBe(false);

      const medidaField: ClientCustomField = {
        codigo: 'area',
        nombre: 'Área del inmueble',
        tipo: 'medida',
        unidad: 'm²',
        obligatorio: true,
        orden: 3,
        activo: true,
      };
      expect(validateCustomFieldValue(medidaField, '125,5')).toEqual({
        valid: true,
        normalized: 125.5,
      });
      expect(validateCustomFieldValue(medidaField, 'abc').valid).toBe(false);

      const boolField: ClientCustomField = {
        codigo: 'mascotas',
        nombre: 'Tiene mascotas',
        tipo: 'booleano',
        obligatorio: true,
        orden: 4,
        activo: true,
      };
      expect(validateCustomFieldValue(boolField, false)).toEqual({
        valid: true,
        normalized: false,
      });
      expect(validateCustomFieldValue(boolField, 'sí')).toEqual({
        valid: true,
        normalized: true,
      });
      expect(validateCustomFieldValue(boolField, 'tal vez').valid).toBe(false);

      const textoField: ClientCustomField = {
        codigo: 'notas',
        nombre: 'Referencia de acceso',
        tipo: 'texto',
        obligatorio: false,
        orden: 5,
        activo: true,
      };
      expect(validateCustomFieldValue(textoField, '  Tocar timbre 4B  ')).toEqual({
        valid: true,
        normalized: 'Tocar timbre 4B',
      });
      expect(validateCustomFieldValue(textoField, '')).toEqual({
        valid: true,
        normalized: null,
      });

      const listValidation = ClientCustomFieldListSchema.safeParse([
        listaField,
        fechaField,
        medidaField,
      ]);
      expect(listValidation.success).toBe(true);

      const numeroField: ClientCustomField = {
        codigo: 'pisos',
        nombre: 'Número de pisos',
        tipo: 'numero',
        obligatorio: false,
        orden: 6,
        activo: true,
      };
      expect(validateCustomFieldValue(numeroField, '4')).toEqual({
        valid: true,
        normalized: 4,
      });
      expect(validateCustomFieldValue(numeroField, Infinity).valid).toBe(false);
      expect(validateCustomFieldValue(textoField, 'x'.repeat(501)).valid).toBe(false);
      expect(validateCustomFieldValue(fechaField, new Date('2026-06-15T10:00:00Z'))).toEqual({
        valid: true,
        normalized: '2026-06-15',
      });
      expect(validateCustomFieldValue(boolField, 'no')).toEqual({
        valid: true,
        normalized: false,
      });
      expect(validateCustomFieldValue(boolField, '1')).toEqual({
        valid: true,
        normalized: true,
      });

      const duplicateListaOption = ClientCustomFieldSchema.safeParse({
        codigo: 'tipo_local',
        nombre: 'Tipo de local',
        tipo: 'lista',
        opciones: ['Casa', 'casa'],
        obligatorio: false,
        orden: 1,
        activo: true,
      });
      expect(duplicateListaOption.success).toBe(false);
    });
  });

  describe('Segment thresholds & custom names', () => {
    it('falls back to original default segment name when left empty', () => {
      const parsed = ClientSegmentThresholdsSchema.parse({
        vip: { nombre: '   ', color: '#f2a93b', min_compras: 5, min_monto_total: 2500 },
        recurrente: { nombre: '', color: '#2aa8de', min_compras: 2 },
        nuevo: { nombre: null, color: '#3ec49b', max_dias_primera_compra: 60 },
        en_riesgo: { nombre: 'Por recuperar', color: '#e05a47', dias_sin_servicio: 120 },
        prospecto: { nombre: undefined, color: '#778b97' },
      });

      expect(parsed.vip.nombre).toBe('VIP');
      expect(parsed.vip.color).toBe('#F2A93B');
      expect(parsed.recurrente.nombre).toBe('Recurrente');
      expect(parsed.nuevo.nombre).toBe('Nuevo');
      expect(parsed.en_riesgo.nombre).toBe('Por recuperar');
      expect(parsed.prospecto.nombre).toBe('Prospecto');
    });

    it('includes all default segment colors in the accessible palette', () => {
      const paletteHexes = new Set(SEGMENT_COLOR_PALETTE.map((s) => s.hex));
      expect(paletteHexes.has(DEFAULT_UMBRALES_SEGMENTOS.vip.color)).toBe(true);
      expect(paletteHexes.has(DEFAULT_UMBRALES_SEGMENTOS.recurrente.color)).toBe(true);
      expect(paletteHexes.has(DEFAULT_UMBRALES_SEGMENTOS.nuevo.color)).toBe(true);
      expect(paletteHexes.has(DEFAULT_UMBRALES_SEGMENTOS.en_riesgo.color)).toBe(true);
      expect(paletteHexes.has(DEFAULT_UMBRALES_SEGMENTOS.prospecto.color)).toBe(true);
    });
  });

  describe('Bundle hydration, selectable options, and in-use preservation', () => {
    it('validates full default bundle and section discriminated union', () => {
      expect(ClientSettingsSchema.safeParse(DEFAULT_CLIENT_SETTINGS).success).toBe(true);
      expect(
        UpdateClientSettingsSectionSchema.safeParse({
          section: 'tipos_telefono',
          data: getDefaultClientSettingsSection('tipos_telefono'),
        }).success,
      ).toBe(true);
      expect(ClientSettingsInUseMapSchema.parse({})).toEqual({
        tipos_telefono: {},
        tipos_correo: {},
        tipos_direccion: {},
        anillos_cobertura: {},
        origenes_cliente: {},
        tipos_documento: {},
        campos_personalizados: {},
      });
    });

    it('hydrates partial or legacy DB rows cleanly with factory defaults', () => {
      const hydrated = normalizeClientSettings({
        tipos_telefono: [{ codigo: 'satelital', nombre: 'Satelital', orden: 4, activo: true }],
        umbrales_segmentos: {
          vip: { nombre: '', color: 'invalid', min_compras: 6, min_monto_total: 3000 },
        },
      });

      expect(hydrated.tipos_telefono).toEqual([
        { codigo: 'satelital', nombre: 'Satelital', orden: 1, activo: true },
      ]);
      expect(hydrated.tipos_correo).toEqual(DEFAULT_TIPOS_CORREO);
      expect(hydrated.tipos_direccion).toEqual(DEFAULT_TIPOS_DIRECCION);
      expect(hydrated.origenes_cliente).toEqual(DEFAULT_ORIGENES_CLIENTE);
      expect(hydrated.tipos_documento).toEqual(DEFAULT_TIPOS_DOCUMENTO);
      expect(hydrated.campos_personalizados).toEqual([]);
      expect(hydrated.umbrales_segmentos.vip).toEqual({
        nombre: 'VIP',
        color: '#F2A93B',
        min_compras: 6,
        min_monto_total: 3000,
      });
      expect(hydrated.umbrales_segmentos.en_riesgo).toEqual(DEFAULT_UMBRALES_SEGMENTOS.en_riesgo);

      // Completely null input returns full factory defaults
      expect(normalizeClientSettings(null)).toEqual(DEFAULT_CLIENT_SETTINGS);
    });

    it('returns active options sorted plus historical match for inactive or legacy values', () => {
      const items: ClientOptionItem[] = [
        { codigo: 'oficina', nombre: 'Oficina', orden: 2, activo: true },
        { codigo: 'movil', nombre: 'Móvil', orden: 1, activo: true },
        { codigo: 'fax', nombre: 'Fax', orden: 3, activo: false },
      ];

      // New client form: only active items in order
      const forNew = getSelectableOptions(items);
      expect(forNew.map((o) => [o.codigo, o.historical])).toEqual([
        ['movil', false],
        ['oficina', false],
      ]);

      // Existing client with archived option: appended with historical: true
      const forArchived = getSelectableOptions(items, 'fax');
      expect(forArchived.map((o) => [o.codigo, o.nombre, o.historical])).toEqual([
        ['movil', 'Móvil', false],
        ['oficina', 'Oficina', false],
        ['fax', 'Fax', true],
      ]);

      // Existing client with unknown legacy code: preserved with historical: true
      const forLegacy = getSelectableOptions(items, 'beeper');
      expect(forLegacy[forLegacy.length - 1]).toMatchObject({
        codigo: 'beeper',
        nombre: 'beeper',
        activo: false,
        historical: true,
      });

      // Existing client with active option: not duplicated
      const forActive = getSelectableOptions(items, 'movil');
      expect(forActive).toHaveLength(2);
    });

    it('preserves removed in-use options with activo: false instead of dropping them', () => {
      const existing: ClientOptionItem[] = [
        { codigo: 'whatsapp', nombre: 'WhatsApp', orden: 1, activo: true },
        { codigo: 'feria', nombre: 'Feria', orden: 2, activo: true },
        { codigo: 'volante', nombre: 'Volante', orden: 3, activo: true },
      ];
      const next: ClientOptionItem[] = [
        { codigo: 'whatsapp', nombre: 'WhatsApp', orden: 1, activo: true },
      ];

      // `feria` is in use (3 clients), `volante` is NOT in use (0 clients)
      const result = mergeOptionsPreservingInUse(next, existing, { feria: 3, volante: 0 });
      expect(result.preservedInUseCodes).toEqual(['feria']);
      expect(result.items).toEqual([
        { codigo: 'whatsapp', nombre: 'WhatsApp', orden: 1, activo: true },
        { codigo: 'feria', nombre: 'Feria', orden: 2, activo: false },
      ]);

      // Also works with Iterable<string> (Set / Array) for document types & custom fields
      const docResult = mergeOptionsPreservingInUse(
        [DEFAULT_TIPOS_DOCUMENTO[0]],
        DEFAULT_TIPOS_DOCUMENTO,
        new Set(['RUC']),
      );
      expect(docResult.preservedInUseCodes).toEqual(['RUC']);
      expect(docResult.items.find((d) => d.codigo === 'RUC')?.activo).toBe(false);
    });
  });
});
