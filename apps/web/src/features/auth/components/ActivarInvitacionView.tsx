"use client";

import React, {
  useState,
  useTransition,
  useEffect,
  useId,
  useRef,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  Mail,
  Smartphone,
  Lock,
  Eye,
  EyeOff,
  Building2,
  RefreshCw,
  KeyRound,
  UserCheck,
  LogOut,
  X,
} from "lucide-react";
import {
  evaluatePasswordStrength,
  oauthInvitationActivationSchema,
  SUPPORTED_COUNTRY_DIAL_CODES,
} from "@vittkly/shared";
import { CompanyAvatar } from "@/components/brand/CompanyAvatar";
import { AuthCard } from "./AuthCard";
import type { InvitationVerificationStatus } from "../services/invitacion-activation.service";
import {
  enviarOtpActivacionAction,
  verificarOtpActivacionAction,
  completarActivacionAction,
  completarActivacionOAuthAction,
  rechazarInvitacionOAuthAction,
} from "../actions/activar-invitacion.actions";
import { cancelIncompleteOAuthAccountAction } from "../actions/oauth-onboarding.actions";
import { maskContact, type OtpChannel } from "../utils/contact-mask";
import { splitPhoneForInput } from "../utils/phone-split";

interface ActivarInvitacionViewProps {
  initialStatus: InvitationVerificationStatus;
  token: string;
  invitacionId?: string;
}

