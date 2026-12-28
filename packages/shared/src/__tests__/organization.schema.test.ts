import { describe, expect, it } from 'vitest';
import { organizationIdSchema } from '../tenants/organization.schema';
import { organizationIdSchema as reExportedOrganizationIdSchema } from '../index';

describe('organization.schema', () => {
  it('re-exports the exact same organizationIdSchema instance from package root', () => {
    expect(reExportedOrganizationIdSchema).toBe(organizationIdSchema);
  });

  it('accepts valid UUIDs (v1, v4, v7, lowercase, uppercase, and nil UUID per Zod v4)', () => {
    const validUuids = [
      '11111111-1111-4111-8111-111111111111',
      '550e8400-e29b-41d4-a716-446655440000',
      '550E8400-E29B-41D4-A716-446655440000',
      '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
      '0192b1d0-6d7a-7f8a-9c3d-4e5f6a7b8c9d',
      '00000000-0000-0000-0000-000000000000',
    ];

    for (const id of validUuids) {
      const result = organizationIdSchema.safeParse(id);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(id);
      }
    }
  });

  it('rejects empty, whitespace, padded, truncated, malformed, and non-string identifiers with exact Spanish error message', () => {
    const invalidInputs: unknown[] = [
      '',
      '   ',
      ' 550e8400-e29b-41d4-a716-446655440000 ',
      '550e8400-e29b-41d4-a716-44665544000',
      '550e8400-e29b-41d4-a716-4466554400000',
      '550e8400e29b41d4a716446655440000',
      '550e8400-e29b-41d4-a716-44665544000g',
      'empresa-demo',
      "'; DROP TABLE empresas; --",
      null,
      undefined,
      12345,
      { id: '550e8400-e29b-41d4-a716-446655440000' },
    ];

    for (const value of invalidInputs) {
      const result = organizationIdSchema.safeParse(value);
      expect(result.success, `expected failure for ${String(value)}`).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.message).toBe('Identificador de empresa inválido');
      }
    }
  });
});
