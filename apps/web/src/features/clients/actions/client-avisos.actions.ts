"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { composePhoneNumber, isValidMobileForWhatsApp } from "@vittkly/shared";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { canUserEditClients } from "../services/clients.repository";
import {
  getCrmAvisoQuickFixBundle,
  quickFixClientOriginInDb,
  quickFixClientPhoneInDb,
  quickFixObsoleteCatalogValueInDb,
  type CrmAvisoActionKind,
  type CrmAvisoAffectedClient,
  type CrmAvisoMeta,
  type CrmAvisoOption,
  type CrmAvisoQuickFixBundle,
  type CrmCatalogSection,
} from "../services/client-avisos.repository";

export type {
  CrmAvisoActionKind,
  CrmAvisoAffectedClient,
  CrmAvisoMeta,
  CrmAvisoOption,
  CrmAvisoQuickFixBundle,
  CrmCatalogSection,
};

const ActionKindSchema = z.enum([
  "crm_missing_phone",
  "crm_missing_origin",
  "crm_obsolete_catalog",
  "crm_at_risk",
]);

const CatalogSectionSchema = z.enum([
  "telefono",
  "correo",
  "direccion",
  "documento",
  "origen",
]);

const LoadMetaSchema = z
  .object({
    catalogSection: CatalogSectionSchema.optional(),
    obsoleteValue: z.string().trim().min(1).optional(),
    obsoleteLabel: z.string().trim().min(1).optional(),
  })
  .optional();

const QuickFixPhoneSchema = z.object({
  clienteId: z.string().uuid("Identificador de cliente inválido."),
  prefijo: z.string().trim().min(1).max(8),
  numeroLocal: z.string().trim().min(1).max(32),
});

const QuickFixOriginSchema = z.object({
  clienteId: z.string().uuid("Identificador de cliente inválido."),
  origenCodigo: z
    .string()
    .trim()
    .min(1, "Selecciona un origen válido.")
    .max(64),
});

const QuickFixObsoleteSchema = z.object({
  catalogSection: CatalogSectionSchema,
  oldValue: z.string().trim().min(1).max(120),
  newValue: z.string().trim().min(1, "Selecciona una opción activa.").max(120),
  clienteIds: z
    .array(z.string().uuid("Identificador de cliente inválido."))
    .min(1, "Selecciona al menos un cliente."),
});

export async function loadCrmAvisoQuickFixAction(
  kind: CrmAvisoActionKind,
  meta?: CrmAvisoMeta,
): Promise<
  { ok: true; data: CrmAvisoQuickFixBundle } | { ok: false; error: string }
> {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return {
      ok: false,
      error: "No hay una empresa activa seleccionada en la sesión actual.",
    };
  }

  const parsedKind = ActionKindSchema.safeParse(kind);
  const parsedMeta = LoadMetaSchema.safeParse(meta);
  if (!parsedKind.success || !parsedMeta.success) {
    return {
      ok: false,
      error: "Parámetros de aviso inválidos.",
    };
  }

  try {
    const data = await getCrmAvisoQuickFixBundle(
      active.id,
      parsedKind.data,
      parsedMeta.data,
    );
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo cargar la lista de clientes afectados.",
    };
  }
}

export async function quickFixClientPhoneAction(input: {
  clienteId: string;
  prefijo: string;
  numeroLocal: string;
}): Promise<{ ok: true; numero: string } | { ok: false; error: string }> {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return {
      ok: false,
      error: "No hay una empresa activa seleccionada en la sesión actual.",
    };
  }

  const canEdit = await canUserEditClients(active.id);
  if (!canEdit) {
    return {
      ok: false,
      error: "No tienes permisos para editar clientes en esta empresa.",
    };
  }

  const parsed = QuickFixPhoneSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos de teléfono inválidos.",
    };
  }

  const composed = composePhoneNumber(
    parsed.data.prefijo,
    parsed.data.numeroLocal,
  );
  if (!isValidMobileForWhatsApp(composed)) {
    return {
      ok: false,
      error: "Ingresa un número de celular válido para WhatsApp.",
    };
  }

  const result = await quickFixClientPhoneInDb(active.id, userId, parsed.data);
  if (result.ok) {
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/clientes");
    revalidatePath(`/dashboard/clientes/${parsed.data.clienteId}`);
  }
  return result;
}

export async function quickFixClientOriginAction(input: {
  clienteId: string;
  origenCodigo: string;
}): Promise<{ ok: true; origen: string } | { ok: false; error: string }> {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return {
      ok: false,
      error: "No hay una empresa activa seleccionada en la sesión actual.",
    };
  }

  const canEdit = await canUserEditClients(active.id);
  if (!canEdit) {
    return {
      ok: false,
      error: "No tienes permisos para editar clientes en esta empresa.",
    };
  }

  const parsed = QuickFixOriginSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos de origen inválidos.",
    };
  }

  const result = await quickFixClientOriginInDb(active.id, userId, parsed.data);
  if (result.ok) {
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/clientes");
    revalidatePath(`/dashboard/clientes/${parsed.data.clienteId}`);
  }
  return result;
}

export async function quickFixObsoleteCatalogValueAction(input: {
  catalogSection: CrmCatalogSection;
  oldValue: string;
  newValue: string;
  clienteIds: string[];
}): Promise<{ ok: true; updatedCount: number } | { ok: false; error: string }> {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return {
      ok: false,
      error: "No hay una empresa activa seleccionada en la sesión actual.",
    };
  }

  const canEdit = await canUserEditClients(active.id);
  if (!canEdit) {
    return {
      ok: false,
      error: "No tienes permisos para editar clientes en esta empresa.",
    };
  }

  const parsed = QuickFixObsoleteSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos inválidos.",
    };
  }

  const result = await quickFixObsoleteCatalogValueInDb(
    active.id,
    userId,
    parsed.data,
  );
  if (result.ok) {
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/clientes");
  }
  return result;
}
