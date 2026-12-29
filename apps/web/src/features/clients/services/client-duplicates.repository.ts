import "server-only";

import type { Database, Json } from "@vittkly/db-types";
import { createClient as createServerClient } from "@/lib/supabase/server";

type ClientRow = Database["public"]["Tables"]["clientes"]["Row"];
type ClientUpdate = Database["public"]["Tables"]["clientes"]["Update"];
type ClientPhoneRow = Database["public"]["Tables"]["cliente_telefonos"]["Row"];
type ClientEmailRow = Database["public"]["Tables"]["cliente_correos"]["Row"];
type ClientAddressRow =
  Database["public"]["Tables"]["cliente_direcciones"]["Row"];

export type MergeDuplicateClientsResult =
  { ok: true; mergedCount: number } | { ok: false; error: string };

const MERGEABLE_TEXT_FIELDS = [
  "origen",
  "razon_social",
  "nombre_comercial",
  "telefono",
  "correo",
  "distrito",
  "direccion",
  "referencia",
] as const;

type MergeableTextField = (typeof MERGEABLE_TEXT_FIELDS)[number];

function isNonEmptyString(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function normalizePhoneKey(
  raw: string | null | undefined,
  digitsFallback?: string | null,
): string {
  const digits = (digitsFallback || raw || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.length > 9 ? digits.slice(-9) : digits;
}

function normalizeEmailKey(
  raw: string | null | undefined,
  normalizedFallback?: string | null,
): string {
  return (normalizedFallback || raw || "").trim().toLowerCase();
}

function normalizeAddressKey(
  direccion: string | null | undefined,
  distrito: string | null | undefined,
): string {
  const norm = (value: string | null | undefined) =>
    (value || "").trim().toLowerCase().replace(/\s+/g, " ");
  const dir = norm(direccion);
  const dist = norm(distrito);
  return dir ? `${dir}|${dist}` : "";
}

function mergeNotes(
  keepNotes: string | null,
  duplicateNotesList: Array<string | null>,
): string | null {
  const seen = new Set<string>();
  const lines: string[] = [];

  for (const block of [keepNotes, ...duplicateNotesList]) {
    if (!isNonEmptyString(block)) continue;
    for (const rawLine of block.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      if (seen.has(line)) continue;
      seen.add(line);
      lines.push(line);
    }
  }

  return lines.length > 0 ? lines.join("\n") : null;
}

function isPlainRecord(value: unknown): value is Record<string, Json> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeCustomFields(
  keepFields: ClientRow["campos_personalizados"],
  duplicateFieldsList: Array<ClientRow["campos_personalizados"]>,
): { value: NonNullable<Json>; changed: boolean } {
  const base: Record<string, Json> = isPlainRecord(keepFields)
    ? { ...keepFields }
    : {};
  let changed = false;

  for (const dupFields of duplicateFieldsList) {
    if (!isPlainRecord(dupFields)) continue;
    for (const [key, val] of Object.entries(dupFields)) {
      const existing = base[key];
      const existingEmpty =
        existing === undefined ||
        existing === null ||
        (typeof existing === "string" && existing.trim() === "");
      const incomingEmpty =
        val === undefined ||
        val === null ||
        (typeof val === "string" && val.trim() === "");

      if (existingEmpty && !incomingEmpty) {
        base[key] = val;
        changed = true;
      }
    }
  }

  return { value: base, changed };
}

export async function mergeDuplicateClientsInDb(
  empresaId: string,
  userId: string,
  keepClientId: string,
  duplicateClientIds: string[],
): Promise<MergeDuplicateClientsResult> {
  const dupIds = Array.from(new Set(duplicateClientIds)).filter(
    (id) => id !== keepClientId,
  );
  if (dupIds.length === 0) {
    return {
      ok: false,
      error: "Selecciona al menos un cliente duplicado diferente al principal.",
    };
  }

  const supabase = await createServerClient();
  const targetIds = [keepClientId, ...dupIds];

  const { data: clientsData, error: clientsError } = await supabase
    .from("clientes")
    .select("*")
    .eq("empresa_id", empresaId)
    .in("id", targetIds)
    .is("eliminado_en", null);

  if (clientsError) {
    return {
      ok: false,
      error: `No se pudieron cargar los clientes para fusionar: ${clientsError.message}`,
    };
  }

  const allClients = (clientsData ?? []) as ClientRow[];
  const keepClient = allClients.find((client) => client.id === keepClientId);
  if (!keepClient) {
    return {
      ok: false,
      error: "El cliente principal no existe o ya fue eliminado.",
    };
  }

  const validDupClients = allClients.filter((client) =>
    dupIds.includes(client.id),
  );
  if (validDupClients.length === 0) {
    return {
      ok: false,
      error:
        "No se encontraron clientes duplicados activos en la empresa actual.",
    };
  }

  const validDupIds = validDupClients.map((client) => client.id);
  const validAllIds = [keepClientId, ...validDupIds];

  const [phonesRes, emailsRes, addressesRes] = await Promise.all([
    supabase
      .from("cliente_telefonos")
      .select("*")
      .eq("empresa_id", empresaId)
      .in("cliente_id", validAllIds)
      .is("eliminado_en", null),
    supabase
      .from("cliente_correos")
      .select("*")
      .eq("empresa_id", empresaId)
      .in("cliente_id", validAllIds)
      .is("eliminado_en", null),
    supabase
      .from("cliente_direcciones")
      .select("*")
      .eq("empresa_id", empresaId)
      .in("cliente_id", validAllIds)
      .is("eliminado_en", null),
  ]);

  if (phonesRes.error) {
    return {
      ok: false,
      error: `No se pudieron cargar los teléfonos: ${phonesRes.error.message}`,
    };
  }
  if (emailsRes.error) {
    return {
      ok: false,
      error: `No se pudieron cargar los correos: ${emailsRes.error.message}`,
    };
  }
  if (addressesRes.error) {
    return {
      ok: false,
      error: `No se pudieron cargar las direcciones: ${addressesRes.error.message}`,
    };
  }

  const phones = (phonesRes.data ?? []) as ClientPhoneRow[];
  const emails = (emailsRes.data ?? []) as ClientEmailRow[];
  const addresses = (addressesRes.data ?? []) as ClientAddressRow[];
  const nowIso = new Date().toISOString();

  // 1. Preparar campos a completar en el cliente conservado
  const keepPatch: ClientUpdate = {};
  let shouldMoveDocument = false;

  if (!isNonEmptyString(keepClient.documento_numero)) {
    const docSource = validDupClients.find((client) =>
      isNonEmptyString(client.documento_numero),
    );
    if (docSource && isNonEmptyString(docSource.documento_numero)) {
      keepPatch.documento_numero = docSource.documento_numero.trim();
      keepPatch.documento_tipo = isNonEmptyString(docSource.documento_tipo)
        ? docSource.documento_tipo.trim()
        : (keepClient.documento_tipo ?? null);
      shouldMoveDocument = true;
    }
  }

  for (const field of MERGEABLE_TEXT_FIELDS) {
    const currentValue = keepClient[field];
    if (isNonEmptyString(currentValue)) continue;

    const source = validDupClients.find((client) =>
      isNonEmptyString(client[field]),
    );
    if (source && isNonEmptyString(source[field])) {
      (keepPatch as Record<MergeableTextField, string | null>)[field] =
        source[field].trim();
    }
  }

  const mergedNotes = mergeNotes(
    keepClient.notas,
    validDupClients.map((client) => client.notas),
  );
  if ((mergedNotes ?? "") !== (keepClient.notas ?? "").trim()) {
    keepPatch.notas = mergedNotes;
  }

  const mergedCustomFields = mergeCustomFields(
    keepClient.campos_personalizados,
    validDupClients.map((client) => client.campos_personalizados),
  );
  if (mergedCustomFields.changed) {
    keepPatch.campos_personalizados = mergedCustomFields.value;
  }

  // Si se traslada documento desde un duplicado, limpiar antes en duplicados
  // para evitar conflictos con índices únicos sobre documento activo.
  if (shouldMoveDocument) {
    const { error: clearDocError } = await supabase
      .from("clientes")
      .update({
        documento_numero: null,
        documento_tipo: null,
        actualizado_en: nowIso,
        actualizado_por: userId,
      })
      .eq("empresa_id", empresaId)
      .in("id", validDupIds);

    if (clearDocError) {
      return {
        ok: false,
        error: `No se pudo liberar el documento de los duplicados: ${clearDocError.message}`,
      };
    }
  }

  if (Object.keys(keepPatch).length > 0) {
    const { error: updateKeepError } = await supabase
      .from("clientes")
      .update({
        ...keepPatch,
        actualizado_en: nowIso,
        actualizado_por: userId,
      })
      .eq("empresa_id", empresaId)
      .eq("id", keepClientId);

    if (updateKeepError) {
      return {
        ok: false,
        error: `No se pudo actualizar el cliente principal: ${updateKeepError.message}`,
      };
    }
  }

  // 2. Fusionar teléfonos únicos
  const keepPhones = phones.filter((row) => row.cliente_id === keepClientId);
  const dupPhones = phones.filter((row) =>
    validDupIds.includes(row.cliente_id),
  );
  const seenPhoneKeys = new Set<string>();
  let hasPrimaryPhone = false;

  for (const row of keepPhones) {
    const key = normalizePhoneKey(row.numero, row.numero_digitos);
    if (key) seenPhoneKeys.add(key);
    if (row.es_principal) hasPrimaryPhone = true;
  }

  for (const row of dupPhones) {
    const key = normalizePhoneKey(row.numero, row.numero_digitos);
    if (!key || seenPhoneKeys.has(key)) continue;

    seenPhoneKeys.add(key);
    const esPrincipal = !hasPrimaryPhone;
    if (esPrincipal) hasPrimaryPhone = true;

    const { error: movePhoneError } = await supabase
      .from("cliente_telefonos")
      .update({
        cliente_id: keepClientId,
        es_principal: esPrincipal,
        usos: row.usos ?? [],
        actualizado_en: nowIso,
        actualizado_por: userId,
      })
      .eq("empresa_id", empresaId)
      .eq("id", row.id);

    if (movePhoneError) {
      return {
        ok: false,
        error: `No se pudo fusionar un teléfono duplicado: ${movePhoneError.message}`,
      };
    }
  }

  // 3. Fusionar correos únicos
  const keepEmails = emails.filter((row) => row.cliente_id === keepClientId);
  const dupEmails = emails.filter((row) =>
    validDupIds.includes(row.cliente_id),
  );
  const seenEmailKeys = new Set<string>();
  let hasPrimaryEmail = false;

  for (const row of keepEmails) {
    const key = normalizeEmailKey(row.correo, row.correo_normalizado);
    if (key) seenEmailKeys.add(key);
    if (row.es_principal) hasPrimaryEmail = true;
  }

  for (const row of dupEmails) {
    const key = normalizeEmailKey(row.correo, row.correo_normalizado);
    if (!key || seenEmailKeys.has(key)) continue;

    seenEmailKeys.add(key);
    const esPrincipal = !hasPrimaryEmail;
    if (esPrincipal) hasPrimaryEmail = true;

    const { error: moveEmailError } = await supabase
      .from("cliente_correos")
      .update({
        cliente_id: keepClientId,
        es_principal: esPrincipal,
        usos: row.usos ?? [],
        actualizado_en: nowIso,
        actualizado_por: userId,
      })
      .eq("empresa_id", empresaId)
      .eq("id", row.id);

    if (moveEmailError) {
      return {
        ok: false,
        error: `No se pudo fusionar un correo duplicado: ${moveEmailError.message}`,
      };
    }
  }

  // 4. Fusionar direcciones únicas
  const keepAddresses = addresses.filter(
    (row) => row.cliente_id === keepClientId,
  );
  const dupAddresses = addresses.filter((row) =>
    validDupIds.includes(row.cliente_id),
  );
  const seenAddressKeys = new Set<string>();
  let hasPrimaryAddress = false;

  for (const row of keepAddresses) {
    const key = normalizeAddressKey(row.direccion, row.distrito);
    if (key) seenAddressKeys.add(key);
    if (row.es_principal) hasPrimaryAddress = true;
  }

  for (const row of dupAddresses) {
    const key = normalizeAddressKey(row.direccion, row.distrito);
    if (!key || seenAddressKeys.has(key)) continue;

    seenAddressKeys.add(key);
    const esPrincipal = !hasPrimaryAddress;
    if (esPrincipal) hasPrimaryAddress = true;

    const { error: moveAddressError } = await supabase
      .from("cliente_direcciones")
      .update({
        cliente_id: keepClientId,
        es_principal: esPrincipal,
        actualizado_en: nowIso,
        actualizado_por: userId,
      })
      .eq("empresa_id", empresaId)
      .eq("id", row.id);

    if (moveAddressError) {
      return {
        ok: false,
        error: `No se pudo fusionar una dirección duplicada: ${moveAddressError.message}`,
      };
    }
  }

  // 5. Reasignar relaciones operativas y comerciales (ignorar si no hay filas/error)
  await Promise.all([
    supabase
      .from("cotizaciones")
      .update({ cliente_id: keepClientId })
      .eq("empresa_id", empresaId)
      .in("cliente_id", validDupIds),
    supabase
      .from("ordenes_trabajo")
      .update({ cliente_id: keepClientId })
      .eq("empresa_id", empresaId)
      .in("cliente_id", validDupIds),
  ]);

  // 6. Soft-delete de contactos y direcciones sobrantes de los duplicados
  const [softDeletePhonesRes, softDeleteEmailsRes, softDeleteAddressesRes] =
    await Promise.all([
      supabase
        .from("cliente_telefonos")
        .update({
          eliminado_en: nowIso,
          eliminado_por: userId,
          es_principal: false,
        })
        .eq("empresa_id", empresaId)
        .in("cliente_id", validDupIds)
        .is("eliminado_en", null),
      supabase
        .from("cliente_correos")
        .update({
          eliminado_en: nowIso,
          eliminado_por: userId,
          es_principal: false,
        })
        .eq("empresa_id", empresaId)
        .in("cliente_id", validDupIds)
        .is("eliminado_en", null),
      supabase
        .from("cliente_direcciones")
        .update({
          eliminado_en: nowIso,
          eliminado_por: userId,
          es_principal: false,
        })
        .eq("empresa_id", empresaId)
        .in("cliente_id", validDupIds)
        .is("eliminado_en", null),
    ]);

  if (
    softDeletePhonesRes.error ||
    softDeleteEmailsRes.error ||
    softDeleteAddressesRes.error
  ) {
    const firstErr =
      softDeletePhonesRes.error ??
      softDeleteEmailsRes.error ??
      softDeleteAddressesRes.error;
    return {
      ok: false,
      error: `No se pudieron archivar los datos sobrantes de duplicados: ${firstErr?.message ?? "Error desconocido"}`,
    };
  }

  // 7. Soft-delete de las fichas duplicadas
  const { error: deleteClientsError } = await supabase
    .from("clientes")
    .update({
      eliminado_en: nowIso,
      eliminado_por: userId,
      activo: false,
    })
    .eq("empresa_id", empresaId)
    .in("id", validDupIds);

  if (deleteClientsError) {
    return {
      ok: false,
      error: `No se pudieron archivar los clientes duplicados: ${deleteClientsError.message}`,
    };
  }

  return { ok: true, mergedCount: validDupIds.length };
}
