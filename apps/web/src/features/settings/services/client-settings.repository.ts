import "server-only";

import {
  DEFAULT_CLIENT_SETTINGS,
  EMPTY_CLIENT_SETTINGS_IN_USE,
  mergeOptionsPreservingInUse,
  normalizeClientSettings,
  type ClientCustomField,
  type ClientDocumentType,
  type ClientOptionItem,
  type ClientSettingsData,
  type ClientSettingsInUseMap,
  type ClientSettingsOptionSection,
  type ClientSettingsSection,
} from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { recalculateCompanyClientSegments } from "@/features/clients/services/clients.repository";
import type { Database, Json } from "@/types/database.types";

type ClientConfigRow =
  Database["public"]["Tables"]["clientes_configuracion"]["Row"];
type ClientConfigInsert =
  Database["public"]["Tables"]["clientes_configuracion"]["Insert"];
type ClientConfigUpdate =
  Database["public"]["Tables"]["clientes_configuracion"]["Update"];

type SupabaseServerClient = Awaited<ReturnType<typeof createServerClient>>;

export interface ClientSettingsBundle {
  id: string | null;
  empresaId: string;
  settings: ClientSettingsData;
  inUse: ClientSettingsInUseMap;
  actualizadoEn: string | null;
}

export interface UpdateClientSettingsSectionResult {
  bundle: ClientSettingsBundle;
  preservedInUseCodes: string[];
}

function toJsonValue(value: unknown): NonNullable<Json> {
  return value as unknown as NonNullable<Json>;
}

function createEmptyInUseMap(): ClientSettingsInUseMap {
  return {
    tipos_telefono: { ...EMPTY_CLIENT_SETTINGS_IN_USE.tipos_telefono },
    tipos_correo: { ...EMPTY_CLIENT_SETTINGS_IN_USE.tipos_correo },
    tipos_direccion: { ...EMPTY_CLIENT_SETTINGS_IN_USE.tipos_direccion },
    origenes_cliente: { ...EMPTY_CLIENT_SETTINGS_IN_USE.origenes_cliente },
    tipos_documento: { ...EMPTY_CLIENT_SETTINGS_IN_USE.tipos_documento },
    campos_personalizados: {
      ...EMPTY_CLIENT_SETTINGS_IN_USE.campos_personalizados,
    },
  };
}

function incrementUsage(counts: Record<string, number>, code: string): void {
  const clean = code.trim();
  if (!clean) return;
  counts[clean] = (counts[clean] ?? 0) + 1;
}

function resolveCanonicalCode(
  rawValue: string | null | undefined,
  items: readonly { codigo: string; nombre: string }[],
): string | null {
  const trimmed = (rawValue ?? "").trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  const byCode = items.find(
    (item) => item.codigo.trim().toLowerCase() === lower,
  );
  if (byCode) return byCode.codigo;

  const byName = items.find(
    (item) => item.nombre.trim().toLowerCase() === lower,
  );
  if (byName) return byName.codigo;

  return trimmed;
}

function isNonEmptyCustomFieldValue(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

async function fetchActiveConfigRow(
  supabase: SupabaseServerClient,
  empresaId: string,
): Promise<ClientConfigRow | null> {
  const { data, error } = await supabase
    .from("clientes_configuracion")
    .select("*")
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null)
    .maybeSingle();

  if (error) {
    console.warn(
      "[Vittkly ClientSettings] Error leyendo clientes_configuracion:",
      error.message,
    );
    return null;
  }

  return data;
}

async function ensureConfigRow(
  supabase: SupabaseServerClient,
  empresaId: string,
): Promise<ClientConfigRow | null> {
  const existing = await fetchActiveConfigRow(supabase, empresaId);
  if (existing) {
    return existing;
  }

  const insertPayload: ClientConfigInsert = {
    empresa_id: empresaId,
    tipos_telefono: toJsonValue(DEFAULT_CLIENT_SETTINGS.tipos_telefono),
    tipos_correo: toJsonValue(DEFAULT_CLIENT_SETTINGS.tipos_correo),
    tipos_direccion: toJsonValue(DEFAULT_CLIENT_SETTINGS.tipos_direccion),
    origenes_cliente: toJsonValue(DEFAULT_CLIENT_SETTINGS.origenes_cliente),
    tipos_documento: toJsonValue(DEFAULT_CLIENT_SETTINGS.tipos_documento),
    campos_personalizados: toJsonValue(
      DEFAULT_CLIENT_SETTINGS.campos_personalizados,
    ),
    umbrales_segmentos: toJsonValue(DEFAULT_CLIENT_SETTINGS.umbrales_segmentos),
  };

  const { data: inserted, error: insertError } = await supabase
    .from("clientes_configuracion")
    .insert(insertPayload)
    .select("*")
    .maybeSingle();

  if (!insertError && inserted) {
    return inserted;
  }

  // En caso de carrera concurrente (unique constraint) o restricción RLS de inserción,
  // reintentar lectura silenciosamente y degradar a defaults normalizados si no existe.
  return fetchActiveConfigRow(supabase, empresaId);
}

