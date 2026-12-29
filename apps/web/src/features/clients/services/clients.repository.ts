import "server-only";

import {
  buildClientDisplayName,
  CLIENT_COMMUNICATION_USE_CODES,
  composePhoneNumber,
  DEFAULT_CLIENT_CONFIG,
  normalizeClientConfigFromJson,
  normalizeClientDocument,
  normalizePhoneDigits,
  type ClientCommunicationUse,
  type ClientConfigCatalog,
  type ClientCustomFieldValue,
  type ClientFormValues,
  type ClientPersonType,
} from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/types/database.types";
import type {
  ClientAddressRecord,
  ClientAuditActor,
  ClientDetail,
  ClientDuplicateMatch,
  ClientEmailRecord,
  ClientListItem,
  ClientPhoneRecord,
  ClientPhoneWarning,
  ClientSaveResult,
} from "../types/client.types";
import {
  formatAuditDateTimeLima,
  formatShortDateLima,
  wasClientEdited,
} from "../utils/client-format";

const EDIT_PERMISSIONS = [
  "clientes.editar",
  "cotizaciones.editar",
  "programacion.editar",
  "configuracion.editar",
] as const;

type ClienteRow = Database["public"]["Tables"]["clientes"]["Row"];
type TelefonoRow = Database["public"]["Tables"]["cliente_telefonos"]["Row"];
type CorreoRow = Database["public"]["Tables"]["cliente_correos"]["Row"];
type DireccionRow = Database["public"]["Tables"]["cliente_direcciones"]["Row"];

function normalizePersonType(raw?: string | null): ClientPersonType {
  return (raw ?? "").trim().toLowerCase() === "empresa" ? "empresa" : "persona";
}

function sanitizeUsos(raw?: string[] | null): ClientCommunicationUse[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(CLIENT_COMMUNICATION_USE_CODES);
  return raw.filter((u): u is ClientCommunicationUse => allowed.has(u));
}

function extractCustomFieldsMap(
  raw: Json | null | undefined,
): Record<string, ClientCustomFieldValue> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as Record<string, ClientCustomFieldValue>;
}

function mapPhoneRow(row: TelefonoRow): ClientPhoneRecord {
  return {
    id: row.id,
    tipo: row.tipo,
    numero: row.numero,
    numero_digitos: row.numero_digitos,
    etiqueta_contacto: row.etiqueta_contacto,
    es_principal: row.es_principal,
    usos: sanitizeUsos(row.usos),
  };
}

function mapEmailRow(row: CorreoRow): ClientEmailRecord {
  return {
    id: row.id,
    tipo: row.tipo,
    correo: row.correo,
    etiqueta_contacto: row.etiqueta_contacto,
    es_principal: row.es_principal,
    usos: sanitizeUsos(row.usos),
  };
}

function mapAddressRow(row: DireccionRow): ClientAddressRecord {
  return {
    id: row.id,
    tipo: row.tipo,
    direccion: row.direccion,
    departamento: row.departamento,
    provincia: row.provincia,
    distrito: row.distrito,
    anillo_cobertura: row.anillo_cobertura,
    referencia: row.referencia,
    latitud: row.latitud,
    longitud: row.longitud,
    es_principal: row.es_principal,
  };
}

async function resolveUserNamesMap(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  userIds: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(
    new Set(userIds.filter((id): id is string => Boolean(id))),
  );
  const map = new Map<string, string>();
  if (uniqueIds.length === 0) return map;

  const { data } = await supabase
    .from("usuarios")
    .select("id, nombre, correo")
    .in("id", uniqueIds);

  if (!data) return map;
  for (const row of data) {
    const display = row.nombre?.trim() || row.correo?.trim() || "Usuario";
    map.set(row.id, display);
  }
  return map;
}

export async function canUserEditClients(empresaId: string): Promise<boolean> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return false;

  const { data: membership } = await supabase
    .from("membresias")
    .select("id, es_propietario, perfil_id")
    .eq("empresa_id", empresaId)
    .eq("usuario_id", user.id)
    .eq("activo", true)
    .maybeSingle();

  if (!membership) return false;
  if (membership.es_propietario) return true;
  if (!membership.perfil_id) return false;

  const { data: permRows } = await supabase
    .from("perfil_permisos")
    .select("permiso_codigo, alcance")
    .eq("perfil_id", membership.perfil_id)
    .in("permiso_codigo", [...EDIT_PERMISSIONS]);

  if (!permRows) return false;
  return permRows.some((row) => row.alcance !== "ninguna");
}

