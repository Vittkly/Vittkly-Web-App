import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  getAuthenticatedOAuthInvitation,
  getInvitationByToken,
} from "@/features/auth/services/invitacion-activation.service";
import { ActivarInvitacionView } from "@/features/auth/components/ActivarInvitacionView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Activar Invitación | Vittkly",
  description: "Activa tu cuenta de acceso a la empresa en Vittkly SaaS",
};

interface ActivarInvitacionPageProps {
  searchParams: Promise<{
    token?: string;
    invitacion?: string;
  }>;
}

export default async function ActivarInvitacionPage({
  searchParams,
}: ActivarInvitacionPageProps) {
  const resolvedParams = await searchParams;
  const invitacionId = resolvedParams.invitacion?.trim() ?? "";

  if (invitacionId) {
    const oauthStatus = await getAuthenticatedOAuthInvitation(invitacionId);
    if (oauthStatus.status === "requires_login") {
      redirect("/login");
    }
    if (oauthStatus.status === "already_completed") {
      redirect("/accesos");
    }
    return (
      <ActivarInvitacionView
        initialStatus={oauthStatus}
        token=""
        invitacionId={invitacionId}
      />
    );
  }

  const token = resolvedParams.token ?? "";
  const initialStatus = await getInvitationByToken(token);

  return <ActivarInvitacionView initialStatus={initialStatus} token={token} />;
}
