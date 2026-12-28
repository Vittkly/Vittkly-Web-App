import { describe, expect, it } from 'vitest';
import * as shared from '../index';

describe('@vittkly/shared public exports', () => {
  it('exposes canonical platform role and work-order status constants', () => {
    expect(shared.VITTKLY_ROLES).toEqual(['owner', 'admin', 'member']);
    expect(shared.WORK_ORDER_STATUSES).toEqual([
      'programada',
      'en-ruta',
      'en-curso',
      'completada',
      'pagada',
      'pendiente',
      'atrasada',
      'por-vencer',
      'cancelada',
    ]);
    expect(new Set(shared.WORK_ORDER_STATUSES).size).toBe(shared.WORK_ORDER_STATUSES.length);
  });

  it('re-exports schemas, constants, and helpers from every domain module', () => {
    const requiredExports: Array<keyof typeof shared> = [
      // index root
      'emailSchema',
      'passwordSchema',
      'pinSchema',
      'internationalPhoneSchema',
      // auth
      'loginSchema',
      'forgotPasswordSchema',
      'resetPasswordSchema',
      'registerSchema',
      'guestAccessSchema',
      'completeOAuthProfileSchema',
      'oauthInvitationActivationSchema',
      'evaluatePasswordStrength',
      'passwordValidationRegex',
      // tenants
      'organizationIdSchema',
      // settings/member-identity
      'CANONICAL_DOCUMENT_TYPES',
      'DOCUMENT_RULES',
      'normalizeDocumentType',
      'normalizePhoneToE164',
      'createMemberInvitationSchema',
      // settings/company-settings
      'OPERATION_MODELS',
      'isValidSunatRuc',
      'updateCompanySettingsSchema',
      // settings/client-settings
      'DEFAULT_CLIENT_SETTINGS',
      'ClientSettingsSchema',
      'validateClientDocumentNumber',
      'validateCustomFieldValue',
      'mergeOptionsPreservingInUse',
      // clients
      'CLIENT_PERSON_TYPES',
      'CLIENT_COMMUNICATION_USES',
      'DEFAULT_CLIENT_CONFIG',
      'createClientFormSchema',
      'calculateClientSegment',
      'resolveEffectiveClientSegment',
      'countClientsBySegment',
      // dashboard
      'CANONICAL_MODULES',
      'CANONICAL_PROCESSES',
      'PLANS_CATALOG',
      'resolveModuleBySlug',
      'isModuleIncludedInPlan',
      'getFirstAllowedDashboardPath',
      // ubigeo
      'DEFAULT_UBIGEO_DEPARTAMENTO',
      'DEFAULT_UBIGEO_PROVINCIA',
      'getPeruDepartments',
      'getPeruProvinces',
      'getPeruDistricts',
      'formatUbigeoCiudad',
      'parseUbigeoFromCiudad',
    ];

    for (const key of requiredExports) {
      expect(shared[key], `missing public export: ${key}`).toBeDefined();
    }
  });
});