export async function getClientsConfig(
  empresaId: string,
): Promise<ClientConfigCatalog> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("clientes_configuracion")
    .select(
      "tipos_telefono, tipos_correo, tipos_direccion, origenes_cliente, tipos_documento, anillos_cobertura, campos_personalizados",
    )
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null)
    .maybeSingle();

  if (error || !data) {
    return DEFAULT_CLIENT_CONFIG;
  }

  return normalizeClientConfigFromJson(data);
}

export async function listClientsBase(
  empresaId: string,
): Promise<ClientListItem[]> {
  const supabase = await createServerClient();

  const { data: clientRows, error } = await supabase
    .from("clientes")
    .select("*")
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null)
    .order("creado_en", { ascending: false });

  if (error || !clientRows || clientRows.length === 0) {
    return [];
  }

  const clientIds = clientRows.map((c) => c.id);

  const [phonesRes, emailsRes, addressesRes, namesMap] = await Promise.all([
    supabase
      .from("cliente_telefonos")
      .select("*")
      .eq("empresa_id", empresaId)
      .in("cliente_id", clientIds)
      .is("eliminado_en", null)
      .order("es_principal", { ascending: false })
      .order("creado_en", { ascending: true }),
    supabase
      .from("cliente_correos")
      .select("*")
      .eq("empresa_id", empresaId)
      .in("cliente_id", clientIds)
      .is("eliminado_en", null)
      .order("es_principal", { ascending: false })
      .order("creado_en", { ascending: true }),
    supabase
      .from("cliente_direcciones")
      .select("*")
      .eq("empresa_id", empresaId)
      .in("cliente_id", clientIds)
      .is("eliminado_en", null)
      .order("es_principal", { ascending: false })
      .order("creado_en", { ascending: true }),
    resolveUserNamesMap(
      supabase,
      clientRows.flatMap((c) => [c.creado_por, c.actualizado_por]),
    ),
  ]);

  const phonesByClient = new Map<string, ClientPhoneRecord[]>();
  for (const row of phonesRes.data ?? []) {
    const list = phonesByClient.get(row.cliente_id) ?? [];
    list.push(mapPhoneRow(row));
    phonesByClient.set(row.cliente_id, list);
  }

  const emailsByClient = new Map<string, ClientEmailRecord[]>();
  for (const row of emailsRes.data ?? []) {
    const list = emailsByClient.get(row.cliente_id) ?? [];
    list.push(mapEmailRow(row));
    emailsByClient.set(row.cliente_id, list);
  }

  const addressesByClient = new Map<string, ClientAddressRecord[]>();
  for (const row of addressesRes.data ?? []) {
    const list = addressesByClient.get(row.cliente_id) ?? [];
    list.push(mapAddressRow(row));
    addressesByClient.set(row.cliente_id, list);
  }

  return (clientRows as ClienteRow[]).map((row) => {
    const telefonos = phonesByClient.get(row.id) ?? [];
    const correos = emailsByClient.get(row.id) ?? [];
    const direcciones = addressesByClient.get(row.id) ?? [];

    const primaryPhone =
      telefonos.find((t) => t.es_principal) ?? telefonos[0] ?? null;
    const primaryEmail =
      correos.find((e) => e.es_principal) ?? correos[0] ?? null;
    const primaryAddress =
      direcciones.find((a) => a.es_principal) ?? direcciones[0] ?? null;

    const fallbackPhone =
      primaryPhone ??
      (row.telefono ? { numero: row.telefono, tipo: "Móvil" } : null);
    const fallbackEmail = primaryEmail?.correo ?? row.correo ?? null;
    const fallbackAddress =
      primaryAddress ??
      (row.direccion || row.distrito
        ? {
            direccion: row.direccion ?? "",
            distrito: row.distrito,
            provincia: null,
            departamento: null,
            latitud: row.latitud,
            longitud: row.longitud,
          }
        : null);

    return {
      id: row.id,
      tipo_persona: normalizePersonType(row.tipo_persona),
      nombre_completo: row.nombre_completo,
      nombres: row.nombres,
      apellidos: row.apellidos,
      razon_social: row.razon_social,
      nombre_comercial: row.nombre_comercial,
      documento_tipo: row.documento_tipo,
      documento_numero: row.documento_numero,
      origen: row.origen,
      notas: row.notas,
      campos_personalizados: extractCustomFieldsMap(row.campos_personalizados),
      telefono_principal: fallbackPhone
        ? { numero: fallbackPhone.numero, tipo: fallbackPhone.tipo }
        : null,
      telefonos_extra_count: Math.max(0, telefonos.length - 1),
      correo_principal: fallbackEmail,
      direccion_principal: fallbackAddress
        ? {
            direccion: fallbackAddress.direccion,
            distrito: fallbackAddress.distrito,
            provincia: fallbackAddress.provincia,
            departamento: fallbackAddress.departamento,
            latitud: fallbackAddress.latitud,
            longitud: fallbackAddress.longitud,
          }
        : null,
      direcciones_extra_count: Math.max(0, direcciones.length - 1),
      creado_en: row.creado_en,
      actualizado_en: row.actualizado_en,
      registrado_fecha_corta: formatShortDateLima(row.creado_en),
      telefonos,
      correos,
      direcciones,
      creado_por_nombre: row.creado_por
        ? (namesMap.get(row.creado_por) ?? null)
        : null,
      actualizado_por_nombre: row.actualizado_por
        ? (namesMap.get(row.actualizado_por) ?? null)
        : null,
      creado_en_formatted: formatAuditDateTimeLima(row.creado_en),
      actualizado_en_formatted: formatAuditDateTimeLima(row.actualizado_en),
      fue_editado: wasClientEdited(row.creado_en, row.actualizado_en),
    };
  });
}

