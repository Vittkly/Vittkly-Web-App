import { NextResponse, type NextRequest } from "next/server";
import { resolvePostAuthDestination } from "@/features/auth/services/oauth-onboarding.service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const target = await resolvePostAuthDestination({ next: "/accesos/auto" });
  return NextResponse.redirect(new URL(target, request.url));
}
