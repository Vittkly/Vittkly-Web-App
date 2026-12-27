"use server";

import { revalidatePath } from "next/cache";
import { createClientFormSchema, type ClientFormValues } from "@vittkly/shared";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import {
  canUserEditClients,
  createClientInDb,
  findClientByNormalizedDocument,
  findClientsByPhoneDigits,
  getClientsConfig,
  updateClientInDb,
} from "../services/clients.repository";
import type {
  ClientDuplicateMatch,
  ClientPhoneWarning,
  ClientSaveResult,
} from "../types/client.types";

export async function saveClientAction(
  input: ClientFormValues,
): Promise<ClientSaveResult> {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return {
      success: false,
      error: "No hay una empresa activa seleccionada en la sesión actual.",
    };
  }

  const canEdit = await canUserEditClients(active.id);
  if (!canEdit) {
    return {
      success: false,
      error: "No tienes permisos para crear o editar clientes en esta empresa.",
    };
  }

  const config = await getClientsConfig(active.id);
  const schema = createClientFormSchema(config);
  const parsed = schema.safeParse(input);

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const pathKey = issue.path.map(String).join(".");
      if (!fieldErrors[pathKey]) {
        fieldErrors[pathKey] = issue.message;
      }
    }
    return {
      success: false,
      error: "Revisa los campos marcados.",
      fieldErrors,
    };
  }

  const data = parsed.data;
  const excludeClientId = data.clienteId;

  if (data.documento_numero.trim()) {
    const duplicate = await findClientByNormalizedDocument(
      active.id,
      data.documento_numero,
      excludeClientId,
    );
    if (duplicate) {
      return {
        success: false,
        duplicateDocument: duplicate,
        fieldErrors: {
          documento_numero: `Ya existe un cliente con ese ${duplicate.documento_tipo || data.documento_tipo}: ${duplicate.nombre_completo}.`,
        },
        error: "Revisa los campos marcados.",
      };
    }
  }

  const result = excludeClientId
    ? await updateClientInDb(active.id, userId, excludeClientId, data)
    : await createClientInDb(active.id, userId, data);

  if (result.success) {
    revalidatePath("/dashboard/clientes");
    if (result.clienteId) {
      revalidatePath(`/dashboard/clientes/${result.clienteId}`);
    }
  }

  return result;
}

export async function checkClientDuplicatesAction(input: {
  documentNumber?: string;
  phones?: Array<{ clientKey?: string; numero: string }>;
  excludeClientId?: string;
}): Promise<{
  duplicateDocument: ClientDuplicateMatch | null;
  phoneWarnings: ClientPhoneWarning[];
}> {
  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return { duplicateDocument: null, phoneWarnings: [] };
  }

  const [duplicateDocument, phoneWarnings] = await Promise.all([
    input.documentNumber?.trim()
      ? findClientByNormalizedDocument(
          active.id,
          input.documentNumber,
          input.excludeClientId,
        )
      : Promise.resolve(null),
    input.phones && input.phones.length > 0
      ? findClientsByPhoneDigits(active.id, input.phones, input.excludeClientId)
      : Promise.resolve([]),
  ]);

  return { duplicateDocument, phoneWarnings };
}
