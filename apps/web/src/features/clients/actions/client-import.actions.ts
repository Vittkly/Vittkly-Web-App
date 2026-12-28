"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  CLIENT_IMPORT_MAX_ROWS,
  ClientImportDuplicateStrategySchema,
  ClientImportRawRowSchema,
  type ClientImportConfirmResult,
  type ClientImportDuplicateStrategy,
  type ClientImportPreviewResult,
  type ClientImportRawRow,
} from "@vittkly/shared";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { canUserEditClients } from "../services/clients.repository";
import {
  confirmClientImportInDb,
  previewClientImportInDb,
} from "../services/client-import.repository";

export type ClientImportActionErrorCode =
  "UNAUTHORIZED" | "FORBIDDEN" | "VALIDATION_ERROR" | "INTERNAL_ERROR";

export type PreviewClientImportActionResult =
  | { ok: true; data: ClientImportPreviewResult }
  | { ok: false; code: ClientImportActionErrorCode; error: string };

export type ConfirmClientImportActionResult =
  | { ok: true; data: ClientImportConfirmResult }
  | { ok: false; code: ClientImportActionErrorCode; error: string };

const PreviewPayloadSchema = z
  .array(ClientImportRawRowSchema)
  .min(1, "El archivo no contiene filas de clientes para analizar.")
  .max(
    CLIENT_IMPORT_MAX_ROWS,
    `Puedes importar hasta ${CLIENT_IMPORT_MAX_ROWS} clientes por archivo.`,
  );

const ConfirmPayloadSchema = z.object({
  rows: PreviewPayloadSchema,
  duplicateStrategy: ClientImportDuplicateStrategySchema.default("skip"),
});

async function assertImportPermission(): Promise<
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

  const canEdit = await canUserEditClients(active.id);
  if (!canEdit) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "No tienes permiso para importar clientes en esta empresa.",
    };
  }

  return { ok: true, userId, empresaId: active.id };
}

/**
 * Analiza las filas del archivo sin guardar nada en la base de datos (VIT-109 AC #2).
 */
export async function previewClientImportAction(
  rows: ClientImportRawRow[],
): Promise<PreviewClientImportActionResult> {
  const access = await assertImportPermission();
  if (!access.ok) return access;

  const parsed = PreviewPayloadSchema.safeParse(rows);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsed.error.issues[0]?.message ||
        "Las filas recibidas para vista previa no son válidas.",
    };
  }

  try {
    const data = await previewClientImportInDb(access.empresaId, parsed.data);
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        err instanceof Error
          ? err.message
          : "No se pudo generar la vista previa de importación.",
    };
  }
}

/**
 * Confirma y persiste la importación de clientes (VIT-109 AC #3 y #4).
 */
export async function confirmClientImportAction(input: {
  rows: ClientImportRawRow[];
  duplicateStrategy: ClientImportDuplicateStrategy;
}): Promise<ConfirmClientImportActionResult> {
  const access = await assertImportPermission();
  if (!access.ok) return access;

  const parsed = ConfirmPayloadSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsed.error.issues[0]?.message ||
        "Los datos de importación no son válidos.",
    };
  }

  try {
    const data = await confirmClientImportInDb(
      access.empresaId,
      access.userId,
      parsed.data.rows,
      parsed.data.duplicateStrategy,
    );

    revalidatePath("/dashboard/clientes");

    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error:
        err instanceof Error
          ? err.message
          : "Ocurrió un error al confirmar la importación de clientes.",
    };
  }
}