export function ActivarInvitacionView({
  initialStatus,
  token,
  invitacionId,
}: ActivarInvitacionViewProps) {
  const router = useRouter();
  const baseId = useId();

  // Estados del wizard para 'nueva_cuenta' y 'oauth_nueva_cuenta'
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedChannel, setSelectedChannel] = useState<OtpChannel>("correo");
  const [maskedDestination, setMaskedDestination] = useState<string>("");
  const [otpCode, setOtpCode] = useState<string>("");
  const [fullName, setFullName] = useState<string>(
    initialStatus.status === "valid"
      ? `${initialStatus.invitation.nombres ?? ""} ${initialStatus.invitation.apellidos ?? ""}`.trim()
      : "",
  );

  // Estados editables específicos para 'oauth_nueva_cuenta'
  const initialPhoneSplit = splitPhoneForInput(
    initialStatus.status === "valid" ? initialStatus.invitation.celular : null,
  );
  const [oauthFirstName, setOauthFirstName] = useState<string>(
    initialStatus.status === "valid"
      ? (initialStatus.invitation.nombres ?? "").trim()
      : "",
  );
  const [oauthLastName, setOauthLastName] = useState<string>(
    initialStatus.status === "valid"
      ? (initialStatus.invitation.apellidos ?? "").trim()
      : "",
  );
  const [oauthCountryPrefix, setOauthCountryPrefix] = useState<string>(
    initialPhoneSplit.countryPrefix,
  );
  const [oauthPhone, setOauthPhone] = useState<string>(
    initialPhoneSplit.localPhone,
  );
  const [isRejectingOAuth, setIsRejectingOAuth] = useState<boolean>(false);
  const [rejectReason, setRejectReason] = useState<string>("");

  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showConfirmPassword, setShowConfirmPassword] =
    useState<boolean>(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [oauthFieldErrors, setOauthFieldErrors] = useState<
    Record<string, string>
  >({});
  const [resendCooldown, setResendCooldown] = useState<number>(0);
  const [isPending, startTransition] = useTransition();
  const [isCanceling, startCancelTransition] = useTransition();

  const oauthFirstNameRef = useRef<HTMLInputElement>(null);
  const oauthLastNameRef = useRef<HTMLInputElement>(null);
  const oauthPhoneRef = useRef<HTMLInputElement>(null);
  const oauthPasswordRef = useRef<HTMLInputElement>(null);
  const oauthConfirmRef = useRef<HTMLInputElement>(null);

  // Temporizador para el reenvío de OTP
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  const handleCancelAndSwitchAccount = () => {
    startCancelTransition(async () => {
      try {
        await cancelIncompleteOAuthAccountAction();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (!msg.includes("NEXT_REDIRECT")) {
          setErrorMessage("No se pudo cerrar la sesión. Intenta nuevamente.");
        }
      }
    });
  };

  // Manejo de Caso 1: Invitación Inválida o Expirada
  if (initialStatus.status === "invalid_or_expired") {
    const isExpired = initialStatus.reason === "expired";
    const isUsed = initialStatus.reason === "already_used";

    return (
      <AuthCard showLogo>
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="bg-warning/15 text-warning border-warning/30 flex h-12 w-12 items-center justify-center rounded-full border">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-ink text-lg font-bold">
            {isExpired
              ? "Esta invitación ha vencido"
              : isUsed
                ? "Esta invitación ya fue utilizada"
                : "Enlace de invitación no disponible"}
          </h2>
          <p className="text-ink-muted text-xs leading-relaxed">
            {isExpired
              ? "Los enlaces de invitación tienen una validez máxima de 7 días. Solicita al administrador de la empresa que te reenvíe una nueva invitación."
              : isUsed
                ? "Este acceso ya fue activado previamente. Si ya tienes tu contraseña, puedes iniciar sesión directamente."
                : "El token proporcionado no existe o no se encuentra activo en el sistema."}
          </p>

          <div className="mt-4 w-full">
            <Link
              href="/login"
              className="bg-primary text-on-primary hover:bg-primary-hover flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 py-2 text-xs font-bold transition-colors"
            >
              Ir a Iniciar Sesión
            </Link>
          </div>
        </div>
      </AuthCard>
    );
  }

  // Manejo de Caso 1B: Invitación OAuth vencida para usuario autenticado sin perfil
  if (initialStatus.status === "oauth_expired") {
    return (
      <AuthCard showLogo>
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="bg-warning-soft text-warning-ink border-warning/30 flex h-12 w-12 items-center justify-center rounded-full border">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-ink text-lg font-bold">
            Esta invitación ha vencido
          </h1>
          <p className="text-ink-muted text-xs leading-relaxed">
            La invitación enviada por{" "}
            <strong className="text-ink font-semibold">
              {initialStatus.empresaNombre}
            </strong>{" "}
            superó su plazo de vigencia. Completa tus datos personales para
            entrar a Accesos a empresa y pedir que te envíen una nueva.
          </p>

          <div className="mt-3 flex w-full flex-col gap-2">
            <Link
              href="/completar-datos?inv_expired=1"
              className="bg-primary text-on-primary hover:bg-primary-hover flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors"
            >
              <span>Completar mis datos para continuar</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              disabled={isCanceling}
              onClick={handleCancelAndSwitchAccount}
              className="text-ink-muted hover:text-danger inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50"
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
      </AuthCard>
    );
  }

  const { invitation, tipo } = initialStatus;

  // Manejo de Caso 2: El usuario ya tiene una cuenta activa en Vittkly
  if (tipo === "cuenta_existente") {
    const userName =
      initialStatus.existingUserName ||
      `${invitation.nombres ?? ""} ${invitation.apellidos ?? ""}`.trim() ||
      "Colaborador";

    return (
      <AuthCard showLogo>
        <div className="flex flex-col gap-4">
          <div className="border-line flex items-center gap-2.5 border-b pb-2">
            <CompanyAvatar
              name={invitation.empresaNombre}
              menuIconUrl={invitation.empresaMenuIconUrl}
              logoUrl={invitation.empresaLogoUrl}
              brandColor={invitation.empresaBrandColor}
              size="lg"
              shape="rounded"
              className="bg-primary/10 text-primary border-primary/20"
              fallbackIcon={<Building2 className="h-5 w-5" />}
            />
            <div>
              <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
                Invitación recibida
              </p>
              <h2 className="text-ink text-sm font-bold">
                {invitation.empresaNombre}
              </h2>
            </div>
          </div>

          <div className="space-y-1">
            <h1 className="text-ink text-base font-bold">¡Hola, {userName}!</h1>
            <p className="text-ink-muted text-xs">
              Has sido invitado a formar parte del equipo con el perfil de{" "}
              <strong className="text-ink font-semibold">
                {invitation.perfilNombre}
              </strong>
              {invitation.cargo ? ` (${invitation.cargo})` : ""}.
            </p>
          </div>

          <div className="border-line bg-surface-sunken space-y-1.5 rounded-xl border p-3.5">
            <div className="text-ink flex items-center gap-2 text-xs font-bold">
              <UserCheck className="text-primary h-4 w-4 shrink-0" />
              <span>Ya tienes una cuenta registrada en Vittkly</span>
            </div>
            <p className="text-ink-muted text-[11px] leading-relaxed">
              {invitation.correo ? (
                <>
                  Detectamos que el correo{" "}
                  <strong className="text-ink font-mono">
                    {invitation.correo}
                  </strong>{" "}
                  ya cuenta con un usuario en la plataforma. Para responder a
                  esta invitación de manera segura, ingresa a tu pantalla de{" "}
                  <strong className="text-ink">Accesos a empresa</strong>.
                </>
              ) : (
                <>
                  Detectamos que tu documento ya cuenta con un usuario
                  registrado en la plataforma. Para responder a esta invitación
                  de manera segura, ingresa a tu pantalla de{" "}
                  <strong className="text-ink">Accesos a empresa</strong>.
                </>
              )}
            </p>
          </div>

          <div className="pt-2">
            {initialStatus.isAuthenticated ? (
              <Link
                href="/accesos"
                className="bg-primary text-on-primary hover:bg-primary-hover flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors"
              >
                <span>Ir a Accesos a empresa</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link
                href={`/login?redirectTo=/accesos&email=${encodeURIComponent(invitation.correo)}`}
                className="bg-primary text-on-primary hover:bg-primary-hover flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors"
              >
                <span>Iniciar sesión para responder</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      </AuthCard>
    );
  }

  const strength = evaluatePasswordStrength(password);

  // Manejo de Caso 2B: Usuario OAuth con invitación nueva_cuenta vinculada a su correo
  if (tipo === "oauth_nueva_cuenta") {
    const activeInvId = invitacionId || invitation.id;
    const busy = isPending || isCanceling;
    const accessScopeLabel =
      invitation.accesoWeb && invitation.accesoApp
        ? "Web y app"
        : invitation.accesoApp
          ? "Solo app"
          : "Solo web";

    const handleCompleteOAuthActivation = (e: React.FormEvent) => {
      e.preventDefault();
      setErrorMessage(null);

      const parsed = oauthInvitationActivationSchema.safeParse({
        firstName: oauthFirstName,
        lastName: oauthLastName,
        countryPrefix: oauthCountryPrefix,
        phone: oauthPhone,
        password,
        confirmPassword,
      });

      if (!parsed.success) {
        const errs: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
          const key = issue.path[0];
          if (typeof key === "string" && !errs[key]) {
            errs[key] = issue.message;
          }
        }
        setOauthFieldErrors(errs);
        setErrorMessage(
          parsed.error.issues[0]?.message ||
            "Verifica los datos ingresados antes de continuar.",
        );
        if (errs.firstName) oauthFirstNameRef.current?.focus();
        else if (errs.lastName) oauthLastNameRef.current?.focus();
        else if (errs.phone) oauthPhoneRef.current?.focus();
        else if (errs.password) oauthPasswordRef.current?.focus();
        else if (errs.confirmPassword) oauthConfirmRef.current?.focus();
        return;
      }

      setOauthFieldErrors({});
      startTransition(async () => {
        const res = await completarActivacionOAuthAction({
          invitacionId: activeInvId,
          firstName: oauthFirstName,
          lastName: oauthLastName,
          countryPrefix: oauthCountryPrefix,
          phone: oauthPhone,
          password,
          confirmPassword,
        });

        if (!res.success || !res.data) {
          setErrorMessage(
            res.error || "No se pudo completar la activación de tu cuenta.",
          );
          return;
        }

        router.push(res.data.redirectUrl);
        router.refresh();
      });
    };

    const handleConfirmRejectOAuth = () => {
      setErrorMessage(null);
      startTransition(async () => {
        const res = await rechazarInvitacionOAuthAction({
          invitacionId: activeInvId,
          motivo: rejectReason,
        });

        if (!res.success || !res.data) {
          setErrorMessage(res.error || "No se pudo rechazar la invitación.");
          return;
        }

        router.push(res.data.nextUrl);
        router.refresh();
      });
    };

    return (
      <AuthCard showLogo>
        <div className="flex flex-col gap-3.5">
          {/* Cabecera de empresa y perfil */}
          <div className="border-line flex items-center gap-2.5 border-b pb-2.5">
            <CompanyAvatar
              name={invitation.empresaNombre}
              menuIconUrl={invitation.empresaMenuIconUrl}
              logoUrl={invitation.empresaLogoUrl}
              brandColor={invitation.empresaBrandColor}
              size="lg"
              shape="rounded"
              className="bg-primary/10 text-primary border-primary/20"
              fallbackIcon={<Building2 className="h-5 w-5" />}
            />
            <div className="min-w-0 flex-1">
              <p className="text-ink-muted text-[10px] font-bold tracking-wider uppercase">
                Invitación de equipo
              </p>
              <h2 className="text-ink truncate text-xs font-bold">
                {invitation.empresaNombre}
              </h2>
              <p className="text-ink-muted truncate text-[11px]">
                {invitation.cargo
                  ? `${invitation.perfilNombre} · ${invitation.cargo}`
                  : invitation.perfilNombre}
              </p>
            </div>
            <span className="bg-primary-soft border-primary/20 text-primary-ink shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold">
              {accessScopeLabel}
            </span>
          </div>

          <div className="space-y-1">
            <h1 className="text-ink text-base font-bold">
              Acepta tu invitación y crea tu contraseña
            </h1>
            <p className="text-ink-muted text-xs leading-relaxed">
              Tu correo fue verificado con tu cuenta externa. Confirma tus datos
              personales y define una contraseña para completar tu acceso.
            </p>
          </div>

          {initialStatus.otherPendingInvitations.length > 0 && (
            <div
              role="status"
              className="border-primary/20 bg-primary-soft/50 text-ink rounded-xl border p-2.5 text-[11px] leading-relaxed"
            >
              Además tienes{" "}
              <strong>
                {initialStatus.otherPendingInvitations.length}{" "}
                {initialStatus.otherPendingInvitations.length === 1
                  ? "invitación pendiente"
                  : "invitaciones pendientes"}
              </strong>{" "}
              (
              {initialStatus.otherPendingInvitations
                .map((o) => o.empresaNombre)
                .join(", ")}
              ) que podrás aceptar o rechazar en{" "}
              <strong>Accesos a empresa</strong> luego de activar esta cuenta.
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="border-danger/30 bg-danger-soft text-danger-ink flex items-start gap-2 rounded-xl border p-3 text-xs font-semibold"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="leading-tight">{errorMessage}</span>
            </div>
          )}

          <form
            onSubmit={handleCompleteOAuthActivation}
            noValidate
            className="flex flex-col gap-3"
          >
            {/* Correo y Documento en solo lectura */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-ink-muted block text-[10px] font-bold tracking-wider uppercase">
                  Correo verificado
                </label>
                <div className="border-line bg-surface-sunken/80 text-ink-muted flex min-h-[40px] cursor-not-allowed items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium">
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate font-mono">
                    {invitation.correo}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-ink-muted block text-[10px] font-bold tracking-wider uppercase">
                  {invitation.tipoDocumento || "Documento"}
                </label>
                <div className="border-line bg-surface-sunken/80 text-ink-muted flex min-h-[40px] cursor-not-allowed items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium">
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate font-mono tabular-nums">
                    {invitation.numeroDocumento || "Registrado"}
                  </span>
                </div>
              </div>
            </div>
            <p className="text-ink-muted -mt-1.5 text-[11px] leading-snug">
              Si tu documento tiene un error, rechaza esta invitación para que
              el administrador la corrija.
            </p>

            {/* Nombres y Apellidos editables */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor={`${baseId}-oauth-firstName`}
                  className="text-ink-muted block text-[10px] font-bold tracking-wider uppercase"
                >
                  Nombres
                </label>
                <input
                  ref={oauthFirstNameRef}
                  id={`${baseId}-oauth-firstName`}
                  name="firstName"
                  type="text"
                  autoComplete="given-name"
                  required
                  disabled={busy}
                  value={oauthFirstName}
                  onChange={(e) => {
                    setOauthFirstName(e.target.value);
                    if (oauthFieldErrors.firstName) {
                      setOauthFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.firstName;
                        return next;
                      });
                    }
                  }}
                  aria-invalid={oauthFieldErrors.firstName ? "true" : "false"}
                  className="border-line bg-surface-sunken text-ink focus:border-primary min-h-[42px] w-full rounded-xl border px-3 py-2 text-xs focus:outline-none disabled:opacity-50"
                />
                {oauthFieldErrors.firstName && (
                  <small
                    role="alert"
                    className="text-danger-ink block text-[11px] font-semibold"
                  >
                    {oauthFieldErrors.firstName}
                  </small>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${baseId}-oauth-lastName`}
                  className="text-ink-muted block text-[10px] font-bold tracking-wider uppercase"
                >
                  Apellidos
                </label>
                <input
                  ref={oauthLastNameRef}
                  id={`${baseId}-oauth-lastName`}
                  name="lastName"
                  type="text"
                  autoComplete="family-name"
                  required
                  disabled={busy}
                  value={oauthLastName}
                  onChange={(e) => {
                    setOauthLastName(e.target.value);
                    if (oauthFieldErrors.lastName) {
                      setOauthFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.lastName;
                        return next;
                      });
                    }
                  }}
                  aria-invalid={oauthFieldErrors.lastName ? "true" : "false"}
                  className="border-line bg-surface-sunken text-ink focus:border-primary min-h-[42px] w-full rounded-xl border px-3 py-2 text-xs focus:outline-none disabled:opacity-50"
                />
                {oauthFieldErrors.lastName && (
                  <small
                    role="alert"
                    className="text-danger-ink block text-[11px] font-semibold"
                  >
                    {oauthFieldErrors.lastName}
                  </small>
                )}
              </div>
            </div>

            {/* Celular editable */}
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-oauth-phone`}
                className="text-ink-muted block text-[10px] font-bold tracking-wider uppercase"
              >
                Celular
              </label>
              <div className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-[120px_minmax(0,1fr)]">
                <select
                  id={`${baseId}-oauth-prefix`}
                  name="countryPrefix"
                  aria-label="Código de país"
                  value={oauthCountryPrefix}
                  disabled={busy}
                  onChange={(e) => setOauthCountryPrefix(e.target.value)}
                  className="border-line bg-surface-sunken text-ink focus:border-primary min-h-[42px] rounded-xl border px-2 font-mono text-xs focus:outline-none disabled:opacity-50"
                >
                  {SUPPORTED_COUNTRY_DIAL_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  ref={oauthPhoneRef}
                  id={`${baseId}-oauth-phone`}
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  required
                  disabled={busy}
                  value={oauthPhone}
                  onChange={(e) => {
                    setOauthPhone(e.target.value.replace(/[^\d+\s-]/g, ""));
                    if (oauthFieldErrors.phone) {
                      setOauthFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.phone;
                        return next;
                      });
                    }
                  }}
                  aria-invalid={oauthFieldErrors.phone ? "true" : "false"}
                  placeholder="987654321"
                  className="border-line bg-surface-sunken text-ink focus:border-primary min-h-[42px] w-full rounded-xl border px-3 py-2 font-mono text-xs tabular-nums focus:outline-none disabled:opacity-50"
                />
              </div>
              {oauthFieldErrors.phone && (
                <small
                  role="alert"
                  className="text-danger-ink block text-[11px] font-semibold"
                >
                  {oauthFieldErrors.phone}
                </small>
              )}
            </div>

            {/* Nueva contraseña */}
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-oauth-password`}
                className="text-ink-muted block text-[10px] font-bold tracking-wider uppercase"
              >
                Nueva contraseña
              </label>
              <div className="relative">
                <input
                  ref={oauthPasswordRef}
                  id={`${baseId}-oauth-password`}
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (oauthFieldErrors.password) {
                      setOauthFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.password;
                        return next;
                      });
                    }
                  }}
                  aria-invalid={oauthFieldErrors.password ? "true" : "false"}
                  required
                  disabled={busy}
                  placeholder="Mínimo 8 caracteres"
                  className="border-line bg-surface-sunken text-ink focus:border-primary min-h-[42px] w-full rounded-xl border px-3 py-2 pr-10 font-mono text-xs focus:outline-none disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={
                    showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                  }
                  className="text-ink-muted hover:text-ink absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer p-1"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Confirmar contraseña */}
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-oauth-confirmPassword`}
                className="text-ink-muted block text-[10px] font-bold tracking-wider uppercase"
              >
                Confirmar contraseña
              </label>
              <div className="relative">
                <input
                  ref={oauthConfirmRef}
                  id={`${baseId}-oauth-confirmPassword`}
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (oauthFieldErrors.confirmPassword) {
                      setOauthFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.confirmPassword;
                        return next;
                      });
                    }
                  }}
                  aria-invalid={
                    oauthFieldErrors.confirmPassword ? "true" : "false"
                  }
                  required
                  disabled={busy}
                  placeholder="Repite tu contraseña"
                  className="border-line bg-surface-sunken text-ink focus:border-primary min-h-[42px] w-full rounded-xl border px-3 py-2 pr-10 font-mono text-xs focus:outline-none disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-pressed={showConfirmPassword}
                  aria-label={
                    showConfirmPassword
                      ? "Ocultar confirmación"
                      : "Mostrar confirmación"
                  }
                  className="text-ink-muted hover:text-ink absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer p-1"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Reglas de seguridad oficiales (4/4 incluyendo símbolo) */}
            <div className="border-line bg-surface-sunken space-y-1 rounded-xl border p-2.5 text-[11px]">
              <div
                className={`flex items-center gap-1.5 ${
                  strength.minLength
                    ? "text-success-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Mínimo 8 caracteres</span>
              </div>
              <div
                className={`flex items-center gap-1.5 ${
                  strength.hasUppercase
                    ? "text-success-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Al menos una letra mayúscula</span>
              </div>
              <div
                className={`flex items-center gap-1.5 ${
                  strength.hasNumber
                    ? "text-success-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Al menos un número</span>
              </div>
              <div
                className={`flex items-center gap-1.5 ${
                  strength.hasSpecialChar
                    ? "text-success-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>Al menos un símbolo (! # $ %)</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="bg-primary text-on-primary hover:bg-primary-hover flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isPending ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Activando tu cuenta...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  <span>Aceptar invitación y activar cuenta</span>
                </>
              )}
            </button>
          </form>

          {/* Rechazar o cancelar fuera del <form> */}
          {!isRejectingOAuth ? (
            <div className="border-line flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setIsRejectingOAuth(true)}
                className="text-ink-muted hover:text-danger inline-flex min-h-[38px] cursor-pointer items-center gap-1 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                <span>Rechazar esta invitación</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleCancelAndSwitchAccount}
                className="text-ink-muted hover:text-ink inline-flex min-h-[38px] cursor-pointer items-center gap-1 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>
                  {isCanceling ? "Saliendo..." : "Cancelar y usar otra cuenta"}
                </span>
              </button>
            </div>
          ) : (
            <div className="border-line bg-surface-sunken space-y-2.5 rounded-xl border p-3">
              <label
                htmlFor={`${baseId}-reject-reason`}
                className="text-ink block text-xs font-semibold"
              >
                Motivo del rechazo (opcional)
              </label>
              <textarea
                id={`${baseId}-reject-reason`}
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                disabled={busy}
                placeholder="Ej. No reconozco esta empresa o mis datos son incorrectos"
                className="border-line bg-surface-raised text-ink placeholder:text-ink-muted focus:border-primary w-full rounded-lg border px-3 py-2 text-xs focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setIsRejectingOAuth(false)}
                  className="border-line text-ink-muted hover:text-ink min-h-[38px] cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold"
                >
                  Volver
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmRejectOAuth}
                  className="bg-danger text-on-primary min-h-[38px] cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  Confirmar rechazo
                </button>
              </div>
            </div>
          )}
        </div>
      </AuthCard>
    );
  }

  // Manejo de Caso 3: Usuario nuevo por enlace token (Flujo de 3 pasos)
  const handleSendOtp = () => {
    setErrorMessage(null);
    startTransition(async () => {
      const res = await enviarOtpActivacionAction({
        token,
        canal: selectedChannel,
      });

      if (!res.success || !res.data) {
        setErrorMessage(
          res.error || "No se pudo enviar el código. Inténtalo nuevamente.",
        );
        return;
      }

      setMaskedDestination(res.data.destinoEnmascarado);
      setResendCooldown(60);
      setStep(2);
    });
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!otpCode || otpCode.trim().length !== 6) {
      setErrorMessage("Ingresa el código numérico completo de 6 dígitos.");
      return;
    }

    startTransition(async () => {
      const res = await verificarOtpActivacionAction({
        token,
        canal: selectedChannel,
        code: otpCode,
      });

      if (!res.success) {
        setErrorMessage(res.error || "Código incorrecto.");
        return;
      }

      setStep(3);
    });
  };

  const handleCompleteActivation = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!fullName.trim()) {
      setErrorMessage("Ingresa tu nombre completo.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Las contraseñas no coinciden.");
      return;
    }

    startTransition(async () => {
      const res = await completarActivacionAction({
        token,
        fullName,
        password,
        confirmPassword,
      });

      if (!res.success || !res.data) {
        setErrorMessage(
          res.error || "No se pudo completar la activación. Revisa los datos.",
        );
        return;
      }

      router.push(res.data.redirectUrl);
    });
  };

  return (
    <AuthCard showLogo>
      <div className="flex flex-col gap-4">
        {/* Cabecera de la empresa */}
        <div className="border-line flex items-center gap-2.5 border-b pb-2">
          <CompanyAvatar
            name={invitation.empresaNombre}
            menuIconUrl={invitation.empresaMenuIconUrl}
            logoUrl={invitation.empresaLogoUrl}
            brandColor={invitation.empresaBrandColor}
            size="lg"
            shape="rounded"
            className="bg-primary/10 text-primary border-primary/20"
            fallbackIcon={<Building2 className="h-5 w-5" />}
          />
          <div className="min-w-0 flex-1">
            <p className="text-ink-muted text-[10px] font-bold tracking-wider uppercase">
              Invitación de equipo
            </p>
            <h2 className="text-ink truncate text-xs font-bold">
              {invitation.empresaNombre}
            </h2>
          </div>
          <span className="bg-primary/10 border-primary/20 text-primary shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold">
            {invitation.perfilNombre}
          </span>
        </div>

        {/* Barra de progreso de 3 pasos */}
        <div className="flex flex-col gap-1.5">
          <div className="text-ink-muted flex items-center justify-between text-[10px] font-bold tracking-wider uppercase">
            <span>
              {step === 1 && "Paso 1 de 3 · Canal de verificación"}
              {step === 2 && "Paso 2 de 3 · Código de seguridad"}
              {step === 3 && "Paso 3 de 3 · Tu contraseña"}
            </span>
            <span className="text-primary font-mono">{step}/3</span>
          </div>
          <div className="grid h-1 grid-cols-3 gap-1.5">
            <div
              className={`rounded-full transition-colors ${
                step >= 1 ? "bg-primary" : "bg-line"
              }`}
            />
            <div
              className={`rounded-full transition-colors ${
                step >= 2 ? "bg-primary" : "bg-line"
              }`}
            />
            <div
              className={`rounded-full transition-colors ${
                step >= 3 ? "bg-primary" : "bg-line"
              }`}
            />
          </div>
        </div>

        {/* Mensaje de Error Global */}
        {errorMessage && (
          <div
            role="alert"
            className="border-danger/30 bg-danger-soft text-danger-ink flex items-start gap-2 rounded-xl border p-3 text-xs font-medium"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="leading-tight">{errorMessage}</span>
          </div>
        )}

        {/* PASO 1: Selección de canal de verificación */}
        {step === 1 && (
          <div className="flex flex-col gap-4">
            <div className="space-y-1">
              <h1 className="text-ink text-base font-bold">
                Te damos la bienvenida a Vittkly
              </h1>
              <p className="text-ink-muted text-xs leading-relaxed">
                Para confirmar tu acceso a{" "}
                <strong className="text-ink font-semibold">
                  {invitation.empresaNombre}
                </strong>
                , te enviaremos un código de seguridad de 6 dígitos.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
                Elige dónde recibir tu código:
              </label>

              {/* Opción Correo */}
              <button
                type="button"
                onClick={() => setSelectedChannel("correo")}
                className={`flex w-full cursor-pointer items-center justify-between rounded-xl border p-3 text-left transition-colors ${
                  selectedChannel === "correo"
                    ? "border-primary bg-primary/5 text-ink"
                    : "border-line bg-surface hover:bg-surface-sunken text-ink-muted"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Mail
                    className={`h-4 w-4 shrink-0 ${
                      selectedChannel === "correo"
                        ? "text-primary"
                        : "text-ink-muted"
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-ink text-xs font-bold">
                      Correo electrónico
                    </p>
                    <p className="text-ink-muted truncate font-mono text-[11px]">
                      {maskContact(invitation.correo, "correo")}
                    </p>
                  </div>
                </div>
                <div
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                    selectedChannel === "correo"
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line"
                  }`}
                >
                  {selectedChannel === "correo" && (
                    <div className="bg-on-primary h-1.5 w-1.5 rounded-full" />
                  )}
                </div>
              </button>

              {/* Opción Celular (si está registrado) */}
              {invitation.celular && (
                <button
                  type="button"
                  onClick={() => setSelectedChannel("celular")}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl border p-3 text-left transition-colors ${
                    selectedChannel === "celular"
                      ? "border-primary bg-primary/5 text-ink"
                      : "border-line bg-surface hover:bg-surface-sunken text-ink-muted"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Smartphone
                      className={`h-4 w-4 shrink-0 ${
                        selectedChannel === "celular"
                          ? "text-primary"
                          : "text-ink-muted"
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-ink text-xs font-bold">
                        Celular (WhatsApp / SMS)
                      </p>
                      <p className="text-ink-muted truncate font-mono text-[11px]">
                        {maskContact(invitation.celular, "celular")}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      selectedChannel === "celular"
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line"
                    }`}
                  >
                    {selectedChannel === "celular" && (
                      <div className="bg-on-primary h-1.5 w-1.5 rounded-full" />
                    )}
                  </div>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleSendOtp}
              disabled={isPending}
              className="bg-primary text-on-primary hover:bg-primary-hover flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isPending ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Enviando código...</span>
                </>
              ) : (
                <>
                  <span>Enviar código de confirmación</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        )}

        {/* PASO 2: Ingreso y verificación de código OTP */}
        {step === 2 && (
          <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
            <div className="space-y-1">
              <h1 className="text-ink text-base font-bold">
                Ingresa tu código de 6 dígitos
              </h1>
              <p className="text-ink-muted text-xs leading-relaxed">
                Enviamos un código de seguridad a tu{" "}
                <span className="text-ink font-semibold">
                  {selectedChannel === "correo" ? "correo" : "celular"}
                </span>
                :{" "}
                <strong className="text-ink font-mono">
                  {maskedDestination ||
                    maskContact(
                      selectedChannel === "correo"
                        ? invitation.correo
                        : invitation.celular || "",
                      selectedChannel,
                    )}
                </strong>
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor={`${baseId}-token-otp`}
                className="text-ink-muted text-[11px] font-bold tracking-wider uppercase"
              >
                Código de verificación (OTP)
              </label>
              <input
                id={`${baseId}-token-otp`}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                value={otpCode}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, "");
                  setOtpCode(val);
                }}
                autoFocus
                placeholder="••••••"
                className="border-line bg-surface-sunken text-ink focus:border-primary focus:ring-primary w-full rounded-xl border px-4 py-3 text-center font-mono text-2xl font-bold tracking-widest tabular-nums focus:ring-1 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isPending || otpCode.length !== 6}
              className="bg-primary text-on-primary hover:bg-primary-hover flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isPending ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Verificando...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>Verificar código</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-ink-muted hover:text-ink cursor-pointer text-[11px] hover:underline"
              >
                ← Cambiar canal
              </button>

              <button
                type="button"
                onClick={handleSendOtp}
                disabled={resendCooldown > 0 || isPending}
                className="text-primary cursor-pointer text-[11px] font-bold hover:underline disabled:no-underline disabled:opacity-50"
              >
                {resendCooldown > 0
                  ? `Reenviar en ${resendCooldown}s`
                  : "Reenviar código"}
              </button>
            </div>
          </form>
        )}

        {/* PASO 3: Creación de Contraseña */}
        {step === 3 && (
          <form
            onSubmit={handleCompleteActivation}
            className="flex flex-col gap-4"
          >
            <div className="space-y-1">
              <h1 className="text-ink text-base font-bold">
                Configura tu contraseña
              </h1>
              <p className="text-ink-muted text-xs">
                Tu identidad ha sido verificada con éxito. Define tu clave para
                iniciar sesión en Vittkly.
              </p>
            </div>

            {/* Correo bloqueado/solo lectura */}
            <div className="space-y-1">
              <label className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
                Correo de acceso
              </label>
              <div className="border-line bg-surface-sunken/80 text-ink-muted flex cursor-not-allowed items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium">
                <Lock className="text-ink-muted h-3.5 w-3.5 shrink-0" />
                <span className="truncate font-mono">{invitation.correo}</span>
              </div>
            </div>

            {/* Nombre completo */}
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-token-fullName`}
                className="text-ink-muted text-[11px] font-bold tracking-wider uppercase"
              >
                Tu nombre completo
              </label>
              <input
                id={`${baseId}-token-fullName`}
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                placeholder="Nombre y Apellido"
                className="border-line bg-surface-sunken text-ink focus:border-primary focus:ring-primary w-full rounded-xl border px-3 py-2 text-xs focus:ring-1 focus:outline-none"
              />
            </div>

            {/* Nueva contraseña */}
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-token-password`}
                className="text-ink-muted text-[11px] font-bold tracking-wider uppercase"
              >
                Nueva contraseña
              </label>
              <div className="relative">
                <input
                  id={`${baseId}-token-password`}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="Mínimo 8 caracteres"
                  className="border-line bg-surface-sunken text-ink focus:border-primary focus:ring-primary w-full rounded-xl border px-3 py-2 pr-9 font-mono text-xs focus:ring-1 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  className="text-ink-muted hover:text-ink absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer"
                  aria-label="Ver u ocultar contraseña"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Confirmar contraseña */}
            <div className="space-y-1">
              <label
                htmlFor={`${baseId}-token-confirmPassword`}
                className="text-ink-muted text-[11px] font-bold tracking-wider uppercase"
              >
                Confirmar contraseña
              </label>
              <div className="relative">
                <input
                  id={`${baseId}-token-confirmPassword`}
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  placeholder="Repite la contraseña"
                  className="border-line bg-surface-sunken text-ink focus:border-primary focus:ring-primary w-full rounded-xl border px-3 py-2 pr-9 font-mono text-xs focus:ring-1 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-pressed={showConfirmPassword}
                  className="text-ink-muted hover:text-ink absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer"
                  aria-label="Ver u ocultar confirmación de contraseña"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Checklist de requisitos de seguridad (alineado con passwordSchema) */}
            <div className="border-line bg-surface-sunken space-y-1 rounded-xl border p-2.5 text-[11px]">
              <div
                className={`flex items-center gap-1.5 ${
                  strength.minLength
                    ? "text-success-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Mínimo 8 caracteres</span>
              </div>
              <div
                className={`flex items-center gap-1.5 ${
                  strength.hasUppercase
                    ? "text-success-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Al menos una letra mayúscula</span>
              </div>
              <div
                className={`flex items-center gap-1.5 ${
                  strength.hasNumber
                    ? "text-success-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Al menos un número</span>
              </div>
              <div
                className={`flex items-center gap-1.5 ${
                  strength.hasSpecialChar
                    ? "text-success-ink font-semibold"
                    : "text-ink-muted"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Al menos un símbolo (! # $ %)</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={
                isPending ||
                !strength.isValid ||
                password !== confirmPassword ||
                !fullName.trim()
              }
              className="bg-primary text-on-primary hover:bg-primary-hover flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors disabled:opacity-50"
            >
              {isPending ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Activando tu cuenta...</span>
                </>
              ) : (
                <>
                  <KeyRound className="h-4 w-4" />
                  <span>Activar mi cuenta y entrar</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </AuthCard>
  );
}
