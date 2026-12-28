import { describe, expect, it } from 'vitest';
import {
  buildClientDisplayName,
  buildGoogleMapsUrl,
  buildTelHref,
  buildWhatsAppHref,
  composePhoneNumber,
  createClientFormSchema,
  DEFAULT_CLIENT_CONFIG,
  formatDocumentRuleHint,
  getDefaultDocumentTypeCode,
  isValidMobileForWhatsApp,
  normalizeClientConfigFromJson,
  normalizeClientDocument,
  normalizePhoneDigits,
  parseGoogleMapsLocation,
  splitPhonePrefix,
  validateDocumentNumber,
} from '../index';

function basePersonaValues() {
  return {
    tipo_persona: 'persona' as const,
    nombres: 'Ana María',
    apellidos: 'Pérez Quispe',
    razon_social: '',
    nombre_comercial: '',
    documento_tipo: 'DNI',
    documento_numero: '12345678',
    origen: 'whatsapp',
    notas: '',
    telefonos: [
      {
        clientKey: 'tel-1',
        prefijo: '+51',
        numeroLocal: '987 654 321',
        tipo: 'Móvil',
        etiqueta_contacto: '',
        es_principal: true,
        usos: ['cotizaciones' as const],
      },
    ],
    correos: [
      {
        clientKey: 'mail-1',
        correo: 'ana@ejemplo.pe',
        tipo: 'Personal',
        etiqueta_contacto: '',
        es_principal: true,
        usos: [],
      },
    ],
    direcciones: [
      {
        clientKey: 'dir-1',
        tipo: 'Casa',
        direccion: 'Av. Arequipa 1234',
        departamento: 'Lima',
        provincia: 'Lima',
        distrito: 'Miraflores',
        anillo_cobertura: '',
        referencia: 'Frente al parque',
        latitud: '-12.1219',
        longitud: '-77.0297',
        es_principal: true,
      },
    ],
    campos_personalizados: {},
  };
}

