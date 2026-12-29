import "server-only";

import {
  composePhoneNumber,
  isValidMobileForWhatsApp,
  normalizeClientSettings,
  resolveEffectiveClientSegment,
  type OrderableOption,
} from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { canUserEditClients } from "./clients.repository";

export type CrmAvisoActionKind =
  | "crm_missing_phone"
  | "crm_missing_origin"
  | "crm_obsolete_catalog"
  | "crm_at_risk";

export type CrmCatalogSection =
  "telefono" | "correo" | "direccion" | "documento" | "origen";

export interface CrmAvisoMeta {
  catalogSection?: CrmCatalogSection;
  obsoleteValue?: string;
  obsoleteLabel?: string;
  affectedClients?: Array<{ id: string; nombre: string }>;
}

export interface CrmAvisoOption {
  codigo: string;
  nombre: string;
}

export interface CrmAvisoAffectedClient {
  id: string;
  nombreCompleto: string;
  telefono: string | null;
  origen: string | null;
  currentValue: string | null;
  segmentoLabel?: string;
  segmentoColor?: string;
}

export interface CrmAvisoQuickFixBundle {
  kind: CrmAvisoActionKind;
  title: string;
  subtitle: string;
  canEdit: boolean;
  options: CrmAvisoOption[];
  clients: CrmAvisoAffectedClient[];
  catalogSection?: CrmCatalogSection;
  obsoleteValue?: string;
  obsoleteLabel?: string;
}

interface ClienteQuickFixRow {
  id: string;
  nombre_completo: string;
  activo?: boolean | null;
  telefono: string | null;
  documento_tipo: string | null;
  origen: string | null;
  segmento_manual: string | null;
  segmento_calculado: string | null;
}

interface ClienteTelefonoQuickFixRow {
  id: string;
  cliente_id: string;
  numero: string | null;
  tipo: string | null;
  es_principal: boolean | null;
}

interface ClienteTipoQuickFixRow {
  cliente_id: string;
  tipo: string | null;
}

const CATALOG_SECTION_LABELS: Record<CrmCatalogSection, string> = {
  telefono: "tipo de teléfono",
  correo: "tipo de correo",
  direccion: "tipo de dirección",
  documento: "tipo de documento",
  origen: "origen",
};

function getActiveOptions(items: readonly OrderableOption[]): CrmAvisoOption[] {
  return items
    .filter((item) => item.activo)
    .slice()
    .sort((a, b) => a.orden - b.orden)
    .map((item) => ({ codigo: item.codigo, nombre: item.nombre }));
}

function normalizeLookupKey(value: string): string {
  return value.trim().toLowerCase();
}

interface QueryResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

async function fetchAllRows<T>(baseQuery: unknown): Promise<QueryResult<T>> {
  const maybeRange = (baseQuery as { range?: unknown })?.range;
  if (typeof maybeRange !== "function") {
    return (
      (await (baseQuery as Promise<QueryResult<T>>)) ?? {
        data: [],
        error: null,
      }
    );
  }

  const pageSize = 1000;
  const maxRows = 5000;
  const allRows: T[] = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const res = await (
      baseQuery as {
        range: (from: number, to: number) => Promise<QueryResult<T>>;
      }
    ).range(offset, offset + pageSize - 1);

    if (res.error) {
      return { data: null, error: res.error };
    }

    const chunk = res.data ?? [];
    allRows.push(...chunk);

    if (chunk.length < pageSize) {
      break;
    }
  }

  return { data: allRows, error: null };
}

function buildObsoleteMatchKeys(
  rawValue: string,
  archivedItem?: OrderableOption,
): Set<string> {
  const keys = new Set<string>([normalizeLookupKey(rawValue)]);
  if (archivedItem) {
    keys.add(normalizeLookupKey(archivedItem.codigo));
    keys.add(normalizeLookupKey(archivedItem.nombre));
  }
  return keys;
}