export async function getClientDetail(
  empresaId: string,
  clienteId: string,
): Promise<ClientDetail | null> {
  const supabase = await createServerClient();

  const { data: row, error } = await supabase
    .from("clientes")
    .select("*")
    .eq("empresa_id", empresaId)
    .eq("id", clienteId)
    .is("eliminado_en", null)
    .maybeSingle();

  if (error || !row) {
    return null;
  }

  const [phonesRes, emailsRes, addressesRes, namesMap] = await Promise.all([
    supabase
      .from("cliente_telefonos")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .is("eliminado_en", null)
      .order("es_principal", { ascending: false })
      .order("creado_en", { ascending: true }),
    supabase
      .from("cliente_correos")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .is("eliminado_en", null)
      .order("es_principal", { ascending: false })
      .order("creado_en", { ascending: true }),
    supabase
      .from("cliente_direcciones")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .is("eliminado_en", null)
      .order("es_principal", { ascending: false })
      .order("creado_en", { ascending: true }),
    resolveUserNamesMap(supabase, [row.creado_por, row.actualizado_por]),
  ]);

  const creadoPor: ClientAuditActor | null = row.creado_por
    ? {
        id: row.creado_por,
        nombre: namesMap.get(row.creado_por) ?? "Usuario",
      }
    : null;

  const actualizadoPor: ClientAuditActor | null = row.actualizado_por
    ? {
        id: row.actualizado_por,
        nombre: namesMap.get(row.actualizado_por) ?? "Usuario",
      }
    : null;

  return {
    id: row.id,
    empresa_id: row.empresa_id,
    tipo_persona: normalizePersonType(row.tipo_persona),
    nombre_completo: row.nombre_completo,
    nombres: row.nombres,
    apellidos: row.apellidos,
    razon_social: row.razon_social,
    nombre_comercial: row.nombre_comercial,
    documento_tipo: row.documento_tipo,
    documento_numero: row.documento_numero,
    origen: row.origen,
    notas: row.notas,
    campos_personalizados: extractCustomFieldsMap(row.campos_personalizados),
    telefonos: (phonesRes.data ?? []).map(mapPhoneRow),
    correos: (emailsRes.data ?? []).map(mapEmailRow),
    direcciones: (addressesRes.data ?? []).map(mapAddressRow),
    creado_por: creadoPor,
    actualizado_por: actualizadoPor,
    creado_en: row.creado_en,
    actualizado_en: row.actualizado_en,
    creado_en_formatted: formatAuditDateTimeLima(row.creado_en),
    actualizado_en_formatted: formatAuditDateTimeLima(row.actualizado_en),
    registrado_fecha_corta: formatShortDateLima(row.creado_en),
    fue_editado: wasClientEdited(row.creado_en, row.actualizado_en),
  };
}