describe('client.constants helpers', () => {
  it('normalizes documents and phones', () => {
    expect(normalizeClientDocument(' 12-34 56ab ')).toBe('123456AB');
    expect(normalizePhoneDigits('+51 987-654 321')).toBe('51987654321');
    expect(splitPhonePrefix('+593 991234567')).toEqual({
      prefix: '+593',
      localNumber: '991234567',
    });
    expect(buildTelHref('+51 987 654 321')).toBe('tel:+51987654321');
    expect(buildWhatsAppHref('+51 987 654 321')).toBe('https://wa.me/51987654321');
    expect(buildWhatsAppHref('+51 01 4445555')).toBeNull();
  });

  it('builds display name for persona and empresa', () => {
    expect(
      buildClientDisplayName({
        tipo_persona: 'persona',
        nombres: 'Ana María',
        apellidos: 'Pérez Quispe',
      }),
    ).toBe('Ana María Pérez Quispe');
    expect(
      buildClientDisplayName({
        tipo_persona: 'empresa',
        razon_social: 'Limpieza Norte SAC',
        nombre_comercial: 'NorteClean',
      }),
    ).toBe('Limpieza Norte SAC');
  });

  it('parses Google Maps URLs and raw coordinates', () => {
    expect(parseGoogleMapsLocation('-12.046374, -77.042793')).toEqual({
      lat: -12.046374,
      lng: -77.042793,
    });
    expect(
      parseGoogleMapsLocation(
        'https://www.google.com/maps/place/Lima/@-12.1191427,-77.0349046,15z/data=!3m1!4b1',
      ),
    ).toEqual({
      lat: -12.1191427,
      lng: -77.0349046,
    });
    expect(parseGoogleMapsLocation('https://www.google.com/maps?q=-12.0891,-77.0521&z=16')).toEqual(
      {
        lat: -12.0891,
        lng: -77.0521,
      },
    );
    expect(
      parseGoogleMapsLocation(
        'https://www.google.com/maps/place/Test/data=!4m2!3m1!1s0x0:0x0!8m2!3d-12.095!4d-77.031',
      ),
    ).toEqual({
      lat: -12.095,
      lng: -77.031,
    });
    expect(parseGoogleMapsLocation('95.0, -77.0')).toBeNull();
    expect(parseGoogleMapsLocation('sin coordenadas')).toBeNull();
  });

  it('builds Google Maps search URLs from coords or address', () => {
    expect(buildGoogleMapsUrl({ latitud: -12.1, longitud: -77.03 })).toBe(
      'https://www.google.com/maps/search/?api=1&query=-12.1%2C-77.03',
    );
    expect(
      buildGoogleMapsUrl({
        direccion: 'Av. Larco 101',
        distrito: 'Miraflores',
        departamento: 'Lima',
      }),
    ).toContain('Av.%20Larco%20101');
  });

  it('validates DNI, RUC, CE and Pasaporte rules', () => {
    const dni = DEFAULT_CLIENT_CONFIG.tipos_documento.find((d) => d.codigo === 'DNI');
    const ruc = DEFAULT_CLIENT_CONFIG.tipos_documento.find((d) => d.codigo === 'RUC');
    const ce = DEFAULT_CLIENT_CONFIG.tipos_documento.find((d) => d.codigo === 'CE');
    const pas = DEFAULT_CLIENT_CONFIG.tipos_documento.find((d) => d.codigo === 'PASAPORTE');

    expect(validateDocumentNumber('1234567', dni)).toBe(
      'El DNI debe tener exactamente 8 dígitos numéricos.',
    );
    expect(validateDocumentNumber('12345678', dni)).toBeNull();
    expect(validateDocumentNumber('20123456789', ruc)).toBeNull();
    expect(validateDocumentNumber('99123456789', ruc)).toBe(
      'El RUC debe tener 11 dígitos e iniciar con 10, 15, 17 o 20.',
    );
    expect(validateDocumentNumber('AB1234567', ce)).toBeNull();
    expect(validateDocumentNumber('P12345', pas)).toBeNull();
    expect(validateDocumentNumber('15123456789', ruc)).toBeNull();
    expect(validateDocumentNumber('17123456789', ruc)).toBeNull();
    expect(validateDocumentNumber('', dni)).toBeNull();
    expect(validateDocumentNumber('123', undefined)).toBe('Ingresa un número de documento válido.');
    expect(validateDocumentNumber('12345', undefined)).toBeNull();
    expect(validateDocumentNumber('1234ABCD', dni)).toBe(
      'El DNI debe tener exactamente 8 dígitos numéricos.',
    );
    expect(
      validateDocumentNumber('12345', {
        ...dni!,
        patron_regex: '[broken(',
      }),
    ).toBe('El DNI debe tener exactamente 8 dígitos numéricos.');
  });

  it('covers composePhoneNumber, isValidMobileForWhatsApp, formatDocumentRuleHint, getDefaultDocumentTypeCode, and normalizeClientConfigFromJson', () => {
    expect(composePhoneNumber('+51', '  ')).toBe('');
    expect(composePhoneNumber('+51', '+56912345678')).toBe('+56912345678');
    expect(composePhoneNumber('', '987654321')).toBe('+51 987654321');
    expect(composePhoneNumber('+593', '991234567')).toBe('+593 991234567');

    expect(splitPhonePrefix('')).toEqual({ prefix: '+51', localNumber: '' });
    expect(splitPhonePrefix('51987654321')).toEqual({ prefix: '+51', localNumber: '987654321' });
    expect(splitPhonePrefix('987654321')).toEqual({ prefix: '+51', localNumber: '987654321' });

    expect(buildTelHref('')).toBeNull();
    expect(buildTelHref('12345')).toBeNull();
    expect(buildTelHref('987654321')).toBe('tel:+51987654321');
    expect(buildTelHref('014445555')).toBe('tel:014445555');

    expect(isValidMobileForWhatsApp('987654321')).toBe(true);
    expect(isValidMobileForWhatsApp('51987654321')).toBe(true);
    expect(isValidMobileForWhatsApp('+593991234567')).toBe(true);
    expect(isValidMobileForWhatsApp('+51 01 4445555')).toBe(false);
    expect(isValidMobileForWhatsApp('12345')).toBe(false);

    expect(buildGoogleMapsUrl({})).toBeNull();
    expect(buildGoogleMapsUrl({ latitud: 999, longitud: 0, direccion: 'Av. Sol 1' })).toContain(
      'Per%C3%BA',
    );
    expect(
      buildClientDisplayName({
        tipo_persona: 'empresa',
        razon_social: '',
        nombre_comercial: 'NorteClean',
      }),
    ).toBe('NorteClean');

    const dni = DEFAULT_CLIENT_CONFIG.tipos_documento.find((d) => d.codigo === 'DNI');
    const ce = DEFAULT_CLIENT_CONFIG.tipos_documento.find((d) => d.codigo === 'CE');
    expect(formatDocumentRuleHint(undefined)).toBe('');
    expect(formatDocumentRuleHint(dni)).toBe('DNI: 8 dígitos');
    expect(formatDocumentRuleHint(ce)).toBe('Carné de extranjería: 9 a 12 caracteres');

    expect(getDefaultDocumentTypeCode('empresa', DEFAULT_CLIENT_CONFIG.tipos_documento)).toBe(
      'RUC',
    );
    expect(getDefaultDocumentTypeCode('persona', DEFAULT_CLIENT_CONFIG.tipos_documento)).toBe(
      'DNI',
    );
    expect(
      getDefaultDocumentTypeCode('empresa', [
        { ...DEFAULT_CLIENT_CONFIG.tipos_documento[1]!, activo: false },
        DEFAULT_CLIENT_CONFIG.tipos_documento[0]!,
      ]),
    ).toBe('DNI');

    expect(normalizeClientConfigFromJson(null)).toBe(DEFAULT_CLIENT_CONFIG);
    const normalized = normalizeClientConfigFromJson({
      tipos_telefono: [{ codigo: 'vip_tel', nombre: 'VIP', orden: 1 }, 'Urgencia', null],
      tipos_documento: [
        { codigo: 'RUT', nombre: 'RUT', pais: 'CL', longitud_min: 7, longitud_max: 12 },
      ],
      campos_personalizados: [
        { nombre: 'Tiene mascota', tipo: 'bool', orden: 2 },
        { nombre: 'Desconocido', tipo: 'raro', orden: 1 },
        { nombre: 'Área', tipo: 'medida', unidades: ['m²', 'ft²'], orden: 3 },
        { nombre: '' },
      ],
    });
    expect(normalized.tipos_telefono.map((o) => o.codigo)).toEqual(['vip_tel', 'urgencia']);
    expect(normalized.tipos_documento[0]?.codigo).toBe('RUT');
    expect(normalized.campos_personalizados.map((c) => [c.codigo, c.tipo])).toEqual([
      ['desconocido', 'texto'],
      ['tiene_mascota', 'bool'],
      ['area', 'medida'],
    ]);
    expect(normalized.campos_personalizados[2]?.unidad_default).toBe('m²');
  });
});

