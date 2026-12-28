import { describe, it, expect } from 'vitest';
import {
  emailSchema,
  passwordSchema,
  pinSchema,
  internationalPhoneSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  registerSchema,
  guestAccessSchema,
  evaluatePasswordStrength,
  passwordValidationRegex,
  completeOAuthProfileSchema,
  oauthInvitationActivationSchema,
} from '../index';

describe('Shared Auth & Validation Schemas', () => {
  describe('emailSchema', () => {
    it('valida correos electrónicos válidos', () => {
      expect(emailSchema.safeParse('usuario@vittkly.com').success).toBe(true);
      expect(emailSchema.safeParse('test.soporte@empresa.com.pe').success).toBe(true);
    });

    it('rechaza correos vacíos o mal formateados', () => {
      expect(emailSchema.safeParse('').success).toBe(false);
      expect(emailSchema.safeParse('usuario-invalido').success).toBe(false);
      expect(emailSchema.safeParse('@vittkly.com').success).toBe(false);
    });
  });

  describe('passwordSchema', () => {
    it('valida contraseñas que cumplen todos los criterios de seguridad', () => {
      // Mínimo 8 caracteres, al menos 1 mayúscula, 1 número y 1 carácter especial
      expect(passwordSchema.safeParse('Vittkly2026!').success).toBe(true);
      expect(passwordSchema.safeParse('SuperSec#99').success).toBe(true);
    });

    it('rechaza contraseñas con longitud insuficiente (< 8)', () => {
      expect(passwordSchema.safeParse('Vit1!').success).toBe(false);
    });

    it('rechaza contraseñas sin mayúsculas', () => {
      expect(passwordSchema.safeParse('vittkly2026!').success).toBe(false);
    });

    it('rechaza contraseñas sin números', () => {
      expect(passwordSchema.safeParse('VittklyGlobal!').success).toBe(false);
    });

    it('rechaza contraseñas sin caracteres especiales', () => {
      expect(passwordSchema.safeParse('Vittkly2026Secure').success).toBe(false);
    });
  });

  describe('pinSchema', () => {
    it('valida PINs de exactamente 4 dígitos numéricos', () => {
      expect(pinSchema.safeParse('1234').success).toBe(true);
      expect(pinSchema.safeParse('0000').success).toBe(true);
      expect(pinSchema.safeParse('9876').success).toBe(true);
    });

    it('rechaza PINs con menos o más de 4 dígitos', () => {
      expect(pinSchema.safeParse('123').success).toBe(false);
      expect(pinSchema.safeParse('12345').success).toBe(false);
    });

    it('rechaza PINs con letras o caracteres especiales', () => {
      expect(pinSchema.safeParse('12a4').success).toBe(false);
      expect(pinSchema.safeParse('12-4').success).toBe(false);
    });
  });

  describe('internationalPhoneSchema', () => {
    it('valida formatos telefónicos internacionales válidos', () => {
      expect(internationalPhoneSchema.safeParse('+51987654321').success).toBe(true);
      expect(internationalPhoneSchema.safeParse('51987654321').success).toBe(true);
    });

    it('rechaza números con menos de 8 dígitos', () => {
      expect(internationalPhoneSchema.safeParse('12345').success).toBe(false);
    });
  });

  describe('loginSchema', () => {
    it('valida payload completo de inicio de sesión', () => {
      const result = loginSchema.safeParse({
        email: 'admin@vittkly.com',
        password: 'Password123!',
      });
      expect(result.success).toBe(true);
    });

    it('falla si falta la contraseña o el email', () => {
      expect(loginSchema.safeParse({ email: 'admin@vittkly.com' }).success).toBe(false);
      expect(loginSchema.safeParse({ password: 'Password123!' }).success).toBe(false);
    });
  });

  describe('completeOAuthProfileSchema', () => {
    it('valida y normaliza documento y celular E.164 sin requerir contraseña', () => {
      const parsed = completeOAuthProfileSchema.safeParse({
        firstName: '  Ana María ',
        lastName: ' Torres Vela ',
        tipoDocumento: 'dni',
        numeroDocumento: ' 44556677 ',
        countryPrefix: '+51',
        phone: '987654321',
        acceptTerms: true,
      });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.tipoDocumento).toBe('DNI');
        expect(parsed.data.numeroDocumento).toBe('44556677');
        expect(parsed.data.phoneE164).toBe('+51987654321');
      }
    });

    it('rechaza DNI inválido, celular inválido en Perú y términos sin aceptar', () => {
      const badDoc = completeOAuthProfileSchema.safeParse({
        firstName: 'Ana',
        lastName: 'Torres',
        tipoDocumento: 'DNI',
        numeroDocumento: '1234',
        countryPrefix: '+51',
        phone: '987654321',
        acceptTerms: true,
      });
      expect(badDoc.success).toBe(false);

      const badPhone = completeOAuthProfileSchema.safeParse({
        firstName: 'Ana',
        lastName: 'Torres',
        tipoDocumento: 'DNI',
        numeroDocumento: '44556677',
        countryPrefix: '+51',
        phone: '123456789',
        acceptTerms: true,
      });
      expect(badPhone.success).toBe(false);

      const noTerms = completeOAuthProfileSchema.safeParse({
        firstName: 'Ana',
        lastName: 'Torres',
        tipoDocumento: 'DNI',
        numeroDocumento: '44556677',
        countryPrefix: '+51',
        phone: '987654321',
        acceptTerms: false,
      });
      expect(noTerms.success).toBe(false);
    });
  });

  describe('oauthInvitationActivationSchema', () => {
    it('valida activación OAuth exigiendo contraseña fuerte con símbolo y celular válido', () => {
      const valid = oauthInvitationActivationSchema.safeParse({
        firstName: 'Carlos',
        lastName: 'Paredes',
        countryPrefix: '+51',
        phone: '912345678',
        password: 'Vittkly2026!',
        confirmPassword: 'Vittkly2026!',
      });
      expect(valid.success).toBe(true);
      if (valid.success) {
        expect(valid.data.phoneE164).toBe('+51912345678');
      }

      const missingSymbol = oauthInvitationActivationSchema.safeParse({
        firstName: 'Carlos',
        lastName: 'Paredes',
        countryPrefix: '+51',
        phone: '912345678',
        password: 'Vittkly2026',
        confirmPassword: 'Vittkly2026',
      });
      expect(missingSymbol.success).toBe(false);

      const mismatch = oauthInvitationActivationSchema.safeParse({
        firstName: 'Carlos',
        lastName: 'Paredes',
        countryPrefix: '+51',
        phone: '912345678',
        password: 'Vittkly2026!',
        confirmPassword: 'OtroPassword2026!',
      });
      expect(mismatch.success).toBe(false);
    });
  });

  describe('evaluatePasswordStrength & passwordValidationRegex', () => {
    it('evaluates all four password criteria accurately and stays consistent with regex', () => {
      const strong = evaluatePasswordStrength('Vittkly2026!');
      expect(strong).toEqual({
        minLength: true,
        hasUppercase: true,
        hasNumber: true,
        hasSpecialChar: true,
        isValid: true,
        validCount: 4,
      });
      expect(passwordValidationRegex.test('Vittkly2026!')).toBe(true);

      const weak = evaluatePasswordStrength('abc');
      expect(weak).toEqual({
        minLength: false,
        hasUppercase: false,
        hasNumber: false,
        hasSpecialChar: false,
        isValid: false,
        validCount: 0,
      });
      expect(passwordValidationRegex.test('abc')).toBe(false);

      const partial = evaluatePasswordStrength('vittkly2026');
      expect(partial.isValid).toBe(false);
      expect(partial.validCount).toBe(2);
    });
  });

  describe('forgotPasswordSchema & resetPasswordSchema', () => {
    it('validates forgot password emails and trims whitespace', () => {
      const ok = forgotPasswordSchema.safeParse({ email: '  soporte@vittkly.com  ' });
      expect(ok.success).toBe(true);
      if (ok.success) expect(ok.data.email).toBe('soporte@vittkly.com');

      expect(forgotPasswordSchema.safeParse({ email: '' }).success).toBe(false);
      expect(forgotPasswordSchema.safeParse({ email: 'invalido' }).success).toBe(false);
    });

    it('validates reset password strength and confirmation match', () => {
      expect(
        resetPasswordSchema.safeParse({
          password: 'Vittkly2026!',
          confirmPassword: 'Vittkly2026!',
        }).success,
      ).toBe(true);

      const mismatch = resetPasswordSchema.safeParse({
        password: 'Vittkly2026!',
        confirmPassword: 'Diferente2026!',
      });
      expect(mismatch.success).toBe(false);
      if (!mismatch.success) {
        expect(mismatch.error.issues[0]?.path).toEqual(['confirmPassword']);
      }

      expect(
        resetPasswordSchema.safeParse({
          password: 'weak',
          confirmPassword: 'weak',
        }).success,
      ).toBe(false);
    });
  });

  describe('registerSchema', () => {
    const validRegisterPayload = {
      fullName: 'Lucía Mendoza',
      tipoDocumento: 'DNI' as const,
      numeroDocumento: '45678901',
      companyName: 'Servicios Lima SAC',
      departamento: 'Lima',
      provincia: 'Lima',
      distrito: 'Miraflores',
      ruc: '20609000008',
      email: 'lucia@servicioslima.pe',
      password: 'Vittkly2026!',
      confirmPassword: 'Vittkly2026!',
    };

    it('accepts valid registration and applies default planCode/periodo', () => {
      const result = registerSchema.safeParse(validRegisterPayload);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.planCode).toBe('crece');
        expect(result.data.periodo).toBe('mensual');
      }
    });

    it('requires departamento, provincia, and distrito ubigeo fields', () => {
      const missingUbigeo = registerSchema.safeParse({
        ...validRegisterPayload,
        departamento: '',
        provincia: '',
        distrito: '',
      });
      expect(missingUbigeo.success).toBe(false);
      if (!missingUbigeo.success) {
        const fields = missingUbigeo.error.issues.map((i) => i.path[0]);
        expect(fields).toContain('departamento');
        expect(fields).toContain('provincia');
        expect(fields).toContain('distrito');
      }
    });

    it('enforces 8 numeric digits for DNI while allowing alphanumeric CE/pasaporte', () => {
      expect(
        registerSchema.safeParse({
          ...validRegisterPayload,
          tipoDocumento: 'DNI',
          numeroDocumento: '123456',
        }).success,
      ).toBe(false);

      expect(
        registerSchema.safeParse({
          ...validRegisterPayload,
          tipoDocumento: 'carné de extranjería',
          numeroDocumento: 'CE0012345',
        }).success,
      ).toBe(true);
    });

    it('validates optional RUC using SUNAT prefixes (10/15/17/20) + Module-11 and password confirmation', () => {
      expect(registerSchema.safeParse({ ...validRegisterPayload, ruc: '' }).success).toBe(true);
      expect(
        registerSchema.safeParse({ ...validRegisterPayload, ruc: '10100000003' }).success,
      ).toBe(true);
      expect(
        registerSchema.safeParse({ ...validRegisterPayload, ruc: '15100000005' }).success,
      ).toBe(true);
      expect(
        registerSchema.safeParse({ ...validRegisterPayload, ruc: '17100000008' }).success,
      ).toBe(true);
      expect(
        registerSchema.safeParse({ ...validRegisterPayload, ruc: '20609000008' }).success,
      ).toBe(true);
      // Invalid prefix
      expect(
        registerSchema.safeParse({ ...validRegisterPayload, ruc: '30609000008' }).success,
      ).toBe(false);
      // Valid prefix 10 but invalid Module-11 check digit (expected 9, got 2)
      expect(
        registerSchema.safeParse({ ...validRegisterPayload, ruc: '10456789012' }).success,
      ).toBe(false);
      expect(
        registerSchema.safeParse({ ...validRegisterPayload, confirmPassword: 'OtraPassword1!' })
          .success,
      ).toBe(false);
    });
  });

  describe('guestAccessSchema', () => {
    it('accepts optional VK-XXXX-XXXX invitation code case-insensitively and rejects invalid format', () => {
      expect(
        guestAccessSchema.safeParse({
          fullName: 'Pedro Salas',
          email: 'pedro@cliente.pe',
          password: 'secret',
        }).success,
      ).toBe(true);

      expect(
        guestAccessSchema.safeParse({
          fullName: 'Pedro Salas',
          email: 'pedro@cliente.pe',
          password: 'secret',
          invitationCode: 'vk-ab12-cd34',
        }).success,
      ).toBe(true);

      expect(
        guestAccessSchema.safeParse({
          fullName: 'Pedro Salas',
          email: 'pedro@cliente.pe',
          password: 'secret',
          invitationCode: 'INVALID-123',
        }).success,
      ).toBe(false);

      expect(
        guestAccessSchema.safeParse({
          fullName: 'Pedro Salas',
          email: 'pedro@cliente.pe',
          password: '123',
        }).success,
      ).toBe(false);
    });
  });

  describe('completeOAuthProfileSchema international & CE/pasaporte', () => {
    it('accepts CE/pasaporte documents and international non-+51 phone numbers', () => {
      const parsed = completeOAuthProfileSchema.safeParse({
        firstName: 'Sofia',
        lastName: 'Rojas',
        tipoDocumento: 'CE',
        numeroDocumento: 'ce 00123456',
        countryPrefix: '+56',
        phone: '912345678',
        acceptTerms: true,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.tipoDocumento).toBe('carné de extranjería');
        expect(parsed.data.numeroDocumento).toBe('CE00123456');
        expect(parsed.data.phoneE164).toBe('+56912345678');
      }
    });
  });
});