export async function findClientByNormalizedDocument(
  empresaId: string,
  docNumber: string,
  excludeClientId?: string,
): Promise<ClientDuplicateMatch | null> {
  const normalized = normalizeClientDocument(docNumber);
  if (!normalized) return null;

  const supabase = await createServerClient();
  let query = supabase
    .from("clientes")
    .select("id, nombre_completo, documento_tipo, documento_numero")
    .eq("empresa_id", empresaId)
    .eq("documento_numero_normalizado", normalized)
    .is("eliminado_en", null);

  if (excludeClientId) {
    query = query.neq("id", excludeClientId);
  }

  const { data } = await query.limit(1).maybeSingle();
  if (!data) return null;

  return {
    id: data.id,
    nombre_completo: data.nombre_completo,
    documento_tipo: data.documento_tipo,
    documento_numero: data.documento_numero,
  };
}

export async function findClientsByPhoneDigits(
  empresaId: string,
  phones: Array<{ clientKey?: string; numero: string }>,
  excludeClientId?: string,
): Promise<ClientPhoneWarning[]> {
  const normalizedTargets = phones
    .map((p) => ({
      clientKey: p.clientKey,
      numero: p.numero.trim(),
      digits: normalizePhoneDigits(p.numero),
    }))
    .filter((p) => p.digits.length >= 6);

  if (normalizedTargets.length === 0) return [];

  const uniqueDigits = Array.from(
    new Set(normalizedTargets.map((t) => t.digits)),
  );

  const supabase = await createServerClient();
  let query = supabase
    .from("cliente_telefonos")
    .select(
      "cliente_id, numero, numero_digitos, clientes!inner(id, nombre_completo, eliminado_en)",
    )
    .eq("empresa_id", empresaId)
    .in("numero_digitos", uniqueDigits)
    .is("eliminado_en", null)
    .is("clientes.eliminado_en", null);

  if (excludeClientId) {
    query = query.neq("cliente_id", excludeClientId);
  }

  const { data } = await query;
  if (!data || data.length === 0) return [];

  const byDigits = new Map<
    string,
    { id: string; nombre_completo: string; numero: string }
  >();
  for (const row of data) {
    if (!row.numero_digitos) continue;
    if (byDigits.has(row.numero_digitos)) continue;
    const cli = row.clientes as unknown as {
      id: string;
      nombre_completo: string;
    } | null;
    if (!cli) continue;
    byDigits.set(row.numero_digitos, {
      id: cli.id,
      nombre_completo: cli.nombre_completo,
      numero: row.numero,
    });
  }

  const warnings: ClientPhoneWarning[] = [];
  for (const target of normalizedTargets) {
    const match = byDigits.get(target.digits);
    if (!match) continue;
    warnings.push({
      clientKey: target.clientKey,
      numero: target.numero,
      numero_digitos: target.digits,
      existingClientId: match.id,
      existingClientName: match.nombre_completo,
    });
  }

  return warnings;
}

function normalizeCustomFieldsForDb(
  raw: ClientFormValues["campos_personalizados"],
): Record<string, Json> {
  const cleaned: Record<string, Json> = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) continue;
      cleaned[key] = trimmed;
      continue;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      cleaned[key] = value;
      continue;
    }
    if (typeof value === "object") {
      if (
        value.valor === null ||
        value.valor === undefined ||
        String(value.valor).trim() === ""
      ) {
        continue;
      }
      const numVal = Number(String(value.valor).replace(",", "."));
      cleaned[key] = {
        valor: Number.isFinite(numVal) ? numVal : String(value.valor).trim(),
        unidad: value.unidad,
      };
    }
  }
  return cleaned;
}