async function computeClientSettingsInUse(
  supabase: SupabaseServerClient,
  empresaId: string,
  settings: ClientSettingsData,
): Promise<ClientSettingsInUseMap> {
  const inUse = createEmptyInUseMap();

  const [clientesRes, telefonosRes, correosRes, direccionesRes] =
    await Promise.all([
      supabase
        .from("clientes")
        .select("id, origen, documento_tipo, campos_personalizados")
        .eq("empresa_id", empresaId)
        .is("eliminado_en", null),
      supabase
        .from("cliente_telefonos")
        .select("cliente_id, tipo")
        .eq("empresa_id", empresaId)
        .is("eliminado_en", null),
      supabase
        .from("cliente_correos")
        .select("cliente_id, tipo")
        .eq("empresa_id", empresaId)
        .is("eliminado_en", null),
      supabase
        .from("cliente_direcciones")
        .select("cliente_id, tipo")
        .eq("empresa_id", empresaId)
        .is("eliminado_en", null),
    ]);

  const activeClientes = clientesRes.error ? [] : (clientesRes.data ?? []);
  const activeClientIds = new Set(activeClientes.map((c) => c.id));

  for (const client of activeClientes) {
    const origenCode = resolveCanonicalCode(
      client.origen,
      settings.origenes_cliente,
    );
    if (origenCode) {
      incrementUsage(inUse.origenes_cliente, origenCode);
    }

    const docCode = resolveCanonicalCode(
      client.documento_tipo,
      settings.tipos_documento,
    );
    if (docCode) {
      incrementUsage(inUse.tipos_documento, docCode);
    }

    if (
      client.campos_personalizados &&
      typeof client.campos_personalizados === "object" &&
      !Array.isArray(client.campos_personalizados)
    ) {
      for (const [rawKey, rawVal] of Object.entries(
        client.campos_personalizados as Record<string, unknown>,
      )) {
        if (!isNonEmptyCustomFieldValue(rawVal)) continue;
        const fieldCode = resolveCanonicalCode(
          rawKey,
          settings.campos_personalizados,
        );
        if (fieldCode) {
          incrementUsage(inUse.campos_personalizados, fieldCode);
        }
      }
    }
  }

  const telefonos = telefonosRes.error ? [] : (telefonosRes.data ?? []);
  for (const row of telefonos) {
    if (!activeClientIds.has(row.cliente_id)) continue;
    const code = resolveCanonicalCode(row.tipo, settings.tipos_telefono);
    if (code) {
      incrementUsage(inUse.tipos_telefono, code);
    }
  }

  const correos = correosRes.error ? [] : (correosRes.data ?? []);
  for (const row of correos) {
    if (!activeClientIds.has(row.cliente_id)) continue;
    const code = resolveCanonicalCode(row.tipo, settings.tipos_correo);
    if (code) {
      incrementUsage(inUse.tipos_correo, code);
    }
  }

  const direcciones = direccionesRes.error ? [] : (direccionesRes.data ?? []);
  for (const row of direcciones) {
    if (!activeClientIds.has(row.cliente_id)) continue;
    const code = resolveCanonicalCode(row.tipo, settings.tipos_direccion);
    if (code) {
      incrementUsage(inUse.tipos_direccion, code);
    }
  }

  return inUse;
}

/**
 * Obtiene el bundle completo de configuración de clientes de una empresa,
 * sembrando valores de fábrica si la empresa aún no tiene fila en `clientes_configuracion`,
 * junto con los contadores `inUse` de opciones actualmente utilizadas por clientes activos.
 */
export async function getClientSettingsBundle(
  empresaId: string,
): Promise<ClientSettingsBundle> {
  const supabase = await createServerClient();
  const row = await ensureConfigRow(supabase, empresaId);
  const settings = normalizeClientSettings(row ?? DEFAULT_CLIENT_SETTINGS);
  const inUse = await computeClientSettingsInUse(supabase, empresaId, settings);

  return {
    id: row?.id ?? null,
    empresaId,
    settings,
    inUse,
    actualizadoEn: row?.actualizado_en ?? null,
  };
}

/**
 * Actualiza una sección puntual de `public.clientes_configuracion` preservando
 * automáticamente con `activo: false` cualquier opción, tipo de documento o campo
 * personalizado que ya esté siendo utilizado por clientes activos (VIT-105 AC #2).
 */
export async function updateClientSettingsSection<
  S extends ClientSettingsSection,
