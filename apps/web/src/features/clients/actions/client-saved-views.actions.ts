"use server";

import { CLIENT_SEGMENT_KEYS } from "@vittkly/shared";
import { z } from "zod";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import { DEFAULT_CLIENT_ADVANCED_FILTERS } from "../constants/client-directory.constants";
import {
  createClientSavedView,
  deleteClientSavedView,
  listClientSavedViews,
} from "../services/client-saved-views.repository";
import type {
  ClientSavedView,
  ClientSavedViewFilters,
} from "../types/client-directory.types";

const SavedViewNameSchema = z
  .string()
  .trim()
  .min(1, "Escribe un nombre para la vista.")
  .max(40, "El nombre de la vista no puede superar 40 caracteres.");

const SavedViewIdSchema = z.string().uuid("Identificador de vista inválido.");

const AdvancedFiltersSchema = z
  .object({
    originCode: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .default(DEFAULT_CLIENT_ADVANCED_FILTERS.originCode),
    phoneFilter: z
      .enum(["all", "with_phone", "without_phone"])
      .default(DEFAULT_CLIENT_ADVANCED_FILTERS.phoneFilter),
    serviceFilter: z
      .enum(["all", "with_services", "without_services"])
      .default(DEFAULT_CLIENT_ADVANCED_FILTERS.serviceFilter),
    personTypeFilter: z
      .enum(["all", "persona", "empresa"])
      .optional()
      .default("all"),
    districtFilter: z.string().trim().min(1).max(120).optional().default("all"),
    missingDataFilter: z
      .enum([
        "all",
        "sin_telefono",
        "sin_documento",
        "sin_correo",
        "sin_distrito",
      ])
      .optional()
      .default("all"),
  })
  .strict();

const SavedViewFiltersSchema = z
  .object({
    search: z.string().max(120).default(""),
    segmentTab: z
      .enum(["all", ...CLIENT_SEGMENT_KEYS, "with_services", "direct"])
      .default("all"),
    sortPreset: z.string().trim().min(1).max(64).default("fullName:asc"),
    advancedFilters: AdvancedFiltersSchema.default({
      ...DEFAULT_CLIENT_ADVANCED_FILTERS,
      personTypeFilter: "all",
      districtFilter: "all",
      missingDataFilter: "all",
    }),
  })
  .strict();

const CreateSavedViewInputSchema = z.object({
  nombre: SavedViewNameSchema,
  filtros: SavedViewFiltersSchema,
});

async function resolveSessionContext(): Promise<
  | { ok: true; empresaId: string; usuarioId: string }
  | { ok: false; error: string }
> {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return {
      ok: false,
      error: "No hay una empresa activa seleccionada en la sesión actual.",
    };
  }
  const context = await getDashboardContext(active.id);
  const hasPermission =
    Boolean(context?.allowedModules.includes("clientes")) ||
    Boolean(context?.canAccessConfig);
  if (!hasPermission) {
    return {
      ok: false,
      error: "Sin permiso para gestionar vistas de clientes.",
    };
  }
  return { ok: true, empresaId: active.id, usuarioId: userId };
}

export async function listClientSavedViewsAction(): Promise<
  { ok: true; data: ClientSavedView[] } | { ok: false; error: string }
> {
  const ctx = await resolveSessionContext();
  if (!ctx.ok) return ctx;

  try {
    const data = await listClientSavedViews(ctx.empresaId, ctx.usuarioId);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "No se pudieron cargar las vistas guardadas.",
    };
  }
}

export async function createClientSavedViewAction(input: {
  nombre: string;
  filtros: ClientSavedViewFilters;
}): Promise<
  { ok: true; data: ClientSavedView } | { ok: false; error: string }
> {
  const ctx = await resolveSessionContext();
  if (!ctx.ok) return ctx;

  const parsed = CreateSavedViewInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Datos de vista guardada inválidos.",
    };
  }

  try {
    const data = await createClientSavedView(
      ctx.empresaId,
      ctx.usuarioId,
      parsed.data.nombre,
      parsed.data.filtros,
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo guardar la vista personalizada.",
    };
  }
}

export async function deleteClientSavedViewAction(
  viewId: string,
): Promise<{ ok: true; data: { id: string } } | { ok: false; error: string }> {
  const ctx = await resolveSessionContext();
  if (!ctx.ok) return ctx;

  const parsedId = SavedViewIdSchema.safeParse(viewId);
  if (!parsedId.success) {
    return {
      ok: false,
      error:
        parsedId.error.issues[0]?.message ?? "Identificador de vista inválido.",
    };
  }

  try {
    await deleteClientSavedView(ctx.empresaId, ctx.usuarioId, parsedId.data);
    return { ok: true, data: { id: parsedId.data } };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo eliminar la vista guardada.",
    };
  }
}