interface PreparedPhone {
  id?: string;
  tipo: string;
  numero: string;
  etiqueta_contacto: string | null;
  es_principal: boolean;
  usos: ClientCommunicationUse[];
}

interface PreparedEmail {
  id?: string;
  tipo: string;
  correo: string;
  etiqueta_contacto: string | null;
  es_principal: boolean;
  usos: ClientCommunicationUse[];
}

interface PreparedAddress {
  id?: string;
  tipo: string;
  direccion: string;
  departamento: string | null;
  provincia: string | null;
  distrito: string | null;
  anillo_cobertura: string | null;
  referencia: string | null;
  latitud: number | null;
  longitud: number | null;
  es_principal: boolean;
}

function prepareChildren(payload: ClientFormValues): {
  phones: PreparedPhone[];
  emails: PreparedEmail[];
  addresses: PreparedAddress[];
} {
  const phones: PreparedPhone[] = payload.telefonos
    .map((p) => ({
      id: p.id,
      tipo: p.tipo.trim() || "Móvil",
      numero: composePhoneNumber(p.prefijo, p.numeroLocal),
      etiqueta_contacto: p.etiqueta_contacto?.trim() || null,
      es_principal: p.es_principal,
      usos: sanitizeUsos(p.usos),
    }))
    .filter((p) => Boolean(p.numero));

  if (phones.length > 0) {
    let foundPrincipal = false;
    for (const p of phones) {
      if (p.es_principal && !foundPrincipal) {
        foundPrincipal = true;
      } else {
        p.es_principal = false;
      }
    }
    if (!foundPrincipal) phones[0].es_principal = true;
  }

  const emails: PreparedEmail[] = payload.correos
    .map((e) => ({
      id: e.id,
      tipo: e.tipo.trim() || "Personal",
      correo: e.correo.trim(),
      etiqueta_contacto: e.etiqueta_contacto?.trim() || null,
      es_principal: e.es_principal,
      usos: sanitizeUsos(e.usos),
    }))
    .filter((e) => Boolean(e.correo));

  if (emails.length > 0) {
    let foundPrincipal = false;
    for (const e of emails) {
      if (e.es_principal && !foundPrincipal) {
        foundPrincipal = true;
      } else {
        e.es_principal = false;
      }
    }
    if (!foundPrincipal) emails[0].es_principal = true;
  }

  const addresses: PreparedAddress[] = payload.direcciones
    .map((a) => {
      const parsedLat = a.latitud.trim()
        ? Number(a.latitud.replace(",", "."))
        : NaN;
      const parsedLng = a.longitud.trim()
        ? Number(a.longitud.replace(",", "."))
        : NaN;
      return {
        id: a.id,
        tipo: a.tipo.trim() || "Casa",
        direccion: a.direccion.trim(),
        departamento: a.departamento?.trim() || null,
        provincia: a.provincia?.trim() || null,
        distrito: a.distrito?.trim() || null,
        anillo_cobertura: a.anillo_cobertura?.trim() || null,
        referencia: a.referencia?.trim() || null,
        latitud: Number.isFinite(parsedLat)
          ? Number(parsedLat.toFixed(7))
          : null,
        longitud: Number.isFinite(parsedLng)
          ? Number(parsedLng.toFixed(7))
          : null,
        es_principal: a.es_principal,
      };
    })
    .filter((a) => Boolean(a.direccion));

  if (addresses.length > 0) {
    let foundPrincipal = false;
    for (const a of addresses) {
      if (a.es_principal && !foundPrincipal) {
        foundPrincipal = true;
      } else {
        a.es_principal = false;
      }
    }
    if (!foundPrincipal) addresses[0].es_principal = true;
  }

  return { phones, emails, addresses };
}