>(
  empresaId: string,
  userId: string,
  section: S,
  payload: ClientSettingsData[S],
): Promise<UpdateClientSettingsSectionResult> {
  const supabase = await createServerClient();
  const currentRow = await fetchActiveConfigRow(supabase, empresaId);
  const existingSettings = normalizeClientSettings(
    currentRow ?? DEFAULT_CLIENT_SETTINGS,
  );
  const currentInUse = await computeClientSettingsInUse(
    supabase,
    empresaId,
    existingSettings,
  );

  let valueToPersist: ClientSettingsData[S] = payload;
  let preservedInUseCodes: string[] = [];

  const sectionKey: ClientSettingsSection = section;

  if (
    sectionKey === "tipos_telefono" ||
    sectionKey === "tipos_correo" ||
    sectionKey === "tipos_direccion" ||
    sectionKey === "origenes_cliente"
  ) {
    const optionSection: ClientSettingsOptionSection = sectionKey;
    const merged = mergeOptionsPreservingInUse<ClientOptionItem>(
      payload as ClientOptionItem[],
      existingSettings[optionSection],
      currentInUse[optionSection],
    );
    valueToPersist = merged.items as ClientSettingsData[S];
    preservedInUseCodes = merged.preservedInUseCodes;
  } else if (sectionKey === "tipos_documento") {
    const merged = mergeOptionsPreservingInUse<ClientDocumentType>(
      payload as ClientDocumentType[],
      existingSettings.tipos_documento,
      currentInUse.tipos_documento,
    );
    valueToPersist = merged.items as ClientSettingsData[S];
    preservedInUseCodes = merged.preservedInUseCodes;
  } else if (sectionKey === "campos_personalizados") {
    const merged = mergeOptionsPreservingInUse<ClientCustomField>(
      payload as ClientCustomField[],
      existingSettings.campos_personalizados,
      currentInUse.campos_personalizados,
    );
    valueToPersist = merged.items as ClientSettingsData[S];
    preservedInUseCodes = merged.preservedInUseCodes;
  }

  let savedRow: ClientConfigRow | null = null;

  if (currentRow) {
    const updatePayload: ClientConfigUpdate = {
      actualizado_por: userId || null,
      [section]: toJsonValue(valueToPersist),
    };

    const { data, error } = await supabase
      .from("clientes_configuracion")
      .update(updatePayload)
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(
        error?.message || "No se pudo actualizar la configuración de clientes.",
      );
    }

    savedRow = data;
  } else {
    const nextSettings: ClientSettingsData = {
      ...existingSettings,
      [section]: valueToPersist,
    };

    const insertPayload: ClientConfigInsert = {
      empresa_id: empresaId,
      tipos_telefono: toJsonValue(nextSettings.tipos_telefono),
      tipos_correo: toJsonValue(nextSettings.tipos_correo),
      tipos_direccion: toJsonValue(nextSettings.tipos_direccion),
      origenes_cliente: toJsonValue(nextSettings.origenes_cliente),
      tipos_documento: toJsonValue(nextSettings.tipos_documento),
      campos_personalizados: toJsonValue(nextSettings.campos_personalizados),
      umbrales_segmentos: toJsonValue(nextSettings.umbrales_segmentos),
      creado_por: userId || null,
      actualizado_por: userId || null,
    };

    const { data, error } = await supabase
      .from("clientes_configuracion")
      .insert(insertPayload)
      .select("*")
      .single();

    if (error || !data) {
      throw new Error(
        error?.message ||
          "No se pudo crear la configuración de clientes de la empresa.",
      );
    }

    savedRow = data;
  }

  const updatedSettings = normalizeClientSettings(savedRow);

  // VIT-108 AC #1: al cambiar umbrales de segmentos, recalcular segmento_calculado de los clientes
  if (sectionKey === "umbrales_segmentos") {
    try {
      await recalculateCompanyClientSegments(
        empresaId,
        updatedSettings.umbrales_segmentos,
      );
    } catch (err) {
      console.warn(
        "[Vittkly ClientSettings] Error al recalcular segmentos tras actualizar umbrales:",
        err,
      );
    }
  }

  const updatedInUse = await computeClientSettingsInUse(
    supabase,
    empresaId,
    updatedSettings,
  );

  return {
    bundle: {
      id: savedRow.id,
      empresaId,
      settings: updatedSettings,
      inUse: updatedInUse,
      actualizadoEn: savedRow.actualizado_en ?? null,
    },
    preservedInUseCodes,
  };
}

/**
 * Helper reutilizable para el formulario de clientes (VIT-106): devuelve la configuración
 * normalizada de la empresa lista para poblar selects, validadores de número de documento
 * y campos personalizados sin requerir permisos de administrador.
 */
export async function getClientFormOptions(
  empresaId: string,
): Promise<ClientSettingsData> {
  const supabase = await createServerClient();
  const row = await fetchActiveConfigRow(supabase, empresaId);
  return normalizeClientSettings(row ?? DEFAULT_CLIENT_SETTINGS);
}
