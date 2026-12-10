"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function Verificar2FAPage() {
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const init = async () => {
      try {
        const supabase = createClient();
        const { data: aalData } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aalData?.currentLevel === "aal2") {
          router.replace("/accesos");
          return;
        }
        const { data: factorsData } = await supabase.auth.mfa.listFactors();
        const verifiedTotp = (factorsData?.totp ?? []).find(
          (f) => f.status === "verified",
        );
        if (!verifiedTotp) {
          router.replace("/accesos");
          return;
        }
        setFactorId(verifiedTotp.id);
      } catch (err) {
        console.error("[Verificar2FAPage] Error cargando MFA:", err);
        setError("No se pudo verificar tu estado de 2FA.");
      } finally {
        setLoading(false);
      }
    };
    void init();
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId) return;
    const cleanCode = code.replace(/\D/g, "");
    if (cleanCode.length !== 6) {
      setError("Ingresa el código de 6 dígitos.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: verifyErr } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: cleanCode,
      });
      if (verifyErr) {
        setError("Código incorrecto o expirado.");
        setSubmitting(false);
        return;
      }
      router.replace("/accesos");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error verificando el código.",
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-surface-sunken flex min-h-screen items-center justify-center p-4">
      <div className="bg-surface-raised border-line w-full max-w-sm space-y-5 rounded-2xl border p-6">
        <div className="space-y-1.5 text-center">
          <div className="bg-primary/10 text-primary mx-auto flex h-11 w-11 items-center justify-center rounded-full">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-ink text-lg font-bold">
            Verificación en 2 pasos
          </h1>
          <p className="text-ink-muted text-xs">
            Ingresa el código de 6 dígitos de tu aplicación de autenticación.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-ink-muted text-center text-xs">Cargando...</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="000000"
              className="border-line bg-surface-sunken text-ink focus:border-primary w-full rounded-lg border px-4 py-3 text-center font-mono text-lg tracking-[0.4em] focus:outline-none"
            />
            <button
              type="submit"
              disabled={submitting || code.length !== 6}
              className="bg-primary text-surface-sunken w-full cursor-pointer rounded-lg py-2.5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Verificando..." : "Verificar e ingresar"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