function buildMirrorFields(
  payload: ClientFormValues,
  phones: PreparedPhone[],
  emails: PreparedEmail[],
  addresses: PreparedAddress[],
) {
  const primaryPhone = phones.find((p) => p.es_principal) ?? phones[0] ?? null;
  const primaryEmail = emails.find((e) => e.es_principal) ?? emails[0] ?? null;
  const primaryAddress =
    addresses.find((a) => a.es_principal) ?? addresses[0] ?? null;

  const isEmpresa = payload.tipo_persona === "empresa";
  const nombreCompleto = buildClientDisplayName(payload);
  const docNumero = payload.documento_numero.trim() || null;

  return {
    tipo_persona: payload.tipo_persona,
    nombre_completo: nombreCompleto,
    nombres: isEmpresa ? null : payload.nombres.trim() || null,
    apellidos: isEmpresa ? null : payload.apellidos.trim() || null,
    razon_social: isEmpresa ? payload.razon_social.trim() || null : null,
    nombre_comercial: isEmpresa
      ? payload.nombre_comercial.trim() || null
      : null,
    documento_tipo: docNumero ? payload.documento_tipo.trim() || null : null,
    documento_numero: docNumero,
    origen: payload.origen.trim() || null,
    notas: payload.notas.trim() || null,
    campos_personalizados: normalizeCustomFieldsForDb(
      payload.campos_personalizados,
    ),
    telefono: primaryPhone?.numero ?? null,
    correo: primaryEmail?.correo ?? null,
    direccion: primaryAddress?.direccion ?? null,
    distrito: primaryAddress?.distrito ?? null,
    referencia: primaryAddress?.referencia ?? null,
    latitud: primaryAddress?.latitud ?? null,
    longitud: primaryAddress?.longitud ?? null,
  };
}

function isDuplicateDocumentError(error: {
  code?: string;
  message?: string;
}): boolean {
  return (
    error.code === "23505" &&
    (error.message?.includes("clientes_empresa_doc_unico_uq") ?? false)
  );
}

async function syncPhones(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  empresaId: string,
  clienteId: string,
  userId: string,
  phones: PreparedPhone[],
): Promise<string | null> {
  const { data: existingRows } = await supabase
    .from("cliente_telefonos")
    .select("id")
    .eq("empresa_id", empresaId)
    .eq("cliente_id", clienteId)
    .is("eliminado_en", null);

  const existingIds = new Set((existingRows ?? []).map((r) => r.id));
  const keptIds = new Set(
    phones
      .map((p) => p.id)
      .filter((id): id is string => Boolean(id && existingIds.has(id))),
  );
  const removedIds = Array.from(existingIds).filter((id) => !keptIds.has(id));

  // Step 1: Soft-delete removed rows and clear es_principal
  if (removedIds.length > 0) {
    const { error } = await supabase
      .from("cliente_telefonos")
      .update({
        eliminado_en: new Date().toISOString(),
        eliminado_por: userId,
        es_principal: false,
        actualizado_por: userId,
      })
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .in("id", removedIds);
    if (error) return error.message;
  }

  // Step 2: Reset es_principal on all remaining active rows to avoid *_principal_uq conflict
  if (keptIds.size > 0) {
    const { error } = await supabase
      .from("cliente_telefonos")
      .update({ es_principal: false })
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .is("eliminado_en", null);
    if (error) return error.message;
  }

  // Step 3: Update kept rows & insert new rows with final es_principal
  for (const phone of phones) {
    if (phone.id && existingIds.has(phone.id)) {
      const { error } = await supabase
        .from("cliente_telefonos")
        .update({
          tipo: phone.tipo,
          numero: phone.numero,
          etiqueta_contacto: phone.etiqueta_contacto,
          es_principal: phone.es_principal,
          usos: phone.usos,
          actualizado_por: userId,
        })
        .eq("empresa_id", empresaId)
        .eq("cliente_id", clienteId)
        .eq("id", phone.id);
      if (error) return error.message;
    } else {
      const { error } = await supabase.from("cliente_telefonos").insert({
        empresa_id: empresaId,
        cliente_id: clienteId,
        tipo: phone.tipo,
        numero: phone.numero,
        etiqueta_contacto: phone.etiqueta_contacto,
        es_principal: phone.es_principal,
        usos: phone.usos,
        creado_por: userId,
        actualizado_por: userId,
      });
      if (error) return error.message;
    }
  }

  return null;
}

