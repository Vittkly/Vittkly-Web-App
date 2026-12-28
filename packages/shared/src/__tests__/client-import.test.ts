import { describe, expect, it } from 'vitest';
import {
  CLIENT_IMPORT_TEMPLATE_COLUMNS,
  DEFAULT_CLIENT_CONFIG,
  buildClientImportErrorsCsv,
  buildClientImportTemplateCsv,
  buildClientImportTemplateXlsx,
  parseClientImportFile,
  resolveImportHeaderField,
  validateClientImportRow,
} from '../index';

describe('client-import (VIT-109)', () => {
  it('maps case and accent insensitive Spanish column headers', () => {
    expect(resolveImportHeaderField('Tipo')).toBe('tipo');
    expect(resolveImportHeaderField('  teléfono ')).toBe('telefono');
    expect(resolveImportHeaderField('Celular')).toBe('telefono');
    expect(resolveImportHeaderField('DNI/RUC')).toBe('documento_numero');
    expect(resolveImportHeaderField('Número de documento')).toBe('documento_numero');
    expect(resolveImportHeaderField('Nombre o Razón social')).toBe('nombre_o_razon_social');
    expect(resolveImportHeaderField('Dirección')).toBe('direccion');
    expect(resolveImportHeaderField('Correo electrónico')).toBe('correo');
    expect(resolveImportHeaderField('Columna inventada')).toBeNull();
  });

  it('round-trips the generated .xlsx template through parseClientImportFile', async () => {
    const xlsxBytes = buildClientImportTemplateXlsx();
    expect(xlsxBytes.byteLength).toBeGreaterThan(200);

    const parsed = await parseClientImportFile(xlsxBytes, 'plantilla-clientes.xlsx');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.headers).toEqual([...CLIENT_IMPORT_TEMPLATE_COLUMNS]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].nombres).toBe('María');
    expect(parsed.rows[0].documento_numero).toBe('71234568');
    expect(parsed.rows[1].tipo).toBe('Empresa');
    expect(parsed.rows[1].nombre_o_razon_social).toBe('Inmobiliaria Sur SAC');
  });

  it('parses semicolon-delimited CSV files with BOM and quotes', async () => {
    const csv =
      '\uFEFFTipo;Nombres;Apellidos;DNI/RUC;Celular;Correo;Distrito;Origen\r\n' +
      'Persona;José;"Núñez, Paredes";71234568;987 654 321;jose@ejemplo.com;Miraflores;WhatsApp\r\n';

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
    });
  });

  it('validates persona & empresa rows and returns clear Spanish errors for invalid data', () => {
    const validPersona = validateClientImportRow(
      {
        rowNumber: 2,
        tipo: 'Persona',
        nombres: 'Ana',
        apellidos: 'Torres',
        nombre_o_razon_social: '',
        documento_tipo: 'DNI',
        documento_numero: '71234568',
        telefono: '987654321',
        correo: 'ana@ejemplo.com',
        distrito: 'Surco',
        direccion: 'Av. Benavides 123',
        referencia: '',
        origen: 'WhatsApp',
        notas: '',
      },
      DEFAULT_CLIENT_CONFIG,
    );

    expect(validPersona.valid).toBe(true);
    expect(validPersona.normalized).toMatchObject({
      tipo_persona: 'persona',
      displayName: 'Ana Torres',
      documento_tipo: 'DNI',
      documento_numero_normalizado: '71234568',
      telefono: '+51 987654321',
      telefono_digitos: '51987654321',
      origen: 'whatsapp',
    });

    const invalidRow = validateClientImportRow(
      {
        rowNumber: 3,
        tipo: 'Persona',
        nombres: '',
        apellidos: '',
        nombre_o_razon_social: '',
        documento_tipo: 'DNI',
        documento_numero: '123',
        telefono: '12',
        correo: 'correo-malo',
        distrito: '',
        direccion: '',
        referencia: '',
        origen: '',
        notas: '',
      },
      DEFAULT_CLIENT_CONFIG,
    );

    expect(invalidRow.valid).toBe(false);
    expect(invalidRow.errors.length).toBeGreaterThanOrEqual(3);
    expect(invalidRow.errors.join(' ')).toContain('nombre');
    expect(invalidRow.errors.join(' ')).toContain('DNI');
    expect(invalidRow.errors.join(' ')).toContain('correo');
  });

  it('builds CSV template and error export CSV with Errores column', () => {
    const templateCsv = buildClientImportTemplateCsv();
    expect(templateCsv).toContain('Tipo,Nombres,Apellidos');
    expect(templateCsv).toContain('Inmobiliaria Sur SAC');

    const errCsv = buildClientImportErrorsCsv([
      {
        rowNumber: 4,
        raw: {
          rowNumber: 4,
          tipo: 'Persona',
          nombres: '',
          apellidos: '',
          nombre_o_razon_social: '',
          documento_tipo: 'DNI',
          documento_numero: '123',
          telefono: '',
          correo: 'malo',
          distrito: '',
          direccion: '',
          referencia: '',
          origen: '',
          notas: '',
        },
        errors: [
          'Falta el nombre del cliente.',
          'El DNI debe tener exactamente 8 dígitos numéricos.',
        ],
      },
    ]);

    expect(errCsv).toContain('Fila,Tipo,Nombres');
    expect(errCsv).toContain('Errores');
    expect(errCsv).toContain('Falta el nombre del cliente.');
  });
});
