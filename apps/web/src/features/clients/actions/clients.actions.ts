"use server";

import { revalidatePath } from "next/cache";
import { createClientFormSchema, type ClientFormValues } from "@vittkly/shared";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import {
  canUserEditClients,
  createClientInDb,
  findClientByNormalizedDocument,
  findClientsByPhoneDigits,
  getClientAuditHistoryById,
  getClientDetail,
  getClientEffectiveSegment,
  getClientHistoryById,
  getClientsConfig,
  updateClientInDb,
} from "../services/clients.repository";
import type { ClientFichaData } from "../types/client-directory.types";
import type {
  ClientDuplicateMatch,
  ClientPhoneWarning,
  ClientSaveResult,
} from "../types/client.types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

export async function getClientFichaDataAction(clienteId: string): Promise<
  | {
      ok: true;
      data: ClientFichaData;
    }
  | {
      ok: false;
      error: string;
    }
> {
  if (!UUID_REGEX.test(clienteId)) {
    return { ok: false, error: "Identificador de cliente inválido." };
  }

  const { userId, active } = await resolveActiveOrganization();
  if (!userId || !active) {
    return {
      ok: false,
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
      error: "Sin permiso para gestionar clientes.",
    };
  }

  const [clientDetail, segment, history, auditEvents] = await Promise.all([
    getClientDetail(active.id, clienteId),
    getClientEffectiveSegment(active.id, clienteId),
    getClientHistoryById(active.id, clienteId),
    getClientAuditHistoryById(active.id, clienteId),
  ]);

  if (!clientDetail) {
    return { ok: false, error: "No se encontró la ficha del cliente." };
  }

  return {
    ok: true,
    data: {
      clientDetail,
      segment,
      orders: history.orders,
      quotes: history.quotes,
      auditEvents,
    },
  };
}