async function syncEmails(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  empresaId: string,
  clienteId: string,
  userId: string,
  emails: PreparedEmail[],
): Promise<string | null> {
  const { data: existingRows } = await supabase
    .from("cliente_correos")
    .select("id")
    .eq("empresa_id", empresaId)
    .eq("cliente_id", clienteId)
    .is("eliminado_en", null);

  const existingIds = new Set((existingRows ?? []).map((r) => r.id));
  const keptIds = new Set(
    emails
      .map((e) => e.id)
      .filter((id): id is string => Boolean(id && existingIds.has(id))),
  );
  const removedIds = Array.from(existingIds).filter((id) => !keptIds.has(id));

  if (removedIds.length > 0) {
    const { error } = await supabase
      .from("cliente_correos")
      .update({
        eliminado_en: new Date().toISOString(),
        eliminado_por: userId,
        es_principal: false,
        actualizado_por: userId,
      })
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .in("id", removedIds);
    if (error) return error.message;
  }

  if (keptIds.size > 0) {
    const { error } = await supabase
      .from("cliente_correos")
      .update({ es_principal: false })
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .is("eliminado_en", null);
    if (error) return error.message;
  }

  for (const email of emails) {
    if (email.id && existingIds.has(email.id)) {
      const { error } = await supabase
        .from("cliente_correos")
        .update({
          tipo: email.tipo,
          correo: email.correo,
          etiqueta_contacto: email.etiqueta_contacto,
          es_principal: email.es_principal,
          usos: email.usos,
          actualizado_por: userId,
        })
        .eq("empresa_id", empresaId)
        .eq("cliente_id", clienteId)
        .eq("id", email.id);
      if (error) return error.message;
    } else {
      const { error } = await supabase.from("cliente_correos").insert({
        empresa_id: empresaId,
        cliente_id: clienteId,
        tipo: email.tipo,
        correo: email.correo,
        etiqueta_contacto: email.etiqueta_contacto,
        es_principal: email.es_principal,
        usos: email.usos,
        creado_por: userId,
        actualizado_por: userId,
      });
      if (error) return error.message;
    }
  }

  return null;
}

async function syncAddresses(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  empresaId: string,
  clienteId: string,
  userId: string,
  addresses: PreparedAddress[],
): Promise<string | null> {
  const { data: existingRows } = await supabase
    .from("cliente_direcciones")
    .select("id")
    .eq("empresa_id", empresaId)
    .eq("cliente_id", clienteId)
    .is("eliminado_en", null);

  const existingIds = new Set((existingRows ?? []).map((r) => r.id));
  const keptIds = new Set(
    addresses
      .map((a) => a.id)
      .filter((id): id is string => Boolean(id && existingIds.has(id))),
  );
  const removedIds = Array.from(existingIds).filter((id) => !keptIds.has(id));

  if (removedIds.length > 0) {
    const { error } = await supabase
      .from("cliente_direcciones")
      .update({
        eliminado_en: new Date().toISOString(),
        eliminado_por: userId,
        es_principal: false,
        actualizado_por: userId,
      })
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .in("id", removedIds);
    if (error) return error.message;
  }

  if (keptIds.size > 0) {
    const { error } = await supabase
      .from("cliente_direcciones")
      .update({ es_principal: false })
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .is("eliminado_en", null);
    if (error) return error.message;
  }

  for (const address of addresses) {
    if (address.id && existingIds.has(address.id)) {
      const { error } = await supabase
        .from("cliente_direcciones")
        .update({
          tipo: address.tipo,
          direccion: address.direccion,
          departamento: address.departamento,
          provincia: address.provincia,
          distrito: address.distrito,
          anillo_cobertura: address.anillo_cobertura,
          referencia: address.referencia,
          latitud: address.latitud,
          longitud: address.longitud,
          es_principal: address.es_principal,
          actualizado_por: userId,
        })
        .eq("empresa_id", empresaId)
        .eq("cliente_id", clienteId)
        .eq("id", address.id);
      if (error) return error.message;
    } else {
      const { error } = await supabase.from("cliente_direcciones").insert({
        empresa_id: empresaId,
        cliente_id: clienteId,
        tipo: address.tipo,
        direccion: address.direccion,
        departamento: address.departamento,
        provincia: address.provincia,
        distrito: address.distrito,
        anillo_cobertura: address.anillo_cobertura,
        referencia: address.referencia,
        latitud: address.latitud,
        longitud: address.longitud,
        es_principal: address.es_principal,
        creado_por: userId,
        actualizado_por: userId,
      });
      if (error) return error.message;
    }
  }

  return null;
}

