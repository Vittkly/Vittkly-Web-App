"use server";

import { revalidatePath } from "next/cache";
import {
  ClientDirectoryFiltersSchema,
  UpdateClientManualSegmentSchema,
  type ClientDirectoryFilters,
  type ResolvedClientSegment,
  type UpdateClientManualSegmentInput,
} from "@vittkly/shared";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import {
  listClientsWithSegments,
  recalculateCompanyClientSegments,
  updateClientManualSegment,
  type ClientDirectorySegmentsBundle,
} from "../services/clients.repository";

export type ClientProfileActionErrorCode =
  "UNAUTHORIZED" | "FORBIDDEN" | "VALIDATION_ERROR" | "INTERNAL_ERROR";

export type UpdateClientManualSegmentResult =
  | { ok: true; segment: ResolvedClientSegment }
  | { ok: false; code: ClientProfileActionErrorCode; error: string };

export type RecalculateClientSegmentsResult =
  | { ok: true; evaluatedCount: number; updatedCount: number }
  | { ok: false; code: ClientProfileActionErrorCode; error: string };

export type LoadClientsDirectoryPageResult =
  | { ok: true; data: ClientDirectorySegmentsBundle }
  | { ok: false; code: ClientProfileActionErrorCode; error: string };

async function assertClientsModuleAccess(): Promise<
  | { ok: true; userId: string; empresaId: string }
  | { ok: false; code: "UNAUTHORIZED" | "FORBIDDEN"; error: string }
> {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      error: "Tu sesión expiró. Vuelve a iniciar sesión para continuar.",
    };
  }

  const context = await getDashboardContext(active.id);
  const hasAccess =
    Boolean(context?.allowedModules.includes("clientes")) ||
    Boolean(context?.canAccessConfig);

  if (!hasAccess) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Sin permiso para gestionar clientes.",
    };
  }

  return { ok: true, userId, empresaId: active.id };
}

export async function updateClientManualSegmentAction(
  input: UpdateClientManualSegmentInput,
): Promise<UpdateClientManualSegmentResult> {
  const access = await assertClientsModuleAccess();
  if (!access.ok) return access;

  const parsed = UpdateClientManualSegmentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsed.error.issues[0]?.message ||
        "Los datos del segmento no son válidos.",
    };
  }

  try {
    const segment = await updateClientManualSegment(
      access.empresaId,
      parsed.data.clientId,
      access.userId,
      parsed.data.segmentoManual,
    );

    revalidatePath("/dashboard/clientes");
    revalidatePath(`/dashboard/clientes/${parsed.data.clientId}`);

    return { ok: true, segment };
  } catch (err) {
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        err instanceof Error
          ? err.message
          : "No se pudo guardar el segmento del cliente.",
    };
  }
}

export async function recalculateClientSegmentsAction(): Promise<RecalculateClientSegmentsResult> {
  const access = await assertClientsModuleAccess();
  if (!access.ok) return access;

  try {
    const result = await recalculateCompanyClientSegments(access.empresaId);
    revalidatePath("/dashboard/clientes");
    return { ok: true, ...result };
  } catch (err) {
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        err instanceof Error
          ? err.message
          : "No se pudieron recalcular los segmentos.",
    };
  }
}

export async function loadClientsDirectoryPageAction(
  input: Partial<ClientDirectoryFilters>,
): Promise<LoadClientsDirectoryPageResult> {
  const access = await assertClientsModuleAccess();
  if (!access.ok) return access;

  const parsed = ClientDirectoryFiltersSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsed.error.issues[0]?.message ||
        "Los filtros de búsqueda no son válidos.",
    };
  }

  try {
    const data = await listClientsWithSegments(access.empresaId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        err instanceof Error
          ? err.message
          : "No se pudo cargar la lista de clientes.",
    };
  }
}