function getSectionItems(
  settings: ReturnType<typeof normalizeClientSettings>,
  section: CrmCatalogSection,
): readonly OrderableOption[] {
  switch (section) {
    case "telefono":
      return settings.tipos_telefono;
    case "correo":
      return settings.tipos_correo;
    case "direccion":
      return settings.tipos_direccion;
    case "documento":
      return settings.tipos_documento;
    case "origen":
      return settings.origenes_cliente;
  }
}

export async function getCrmAvisoQuickFixBundle(
  empresaId: string,
  kind: CrmAvisoActionKind,
  meta?: CrmAvisoMeta,
): Promise<CrmAvisoQuickFixBundle> {
  const supabase = await createServerClient();

  const [
    canEdit,
    clientesRes,
    telefonosRes,
    correosRes,
    direccionesRes,
    configRes,
  ] = await Promise.all([
    canUserEditClients(empresaId),
    fetchAllRows<ClienteQuickFixRow>(
      supabase
        .from("clientes")
        .select(
          "id, nombre_completo, activo, telefono, documento_tipo, origen, segmento_manual, segmento_calculado",
        )
        .eq("empresa_id", empresaId)
        .is("eliminado_en", null)
        .order("nombre_completo", { ascending: true }),
    ),
    fetchAllRows<ClienteTelefonoQuickFixRow>(
      supabase
        .from("cliente_telefonos")
        .select("id, cliente_id, numero, tipo, es_principal")
        .eq("empresa_id", empresaId)
        .is("eliminado_en", null),
    ),
    fetchAllRows<ClienteTipoQuickFixRow>(
      supabase
        .from("cliente_correos")
        .select("cliente_id, tipo")
        .eq("empresa_id", empresaId)
        .is("eliminado_en", null),
    ),
    fetchAllRows<ClienteTipoQuickFixRow>(
      supabase
        .from("cliente_direcciones")
        .select("cliente_id, tipo")
        .eq("empresa_id", empresaId)
        .is("eliminado_en", null),
    ),
    supabase
      .from("clientes_configuracion")
      .select(
        "tipos_telefono, tipos_correo, tipos_direccion, tipos_documento, origenes_cliente, campos_personalizados, umbrales_segmentos",
      )
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null)
      .maybeSingle(),
  ]);

  if (clientesRes.error) {
    throw new Error(
      `No se pudieron cargar los clientes afectados: ${clientesRes.error.message}`,
    );
  }

  const clientes = (clientesRes.data ?? []) as ClienteQuickFixRow[];
  const activeClientes = clientes.filter((c) => c.activo !== false);
  const telefonos = (telefonosRes.data ?? []) as ClienteTelefonoQuickFixRow[];
  const correos = (correosRes.data ?? []) as ClienteTipoQuickFixRow[];
  const direcciones = (direccionesRes.data ?? []) as ClienteTipoQuickFixRow[];
  const settings = normalizeClientSettings(configRes.data ?? null);

  if (kind === "crm_missing_phone") {
    const phonesByClient = new Map<string, ClienteTelefonoQuickFixRow[]>();
    for (const p of telefonos) {
      const list = phonesByClient.get(p.cliente_id) ?? [];
      list.push(p);
      phonesByClient.set(p.cliente_id, list);
    }

    const affected = activeClientes
      .filter((c) => {
        const clientPhones = phonesByClient.get(c.id) ?? [];
        return (
          !clientPhones.some((p) => isValidMobileForWhatsApp(p.numero)) &&
          !isValidMobileForWhatsApp(c.telefono)
        );
      })
      .map<CrmAvisoAffectedClient>((c) => ({
        id: c.id,
        nombreCompleto: c.nombre_completo,
        telefono: c.telefono,
        origen: c.origen,
        currentValue: c.telefono,
      }));

    return {
      kind,
      title:
        affected.length === 1
          ? "1 cliente activo sin celular válido"
          : `${affected.length} clientes activos sin celular válido`,
      subtitle:
        "Completa un número celular válido para habilitar WhatsApp y recordatorios.",
      canEdit,
      options: getActiveOptions(settings.tipos_telefono),
      clients: affected,
    };
  }

  if (kind === "crm_missing_origin") {
    const affected = activeClientes
      .filter((c) => !(c.origen ?? "").trim())
      .map<CrmAvisoAffectedClient>((c) => ({
        id: c.id,
        nombreCompleto: c.nombre_completo,
        telefono: c.telefono,
        origen: c.origen,
        currentValue: null,
      }));

    return {
      kind,
      title:
        affected.length === 1
          ? "1 cliente sin origen"
          : `${affected.length} clientes sin origen`,
      subtitle:
        "Asigna el canal por el que llegó cada cliente para medir tus fuentes de captación.",
      canEdit,
      options: getActiveOptions(settings.origenes_cliente),
      clients: affected,
    };
  }

  if (kind === "crm_obsolete_catalog") {
    const section = meta?.catalogSection;
    const obsoleteValue = (meta?.obsoleteValue ?? "").trim();

    if (!section || !obsoleteValue) {
      throw new Error(
        "Faltan parámetros del catálogo obsoleto para cargar los clientes afectados.",
      );
    }

    const targetKey = normalizeLookupKey(obsoleteValue);
    const sectionItems = getSectionItems(settings, section);
    const archivedItem = sectionItems.find(
      (item) =>
        normalizeLookupKey(item.codigo) === targetKey ||
        normalizeLookupKey(item.nombre) === targetKey,
    );
    const displayLabel =
      meta?.obsoleteLabel || archivedItem?.nombre || obsoleteValue;
    const sectionLabel = CATALOG_SECTION_LABELS[section];
    const matchKeys = buildObsoleteMatchKeys(obsoleteValue, archivedItem);
    const activeClientIds = new Set(activeClientes.map((c) => c.id));

    const affectedIds = new Set<string>();
    if (section === "telefono") {
      for (const row of telefonos) {
        if (
          activeClientIds.has(row.cliente_id) &&
          matchKeys.has(normalizeLookupKey(row.tipo ?? ""))
        ) {
          affectedIds.add(row.cliente_id);
        }
      }
    } else if (section === "correo") {
      for (const row of correos) {
        if (
          activeClientIds.has(row.cliente_id) &&
          matchKeys.has(normalizeLookupKey(row.tipo ?? ""))
        ) {
          affectedIds.add(row.cliente_id);
        }
      }
    } else if (section === "direccion") {
      for (const row of direcciones) {
        if (
          activeClientIds.has(row.cliente_id) &&
          matchKeys.has(normalizeLookupKey(row.tipo ?? ""))
        ) {
          affectedIds.add(row.cliente_id);
        }
      }
    } else if (section === "documento") {
      for (const c of activeClientes) {
        if (matchKeys.has(normalizeLookupKey(c.documento_tipo ?? ""))) {
          affectedIds.add(c.id);
        }
      }
    } else if (section === "origen") {
      for (const c of activeClientes) {
        if (matchKeys.has(normalizeLookupKey(c.origen ?? ""))) {
          affectedIds.add(c.id);
        }
      }
    }

    const affected = activeClientes
      .filter((c) => affectedIds.has(c.id))
      .map<CrmAvisoAffectedClient>((c) => ({
        id: c.id,
        nombreCompleto: c.nombre_completo,
        telefono: c.telefono,
        origen: c.origen,
        currentValue: obsoleteValue,
      }));

    return {
      kind,
      title:
        affected.length === 1
          ? `1 cliente con ${sectionLabel} obsoleto («${displayLabel}»)`
          : `${affected.length} clientes con ${sectionLabel} obsoleto («${displayLabel}»)`,
      subtitle:
        "Reemplaza el valor obsoleto por una opción activa de forma individual o en lote.",
      canEdit,
      options: getActiveOptions(sectionItems),
      clients: affected,
      catalogSection: section,
      obsoleteValue,
      obsoleteLabel: displayLabel,
    };
  }

  // crm_at_risk
  const affected: CrmAvisoAffectedClient[] = [];
  for (const c of activeClientes) {
    const segment = resolveEffectiveClientSegment(
      c,
      settings.umbrales_segmentos,
    );
    if (segment.key === "en_riesgo") {
      affected.push({
        id: c.id,
        nombreCompleto: c.nombre_completo,
        telefono: c.telefono,
        origen: c.origen,
        currentValue: segment.label,
        segmentoLabel: segment.label,
        segmentoColor: segment.color,
      });
    }
  }

  return {
    kind: "crm_at_risk",
    title:
      affected.length === 1
        ? "1 cliente en riesgo"
        : `${affected.length} clientes en riesgo`,
    subtitle:
      "Clientes que llevan tiempo sin servicio según tus umbrales de segmentación.",
    canEdit,
    options: [],
    clients: affected,
  };
}

