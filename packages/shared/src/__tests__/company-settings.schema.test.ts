import { describe, expect, it } from 'vitest';
import {
  BRAND_COLOR_PRESETS,
  isValidSunatRuc,
  OPERATION_MODEL_OPTIONS,
  optionalSunatRucSchema,
  sanitizeRucInput,
  updateCompanySettingsSchema,
  validateOptionalRuc,
} from '../settings/company-settings.schema';

describe('company-settings.schema (VIT-65)', () => {
  it('sanitizes RUC input in real time to at most 11 numeric digits', () => {
    expect(sanitizeRucInput('20601234561')).toBe('20601234561');
    expect(sanitizeRucInput('20-60123-4561-999')).toBe('20601234561');
    expect(sanitizeRucInput('ABC 10456789012 XYZ')).toBe('10456789012');
  });

  it('validates SUNAT Module-11 RUCs accurately', () => {
    // RUC 20609000008: 2*5 + 0*4 + 6*3 + 0*2 + 9*7 + 0*6 + 0*5 + 0*4 + 0*3 + 0*2 = 10 + 18 + 63 = 91 -> 91 % 11 = 3 -> 11 - 3 = 8
    expect(isValidSunatRuc('20609000008')).toBe(true);
    // Invalid check digit
    expect(isValidSunatRuc('20609000009')).toBe(false);
    // RUC 10100000007: 1*5 + 0*4 + 1*3 = 8 -> 8 % 11 = 8 -> 11 - 8 = 3
    expect(isValidSunatRuc('10100000003')).toBe(true);
    // Invalid prefix (30)
    expect(isValidSunatRuc('30609000008')).toBe(false);
    // Less than 11 digits
    expect(isValidSunatRuc('2060900000')).toBe(false);
    // Non-numeric 11 chars
    expect(optionalSunatRucSchema.safeParse('2060900000A').success).toBe(false);
    // Valid SUNAT prefixes 15 and 17 (check digit computed via Mod-11)
    // 1510000000: 1*5+5*4+1*3 = 28 -> 28%11=6 -> 11-6=5
    expect(isValidSunatRuc('15100000005')).toBe(true);
    // 1710000000: 1*5+7*4+1*3 = 36 -> 36%11=3 -> 11-3=8
    expect(isValidSunatRuc('17100000008')).toBe(true);
    // remainder===10 -> checkDigit 0 (2000000000: 2*5=10 -> 10%11=10 -> 11-10=1)
    // 1000000001: 1*5+1*2 = 7 -> 4; 2000000001: 10+2=12 -> 12%11=1 -> 11-1=10 -> checkDigit 0
    expect(isValidSunatRuc('20000000010')).toBe(true);
    // remainder===11 -> checkDigit 1 (1000000003: 5+6=11 -> 11%11=0 -> 11-0=11 -> checkDigit 1)
    expect(isValidSunatRuc('10000000031')).toBe(true);
  });

  it('allows empty/null RUC conditionally so newly created companies can save brand/operation settings', () => {
    expect(validateOptionalRuc('')).toEqual({ valid: true, normalized: null });
    expect(validateOptionalRuc(null)).toEqual({ valid: true, normalized: null });
    expect(validateOptionalRuc('   ')).toEqual({ valid: true, normalized: null });

    const parsedEmpty = updateCompanySettingsSchema.safeParse({
      razonSocial: 'Vitta Kleanly S.A.C.',
      nombreComercial: 'Vitta Kleanly',
      ruc: '',
      departamento: 'Lima',
      provincia: 'Lima',
      distrito: 'Miraflores',
      colorMarca: '#2AA8DE',
      modeloOperacion: 'ambos',
      menuAcordeon: false,
    });
    expect(parsedEmpty.success).toBe(true);
    if (parsedEmpty.success) {
      expect(parsedEmpty.data.ruc).toBeNull();
    }
  });

  it('rejects partial or invalid check-digit RUCs when non-empty', () => {
    const partial = updateCompanySettingsSchema.safeParse({
      razonSocial: 'Vitta Kleanly S.A.C.',
      nombreComercial: 'Vitta Kleanly',
      ruc: '206090',
      departamento: 'Lima',
      provincia: 'Lima',
      distrito: 'Miraflores',
      colorMarca: '#2AA8DE',
      modeloOperacion: 'visita',
      menuAcordeon: true,
    });
    expect(partial.success).toBe(false);

    const badCheckDigit = updateCompanySettingsSchema.safeParse({
      razonSocial: 'Vitta Kleanly S.A.C.',
      nombreComercial: 'Vitta Kleanly',
      ruc: '20609000001',
      departamento: 'Lima',
      provincia: 'Lima',
      distrito: 'Miraflores',
      colorMarca: '#2AA8DE',
      modeloOperacion: 'contrato',
      menuAcordeon: false,
    });
    expect(badCheckDigit.success).toBe(false);
  });

  it('exposes the 3 canonical operation models mapped to UI labels', () => {
    expect(OPERATION_MODEL_OPTIONS.map((o) => [o.code, o.label])).toEqual([
      ['visita', 'Por visita'],
      ['contrato', 'Por contrato'],
      ['ambos', 'Ambos'],
    ]);
  });

  it('rejects missing ubigeo, invalid brand HEX color, short names, and unknown operation model', () => {
    const res = updateCompanySettingsSchema.safeParse({
      razonSocial: 'AB',
      nombreComercial: 'A',
      ruc: '20609000008',
      departamento: '',
      provincia: '',
      distrito: '',
      colorMarca: 'azul',
      modeloOperacion: 'hibrido',
      menuAcordeon: false,
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      const fields = res.error.issues.map((i) => i.path[0]);
      expect(fields).toContain('razonSocial');
      expect(fields).toContain('nombreComercial');
      expect(fields).toContain('departamento');
      expect(fields).toContain('provincia');
      expect(fields).toContain('distrito');
      expect(fields).toContain('colorMarca');
      expect(fields).toContain('modeloOperacion');
    }

    for (const preset of BRAND_COLOR_PRESETS) {
      expect(preset).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });
});