export async function createClientInDb(
  empresaId: string,
  userId: string,
  payload: ClientFormValues,
): Promise<ClientSaveResult> {
  const supabase = await createServerClient();
  const { phones, emails, addresses } = prepareChildren(payload);
  const mirror = buildMirrorFields(payload, phones, emails, addresses);

  const phoneWarnings = await findClientsByPhoneDigits(
    empresaId,
    phones.map((p) => ({ numero: p.numero })),
  );

  const { data: inserted, error: insertError } = await supabase
    .from("clientes")
    .insert({
      empresa_id: empresaId,
      ...mirror,
      campos_personalizados: {
        ...mirror.campos_personalizados,
        _origen_carga: "individual",
      },
      creado_por: userId,
      actualizado_por: userId,
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    if (insertError && isDuplicateDocumentError(insertError)) {
      const duplicate = await findClientByNormalizedDocument(
        empresaId,
        payload.documento_numero,
      );
      if (duplicate) {
        return {
          success: false,
          duplicateDocument: duplicate,
          error: `Ya existe un cliente con ese ${duplicate.documento_tipo || payload.documento_tipo}: ${duplicate.nombre_completo}.`,
        };
      }
    }
    return {
      success: false,
      error: "Ocurrió un error al guardar.",
    };
  }

  const [phoneErr, emailErr, addrErr] = await Promise.all([
    syncPhones(supabase, empresaId, inserted.id, userId, phones),
    syncEmails(supabase, empresaId, inserted.id, userId, emails),
    syncAddresses(supabase, empresaId, inserted.id, userId, addresses),
  ]);

  if (phoneErr || emailErr || addrErr) {
    return {
      success: false,
      clienteId: inserted.id,
      error: "Ocurrió un error al guardar.",
    };
  }

  return {
    success: true,
    clienteId: inserted.id,
    phoneWarnings,
  };
}

export async function updateClientInDb(
  empresaId: string,
  userId: string,
  clienteId: string,
  payload: ClientFormValues,
): Promise<ClientSaveResult> {
  const supabase = await createServerClient();
  const { phones, emails, addresses } = prepareChildren(payload);
  const mirror = buildMirrorFields(payload, phones, emails, addresses);

  const phoneWarnings = await findClientsByPhoneDigits(
    empresaId,
    phones.map((p) => ({ numero: p.numero })),
    clienteId,
  );

  const { error: updateError } = await supabase
    .from("clientes")
    .update({
      ...mirror,
      actualizado_por: userId,
    })
    .eq("empresa_id", empresaId)
    .eq("id", clienteId)
    .is("eliminado_en", null);

  if (updateError) {
    if (isDuplicateDocumentError(updateError)) {
      const duplicate = await findClientByNormalizedDocument(
        empresaId,
        payload.documento_numero,
        clienteId,
      );
      if (duplicate) {
        return {
          success: false,
          duplicateDocument: duplicate,
          error: `Ya existe un cliente con ese ${duplicate.documento_tipo || payload.documento_tipo}: ${duplicate.nombre_completo}.`,
        };
      }
    }
    return {
      success: false,
      error: "Ocurrió un error al guardar.",
    };
  }

  const [phoneErr, emailErr, addrErr] = await Promise.all([
    syncPhones(supabase, empresaId, clienteId, userId, phones),
    syncEmails(supabase, empresaId, clienteId, userId, emails),
    syncAddresses(supabase, empresaId, clienteId, userId, addresses),
  ]);

  if (phoneErr || emailErr || addrErr) {
    return {
      success: false,
      clienteId,
      error: "Ocurrió un error al guardar.",
    };
  }

  return {
    success: true,
    clienteId,
    phoneWarnings,
  };
}

export * from "./clients-profile.repository";
export * from "./clients-directory.repository";
