import "server-only";

import { CLIENT_SEGMENT_KEYS } from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database.types";
import { DEFAULT_CLIENT_ADVANCED_FILTERS } from "../constants/client-directory.constants";
import type {
  ClientAdvancedFilters,
  ClientMissingDataFilterOption,
  ClientPersonTypeFilter,
  ClientPhoneFilter,
  ClientSavedView,
  ClientSavedViewFilters,
  ClientSegmentChipFilter,
  ClientServiceFilter,
} from "../types/client-directory.types";

const DEFAULT_SORT_PRESET = "fullName:asc";

const VALID_SEGMENT_TABS = new Set<string>([
  "all",
  ...CLIENT_SEGMENT_KEYS,
  "with_services",
  "direct",
]);

const VALID_PHONE_FILTERS = new Set<string>([
  "all",
  "with_phone",
  "without_phone",
]);

const VALID_SERVICE_FILTERS = new Set<string>([
  "all",
  "with_services",
  "without_services",
]);

const VALID_PERSON_TYPE_FILTERS = new Set<string>([
  "all",
  "persona",
  "empresa",
]);

const VALID_MISSING_DATA_FILTERS = new Set<string>([
  "all",
  "sin_telefono",
  "sin_documento",
  "sin_correo",
  "sin_distrito",
]);

const MISSING_TABLE_ERROR_MESSAGE =
  "Falta aplicar la migración de vistas guardadas (cliente_vistas_guardadas) en la base de datos.";

interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
}

interface ClientSavedViewRow {
  id: string;
  nombre: string;
  filtros: unknown;
  creado_en: string;
}

export function isMissingSavedViewsTableError(
  error: SupabaseErrorLike | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205") return true;
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("cliente_vistas_guardadas") &&
    (msg.includes("does not exist") || msg.includes("schema cache"))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeSavedViewFilters(
  raw: unknown,
): ClientSavedViewFilters {
  const obj = isRecord(raw) ? raw : {};
  const rawAdv = isRecord(obj.advancedFilters) ? obj.advancedFilters : {};

  const advancedFilters: ClientAdvancedFilters = {
    originCode:
      typeof rawAdv.originCode === "string" && rawAdv.originCode.trim()
        ? rawAdv.originCode.trim()
        : DEFAULT_CLIENT_ADVANCED_FILTERS.originCode,
    phoneFilter:
      typeof rawAdv.phoneFilter === "string" &&
      VALID_PHONE_FILTERS.has(rawAdv.phoneFilter)
        ? (rawAdv.phoneFilter as ClientPhoneFilter)
        : DEFAULT_CLIENT_ADVANCED_FILTERS.phoneFilter,
    serviceFilter:
      typeof rawAdv.serviceFilter === "string" &&
      VALID_SERVICE_FILTERS.has(rawAdv.serviceFilter)
        ? (rawAdv.serviceFilter as ClientServiceFilter)
        : DEFAULT_CLIENT_ADVANCED_FILTERS.serviceFilter,
    personTypeFilter:
      typeof rawAdv.personTypeFilter === "string" &&
      VALID_PERSON_TYPE_FILTERS.has(rawAdv.personTypeFilter)
        ? (rawAdv.personTypeFilter as ClientPersonTypeFilter)
        : DEFAULT_CLIENT_ADVANCED_FILTERS.personTypeFilter,
    districtFilter:
      typeof rawAdv.districtFilter === "string" && rawAdv.districtFilter.trim()
        ? rawAdv.districtFilter.trim()
        : DEFAULT_CLIENT_ADVANCED_FILTERS.districtFilter,
    missingDataFilter:
      typeof rawAdv.missingDataFilter === "string" &&
      VALID_MISSING_DATA_FILTERS.has(rawAdv.missingDataFilter)
        ? (rawAdv.missingDataFilter as ClientMissingDataFilterOption)
        : DEFAULT_CLIENT_ADVANCED_FILTERS.missingDataFilter,
  };

  const segmentTab =
    typeof obj.segmentTab === "string" && VALID_SEGMENT_TABS.has(obj.segmentTab)
      ? (obj.segmentTab as ClientSegmentChipFilter)
      : "all";

  return {
    search: typeof obj.search === "string" ? obj.search : "",
    segmentTab,
    sortPreset:
      typeof obj.sortPreset === "string" && obj.sortPreset.trim()
        ? obj.sortPreset.trim()
        : DEFAULT_SORT_PRESET,
    advancedFilters,
  };
}

function mapRowToSavedView(row: ClientSavedViewRow): ClientSavedView {
  return {
    id: row.id,
    nombre: row.nombre,
    filtros: normalizeSavedViewFilters(row.filtros),
    creadoEn: row.creado_en,
  };
}

export async function listClientSavedViews(
  empresaId: string,
  usuarioId: string,
): Promise<ClientSavedView[]> {
  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("cliente_vistas_guardadas")
    .select("id, nombre, filtros, creado_en")
    .eq("empresa_id", empresaId)
    .eq("usuario_id", usuarioId)
    .order("creado_en", { ascending: false });

  if (error) {
    if (isMissingSavedViewsTableError(error)) {
      return [];
    }
    throw new Error(
      `No se pudieron cargar las vistas guardadas: ${error.message}`,
    );
  }

  return (data ?? []).map((row) =>
    mapRowToSavedView(row as ClientSavedViewRow),
  );
}

export async function createClientSavedView(
  empresaId: string,
  usuarioId: string,
  nombre: string,
  filtros: ClientSavedViewFilters,
): Promise<ClientSavedView> {
  const supabase = await createServerClient();
  const normalizedFiltros = normalizeSavedViewFilters(filtros);

  const { data, error } = await supabase
    .from("cliente_vistas_guardadas")
    .insert({
      empresa_id: empresaId,
      usuario_id: usuarioId,
      nombre: nombre.trim(),
      filtros: normalizedFiltros as unknown as Json,
    })
    .select("id, nombre, filtros, creado_en")
    .single();

  if (error) {
    if (isMissingSavedViewsTableError(error)) {
      throw new Error(MISSING_TABLE_ERROR_MESSAGE);
    }
    throw new Error(
      `No se pudo guardar la vista personalizada: ${error.message}`,
    );
  }

  return mapRowToSavedView(data as ClientSavedViewRow);
}

export async function deleteClientSavedView(
  empresaId: string,
  usuarioId: string,
  viewId: string,
): Promise<void> {
  const supabase = await createServerClient();
  const { error } = await supabase
    .from("cliente_vistas_guardadas")
    .delete()
    .eq("id", viewId)
    .eq("empresa_id", empresaId)
    .eq("usuario_id", usuarioId);

  if (error) {
    if (isMissingSavedViewsTableError(error)) {
      throw new Error(MISSING_TABLE_ERROR_MESSAGE);
    }
    throw new Error(`No se pudo eliminar la vista guardada: ${error.message}`);
  }
}
