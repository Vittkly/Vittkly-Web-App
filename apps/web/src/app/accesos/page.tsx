import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { resolveUserOnboardingState } from "@/features/auth/services/oauth-onboarding.service";
import {
  getMisAccesos,
  getOrganizationOptions,
} from "@/features/tenants/services/tenants.service";
import { ACTIVE_ORG_COOKIE } from "@/features/tenants/types/tenants.types";
import { AccesosEmpresaView } from "@/features/tenants/components/AccesosEmpresaView";

export const dynamic = "force-dynamic";

interface AccesosPageProps {
  searchParams?: Promise<{ stay?: string | string[] }>;
}

export default async function AccesosPage({ searchParams }: AccesosPageProps) {
  const [
    { userId, organizations, lastOrganizationId },
    onboarding,
    cookieStore,
    resolvedSearchParams,
  ] = await Promise.all([
    getOrganizationOptions(),
    resolveUserOnboardingState({ markExpired: true }),
    cookies(),
    searchParams ?? Promise.resolve<{ stay?: string | string[] }>({}),
  ]);

  if (!userId || onboarding.kind === "unauthenticated") redirect("/login");

  if (onboarding.kind === "pending_oauth_invitation") {
    redirect(
      `/activar-invitacion?invitacion=${encodeURIComponent(onboarding.primaryInvitationId)}`,
    );
  }

  if (onboarding.kind === "incomplete_profile" || onboarding.kind === "staff") {
    redirect("/completar-datos");
  }

  const stayParam = resolvedSearchParams.stay;
  const shouldStay = Array.isArray(stayParam)
    ? stayParam.includes("1")
    : stayParam === "1";

  const hasActiveCookie = Boolean(cookieStore.get(ACTIVE_ORG_COOKIE)?.value);
  if (
    !shouldStay &&
    !hasActiveCookie &&
    (organizations.length === 1 || Boolean(lastOrganizationId))
  ) {
    redirect("/accesos/auto");
  }

  const data = await getMisAccesos();
  if (!data) redirect("/login");

  return <AccesosEmpresaView data={data} />;
}