export async function quickFixClientPhoneInDb(
  empresaId: string,
  userId: string,
  input: { clienteId: string; prefijo: string; numeroLocal: string },
): Promise<{ ok: true; numero: string } | { ok: false; error: string }> {
  const numero = composePhoneNumber(input.prefijo, input.numeroLocal);
  if (!isValidMobileForWhatsApp(numero)) {
    return {
      ok: false,
      error: "Ingresa un número de celular válido para WhatsApp.",
    };
  }

  const nowIso = new Date().toISOString();
  const supabase = await createServerClient();

  const { data: clientRow, error: clientErr } = await supabase
    .from("clientes")
    .select("id")
    .eq("id", input.clienteId)
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null)
    .maybeSingle();

  if (clientErr || !clientRow) {
    return {
      ok: false,
      error: "No se encontró el cliente en la empresa activa.",
    };
  }

  const [{ data: existingPhones }, { data: configRow }] = await Promise.all([
    supabase
      .from("cliente_telefonos")
      .select("id, es_principal")
      .eq("empresa_id", empresaId)
      .eq("cliente_id", input.clienteId)
      .is("eliminado_en", null),
    supabase
      .from("clientes_configuracion")
      .select("tipos_telefono")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null)
      .maybeSingle(),
  ]);

  const phonesList = (existingPhones ?? []) as Array<{
    id: string;
    es_principal: boolean | null;
  }>;
  const targetPhone =
    phonesList.find((p) => p.es_principal) ?? phonesList[0] ?? null;

  if (targetPhone) {
    const { error: updatePhoneErr } = await supabase
      .from("cliente_telefonos")
      .update({
        numero,
        actualizado_por: userId,
        actualizado_en: nowIso,
      })
      .eq("id", targetPhone.id)
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null);

    if (updatePhoneErr) {
      return {
        ok: false,
        error: `No se pudo actualizar el teléfono: ${updatePhoneErr.message}`,
      };
    }
  } else {
    const settings = normalizeClientSettings(configRow ?? null);
    const activePhoneTypes = getActiveOptions(settings.tipos_telefono);
    const defaultType = activePhoneTypes[0]?.codigo ?? "movil";

    const { error: insertPhoneErr } = await supabase
      .from("cliente_telefonos")
      .insert({
        empresa_id: empresaId,
        cliente_id: input.clienteId,
        tipo: defaultType,
        numero,
        es_principal: true,
        usos: [],
        creado_por: userId,
        actualizado_por: userId,
      });

    if (insertPhoneErr) {
      return {
        ok: false,
        error: `No se pudo registrar el teléfono: ${insertPhoneErr.message}`,
      };
    }
  }

  const { error: mirrorErr } = await supabase
    .from("clientes")
    .update({
      telefono: numero,
      actualizado_por: userId,
      actualizado_en: nowIso,
    })
    .eq("id", input.clienteId)
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null);

  if (mirrorErr) {
    return {
      ok: false,
      error: `No se pudo sincronizar el teléfono del cliente: ${mirrorErr.message}`,
    };
  }

  return { ok: true, numero };
}

