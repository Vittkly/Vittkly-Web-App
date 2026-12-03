import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { resolveUserOnboardingState } from "@/features/auth/services/oauth-onboarding.service";
import { CompletarDatosFlow } from "@/features/auth/components/CompletarDatosFlow";
import { getOrganizationOptions } from "@/features/tenants/services/tenants.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Completar datos | Vittkly",
  description: "Completa tu identidad para acceder a Vittkly SaaS",
};

interface CompletarDatosPageProps {
  searchParams: Promise<{
    from?: string;
    inv_expired?: string;
    inv_rejected?: string;
  }>;
}

export default async function CompletarDatosPage({
  searchParams,
}: CompletarDatosPageProps) {
  const [resolvedParams, state] = await Promise.all([
    searchParams,
    resolveUserOnboardingState({ markExpired: true }),
  ]);

  if (state.kind === "unauthenticated") {
    redirect("/login");
  }

  if (state.kind === "pending_oauth_invitation") {
    redirect(
      `/activar-invitacion?invitacion=${encodeURIComponent(state.primaryInvitationId)}`,
    );
  }

  const from = resolvedParams.from === "register" ? "register" : "login";

  if (state.kind === "complete") {
    if (from === "register") {
      const { totalActiveCount } = await getOrganizationOptions();
      if (totalActiveCount === 0) {
        return (
          <CompletarDatosFlow
            userEmail={state.user.email}
            initialFirstName={state.user.firstName}
            initialLastName={state.user.lastName}
            from="register"
            initialStep={2}
          />
        );
      }
    }
    redirect("/accesos/auto");
  }

  const expiredCompanies =
    state.kind === "incomplete_profile"
      ? state.expiredInvitationCompanyNames
      : [];

  return (
    <CompletarDatosFlow
      userEmail={state.user.email}
      initialFirstName={state.user.firstName}
      initialLastName={state.user.lastName}
      from={from}
      initialStep={1}
      invExpired={
        resolvedParams.inv_expired === "1" || expiredCompanies.length > 0
      }
      invRejected={resolvedParams.inv_rejected === "1"}
      expiredCompanies={expiredCompanies}
    />
  );
}
