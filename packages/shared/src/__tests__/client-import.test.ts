import { describe, expect, it } from 'vitest';
import {
  CLIENT_IMPORT_TEMPLATE_COLUMNS,
  DEFAULT_CLIENT_CONFIG,
  buildClientImportErrorsCsv,
  buildClientImportTemplateColumns,
  buildClientImportTemplateCsv,
  buildClientImportTemplateXlsx,
  buildFormattedXlsx,
  parseClientImportFile,
  parseXlsxMatrix,
  resolveImportHeaderField,
  validateClientImportRow,
  type ClientConfigCatalog,
  type ClientImportRawRow,
} from '../index';

function decodeRawZipAsText(bytes: Uint8Array): string {
  // STORE-method ZIP entries contain raw UTF-8 XML verbatim.
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const cp =
        (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += '\uFFFD';
    }
  }
  return out;
}

function makeRawRow(overrides: Partial<ClientImportRawRow>): ClientImportRawRow {
  return {
    rowNumber: 2,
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
    ...overrides,
  };
}

describe('client-import (VIT-109 / 28 cols + custom fields)', () => {
  it('maps case and accent insensitive Spanish column headers including the new 28-column fields', () => {
    expect(CLIENT_IMPORT_TEMPLATE_COLUMNS).toHaveLength(28);
    expect(resolveImportHeaderField('Tipo')).toBe('tipo');
    expect(resolveImportHeaderField('Razón social')).toBe('razon_social');
    expect(resolveImportHeaderField('Nombre comercial')).toBe('nombre_comercial');
    expect(resolveImportHeaderField('Tipo de teléfono')).toBe('telefono_tipo');
    expect(resolveImportHeaderField('Código de país')).toBe('codigo_pais');
    expect(resolveImportHeaderField('  teléfono ')).toBe('telefono');
    expect(resolveImportHeaderField('Contacto del teléfono')).toBe('telefono_contacto');
    expect(resolveImportHeaderField('Tipo de teléfono 2')).toBe('telefono_2_tipo');
    expect(resolveImportHeaderField('Código de país 2')).toBe('codigo_pais_2');
    expect(resolveImportHeaderField('Teléfono 2')).toBe('telefono_2');
    expect(resolveImportHeaderField('Celular')).toBe('telefono');
    expect(resolveImportHeaderField('Tipo de correo')).toBe('correo_tipo');
    expect(resolveImportHeaderField('Contacto del correo')).toBe('correo_contacto');
    expect(resolveImportHeaderField('Tipo de dirección')).toBe('direccion_tipo');
    expect(resolveImportHeaderField('Departamento')).toBe('departamento');
    expect(resolveImportHeaderField('Provincia')).toBe('provincia');
    expect(resolveImportHeaderField('Anillo de cobertura')).toBe('anillo_cobertura');
    expect(resolveImportHeaderField('Enlace Google Maps')).toBe('google_maps_url');
    expect(resolveImportHeaderField('Segmento')).toBe('segmento');
    expect(resolveImportHeaderField('DNI/RUC')).toBe('documento_numero');
    expect(resolveImportHeaderField('Número de documento')).toBe('documento_numero');
    expect(resolveImportHeaderField('Nombre o Razón social')).toBe('nombre_o_razon_social');
    expect(resolveImportHeaderField('Dirección')).toBe('direccion');
    expect(resolveImportHeaderField('Correo electrónico')).toBe('correo');
    expect(resolveImportHeaderField('Columna inventada')).toBeNull();
  });

  it('builds dynamic template columns with active custom fields sorted by orden', () => {
    const config: ClientConfigCatalog = {
      ...DEFAULT_CLIENT_CONFIG,
      campos_personalizados: [
        { codigo: 'notas_extra', nombre: 'Notas extra', tipo: 'texto', orden: 3, activo: false },
        {
          codigo: 'tiene_mascotas',
          nombre: 'Tiene mascotas',
          tipo: 'booleano',
          orden: 2,
          activo: true,
        },
        {
          codigo: 'tipo_inmueble',
          nombre: 'Tipo de inmueble',
          tipo: 'lista',
          opciones: ['Casa', 'Departamento', 'Local'],
          orden: 1,
          activo: true,
        },
      ],
    };

    const cols = buildClientImportTemplateColumns(config);
    expect(cols).toHaveLength(30);
    expect(cols.slice(0, 28)).toEqual([...CLIENT_IMPORT_TEMPLATE_COLUMNS]);
    expect(cols.slice(28)).toEqual(['Tipo de inmueble', 'Tiene mascotas']);
  });

  it('round-trips the generated 28-column .xlsx template with OOXML styling, rings, and custom field dropdowns', async () => {
    const xlsxDefaultBytes = buildClientImportTemplateXlsx({ config: DEFAULT_CLIENT_CONFIG });
    expect(xlsxDefaultBytes.byteLength).toBeGreaterThan(500);

    const rawDefaultText = decodeRawZipAsText(xlsxDefaultBytes);
    expect(rawDefaultText).toContain('xl/styles.xml');
    expect(rawDefaultText).toContain('<cols>');
    expect(rawDefaultText).toContain('<autoFilter');
    expect(rawDefaultText).toContain('state="frozen"');
    // 11 default dropdowns: Tipo, Tipo doc, Tipo tel, Código país, Tipo tel 2, Código país 2, Tipo correo, Tipo dir, Anillo de cobertura, Origen, Segmento
    expect(rawDefaultText).toContain('<dataValidations count="11">');
    expect(rawDefaultText).toContain('showDropDown="0"');
    expect(rawDefaultText).toContain('Catalogos!');
    expect(rawDefaultText).toContain('xl/worksheets/sheet2.xml');

    const parsed = await parseClientImportFile(xlsxDefaultBytes, 'plantilla-clientes.xlsx');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.headers).toEqual([...CLIENT_IMPORT_TEMPLATE_COLUMNS]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({
      tipo: 'Persona',
      nombres: 'María',
      apellidos: 'García López',
      documento_tipo: 'DNI',
      documento_numero: '71234568',
      telefono_tipo: 'Móvil',
      codigo_pais: '+51',
      telefono: '987 654 321',
      telefono_contacto: 'María García',
      telefono_2_tipo: 'Casa',
      codigo_pais_2: '+51',
      telefono_2: '01 445 6789',
      correo_tipo: 'Personal',
      correo_contacto: 'María García',
      direccion_tipo: 'Casa',
      departamento: 'Lima',
      provincia: 'Lima',
      distrito: 'Miraflores',
      google_maps_url: '-12.1219,-77.0297',
      origen: 'WhatsApp',
      segmento: 'Automático',
    });
    expect(parsed.rows[1]).toMatchObject({
      tipo: 'Empresa',
      razon_social: 'Inmobiliaria Sur SAC',
      nombre_comercial: 'InmoSur',
      documento_tipo: 'RUC',
      documento_numero: '20123456789',
      telefono_tipo: 'Oficina',
      codigo_pais: '+51',
      telefono: '911 222 333',
      telefono_contacto: 'Carlos Mendoza',
      telefono_2_tipo: 'Móvil',
      codigo_pais_2: '+51',
      telefono_2: '988 111 222',
      correo_tipo: 'Facturación',
      correo_contacto: 'Área de Finanzas',
      direccion_tipo: 'Oficina',
      segmento: 'VIP',
      origen: 'Referido',
    });

    // Validate with rings + custom fields (lista, booleano, numero)
    const richConfig: ClientConfigCatalog = {
      ...DEFAULT_CLIENT_CONFIG,
      anillos_cobertura: [
        {
          codigo: 'anillo_1',
          nombre: 'Anillo 1 - Centro',
          descripcion: 'Sin recargo',
          movilidad_tipo: 'sin_recargo',
          monto_sugerido: 0,
          sin_cobro_desde: 0,
          distritos: ['Miraflores'],
          orden: 1,
          activo: true,
        },
        {
          codigo: 'anillo_2',
          nombre: 'Anillo 2 - Sur',
          descripcion: 'Sin recargo',
          movilidad_tipo: 'sin_recargo',
          monto_sugerido: 0,
          sin_cobro_desde: 0,
          distritos: ['Chorrillos'],
          orden: 2,
          activo: true,
        },
      ],
      campos_personalizados: [
        {
          codigo: 'tipo_inmueble',
          nombre: 'Tipo de inmueble',
          tipo: 'lista',
          opciones: ['Casa', 'Departamento', 'Local'],
          orden: 1,
          activo: true,
        },
        {
          codigo: 'tiene_mascotas',
          nombre: 'Tiene mascotas',
          tipo: 'booleano',
          orden: 2,
          activo: true,
        },
        {
          codigo: 'pisos',
          nombre: 'Número de pisos',
          tipo: 'numero',
          orden: 3,
          activo: true,
        },
        {
          codigo: 'campo_inactivo',
          nombre: 'Campo inactivo',
          tipo: 'lista',
          opciones: ['A', 'B'],
          orden: 4,
          activo: false,
        },
      ],
    };

    const richBytes = buildClientImportTemplateXlsx({ config: richConfig });
    const rawRichText = decodeRawZipAsText(richBytes);
    // 10 base + 1 anillo + 2 dropdown custom fields (lista + booleano) = 13
    expect(rawRichText).toContain('<dataValidations count="13">');
    expect(rawRichText).toContain('Anillo 1 - Centro');
    expect(rawRichText).toContain('Tipo de inmueble');
    expect(rawRichText).toContain('Tiene mascotas');
    expect(rawRichText).toContain('Número de pisos');
    expect(rawRichText).not.toContain('Campo inactivo');

    // Legacy array signature remains supported
    const legacyBytes = buildClientImportTemplateXlsx([
      ['Tipo', 'Nombres'],
      ['Persona', 'Luis'],
    ]);
    const legacyMatrix = await parseXlsxMatrix(legacyBytes);
    expect(legacyMatrix).toEqual([
      ['Tipo', 'Nombres'],
      ['Persona', 'Luis'],
    ]);
  });

  it('builds formatted .xlsx without Catalogos sheet when no dropdowns are provided', async () => {
    const bytes = buildFormattedXlsx({
      sheetName: 'Clientes',
      headers: ['Cliente', 'Cotizaciones', 'Total'],
      rows: [['Ana Torres', 3, 1250.5]],
    });

    const rawText = decodeRawZipAsText(bytes);
    expect(rawText).toContain('xl/styles.xml');
    expect(rawText).toContain('<cols>');
    expect(rawText).toContain('<autoFilter');
    expect(rawText).not.toContain('xl/worksheets/sheet2.xml');
    expect(rawText).not.toContain('<dataValidations');

    const matrix = await parseXlsxMatrix(bytes);
    expect(matrix).toEqual([
      ['Cliente', 'Cotizaciones', 'Total'],
      ['Ana Torres', '3', '1250.5'],
    ]);
  });

  it('parses semicolon-delimited CSV files and captures unknown headers as custom fields', async () => {
    const csv =
      '\uFEFFTipo;Nombres;Apellidos;DNI/RUC;Celular;Correo;Distrito;Origen;Tipo de inmueble;Tiene mascotas\r\n' +
      'Persona;José;"Núñez, Paredes";71234568;987 654 321;jose@ejemplo.com;Miraflores;WhatsApp;Departamento;Sí\r\n';

    const parsed = await parseClientImportFile(csv, 'clientes.csv');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({
      rowNumber: 2,
      tipo: 'Persona',
      nombres: 'José',
      apellidos: 'Núñez, Paredes',
      documento_numero: '71234568',
      telefono: '987 654 321',
      correo: 'jose@ejemplo.com',
      distrito: 'Miraflores',
      origen: 'WhatsApp',
      campos_personalizados: {
        'Tipo de inmueble': 'Departamento',
        'Tiene mascotas': 'Sí',
      },
    });
  });

  it('validates Teléfono 2, Google Maps, Segmento, Anillo de cobertura, and dynamic custom fields', () => {
    const richConfig: ClientConfigCatalog = {
      ...DEFAULT_CLIENT_CONFIG,
      anillos_cobertura: [
        {
          codigo: 'anillo_1',
          nombre: 'Anillo 1 - Centro',
          descripcion: 'Sin recargo',
          movilidad_tipo: 'sin_recargo',
          monto_sugerido: 0,
          sin_cobro_desde: 0,
          distritos: ['Miraflores'],
          orden: 1,
          activo: true,
        },
        {
          codigo: 'anillo_2',
          nombre: 'Anillo 2 - Sur',
          descripcion: 'Sin recargo',
          movilidad_tipo: 'sin_recargo',
          monto_sugerido: 0,
          sin_cobro_desde: 0,
          distritos: ['Chorrillos'],
          orden: 2,
          activo: false,
        },
      ],
      campos_personalizados: [
        {
          codigo: 'tipo_inmueble',
          nombre: 'Tipo de inmueble',
          tipo: 'lista',
          obligatorio: true,
          opciones: ['Casa', 'Departamento', 'Local'],
          orden: 1,
          activo: true,
        },
        {
          codigo: 'tiene_mascotas',
          nombre: 'Tiene mascotas',
          tipo: 'booleano',
          orden: 2,
          activo: true,
        },
        {
          codigo: 'pisos',
          nombre: 'Número de pisos',
          tipo: 'numero',
          orden: 3,
          activo: true,
        },
        {
          codigo: 'fecha_contrato',
          nombre: 'Fecha de contrato',
          tipo: 'fecha',
          orden: 4,
          activo: true,
        },
      ],
    };

    const validPersona = validateClientImportRow(
      makeRawRow({
        rowNumber: 2,
        tipo: 'Persona',
        nombres: 'Ana',
        apellidos: 'Torres',
        documento_tipo: 'DNI',
        documento_numero: '71234568',
        telefono_tipo: 'Móvil',
        codigo_pais: '+51 Perú',
        telefono: '987654321',
        telefono_contacto: 'Ana',
        telefono_2_tipo: 'Casa',
        codigo_pais_2: '+51',
        telefono_2: '01 445 6789',
        correo_tipo: 'Personal',
        correo: 'ana@ejemplo.com',
        correo_contacto: 'Ana personal',
        direccion_tipo: 'Casa',
        departamento: 'Lima',
        provincia: 'Lima',
        distrito: 'Surco',
        direccion: 'Av. Benavides 123',
        anillo_cobertura: 'Anillo 1 - Centro',
        google_maps_url: 'https://www.google.com/maps/@-12.123456,-77.045678,17z',
        origen: 'WhatsApp',
        segmento: 'En riesgo',
        campos_personalizados: {
          'Tipo de inmueble': 'departamento',
          'Tiene mascotas': 'sí',
          'Número de pisos': '2.5',
          'Fecha de contrato': '2026-05-15',
        },
      }),
      richConfig,
    );

    expect(validPersona.valid).toBe(true);
    expect(validPersona.normalized).toMatchObject({
      tipo_persona: 'persona',
      displayName: 'Ana Torres',
      documento_tipo: 'DNI',
      documento_numero_normalizado: '71234568',
      telefono_tipo: 'movil',
      telefono: '+51 987654321',
      telefono_digitos: '51987654321',
      telefono_contacto: 'Ana',
      telefono_2_tipo: 'casa',
      telefono_2: '+51 01 445 6789',
      telefono_2_digitos: '51014456789',
      correo_tipo: 'personal',
      correo_contacto: 'Ana personal',
      direccion_tipo: 'casa',
      departamento: 'Lima',
      provincia: 'Lima',
      anillo_cobertura: 'anillo_1',
      latitud: -12.123456,
      longitud: -77.045678,
      origen: 'whatsapp',
      segmento_manual: 'en_riesgo',
      campos_personalizados: {
        tipo_inmueble: 'Departamento',
        tiene_mascotas: true,
        pisos: 2.5,
        fecha_contrato: '2026-05-15',
      },
    });

    const autoSegment = validateClientImportRow(
      makeRawRow({
        rowNumber: 3,
        tipo: 'Empresa',
        razon_social: 'Inmobiliaria Sur SAC',
        nombre_comercial: 'InmoSur',
        documento_tipo: 'RUC',
        documento_numero: '20123456789',
        telefono_tipo: 'Oficina',
        codigo_pais: '+56',
        telefono: '911 222 333',
        correo_tipo: 'Facturación',
        correo: 'facturacion@inmosur.pe',
        direccion_tipo: 'Oficina',
        distrito: 'San Isidro',
        direccion: 'Av. Javier Prado 1200',
        origen: 'Referido',
        segmento: 'Automático',
        campos_personalizados: {
          tipo_inmueble: 'Local',
          tiene_mascotas: '0',
        },
      }),
      richConfig,
    );

    expect(autoSegment.valid).toBe(true);
    expect(autoSegment.normalized).toMatchObject({
      tipo_persona: 'empresa',
      segmento_manual: null,
      latitud: null,
      longitud: null,
      telefono_2: '',
      campos_personalizados: {
        tipo_inmueble: 'Local',
        tiene_mascotas: false,
      },
    });

    const invalidRow = validateClientImportRow(
      makeRawRow({
        rowNumber: 4,
        tipo: 'Persona',
        nombres: '',
        documento_tipo: 'PASAPORTE_FALSO',
        documento_numero: '123',
        telefono_tipo: 'Fax',
        codigo_pais: 'PERU',
        telefono: '12',
        telefono_2_tipo: 'Beeper',
        codigo_pais_2: 'CHILE',
        telefono_2: '99',
        correo_tipo: 'Spam',
        correo: 'correo-malo',
        direccion_tipo: 'Bodega',
        anillo_cobertura: 'Anillo 2 - Sur',
        google_maps_url: 'no-es-un-enlace-de-mapa',
        origen: 'Volanteo',
        segmento: 'Platino',
        campos_personalizados: {
          'Tiene mascotas': 'tal vez',
          'Número de pisos': 'muchos',
          'Fecha de contrato': '15/05/2026',
        },
      }),
      richConfig,
    );

    expect(invalidRow.valid).toBe(false);
    const joined = invalidRow.errors.join(' ');
    expect(joined).toContain('nombre');
    expect(joined).toContain('Tipo de documento inválido');
    expect(joined).toContain('Tipo de teléfono inválido');
    expect(joined).toContain('Código de país inválido');
    expect(joined).toContain('Tipo de teléfono 2 inválido');
    expect(joined).toContain('Código de país del teléfono 2 inválido');
    expect(joined).toContain('Tipo de correo inválido');
    expect(joined).toContain('correo');
    expect(joined).toContain('Tipo de dirección inválido');
    expect(joined).toContain('Anillo de cobertura inválido');
    expect(joined).toContain('Enlace de Google Maps o coordenadas inválidas.');
    expect(joined).toContain('Origen inválido');
    expect(joined).toContain('Segmento inválido');
    expect(joined).toContain('Falta el campo personalizado obligatorio «Tipo de inmueble».');
    expect(joined).toContain('debe ser «Sí» o «No»');
    expect(joined).toContain('debe ser un número válido');
    expect(joined).toContain('YYYY-MM-DD');
  });

  it('rejects inactive catalog options', () => {
    const customConfig = {
      ...DEFAULT_CLIENT_CONFIG,
      origenes_cliente: DEFAULT_CLIENT_CONFIG.origenes_cliente.map((o) =>
        o.codigo === 'whatsapp' ? { ...o, activo: false } : o,
      ),
    };

    const res = validateClientImportRow(
      makeRawRow({
        rowNumber: 2,
        tipo: 'Persona',
        nombres: 'Luis',
        apellidos: 'Rojas',
        documento_tipo: 'DNI',
        documento_numero: '71234568',
        telefono: '987654321',
        origen: 'WhatsApp',
      }),
      customConfig,
    );

    expect(res.valid).toBe(false);
    expect(res.errors.join(' ')).toContain('Origen inválido');
  });

  it('builds CSV template and error export CSV with 28 base columns, custom fields, and Errores column', () => {
    const config: ClientConfigCatalog = {
      ...DEFAULT_CLIENT_CONFIG,
      campos_personalizados: [
        {
          codigo: 'tipo_inmueble',
          nombre: 'Tipo de inmueble',
          tipo: 'texto',
          orden: 1,
          activo: true,
        },
      ],
    };

    const templateCsv = buildClientImportTemplateCsv(config);
    expect(templateCsv).toContain(CLIENT_IMPORT_TEMPLATE_COLUMNS.join(','));
    expect(templateCsv).toContain('Tipo de inmueble');
    expect(templateCsv).toContain('Inmobiliaria Sur SAC');
    expect(templateCsv).toContain('InmoSur');

    const errCsv = buildClientImportErrorsCsv(
      [
        {
          rowNumber: 4,
          raw: makeRawRow({
            rowNumber: 4,
            tipo: 'Persona',
            documento_tipo: 'DNI',
            documento_numero: '123',
            telefono_tipo: 'Móvil',
            codigo_pais: '+51',
            correo_tipo: 'Personal',
            correo: 'malo',
            direccion_tipo: 'Casa',
            campos_personalizados: { 'Tipo de inmueble': 'Casa' },
          }),
          errors: [
            'Falta el nombre del cliente.',
            'El DNI debe tener exactamente 8 dígitos numéricos.',
          ],
        },
      ],
      config,
    );

    expect(errCsv).toContain(
      `Fila,${CLIENT_IMPORT_TEMPLATE_COLUMNS.join(',')},Tipo de inmueble,Errores`,
    );
    expect(errCsv).toContain('Falta el nombre del cliente.');
    expect(errCsv).toContain(',Casa,');
  });
});
