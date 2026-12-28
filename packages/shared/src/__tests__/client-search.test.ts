import { describe, expect, it } from 'vitest';
import {
  CLIENTS_PAGE_SIZE,
  buildClientDirectoryQueryString,
  extractPhoneSearchDigits,
  normalizeClientSearchText,
  parseClientDirectorySearchParams,
  sanitizeClientsReturnHref,
} from '../index';

describe('client-search (VIT-107)', () => {
  it('normalizes accents and uppercase consistently (nuñez matches Núñez)', () => {
    expect(normalizeClientSearchText('Núñez')).toBe('nunez');
    expect(normalizeClientSearchText('nuñez')).toBe('nunez');
    expect(normalizeClientSearchText('  JOSÉ   MARÍA  ')).toBe('jose maria');
  });

  it('extracts digits from formatted phones (+51 987 654 321 contains 987654)', () => {
    const storedDigits = extractPhoneSearchDigits('+51 987 654 321');
    const queryDigits = extractPhoneSearchDigits('987 654');
    expect(storedDigits).toBe('51987654321');
    expect(queryDigits).toBe('987654');
    expect(storedDigits.includes(queryDigits)).toBe(true);
  });

  it('parses URL search params safely and defaults page size to 50', () => {
    const parsed = parseClientDirectorySearchParams({
      q: '  nuñez ',
      origen: 'sin_origen',
      distrito: 'sin_distrito',
      tipo: 'persona',
      segmento: 'vip',
      ultimo_servicio: 'nunca_compro',
      total_comprado: '300_a_1000',
      seguimiento: 'vencido_o_hoy',
      faltantes: 'sin_distrito',
    });

    expect(parsed).toEqual({
      q: 'nuñez',
      origen: 'sin_origen',
      distrito: 'sin_distrito',
      tipo: 'persona',
      segmento: 'vip',
      orden: 'recientes',
      ultimo_servicio: 'nunca_compro',
      total_comprado: '300_a_1000',
      seguimiento: 'vencido_o_hoy',
      faltantes: 'sin_distrito',
      limit: CLIENTS_PAGE_SIZE,
      offset: 0,
    });

    const withInvalid = parseClientDirectorySearchParams({
      tipo: 'invalido',
      segmento: 'desconocido',
      ultimo_servicio: '30d',
      total_comprado: 'hasta_500',
      seguimiento: 'otro',
      faltantes: 'sin_direccion',
    });
    expect(withInvalid.tipo).toBeUndefined();
    expect(withInvalid.segmento).toBeUndefined();
    expect(withInvalid.ultimo_servicio).toBeUndefined();
    expect(withInvalid.total_comprado).toBeUndefined();
    expect(withInvalid.seguimiento).toBeUndefined();
    expect(withInvalid.faltantes).toBeUndefined();
  });

  it('serializes active filters including seguimiento, ultimo_servicio, total_comprado, and faltantes', () => {
    expect(
      buildClientDirectoryQueryString({
        q: '987654',
        origen: 'whatsapp',
        distrito: 'Surco',
        tipo: 'empresa',
        segmento: 'nuevo',
        ultimo_servicio: '31_a_90d',
        total_comprado: 'mas_1000',
        seguimiento: 'programado_futuro',
        faltantes: 'sin_documento',
      }),
    ).toBe(
      'q=987654&origen=whatsapp&distrito=Surco&tipo=empresa&segmento=nuevo&ultimo_servicio=31_a_90d&total_comprado=mas_1000&seguimiento=programado_futuro&faltantes=sin_documento',
    );

    expect(buildClientDirectoryQueryString({})).toBe('');
  });

  it('sanitizes return href to prevent open redirects while preserving filters', () => {
    expect(sanitizeClientsReturnHref('/dashboard/clientes?q=nunez&origen=whatsapp')).toBe(
      '/dashboard/clientes?q=nunez&origen=whatsapp',
    );
    expect(sanitizeClientsReturnHref('https://evil.example')).toBe('/dashboard/clientes');
    expect(sanitizeClientsReturnHref('/dashboard/configuraciones')).toBe('/dashboard/clientes');
  });
});