export async function quickFixClientOriginInDb(
  empresaId: string,
  userId: string,
  input: { clienteId: string; origenCodigo: string },
): Promise<{ ok: true; origen: string } | { ok: false; error: string }> {
  const origen = input.origenCodigo.trim();
  if (!origen) {
    return { ok: false, error: "Selecciona un origen válido." };
  }

  const supabase = await createServerClient();
  const { data: updated, error } = await supabase
    .from("clientes")
    .update({
      origen,
      actualizado_por: userId,
      actualizado_en: new Date().toISOString(),
    })
    .eq("id", input.clienteId)
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null)
    .select("id")
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      error: `No se pudo actualizar el origen: ${error.message}`,
    };
  }

  if (!updated) {
    return {
      ok: false,
      error: "No se encontró el cliente en la empresa activa.",
    };
  }

  return { ok: true, origen };
}

export async function quickFixObsoleteCatalogValueInDb(
  empresaId: string,
  userId: string,
  input: {
    catalogSection: CrmCatalogSection;
    oldValue: string;
    newValue: string;
    clienteIds: string[];
  },
): Promise<{ ok: true; updatedCount: number } | { ok: false; error: string }> {
  const oldValue = input.oldValue.trim();
  const newValue = input.newValue.trim();
  const clienteIds = Array.from(new Set(input.clienteIds));

  if (!oldValue || !newValue || clienteIds.length === 0) {
    return {
      ok: false,
      error: "Datos incompletos para actualizar el catálogo.",
    };
  }

  const nowIso = new Date().toISOString();
  const supabase = await createServerClient();

  const { data: configData } = await supabase
    .from("clientes_configuracion")
    .select(
      "tipos_telefono, tipos_correo, tipos_direccion, tipos_documento, origenes_cliente, campos_personalizados, umbrales_segmentos",
    )
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null)
    .maybeSingle();

  const settings = normalizeClientSettings(configData ?? null);
  const sectionItems = getSectionItems(settings, input.catalogSection);
  const targetKey = normalizeLookupKey(oldValue);
  const archivedItem = sectionItems.find(
    (item) =>
      normalizeLookupKey(item.codigo) === targetKey ||
      normalizeLookupKey(item.nombre) === targetKey,
  );
  const matchKeys = buildObsoleteMatchKeys(oldValue, archivedItem);

  const tableConfig: Record<
    CrmCatalogSection,
    {
      table:
        | "cliente_telefonos"
        | "cliente_correos"
        | "cliente_direcciones"
        | "clientes";
      idFilterColumn: "cliente_id" | "id";
      valueColumn: "tipo" | "documento_tipo" | "origen";
    }
  > = {
    telefono: {
      table: "cliente_telefonos",
      idFilterColumn: "cliente_id",
      valueColumn: "tipo",
    },
    correo: {
      table: "cliente_correos",
      idFilterColumn: "cliente_id",
      valueColumn: "tipo",
    },
    direccion: {
      table: "cliente_direcciones",
      idFilterColumn: "cliente_id",
      valueColumn: "tipo",
    },
    documento: {
      table: "clientes",
      idFilterColumn: "id",
      valueColumn: "documento_tipo",
    },
    origen: {
      table: "clientes",
      idFilterColumn: "id",
      valueColumn: "origen",
    },
  };

  const { table, idFilterColumn, valueColumn } =
    tableConfig[input.catalogSection];

  const { data: candidateRows, error: fetchError } = await supabase
    .from(table)
    .select(`id, ${valueColumn}`)
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null)
    .in(idFilterColumn, clienteIds);

  if (fetchError) {
    return {
      ok: false,
      error: `No se pudo actualizar: ${fetchError.message}`,
    };
  }

  const matchingRowIds = (
    (candidateRows ?? []) as unknown as Array<Record<string, unknown>>
  )
    .filter((row) =>
      matchKeys.has(normalizeLookupKey(String(row[valueColumn] ?? ""))),
    )
    .map((row) => String(row.id));

  if (matchingRowIds.length === 0) {
    return { ok: true, updatedCount: 0 };
  }

  const updatePayload = {
    [valueColumn]: newValue,
    actualizado_por: userId,
    actualizado_en: nowIso,
  } as never;

  const { data, error } = await supabase
    .from(table)
    .update(updatePayload)
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null)
    .in("id", matchingRowIds)
    .select("id");

  if (error) {
    return { ok: false, error: `No se pudo actualizar: ${error.message}` };
  }
  return { ok: true, updatedCount: (data ?? []).length };
}
