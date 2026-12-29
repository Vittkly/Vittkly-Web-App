"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { canUserEditClients } from "../services/clients.repository";
import {
  mergeDuplicateClientsInDb,
  type MergeDuplicateClientsResult,
} from "../services/client-duplicates.repository";

const MergeDuplicateClientsInputSchema = z.object({
  keepClientId: z.string().uuid("Identificador de cliente principal inválido."),
  duplicateClientIds: z
    .array(z.string().uuid("Identificador de cliente duplicado inválido."))
    .min(1, "Selecciona al menos un cliente duplicado para fusionar.")
    .max(100, "Puedes fusionar hasta 100 clientes duplicados a la vez."),
});

export async function mergeDuplicateClientsAction(input: {
  keepClientId: string;
  duplicateClientIds: string[];
}): Promise<MergeDuplicateClientsResult> {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return {
      ok: false,
      error: "Tu sesión expiró. Vuelve a iniciar sesión para continuar.",
    };
  }

  const canEdit = await canUserEditClients(active.id);
  if (!canEdit) {
    return {
      ok: false,
      error: "No tienes permiso para fusionar clientes en esta empresa.",
    };
  }

  const parsed = MergeDuplicateClientsInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Datos inválidos para fusionar clientes duplicados.",
    };
  }

  const result = await mergeDuplicateClientsInDb(
    active.id,
    userId,
    parsed.data.keepClientId,
    parsed.data.duplicateClientIds,
  );

  if (!result.ok) {
    return result;
  }

  revalidatePath("/dashboard/clientes");
  revalidatePath("/dashboard");

  return { ok: true, mergedCount: result.mergedCount };
}