describe('createClientFormSchema', () => {
  it('accepts valid persona and empresa payloads', () => {
    const schema = createClientFormSchema(DEFAULT_CLIENT_CONFIG);
    expect(schema.safeParse(basePersonaValues()).success).toBe(true);

    const empresaResult = schema.safeParse({
      ...basePersonaValues(),
      tipo_persona: 'empresa',
      nombres: '',
      apellidos: '',
      razon_social: 'Servicios Andinos SAC',
      documento_tipo: 'RUC',
      documento_numero: '20555666777',
    });
    expect(empresaResult.success).toBe(true);
  });

  it('rejects missing persona names or invalid DNI', () => {
    const schema = createClientFormSchema(DEFAULT_CLIENT_CONFIG);
    const res = schema.safeParse({
      ...basePersonaValues(),
      nombres: '',
      documento_numero: '1234567',
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.some((i) => i.path[0] === 'nombres')).toBe(true);
      expect(res.error.issues.some((i) => i.path[0] === 'documento_numero')).toBe(true);
    }
  });

  it('validates phone min digits, email format, and lat/lng bounds', () => {
    const schema = createClientFormSchema(DEFAULT_CLIENT_CONFIG);
    const res = schema.safeParse({
      ...basePersonaValues(),
      telefonos: [
        {
          clientKey: 'tel-1',
          prefijo: '+51',
          numeroLocal: '123',
          tipo: 'Móvil',
          etiqueta_contacto: '',
          es_principal: true,
          usos: [],
        },
      ],
      correos: [
        {
          clientKey: 'mail-1',
          correo: 'no-es-correo',
          tipo: 'Personal',
          etiqueta_contacto: '',
          es_principal: true,
          usos: [],
        },
      ],
      direcciones: [
        {
          clientKey: 'dir-1',
          tipo: 'Casa',
          direccion: 'Av. Test 123',
          departamento: 'Lima',
          provincia: 'Lima',
          distrito: 'Lima',
          anillo_cobertura: '',
          referencia: '',
          latitud: '120',
          longitud: '-200',
          es_principal: true,
        },
      ],
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      const paths = res.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('telefonos.0.numeroLocal');
      expect(paths).toContain('correos.0.correo');
      expect(paths).toContain('direcciones.0.latitud');
      expect(paths).toContain('direcciones.0.longitud');
    }
  });

  it('validates required and numeric custom fields', () => {
    const schema = createClientFormSchema({
      ...DEFAULT_CLIENT_CONFIG,
      campos_personalizados: [
        {
          codigo: 'area',
          nombre: 'Área del local',
          tipo: 'medida',
          obligatorio: true,
          unidades: ['m²', 'ft²'],
          activo: true,
        },
      ],
    });

    const missing = schema.safeParse({
      ...basePersonaValues(),
      campos_personalizados: {},
    });
    expect(missing.success).toBe(false);

    const valid = schema.safeParse({
      ...basePersonaValues(),
      campos_personalizados: {
        area: { valor: '85.5', unidad: 'm²' },
      },
    });
    expect(valid.success).toBe(true);

    const invalidNum = schema.safeParse({
      ...basePersonaValues(),
      campos_personalizados: {
        area: { valor: 'no-num', unidad: 'm²' },
      },
    });
    expect(invalidNum.success).toBe(false);
  });

  it('rejects empresa without razon_social, validates partial address rows, and ignores inactive custom fields', () => {
    const schema = createClientFormSchema({
      ...DEFAULT_CLIENT_CONFIG,
      campos_personalizados: [
        {
          codigo: 'legado',
          nombre: 'Campo inactivo',
          tipo: 'texto',
          obligatorio: true,
          activo: false,
        },
      ],
    });

    const missingRazon = schema.safeParse({
      ...basePersonaValues(),
      tipo_persona: 'empresa',
      razon_social: '   ',
    });
    expect(missingRazon.success).toBe(false);
    if (!missingRazon.success) {
      expect(missingRazon.error.issues.some((i) => i.path[0] === 'razon_social')).toBe(true);
    }

    const badAddress = schema.safeParse({
      ...basePersonaValues(),
      direcciones: [
        {
          clientKey: 'dir-1',
          tipo: 'Casa',
          direccion: 'A',
          departamento: 'Lima',
          provincia: 'Lima',
          distrito: 'Miraflores',
          anillo_cobertura: '',
          referencia: '',
          latitud: '-12,1219',
          longitud: '-77,0297',
          es_principal: true,
        },
      ],
    });
    expect(badAddress.success).toBe(false);
    if (!badAddress.success) {
      const paths = badAddress.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('direcciones.0.direccion');
      expect(paths).not.toContain('direcciones.0.latitud');
      expect(paths).not.toContain('direcciones.0.longitud');
    }

    const invalidClientId = schema.safeParse({
      ...basePersonaValues(),
      clienteId: 'no-es-uuid',
    });
    expect(invalidClientId.success).toBe(false);
  });
});
