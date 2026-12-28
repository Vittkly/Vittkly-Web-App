import { z } from 'zod';
import { isValidSunatRuc } from '../settings/company-settings.schema';
import {
  canonicalDocumentTypeSchema,
  DOCUMENT_RULES,
  isValidE164Phone,
  normalizeDocumentNumber,
  normalizePhoneToE164,
} from '../settings/member-identity.schema';

/**
 * Expresión regular oficial para validación de contraseña fuerte en Vittkly:
 * - Mínimo 8 caracteres
 * - Al menos una letra mayúscula ([A-Z])
 * - Al menos un dígito ([0-9])
 * - Al menos un carácter especial o símbolo ([^A-Za-z0-9])
 */
export const passwordValidationRegex = /^(?=.*[A-Z])(?=.*[0-9])(?=.*[^A-Za-z0-9]).{8,}$/;

export interface PasswordStrength {
  minLength: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  hasSpecialChar: boolean;
  isValid: boolean;
  validCount: number;
}

/**
 * Evalúa las reglas individuales de seguridad para feedback en tiempo real en la UI.
 */
export function evaluatePasswordStrength(password: string): PasswordStrength {
  const minLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecialChar = /[^A-Za-z0-9]/.test(password);

  const validCount = [minLength, hasUppercase, hasNumber, hasSpecialChar].filter(Boolean).length;
  const isValid = validCount === 4;

  return {
    minLength,
    hasUppercase,
    hasNumber,
    hasSpecialChar,
    isValid,
    validCount,
  };
}

/**
 * Esquema de validación para inicio de sesión con correo y contraseña.
 */
export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'El correo electrónico es requerido')
    .email('Ingresa un correo electrónico válido'),
  password: z.string().min(1, 'La contraseña es requerida'),
});

export type LoginInput = z.infer<typeof loginSchema>;

/**
 * Esquema de validación para solicitud de recuperación de contraseña.
 */
export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'El correo electrónico es requerido')
    .email('Ingresa un correo electrónico válido'),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

/**
 * Esquema de validación para restablecimiento definitivo de contraseña.
 */
export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres')
      .regex(/[A-Z]/, 'Debe incluir al menos una letra mayúscula')
      .regex(/[0-9]/, 'Debe incluir al menos un número')
      .regex(/[^A-Za-z0-9]/, 'Debe incluir al menos un carácter especial o símbolo'),
    confirmPassword: z.string().min(1, 'Confirma tu nueva contraseña'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/**
 * Esquema de validación para registro de nueva cuenta y organización inicial.
 */
export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Ingresa tu nombre completo'),
    tipoDocumento: z.enum(['DNI', 'carné de extranjería', 'pasaporte']).default('DNI'),
    numeroDocumento: z
      .string()
      .trim()
      .min(6, 'Ingresa un número de documento válido')
      .max(20, 'Máximo 20 caracteres'),
    companyName: z.string().trim().min(2, 'Ingresa el nombre o razón social de tu empresa'),
    rubro: z.string().trim().max(80).optional(),
    ciudad: z.string().trim().max(120).optional(),
    departamento: z.string().trim().min(1, 'Selecciona un departamento').max(60),
    provincia: z.string().trim().min(1, 'Selecciona una provincia').max(60),
    distrito: z.string().trim().min(1, 'Selecciona un distrito').max(60),
    ruc: z
      .string()
      .trim()
      .optional()
      .refine(
        (val) => !val || isValidSunatRuc(val),
        'El RUC ingresado no es válido según SUNAT (11 dígitos, prefijo 10, 15, 17 o 20 y dígito verificador Módulo 11)',
      ),
    planCode: z.enum(['inicia', 'crece', 'empresa']).default('crece'),
    periodo: z.enum(['mensual', 'anual']).default('mensual'),
    email: z
      .string()
      .trim()
      .min(1, 'El correo electrónico es requerido')
      .email('Ingresa un correo electrónico válido'),
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres')
      .regex(/[A-Z]/, 'Debe incluir al menos una letra mayúscula')
      .regex(/[0-9]/, 'Debe incluir al menos un número')
      .regex(/[^A-Za-z0-9]/, 'Debe incluir al menos un carácter especial o símbolo'),
    confirmPassword: z.string().min(1, 'Confirma tu contraseña'),
  })
  .refine((data) => data.tipoDocumento !== 'DNI' || /^\d{8}$/.test(data.numeroDocumento), {
    message: 'El DNI debe tener exactamente 8 dígitos numéricos',
    path: ['numeroDocumento'],
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

export type RegisterInput = z.infer<typeof registerSchema>;

/**
 * Esquema de validación para canje de invitación o acceso de invitado / cliente (`VK-XXXX-XXXX`).
 */
export const guestAccessSchema = z.object({
  fullName: z.string().trim().min(2, 'Ingresa tu nombre completo'),
  email: z
    .string()
    .trim()
    .min(1, 'El correo electrónico es requerido')
    .email('Ingresa un correo electrónico válido'),
  password: z.string().min(6, 'Ingresa tu contraseña (mínimo 6 caracteres)'),
  invitationCode: z
    .string()
    .trim()
    .optional()
    .refine(
      (val) => !val || /^VK-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(val),
      'El código de invitación debe tener el formato VK-XXXX-XXXX',
    ),
});

export type GuestAccessInput = z.infer<typeof guestAccessSchema>;

function validateNormalizedPhone(
  countryPrefix: string,
  phone: string,
  ctx: z.RefinementCtx,
): string {
  const phoneE164 = normalizePhoneToE164(countryPrefix, phone);
  if (!isValidE164Phone(phoneE164)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        countryPrefix.trim() === '+51' || phoneE164.startsWith('+51')
          ? 'Ingresa un celular válido de Perú (9 dígitos iniciando en 9).'
          : 'Ingresa un número de celular válido en formato internacional.',
      path: ['phone'],
    });
  }
  return phoneE164;
}

