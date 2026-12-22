"use client";

import React, {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import {
  DEFAULT_UBIGEO_DEPARTAMENTO,
  DEFAULT_UBIGEO_PROVINCIA,
  completeOAuthProfileSchema,
  formatUbigeoCiudad,
  DOCUMENT_RULES,
  isValidDocumentNumber,
  isValidE164Phone,
  normalizePhoneToE164,
  sanitizeDocumentInput,
  SUPPORTED_COUNTRY_DIAL_CODES,
  type CanonicalDocumentType,
} from "@vittkly/shared";
import { VittklyLogo } from "@/components/brand/VittklyLogo";
import { UbigeoSelectGroup } from "@/components/ui/UbigeoSelectGroup";
import {
  PlanSelectorStep,
  type PlanSelectionPayload,
} from "@/features/tenants/components/PlanSelectorStep";
import { createAdditionalCompanyAction } from "@/features/tenants/actions/tenants.actions";
import {
  cancelIncompleteOAuthAccountAction,
  completarDatosOAuthAction,
  confirmarReclamoInvitacionOtpAction,
  enviarOtpReclamoInvitacionAction,
  type ClaimableInvitationSummary,
} from "../actions/oauth-onboarding.actions";
import type { OtpChannel } from "../utils/contact-mask";

export interface CompletarDatosFlowProps {
  userEmail: string;
  initialFirstName: string;
  initialLastName: string;
  from: "login" | "register";
  initialStep?: 1 | 2;
  invExpired?: boolean;
  invRejected?: boolean;
  expiredCompanies?: string[];
}

const inputClass =
  "border-line bg-surface-sunken text-ink placeholder:text-ink-muted focus-visible:outline-primary focus-visible:border-primary min-h-[44px] w-full rounded-lg border px-3 text-base transition-all focus-visible:outline-2 disabled:opacity-50 aria-[invalid=true]:border-danger sm:min-h-[42px] sm:text-[0.86rem]";
const labelClass =
  "text-ink-muted mb-0.5 block text-[0.66rem] font-semibold tracking-wider uppercase";
const errClass = "text-danger-ink mt-0.5 block text-[0.7rem] font-semibold";

function StepProgressIndicator({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div
      className="text-ink-muted flex items-center gap-[5px] text-[0.66rem] font-bold"
      aria-label={`Paso ${step} de 3`}
    >
      <i className="bg-primary h-1 w-[18px] rounded-full" />
      <i
        className={`h-1 w-[18px] rounded-full ${
          step >= 2 ? "bg-primary" : "bg-line"
        }`}
      />
      <i
        className={`h-1 w-[18px] rounded-full ${
          step >= 3 ? "bg-primary" : "bg-line"
        }`}
      />
      <span className="ml-[4px] tracking-wide uppercase">Paso {step} de 3</span>
    </div>
  );
}

export function CompletarDatosFlow({
  userEmail,
  initialFirstName,
  initialLastName,
  from,
  initialStep = 1,
  invExpired = false,
  invRejected = false,
  expiredCompanies = [],
}: CompletarDatosFlowProps) {
  const router = useRouter();
  const baseId = useId();
  const isRegisterWizard = from === "register";

  const [step, setStep] = useState<1 | 2 | 3>(
    isRegisterWizard ? initialStep : 1,
  );
  const [isPending, startTransition] = useTransition();
  const [isCanceling, startCancelTransition] = useTransition();

  // Campos Paso 1 (Identidad personal)
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [tipoDocumento, setTipoDocumento] =
    useState<CanonicalDocumentType>("DNI");
  const [numeroDocumento, setNumeroDocumento] = useState("");
  const [countryPrefix, setCountryPrefix] = useState("+51");
  const [phone, setPhone] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);

  // Campos Paso 2 (Solo para from=register)
  const [companyName, setCompanyName] = useState("");
  const [rubro, setRubro] = useState("");
  const [departamento, setDepartamento] = useState(DEFAULT_UBIGEO_DEPARTAMENTO);
  const [provincia, setProvincia] = useState(DEFAULT_UBIGEO_PROVINCIA);
  const [distrito, setDistrito] = useState("");
  const [ciudad, setCiudad] = useState(
    formatUbigeoCiudad(
      DEFAULT_UBIGEO_DEPARTAMENTO,
      DEFAULT_UBIGEO_PROVINCIA,
      "",
    ),
  );

  // Estado de validación tras interacción (blur / submit)
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [accountCollision, setAccountCollision] = useState<{
    maskedEmail: string;
    message: string;
  } | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  // Flujo de reclamo de invitación por OTP cuando el DNI tiene invitación con otro correo
  const [claimInvitation, setClaimInvitation] =
    useState<ClaimableInvitationSummary | null>(null);
  const [claimStep, setClaimStep] = useState<"channel" | "otp">("channel");
  const [claimChannel, setClaimChannel] = useState<OtpChannel>("correo");
  const [claimDestination, setClaimDestination] = useState("");
  const [claimOtpCode, setClaimOtpCode] = useState("");
  const [claimError, setClaimError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Refs para mover foco al primer campo inválido
  const firstNameRef = useRef<HTMLInputElement>(null);
  const lastNameRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const termsRef = useRef<HTMLInputElement>(null);
  const companyRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const validateSingleField = (
    field:
      "firstName" | "lastName" | "numeroDocumento" | "phone" | "companyName",
    overrides?: Partial<{
      firstName: string;
      lastName: string;
      tipoDocumento: CanonicalDocumentType;
      numeroDocumento: string;
      countryPrefix: string;
      phone: string;
      companyName: string;
    }>,
  ): string | undefined => {
    const fn = (overrides?.firstName ?? firstName).trim();
    const ln = (overrides?.lastName ?? lastName).trim();
    const dt = overrides?.tipoDocumento ?? tipoDocumento;
    const nd = overrides?.numeroDocumento ?? numeroDocumento;
    const cp = overrides?.countryPrefix ?? countryPrefix;
    const ph = (overrides?.phone ?? phone).trim();
    const cn = (overrides?.companyName ?? companyName).trim();

    if (field === "firstName") {
      return fn.length < 2
        ? "Ingresa tus nombres (mínimo 2 caracteres)"
        : undefined;
    }
    if (field === "lastName") {
      return ln.length < 2
        ? "Ingresa tus apellidos (mínimo 2 caracteres)"
        : undefined;
    }
    if (field === "numeroDocumento") {
      if (!nd.trim()) return "Ingresa tu número de documento";
      return isValidDocumentNumber(dt, nd)
        ? undefined
        : DOCUMENT_RULES[dt].invalidMessage;
    }
    if (field === "phone") {
      if (ph.length < 6) return "Ingresa tu número de celular";
      const e164 = normalizePhoneToE164(cp, ph);
      if (!isValidE164Phone(e164)) {
        return cp === "+51" || e164.startsWith("+51")
          ? "Ingresa un celular válido de Perú (9 dígitos iniciando en 9)."
          : "Ingresa un número de celular válido en formato internacional.";
      }
      return undefined;
    }
    if (field === "companyName") {
      return cn.length < 2 ? "Ingresa el nombre de tu empresa" : undefined;
    }
    return undefined;
  };

  const handleFieldBlur = (
    field:
      "firstName" | "lastName" | "numeroDocumento" | "phone" | "companyName",
  ) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateSingleField(field);
    setFieldErrors((prev) => {
      const next = { ...prev };
      if (err) next[field] = err;
      else delete next[field];
      return next;
    });
  };

  const handleFieldChangeClear = (
    field:
      "firstName" | "lastName" | "numeroDocumento" | "phone" | "companyName",
    overrides?: Parameters<typeof validateSingleField>[1],
  ) => {
    if (!fieldErrors[field]) return;
    const err = validateSingleField(field, overrides);
    if (!err) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const focusFirstError = (errs: Record<string, string>) => {
    if (errs.firstName) firstNameRef.current?.focus();
    else if (errs.lastName) lastNameRef.current?.focus();
    else if (errs.numeroDocumento) docRef.current?.focus();
    else if (errs.phone) phoneRef.current?.focus();
    else if (errs.acceptTerms) termsRef.current?.focus();
    else if (errs.companyName) companyRef.current?.focus();
  };

  const handleStep1Submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setGlobalError(null);
    setAccountCollision(null);

    const parsed = completeOAuthProfileSchema.safeParse({
      firstName,
      lastName,
      tipoDocumento,
      numeroDocumento,
      countryPrefix,
      phone,
      acceptTerms,
    });

    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === "string" && !errs[key]) {
          errs[key] = issue.message;
        }
      }
      setFieldErrors(errs);
      setTouched({
        firstName: true,
        lastName: true,
        numeroDocumento: true,
        phone: true,
        acceptTerms: true,
      });
      focusFirstError(errs);
      return;
    }

    setFieldErrors({});
    startTransition(async () => {
      const res = await completarDatosOAuthAction({
        firstName,
        lastName,
        tipoDocumento,
        numeroDocumento,
        countryPrefix,
        phone,
        acceptTerms: true,
        from,
      });

      if (
        res.status === "validation_error" ||
        res.status === "collision_phone"
      ) {
        setFieldErrors(res.fieldErrors);
        setGlobalError(res.error);
        focusFirstError(res.fieldErrors);
        return;
      }

      if (res.status === "collision_account") {
        setAccountCollision({
          maskedEmail: res.maskedEmail,
          message: res.error,
        });
        return;
      }

      if (res.status === "requires_invitation_otp") {
        setClaimInvitation(res.invitation);
        setClaimStep("channel");
        setClaimChannel("correo");
        setClaimOtpCode("");
        setClaimError(null);
        return;
      }

      if (res.status === "redirect_activation") {
        router.push(res.redirectUrl);
        return;
      }

      if (res.status === "saved_continue_company") {
        setStep(2);
        return;
      }

      if (res.status === "saved_go_accesos") {
        router.push(res.redirectUrl);
        router.refresh();
        return;
      }

      if (res.status === "error") {
        setGlobalError(res.error);
      }
    });
  };

  const handleStep2Submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const companyErr = validateSingleField("companyName");
    if (companyErr) errs.companyName = companyErr;
    if (!distrito.trim()) errs.distrito = "Selecciona un distrito";
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setTouched((prev) => ({ ...prev, companyName: true }));
      if (errs.companyName) companyRef.current?.focus();
      return;
    }
    setFieldErrors({});
    setStep(3);
  };

  const handleConfirmPlan = (payload: PlanSelectionPayload) => {
    setPlanError(null);
    startTransition(async () => {
      try {
        const res = await createAdditionalCompanyAction({
          nombreEmpresa: companyName.trim(),
          rubro: rubro.trim() || null,
          ciudad: ciudad.trim() || null,
          departamento: departamento.trim(),
          provincia: provincia.trim(),
          distrito: distrito.trim(),
          ruc: null,
          modo: payload.modo,
          planCodigo: payload.planCodigo,
          periodo: payload.periodo,
        });
        if (res && !res.ok) {
          setPlanError(res.error || "No se pudo crear la empresa.");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("NEXT_REDIRECT")) return;
        setPlanError(msg || "No se pudo crear la empresa.");
      }
    });
  };

  const handleSendClaimOtp = () => {
    if (!claimInvitation) return;
    setClaimError(null);
    startTransition(async () => {
      const res = await enviarOtpReclamoInvitacionAction({
        invitacionId: claimInvitation.id,
        canal: claimChannel,
      });
      if (!res.success || !res.data) {
        setClaimError(
          res.error || "No se pudo enviar el código de verificación.",
        );
        return;
      }
      setClaimDestination(res.data.destinoEnmascarado);
      setResendCooldown(60);
      setClaimStep("otp");
    });
  };

  const handleConfirmClaimOtp = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!claimInvitation) return;
    setClaimError(null);

    if (claimOtpCode.trim().length !== 6) {
      setClaimError("Ingresa el código numérico completo de 6 dígitos.");
      return;
    }

    startTransition(async () => {
      const res = await confirmarReclamoInvitacionOtpAction({
        invitacionId: claimInvitation.id,
        canal: claimChannel,
        code: claimOtpCode,
        profile: {
          firstName,
          lastName,
          tipoDocumento,
          numeroDocumento,
          countryPrefix,
          phone,
          acceptTerms,
        },
      });

      if (!res.success || !res.data) {
        setClaimError(res.error || "No se pudo validar el código ingresado.");
        return;
      }

      router.push(res.data.redirectUrl);
      router.refresh();
    });
  };

  const handleCancelAndSwitchAccount = () => {
    startCancelTransition(async () => {
      try {
        await cancelIncompleteOAuthAccountAction();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (!msg.includes("NEXT_REDIRECT")) {
          setGlobalError("No se pudo cerrar la sesión. Intenta nuevamente.");
        }
      }
    });
  };

  const busy = isPending || isCanceling;

  // Vista Paso 3 (Solo from=register)
  if (isRegisterWizard && step === 3) {
    return (
      <div
        data-register-step={3}
        className="flex w-full items-center justify-center py-4"
      >
        <div className="w-full max-w-4xl">
          <PlanSelectorStep
            mode="new_registration"
            companyName={companyName}
            stepIndicator={<StepProgressIndicator step={3} />}
            isPending={busy}
            error={planError}
            submitButtonType="button"
            onBack={() => {
              setPlanError(null);
              setStep(2);
            }}
            onConfirm={handleConfirmPlan}
          />
        </div>
      </div>
    );
  }

  // Vista Sub-flujo OTP para reclamar invitación nueva_cuenta con otro correo
  if (claimInvitation) {
    return (
      <div className="flex w-full items-center justify-center">
        <div className="bg-surface-raised border-line shadow-2 relative z-10 flex w-full max-w-[400px] flex-col gap-4 rounded-[18px] border p-5 sm:p-6">
          <div className="flex flex-col gap-1">
            <VittklyLogo variant="wordmark" height={32} priority />
            <h1 className="text-ink mt-1 text-lg font-bold tracking-tight">
              Verifica tu invitación pendiente
            </h1>
            <p className="text-ink-muted text-xs leading-relaxed">
              Encontramos una invitación activa de{" "}
              <strong className="text-ink font-semibold">
                {claimInvitation.empresaNombre}
              </strong>{" "}
              ({claimInvitation.perfilNombre}) asociada a tu documento, enviada
              a otro contacto.
            </p>
          </div>

          <div className="border-primary/20 bg-primary-soft/50 text-ink rounded-xl border p-3 text-xs leading-relaxed">
            Para proteger tu identidad y vincular esa empresa a tu cuenta{" "}
            <strong className="font-mono">{userEmail}</strong>, confirma que
            tienes acceso al contacto registrado en la invitación.
          </div>

          {claimError && (
            <div
              role="alert"
              className="border-danger/30 bg-danger-soft text-danger-ink flex items-start gap-2 rounded-xl border p-3 text-xs font-semibold"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{claimError}</span>
            </div>
          )}

          {claimStep === "channel" ? (
            <div className="flex flex-col gap-3">
              <div className="space-y-2">
                <span className="text-ink-muted block text-[11px] font-bold tracking-wider uppercase">
                  Elige dónde recibir tu código:
                </span>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setClaimChannel("correo")}
                  className={`flex min-h-[48px] w-full cursor-pointer items-center justify-between rounded-xl border p-3 text-left transition-colors ${
                    claimChannel === "correo"
                      ? "border-primary bg-primary-soft/40 text-ink"
                      : "border-line bg-surface-sunken text-ink-muted hover:text-ink"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Mail className="text-primary h-4 w-4 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-ink text-xs font-bold">
                        Correo registrado en invitación
                      </p>
                      <p className="text-ink-muted truncate font-mono text-[11px]">
                        {claimInvitation.maskedEmail}
                      </p>
                    </div>
                  </div>
                </button>

                {claimInvitation.hasPhone && claimInvitation.maskedPhone && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setClaimChannel("celular")}
                    className={`flex min-h-[48px] w-full cursor-pointer items-center justify-between rounded-xl border p-3 text-left transition-colors ${
                      claimChannel === "celular"
                        ? "border-primary bg-primary-soft/40 text-ink"
                        : "border-line bg-surface-sunken text-ink-muted hover:text-ink"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Smartphone className="text-primary h-4 w-4 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-ink text-xs font-bold">
                          Celular registrado en invitación
                        </p>
                        <p className="text-ink-muted truncate font-mono text-[11px]">
                          {claimInvitation.maskedPhone}
                        </p>
                      </div>
                    </div>
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleSendClaimOtp}
                className="bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline-focus flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors focus-visible:outline-2 disabled:opacity-50"
              >
                {isPending ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Enviando código...</span>
                  </>
                ) : (
                  <>
                    <span>Enviar código de verificación</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setClaimInvitation(null);
                  setClaimError(null);
                }}
                className="text-ink-muted hover:text-ink inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 text-xs font-semibold"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Volver a mis datos</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleConfirmClaimOtp}
              noValidate
              className="flex flex-col gap-3.5"
            >
              <div>
                <label htmlFor={`${baseId}-claim-otp`} className={labelClass}>
                  CÓDIGO DE VERIFICACIÓN (6 DÍGITOS)
                </label>
                <p
                  id={`${baseId}-claim-otp-hint`}
                  className="text-ink-muted mb-2 text-xs leading-relaxed"
                >
                  Ingresa el código enviado a{" "}
                  <strong className="text-ink font-mono">
                    {claimDestination}
                  </strong>
                  .
                </p>
                <input
                  id={`${baseId}-claim-otp`}
                  name="otpCode"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  aria-describedby={`${baseId}-claim-otp-hint`}
                  value={claimOtpCode}
                  onChange={(e) => {
                    setClaimOtpCode(
                      e.target.value.replace(/\D/g, "").slice(0, 6),
                    );
                    if (claimError) setClaimError(null);
                  }}
                  placeholder="••••••"
                  className="border-line bg-surface-sunken text-ink focus:border-primary focus-visible:outline-primary w-full rounded-xl border px-4 py-3 text-center font-mono text-2xl font-bold tracking-widest tabular-nums focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline-focus flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors focus-visible:outline-2 disabled:opacity-50"
              >
                {isPending ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Verificando y activando...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    <span>Verificar y activar acceso</span>
                  </>
                )}
              </button>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setClaimStep("channel")}
                  className="text-ink-muted hover:text-ink cursor-pointer text-[11px] font-semibold hover:underline"
                >
                  ← Cambiar canal
                </button>
                <button
                  type="button"
                  disabled={busy || resendCooldown > 0}
                  onClick={handleSendClaimOtp}
                  className="text-primary-ink cursor-pointer text-[11px] font-bold hover:underline disabled:no-underline disabled:opacity-50"
                >
                  {resendCooldown > 0
                    ? `Reenviar en ${resendCooldown}s`
                    : "Reenviar código"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Vista Paso 2 (Solo from=register)
  if (isRegisterWizard && step === 2) {
    return (
      <div
        data-register-step={2}
        className="flex w-full items-center justify-center"
      >
        <form
          onSubmit={handleStep2Submit}
          noValidate
          className="bg-surface-raised border-line shadow-2 relative z-10 flex w-full max-w-[400px] flex-col gap-3 rounded-[18px] border p-4 transition-colors sm:px-[22px] sm:py-5"
        >
          <div className="flex flex-col gap-1">
            <span
              aria-hidden="true"
              className="bg-primary-soft text-primary-ink flex h-8 w-8 items-center justify-center rounded-xl"
            >
              <Building2 className="h-4 w-4" />
            </span>
            <h1 className="text-ink text-[1.1rem] leading-tight font-bold tracking-tight">
              Cuéntanos de tu empresa
            </h1>
            <p className="text-ink-muted text-[0.75rem] leading-snug">
              Con esto armamos tu espacio. En el siguiente paso eliges tu plan.
            </p>
          </div>

          <StepProgressIndicator step={2} />

          <div className="flex flex-col gap-2.5 pt-1">
            <div>
              <label htmlFor={`${baseId}-companyName`} className={labelClass}>
                NOMBRE DE LA EMPRESA
              </label>
              <input
                ref={companyRef}
                id={`${baseId}-companyName`}
                name="companyName"
                type="text"
                maxLength={120}
                required
                autoComplete="organization"
                enterKeyHint="next"
                placeholder="Ej. Tienda SAC"
                value={companyName}
                onChange={(e) => {
                  const val = e.target.value;
                  setCompanyName(val);
                  handleFieldChangeClear("companyName", { companyName: val });
                }}
                onBlur={() => handleFieldBlur("companyName")}
                aria-invalid={
                  touched.companyName && fieldErrors.companyName
                    ? "true"
                    : "false"
                }
                aria-describedby={
                  fieldErrors.companyName
                    ? `${baseId}-companyName-err`
                    : undefined
                }
                disabled={busy}
                className={inputClass}
              />
              {fieldErrors.companyName && (
                <small
                  id={`${baseId}-companyName-err`}
                  role="alert"
                  className={errClass}
                >
                  {fieldErrors.companyName}
                </small>
              )}
            </div>

            <div>
              <label htmlFor={`${baseId}-rubro`} className={labelClass}>
                A QUÉ SE DEDICA (OPCIONAL)
              </label>
              <input
                id={`${baseId}-rubro`}
                name="rubro"
                type="text"
                maxLength={80}
                enterKeyHint="next"
                placeholder="Ej. Limpieza, mantenimiento, ventas..."
                value={rubro}
                onChange={(e) => setRubro(e.target.value)}
                disabled={busy}
                className={inputClass}
              />
            </div>

            <div>
              <UbigeoSelectGroup
                idPrefix={`${baseId}-ubigeo`}
                departamento={departamento}
                provincia={provincia}
                distrito={distrito}
                distritoError={fieldErrors.distrito}
                disabled={busy}
                compact
                labelClassName={labelClass}
                selectClassName={inputClass}
                errorClassName={errClass}
                onChange={(next) => {
                  setDepartamento(next.departamento);
                  setProvincia(next.provincia);
                  setDistrito(next.distrito);
                  setCiudad(next.ciudad);
                  if (fieldErrors.distrito && next.distrito.trim()) {
                    setFieldErrors((prev) => {
                      const copy = { ...prev };
                      delete copy.distrito;
                      return copy;
                    });
                  }
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={busy || !distrito.trim()}
              className="bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline-focus min-h-[44px] cursor-pointer rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Continuar: elegir plan
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setStep(1)}
              className="text-ink-muted hover:text-ink focus-visible:outline-focus min-h-[44px] cursor-pointer rounded-lg px-2 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2"
            >
              Volver
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Vista Paso 1 (Identidad obligatoria tras OAuth)
  const docRule = DOCUMENT_RULES[tipoDocumento];

  return (
    <div
      data-register-step={isRegisterWizard ? 1 : undefined}
      className="flex w-full items-center justify-center transition-transform lg:origin-center lg:scale-[0.94] xl:scale-100"
    >
      <div className="bg-surface-raised border-line shadow-2 relative z-10 flex w-full max-w-[400px] flex-col gap-2.5 rounded-[18px] border p-4 transition-colors sm:px-[22px] sm:py-4">
        <div className="flex flex-col gap-1">
          <Link
            href="/"
            className="focus-visible:outline-focus inline-flex items-center self-start focus-visible:outline-2"
          >
            <VittklyLogo variant="wordmark" height={34} priority />
          </Link>
          <h1 className="text-ink text-[1.15rem] leading-tight font-bold tracking-tight">
            Completa tus datos
          </h1>
          <p className="text-ink-muted text-[0.76rem] leading-snug">
            {isRegisterWizard
              ? "Para crear tu cuenta con Google o Microsoft, confirma tu documento y celular antes de registrar tu empresa."
              : "Para recibir invitaciones de empresas y acceder de forma segura, registra tu documento de identidad y celular."}
          </p>
        </div>

        {isRegisterWizard && <StepProgressIndicator step={1} />}

        {(invExpired || invRejected) && (
          <div
            role="status"
            className="border-warning/30 bg-warning-soft text-warning-ink rounded-xl border px-3 py-2 text-xs leading-snug font-medium"
          >
            {invExpired
              ? expiredCompanies.length > 0
                ? `Tu invitación previa (${expiredCompanies.join(", ")}) ha vencido. Completa tus datos para esperar una nueva en Accesos a empresa.`
                : "Tu invitación previa ha vencido. Completa tus datos para esperar una nueva en Accesos a empresa."
              : "Rechazaste la invitación pendiente. Completa tus datos personales para continuar en Accesos a empresa."}
          </div>
        )}

        {accountCollision && (
          <div
            role="alert"
            className="border-danger/30 bg-danger-soft text-danger-ink flex flex-col gap-2.5 rounded-xl border p-3 text-xs leading-snug font-semibold"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{accountCollision.message}</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleCancelAndSwitchAccount}
              className="bg-surface-raised text-ink border-line hover:border-primary inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>
                Cerrar sesión e iniciar con {accountCollision.maskedEmail}
              </span>
            </button>
          </div>
        )}

        {!accountCollision && globalError && (
          <div
            role="alert"
            className="bg-danger-soft text-danger-ink border-danger/30 flex items-start gap-2 rounded-xl border p-3 text-xs font-semibold"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{globalError}</span>
          </div>
        )}

        <form
          onSubmit={handleStep1Submit}
          noValidate
          className="flex flex-col gap-2.5"
        >
          {/* Correo bloqueado (verificado por proveedor) */}
          <div>
            <label htmlFor={`${baseId}-email`} className={labelClass}>
              CORREO VERIFICADO
            </label>
            <div className="border-line bg-surface-sunken/80 text-ink-muted flex min-h-[40px] cursor-not-allowed items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <input
                id={`${baseId}-email`}
                name="email"
                type="email"
                readOnly
                value={userEmail}
                tabIndex={-1}
                className="w-full cursor-not-allowed bg-transparent font-mono text-xs outline-none"
              />
            </div>
          </div>

          {/* Nombres y Apellidos */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor={`${baseId}-firstName`} className={labelClass}>
                NOMBRES
              </label>
              <input
                ref={firstNameRef}
                id={`${baseId}-firstName`}
                name="firstName"
                type="text"
                required
                maxLength={80}
                autoComplete="given-name"
                enterKeyHint="next"
                placeholder="Tus nombres"
                value={firstName}
                onChange={(e) => {
                  const val = e.target.value;
                  setFirstName(val);
                  handleFieldChangeClear("firstName", { firstName: val });
                }}
                onBlur={() => handleFieldBlur("firstName")}
                aria-invalid={
                  touched.firstName && fieldErrors.firstName ? "true" : "false"
                }
                aria-describedby={
                  fieldErrors.firstName ? `${baseId}-firstName-err` : undefined
                }
                disabled={busy}
                className={inputClass}
              />
              {fieldErrors.firstName && (
                <small
                  id={`${baseId}-firstName-err`}
                  role="alert"
                  className={errClass}
                >
                  {fieldErrors.firstName}
                </small>
              )}
            </div>

            <div>
              <label htmlFor={`${baseId}-lastName`} className={labelClass}>
                APELLIDOS
              </label>
              <input
                ref={lastNameRef}
                id={`${baseId}-lastName`}
                name="lastName"
                type="text"
                required
                maxLength={80}
                autoComplete="family-name"
                enterKeyHint="next"
                placeholder="Tus apellidos"
                value={lastName}
                onChange={(e) => {
                  const val = e.target.value;
                  setLastName(val);
                  handleFieldChangeClear("lastName", { lastName: val });
                }}
                onBlur={() => handleFieldBlur("lastName")}
                aria-invalid={
                  touched.lastName && fieldErrors.lastName ? "true" : "false"
                }
                aria-describedby={
                  fieldErrors.lastName ? `${baseId}-lastName-err` : undefined
                }
                disabled={busy}
                className={inputClass}
              />
              {fieldErrors.lastName && (
                <small
                  id={`${baseId}-lastName-err`}
                  role="alert"
                  className={errClass}
                >
                  {fieldErrors.lastName}
                </small>
              )}
            </div>
          </div>

          {/* Documento de Identidad */}
          <div>
            <label htmlFor={`${baseId}-numeroDocumento`} className={labelClass}>
              DOCUMENTO DE IDENTIDAD
            </label>
            <div className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-[135px_minmax(0,1fr)]">
              <select
                id={`${baseId}-tipoDocumento`}
                name="tipoDocumento"
                aria-label="Tipo de documento"
                value={tipoDocumento}
                disabled={busy}
                onChange={(e) => {
                  const nextType = e.target.value as CanonicalDocumentType;
                  const sanitized = sanitizeDocumentInput(
                    nextType,
                    numeroDocumento,
                  );
                  setTipoDocumento(nextType);
                  setNumeroDocumento(sanitized);
                  handleFieldChangeClear("numeroDocumento", {
                    tipoDocumento: nextType,
                    numeroDocumento: sanitized,
                  });
                }}
                className={`${inputClass} px-2 sm:text-xs`}
              >
                <option value="DNI">DNI</option>
                <option value="carné de extranjería">
                  Carné de extranjería
                </option>
                <option value="pasaporte">Pasaporte</option>
              </select>

              <input
                ref={docRef}
                id={`${baseId}-numeroDocumento`}
                name="numeroDocumento"
                type="text"
                required
                inputMode={tipoDocumento === "DNI" ? "numeric" : "text"}
                maxLength={docRule.maxLength}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="next"
                placeholder={
                  tipoDocumento === "DNI" ? "8 dígitos" : "N.º de documento"
                }
                value={numeroDocumento}
                onChange={(e) => {
                  const sanitized = sanitizeDocumentInput(
                    tipoDocumento,
                    e.target.value,
                  );
                  setNumeroDocumento(sanitized);
                  handleFieldChangeClear("numeroDocumento", {
                    numeroDocumento: sanitized,
                  });
                }}
                onBlur={() => handleFieldBlur("numeroDocumento")}
                aria-invalid={
                  touched.numeroDocumento && fieldErrors.numeroDocumento
                    ? "true"
                    : "false"
                }
                aria-describedby={
                  fieldErrors.numeroDocumento ? `${baseId}-doc-err` : undefined
                }
                disabled={busy}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            {fieldErrors.numeroDocumento && (
              <small id={`${baseId}-doc-err`} role="alert" className={errClass}>
                {fieldErrors.numeroDocumento}
              </small>
            )}
          </div>

          {/* Celular obligatorio */}
          <div>
            <label htmlFor={`${baseId}-phone`} className={labelClass}>
              CELULAR
            </label>
            <div className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-[120px_minmax(0,1fr)]">
              <select
                id={`${baseId}-countryPrefix`}
                name="countryPrefix"
                aria-label="Código de país"
                value={countryPrefix}
                disabled={busy}
                onChange={(e) => {
                  const nextPrefix = e.target.value;
                  setCountryPrefix(nextPrefix);
                  handleFieldChangeClear("phone", {
                    countryPrefix: nextPrefix,
                  });
                }}
                className={`${inputClass} px-2 font-mono text-xs`}
              >
                {SUPPORTED_COUNTRY_DIAL_CODES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>

              <input
                ref={phoneRef}
                id={`${baseId}-phone`}
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                enterKeyHint="done"
                required
                placeholder={countryPrefix === "+51" ? "987654321" : "Número"}
                value={phone}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^\d+\s-]/g, "");
                  setPhone(val);
                  handleFieldChangeClear("phone", { phone: val });
                }}
                onBlur={() => handleFieldBlur("phone")}
                aria-invalid={
                  touched.phone && fieldErrors.phone ? "true" : "false"
                }
                aria-describedby={
                  fieldErrors.phone ? `${baseId}-phone-err` : undefined
                }
                disabled={busy}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            {fieldErrors.phone && (
              <small
                id={`${baseId}-phone-err`}
                role="alert"
                className={errClass}
              >
                {fieldErrors.phone}
              </small>
            )}
          </div>

          {/* Términos y privacidad */}
          <div>
            <label
              htmlFor={`${baseId}-acceptTerms`}
              className="text-ink-muted flex cursor-pointer items-start gap-2 py-1 text-[0.72rem] leading-snug"
            >
              <input
                ref={termsRef}
                id={`${baseId}-acceptTerms`}
                name="acceptTerms"
                type="checkbox"
                checked={acceptTerms}
                disabled={busy}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAcceptTerms(checked);
                  setTouched((prev) => ({ ...prev, acceptTerms: true }));
                  if (checked && fieldErrors.acceptTerms) {
                    setFieldErrors((prev) => {
                      const next = { ...prev };
                      delete next.acceptTerms;
                      return next;
                    });
                  }
                }}
                aria-invalid={
                  touched.acceptTerms && fieldErrors.acceptTerms
                    ? "true"
                    : "false"
                }
                aria-describedby={
                  fieldErrors.acceptTerms ? `${baseId}-terms-err` : undefined
                }
                className="accent-primary mt-0.5 h-4 w-4 shrink-0 cursor-pointer"
              />
              <span>
                Acepto los{" "}
                <Link
                  href="/terminos"
                  className="text-primary-ink focus-visible:outline-focus font-bold underline underline-offset-2 focus-visible:outline-2"
                >
                  Términos y condiciones
                </Link>{" "}
                y la{" "}
                <Link
                  href="/privacidad"
                  className="text-primary-ink focus-visible:outline-focus font-bold underline underline-offset-2 focus-visible:outline-2"
                >
                  Política de privacidad
                </Link>
                .
              </span>
            </label>
            {fieldErrors.acceptTerms && (
              <small
                id={`${baseId}-terms-err`}
                role="alert"
                className={errClass}
              >
                {fieldErrors.acceptTerms}
              </small>
            )}
          </div>

          <button
            type="submit"
            disabled={busy}
            className="bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline-focus mt-1 flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg text-[0.86rem] font-bold shadow-xs transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                <span>Guardando tus datos...</span>
              </>
            ) : (
              <>
                <span>
                  {isRegisterWizard
                    ? "Guardar y continuar"
                    : "Guardar y entrar a Accesos"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {/* Cancelar y usar otra cuenta (fuera del <form> para evitar formularios anidados) */}
        <div className="border-line border-t pt-2.5 text-center">
          <button
            type="button"
            disabled={busy}
            onClick={handleCancelAndSwitchAccount}
            className="text-ink-muted hover:text-danger focus-visible:outline-focus inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline-2 disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>
              {isCanceling
                ? "Cerrando sesión..."
                : "Cancelar y usar otra cuenta"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