/**
 * Esquema de validación para completar datos personales de cuentas OAuth (Google/Microsoft)
 * que aún no tienen documento de identidad ni celular registrados.
 */
export const completeOAuthProfileSchema = z
  .object({
    firstName: z
      .string()
      .trim()
      .min(2, 'Ingresa tus nombres (mínimo 2 caracteres)')
      .max(80, 'Máximo 80 caracteres'),
    lastName: z
      .string()
      .trim()
      .min(2, 'Ingresa tus apellidos (mínimo 2 caracteres)')
      .max(80, 'Máximo 80 caracteres'),
    tipoDocumento: canonicalDocumentTypeSchema,
    numeroDocumento: z.string().trim().min(1, 'Ingresa tu número de documento'),
    countryPrefix: z.string().trim().default('+51'),
    phone: z
      .string()
      .trim()
      .min(6, 'Ingresa un número de celular válido')
      .max(20, 'Número de celular inválido'),
    acceptTerms: z.literal(true, {
      message: 'Debes aceptar los Términos y condiciones y la Política de privacidad',
    }),
  })
  .superRefine((data, ctx) => {
    const normalizedDoc = normalizeDocumentNumber(data.tipoDocumento, data.numeroDocumento);
    const rules = DOCUMENT_RULES[data.tipoDocumento];
    if (!rules.pattern.test(normalizedDoc)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: rules.invalidMessage,
        path: ['numeroDocumento'],
      });
    }
    validateNormalizedPhone(data.countryPrefix, data.phone, ctx);
  })
  .transform((data) => ({
    ...data,
    numeroDocumento: normalizeDocumentNumber(data.tipoDocumento, data.numeroDocumento),
    phoneE164: normalizePhoneToE164(data.countryPrefix, data.phone),
  }));

export type CompleteOAuthProfileInput = z.input<typeof completeOAuthProfileSchema>;
export type CompleteOAuthProfileOutput = z.infer<typeof completeOAuthProfileSchema>;

/**
 * Esquema de validación para activar una invitación `nueva_cuenta` desde sesión OAuth
 * (permite corregir nombres/apellidos/celular y define contraseña oficial con símbolo).
 */
export const oauthInvitationActivationSchema = z
  .object({
    firstName: z
      .string()
      .trim()
      .min(2, 'Ingresa tus nombres (mínimo 2 caracteres)')
      .max(80, 'Máximo 80 caracteres'),
    lastName: z
      .string()
      .trim()
      .min(2, 'Ingresa tus apellidos (mínimo 2 caracteres)')
      .max(80, 'Máximo 80 caracteres'),
    countryPrefix: z.string().trim().default('+51'),
    phone: z
      .string()
      .trim()
      .min(6, 'Ingresa un número de celular válido')
      .max(20, 'Número de celular inválido'),
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres')
      .regex(/[A-Z]/, 'Debe incluir al menos una letra mayúscula')
      .regex(/[0-9]/, 'Debe incluir al menos un número')
      .regex(/[^A-Za-z0-9]/, 'Debe incluir al menos un carácter especial o símbolo'),
    confirmPassword: z.string().min(1, 'Confirma tu nueva contraseña'),
  })
  .superRefine((data, ctx) => {
    validateNormalizedPhone(data.countryPrefix, data.phone, ctx);
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Las contraseñas no coinciden',
        path: ['confirmPassword'],
      });
    }
  })
  .transform((data) => ({
    ...data,
    phoneE164: normalizePhoneToE164(data.countryPrefix, data.phone),
  }));

export type OAuthInvitationActivationInput = z.input<typeof oauthInvitationActivationSchema>;
export type OAuthInvitationActivationOutput = z.infer<typeof oauthInvitationActivationSchema>;
