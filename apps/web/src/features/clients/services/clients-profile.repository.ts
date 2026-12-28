import "server-only";

import {
  CLIENTS_PAGE_SIZE,
  CLIENT_FILTER_NO_DISTRICT,
  CLIENT_FILTER_NO_ORIGIN,
  calculateClientSegment,
  calculateDaysBetween,
  countClientsBySegment,
  DEFAULT_CLIENT_SETTINGS,
  escapeSqlLikePattern,
  extractPhoneSearchDigits,
  getPeruDistricts,
  normalizeClientSearchText,
  normalizeClientSettings,
  resolveEffectiveClientSegment,
  type ClientDirectoryFilters,
  type ClientSegmentCounts,
  type ClientSegmentKey,
  type ClientSegmentMetrics,
  type ClientSegmentThresholds,
  type ClientSettingsData,
  type ResolvedClientSegment,
} from "@vittkly/shared";
import type { Database } from "@vittkly/db-types";
import { createClient as createServerClient } from "@/lib/supabase/server";

type ClientRow = Database["public"]["Tables"]["clientes"]["Row"];
type PhoneRow = Database["public"]["Tables"]["cliente_telefonos"]["Row"];
type EmailRow = Database["public"]["Tables"]["cliente_correos"]["Row"];
type AddressRow = Database["public"]["Tables"]["cliente_direcciones"]["Row"];
type WorkOrderRow = Database["public"]["Tables"]["ordenes_trabajo"]["Row"];
type QuoteRow = Database["public"]["Tables"]["cotizaciones"]["Row"];

export interface ClientHistoryOrderItem {
  id: string;
  codigo: string;
  titulo: string;
  estado: string;
  fechaProgramada: string;
  completadoEn: string | null;
  montoTotal: number;
  moneda: string;
  distrito: string | null;
}

export interface ClientHistoryQuoteItem {
  id: string;
  codigo: string;
  titulo: string | null;
  estado: string;
  fechaEmision: string;
  total: number;
  moneda: string;
}

export interface ClientProfileData {
  id: string;
  empresaId: string;
  tipoPersona: "persona" | "empresa";
  displayName: string;
  nombres: string | null;
  apellidos: string | null;
  razonSocial: string | null;
  nombreComercial: string | null;
  documentoTipo: string | null;
  documentoTipoLabel: string | null;
  documentoNumero: string | null;
  origen: string | null;
  origenLabel: string | null;
  notas: string | null;
  creadoEn: string;
  actualizadoEn: string;
  segment: ResolvedClientSegment;
  metrics: {
    comprasCount: number;
    montoTotal: number;
    cotizacionesCount: number;
    ultimoServicioEn: string | null;
    diasSinServicio: number | null;
  };
  telefonos: Array<{
    id: string;
    numero: string;
    tipo: string;
    tipoLabel: string;
    esPrincipal: boolean;
    etiquetaContacto: string | null;
    usos: string[];
  }>;
  correos: Array<{
    id: string;
    correo: string;
    tipo: string;
    tipoLabel: string;
    esPrincipal: boolean;
    etiquetaContacto: string | null;
    usos: string[];
  }>;
  direcciones: Array<{
    id: string;
    tipo: string;
    tipoLabel: string;
    direccion: string;
    distrito: string | null;
    provincia: string | null;
    departamento: string | null;
    referencia: string | null;
    esPrincipal: boolean;
  }>;
  camposPersonalizados: Array<{
    codigo: string;
    nombre: string;
    tipo: string;
    unidad?: string;
    valor: unknown;
    archivado: boolean;
  }>;
  ordenes: ClientHistoryOrderItem[];
  cotizaciones: ClientHistoryQuoteItem[];
  settings: ClientSettingsData;
}

export interface ClientDirectorySummaryRow {
  id: string;
  displayName: string;
  tipoPersona: string;
  documentoTipo: string | null;
  documentoNumero: string | null;
  origen?: string | null;
  origenLabel: string | null;
  telefonoPrincipal: string | null;
  correoPrincipal: string | null;
  distritoPrincipal: string | null;
  direccionPrincipal?: string | null;
  segment: ResolvedClientSegment;
  creadoEn: string;
}

export interface ClientDirectorySegmentsBundle {
  clients: ClientDirectorySummaryRow[];
  segmentCounts: ClientSegmentCounts;
  thresholds: ClientSegmentThresholds;
  totalCount?: number;
  totalCompanyClients?: number;
  hasMore?: boolean;
  nextOffset?: number;
  availableDistricts?: string[];
  appliedFilters?: ClientDirectoryFilters;
}

function buildDisplayName(client: {
  tipo_persona: string;
  nombre_comercial: string | null;
  razon_social: string | null;
  nombres: string | null;
  apellidos: string | null;
  nombre_completo: string;
}): string {
  if (client.tipo_persona === "empresa") {
    return (
      client.nombre_comercial?.trim() ||
      client.razon_social?.trim() ||
      client.nombre_completo.trim() ||
      "Sin nombre"
    );
  }
  const full = [client.nombres, client.apellidos]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(" ")
    .trim();
  return full || client.nombre_completo.trim() || "Sin nombre";
}

function resolveOptionLabel(
  code: string | null | undefined,
  options: ReadonlyArray<{ codigo: string; nombre: string }>,
): string | null {
  if (!code || !code.trim()) return null;
  const target = code.trim().toLowerCase();
  const match = options.find(
    (opt) =>
      opt.codigo.trim().toLowerCase() === target ||
      opt.nombre.trim().toLowerCase() === target,
  );
  return match ? match.nombre : code.trim();
}

function aggregatePurchaseMetrics(
  orders: ReadonlyArray<
    Pick<
      WorkOrderRow,
      | "cliente_id"
      | "estado"
      | "monto_total"
      | "completado_en"
      | "fecha_programada"
      | "creado_en"
    >
  >,
): Map<string, ClientSegmentMetrics> {
  const byClient = new Map<
    string,
    {
      comprasCount: number;
      montoTotal: number;
      firstDateMs: number | null;
      lastDateMs: number | null;
    }
  >();

  for (const order of orders) {
    if (order.estado === "cancelada") continue;

    const current = byClient.get(order.cliente_id) ?? {
      comprasCount: 0,
      montoTotal: 0,
      firstDateMs: null,
      lastDateMs: null,
    };

    current.comprasCount += 1;
    current.montoTotal += Number(order.monto_total || 0);

    const dateStr =
      order.completado_en || order.fecha_programada || order.creado_en;
    const ms = dateStr ? new Date(dateStr).getTime() : Number.NaN;
    if (!Number.isNaN(ms)) {
      if (current.firstDateMs === null || ms < current.firstDateMs) {
        current.firstDateMs = ms;
      }
      if (current.lastDateMs === null || ms > current.lastDateMs) {
        current.lastDateMs = ms;
      }
    }

    byClient.set(order.cliente_id, current);
  }

  const result = new Map<string, ClientSegmentMetrics>();
  for (const [clientId, agg] of byClient.entries()) {
    result.set(clientId, {
      comprasCount: agg.comprasCount,
      montoTotal: agg.montoTotal,
      primeraCompraEn:
        agg.firstDateMs !== null
          ? new Date(agg.firstDateMs).toISOString()
          : null,
      ultimoServicioEn:
        agg.lastDateMs !== null ? new Date(agg.lastDateMs).toISOString() : null,
    });
  }

  return result;
}

async function fetchCompanyClientSettings(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  empresaId: string,
): Promise<ClientSettingsData> {
  const { data } = await supabase
    .from("clientes_configuracion")
    .select("*")
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null)
    .maybeSingle();

  return normalizeClientSettings(data ?? DEFAULT_CLIENT_SETTINGS);
}

/**
 * Recalcula `segmento_calculado` para todos los clientes activos de la empresa
 * usando sus órdenes válidas y los umbrales configurados en `clientes_configuracion`.
 * Se invoca automáticamente cuando el administrador guarda nuevos umbrales (VIT-108 AC #1).
 */
export async function recalculateCompanyClientSegments(
  empresaId: string,
  thresholdsOverride?: ClientSegmentThresholds,
): Promise<{ evaluatedCount: number; updatedCount: number }> {
  const supabase = await createServerClient();
  const thresholds =
    thresholdsOverride ??
    (await fetchCompanyClientSettings(supabase, empresaId)).umbrales_segmentos;

  const [clientsRes, ordersRes] = await Promise.all([
    supabase
      .from("clientes")
      .select("id, segmento_calculado")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
    supabase
      .from("ordenes_trabajo")
      .select(
        "cliente_id, estado, monto_total, completado_en, fecha_programada, creado_en",
      )
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
  ]);

  if (clientsRes.error) {
    throw new Error(
      `No se pudieron obtener los clientes para recalcular segmentos: ${clientsRes.error.message}`,
    );
  }

  const clients = clientsRes.data ?? [];
  if (clients.length === 0) {
    return { evaluatedCount: 0, updatedCount: 0 };
  }

  const orders = ordersRes.error ? [] : (ordersRes.data ?? []);
  const metricsByClient = aggregatePurchaseMetrics(orders);
  const now = new Date();

  const idsByNextSegment = new Map<ClientSegmentKey, string[]>();

  for (const client of clients) {
    const metrics = metricsByClient.get(client.id) ?? {
      comprasCount: 0,
      montoTotal: 0,
    };
    const nextSegment = calculateClientSegment(metrics, thresholds, now);

    if (client.segmento_calculado !== nextSegment) {
      const bucket = idsByNextSegment.get(nextSegment) ?? [];
      bucket.push(client.id);
      idsByNextSegment.set(nextSegment, bucket);
    }
  }

  let updatedCount = 0;

  for (const [nextSegment, ids] of idsByNextSegment.entries()) {
    const { error } = await supabase
      .from("clientes")
      .update({ segmento_calculado: nextSegment })
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null)
      .in("id", ids);

    if (error) {
      throw new Error(
        `No se pudo actualizar el segmento calculado (${nextSegment}): ${error.message}`,
      );
    }
    updatedCount += ids.length;
  }

  return {
    evaluatedCount: clients.length,
    updatedCount,
  };
}

/**
 * Obtiene la ficha completa de un cliente (datos, contactos, direcciones,
 * campos personalizados, segmento automático/manual e historial de órdenes y cotizaciones).
 */
export async function getClientProfileById(
  empresaId: string,
  clientId: string,
): Promise<ClientProfileData | null> {
  const supabase = await createServerClient();

  const [
    clientRes,
    phonesRes,
    emailsRes,
    addressesRes,
    ordersRes,
    quotesRes,
    settings,
  ] = await Promise.all([
    supabase
      .from("clientes")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("id", clientId)
      .is("eliminado_en", null)
      .maybeSingle(),
    supabase
      .from("cliente_telefonos")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clientId)
      .is("eliminado_en", null)
      .order("es_principal", { ascending: false })
      .order("creado_en", { ascending: true }),
    supabase
      .from("cliente_correos")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clientId)
      .is("eliminado_en", null)
      .order("es_principal", { ascending: false })
      .order("creado_en", { ascending: true }),
    supabase
      .from("cliente_direcciones")
      .select("*")
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clientId)
      .is("eliminado_en", null)
      .order("es_principal", { ascending: false })
      .order("creado_en", { ascending: true }),
    supabase
      .from("ordenes_trabajo")
      .select(
        "id, cliente_id, codigo, titulo, estado, fecha_programada, completado_en, monto_total, moneda, distrito, creado_en",
      )
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clientId)
      .is("eliminado_en", null)
      .order("fecha_programada", { ascending: false })
      .limit(50),
    supabase
      .from("cotizaciones")
      .select("id, codigo, titulo, estado, fecha_emision, total, moneda")
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clientId)
      .is("eliminado_en", null)
      .order("fecha_emision", { ascending: false })
      .limit(50),
    fetchCompanyClientSettings(supabase, empresaId),
  ]);

  if (clientRes.error || !clientRes.data) {
    return null;
  }

  const client: ClientRow = clientRes.data;
  const phones: PhoneRow[] = phonesRes.error ? [] : (phonesRes.data ?? []);
  const emails: EmailRow[] = emailsRes.error ? [] : (emailsRes.data ?? []);
  const addresses: AddressRow[] = addressesRes.error
    ? []
    : (addressesRes.data ?? []);
  const orders = ordersRes.error ? [] : (ordersRes.data ?? []);
  const quotes: Array<
    Pick<
      QuoteRow,
      | "id"
      | "codigo"
      | "titulo"
      | "estado"
      | "fecha_emision"
      | "total"
      | "moneda"
    >
  > = quotesRes.error ? [] : (quotesRes.data ?? []);

  const metricsMap = aggregatePurchaseMetrics(orders);
  const clientMetrics = metricsMap.get(client.id) ?? {
    comprasCount: 0,
    montoTotal: 0,
    primeraCompraEn: null,
    ultimoServicioEn: null,
  };

  const calculatedKey = calculateClientSegment(
    clientMetrics,
    settings.umbrales_segmentos,
  );
  const resolvedSegment = resolveEffectiveClientSegment(
    {
      segmento_manual: client.segmento_manual,
      segmento_calculado: calculatedKey,
    },
    settings.umbrales_segmentos,
  );

  const telefonos =
    phones.length > 0
      ? phones.map((p) => ({
          id: p.id,
          numero: p.numero,
          tipo: p.tipo,
          tipoLabel:
            resolveOptionLabel(p.tipo, settings.tipos_telefono) ?? p.tipo,
          esPrincipal: p.es_principal,
          etiquetaContacto: p.etiqueta_contacto,
          usos: p.usos ?? [],
        }))
      : client.telefono
        ? [
            {
              id: `legacy-phone-${client.id}`,
              numero: client.telefono,
              tipo: "movil",
              tipoLabel:
                resolveOptionLabel("movil", settings.tipos_telefono) ?? "Móvil",
              esPrincipal: true,
              etiquetaContacto: null,
              usos: [],
            },
          ]
        : [];

  const correos =
    emails.length > 0
      ? emails.map((e) => ({
          id: e.id,
          correo: e.correo,
          tipo: e.tipo,
          tipoLabel:
            resolveOptionLabel(e.tipo, settings.tipos_correo) ?? e.tipo,
          esPrincipal: e.es_principal,
          etiquetaContacto: e.etiqueta_contacto,
          usos: e.usos ?? [],
        }))
      : client.correo
        ? [
            {
              id: `legacy-email-${client.id}`,
              correo: client.correo,
              tipo: "personal",
              tipoLabel:
                resolveOptionLabel("personal", settings.tipos_correo) ??
                "Personal",
              esPrincipal: true,
              etiquetaContacto: null,
              usos: [],
            },
          ]
        : [];

  const direcciones =
    addresses.length > 0
      ? addresses.map((a) => ({
          id: a.id,
          tipo: a.tipo,
          tipoLabel:
            resolveOptionLabel(a.tipo, settings.tipos_direccion) ?? a.tipo,
          direccion: a.direccion,
          distrito: a.distrito,
          provincia: a.provincia,
          departamento: a.departamento,
          referencia: a.referencia,
          esPrincipal: a.es_principal,
        }))
      : client.direccion
        ? [
            {
              id: `legacy-address-${client.id}`,
              tipo: "casa",
              tipoLabel:
                resolveOptionLabel("casa", settings.tipos_direccion) ?? "Casa",
              direccion: client.direccion,
              distrito: client.distrito,
              provincia: null,
              departamento: null,
              referencia: client.referencia,
              esPrincipal: true,
            },
          ]
        : [];

  // Campos personalizados: combina definiciones configuradas con valores guardados (preservando históricos)
  const rawCustomValues =
    client.campos_personalizados &&
    typeof client.campos_personalizados === "object" &&
    !Array.isArray(client.campos_personalizados)
      ? (client.campos_personalizados as Record<string, unknown>)
      : {};

  const seenCodes = new Set<string>();
  const camposPersonalizados: ClientProfileData["camposPersonalizados"] = [];

  for (const fieldDef of settings.campos_personalizados
    .slice()
    .sort((a, b) => a.orden - b.orden)) {
    const val = rawCustomValues[fieldDef.codigo];
    const hasValue = val !== undefined && val !== null && val !== "";
    if (!fieldDef.activo && !hasValue) continue;
    seenCodes.add(fieldDef.codigo);
    camposPersonalizados.push({
      codigo: fieldDef.codigo,
      nombre: fieldDef.nombre,
      tipo: fieldDef.tipo,
      unidad: fieldDef.unidad,
      valor: hasValue ? val : null,
      archivado: !fieldDef.activo,
    });
  }

  for (const [key, val] of Object.entries(rawCustomValues)) {
    if (seenCodes.has(key)) continue;
    if (val === undefined || val === null || val === "") continue;
    camposPersonalizados.push({
      codigo: key,
      nombre: key,
      tipo: "texto",
      valor: val,
      archivado: true,
    });
  }

  const ultimoServicioStr =
    typeof clientMetrics.ultimoServicioEn === "string"
      ? clientMetrics.ultimoServicioEn
      : null;

  return {
    id: client.id,
    empresaId: client.empresa_id,
    tipoPersona: client.tipo_persona === "empresa" ? "empresa" : "persona",
    displayName: buildDisplayName(client),
    nombres: client.nombres,
    apellidos: client.apellidos,
    razonSocial: client.razon_social,
    nombreComercial: client.nombre_comercial,
    documentoTipo: client.documento_tipo,
    documentoTipoLabel: resolveOptionLabel(
      client.documento_tipo,
      settings.tipos_documento,
    ),
    documentoNumero: client.documento_numero,
    origen: client.origen,
    origenLabel: resolveOptionLabel(client.origen, settings.origenes_cliente),
    notas: client.notas,
    creadoEn: client.creado_en,
    actualizadoEn: client.actualizado_en,
    segment: resolvedSegment,
    metrics: {
      comprasCount: clientMetrics.comprasCount,
      montoTotal: clientMetrics.montoTotal,
      cotizacionesCount: quotes.length,
      ultimoServicioEn: ultimoServicioStr,
      diasSinServicio: calculateDaysBetween(ultimoServicioStr),
    },
    telefonos,
    correos,
    direcciones,
    camposPersonalizados,
    ordenes: orders.map((o) => ({
      id: o.id,
      codigo: o.codigo,
      titulo: o.titulo,
      estado: o.estado,
      fechaProgramada: o.fecha_programada,
      completadoEn: o.completado_en,
      montoTotal: Number(o.monto_total || 0),
      moneda: o.moneda,
      distrito: o.distrito,
    })),
    cotizaciones: quotes.map((q) => ({
      id: q.id,
      codigo: q.codigo,
      titulo: q.titulo,
      estado: q.estado,
      fechaEmision: q.fecha_emision,
      total: Number(q.total || 0),
      moneda: q.moneda,
    })),
    settings,
  };
}

/**
 * Actualiza el segmento asignado manualmente a un cliente (`null` vuelve a automático).
 */
export async function updateClientManualSegment(
  empresaId: string,
  clientId: string,
  userId: string,
  segmentoManual: ClientSegmentKey | null,
): Promise<ResolvedClientSegment> {
  const supabase = await createServerClient();

  const { data, error } = await supabase
    .from("clientes")
    .update({
      segmento_manual: segmentoManual,
      actualizado_por: userId || null,
    })
    .eq("empresa_id", empresaId)
    .eq("id", clientId)
    .is("eliminado_en", null)
    .select("segmento_manual, segmento_calculado")
    .single();

  if (error || !data) {
    throw new Error(
      error?.message || "No se pudo actualizar el segmento del cliente.",
    );
  }

  const settings = await fetchCompanyClientSettings(supabase, empresaId);
  return resolveEffectiveClientSegment(data, settings.umbrales_segmentos);
}

function extractDistrictsFromCoverageRings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const districts: string[] = [];
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      districts.push(item.trim());
    } else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      if (Array.isArray(obj.distritos)) {
        for (const d of obj.distritos) {
          if (typeof d === "string" && d.trim()) districts.push(d.trim());
        }
      }
      if (typeof obj.distrito === "string" && obj.distrito.trim()) {
        districts.push(obj.distrito.trim());
      }
      if (
        !Array.isArray(obj.distritos) &&
        typeof obj.distrito !== "string" &&
        typeof obj.nombre === "string" &&
        obj.nombre.trim()
      ) {
        districts.push(obj.nombre.trim());
      }
    }
  }
  return districts;
}

/**
 * Lista clientes activos de la empresa con buscador rápido (< 1s con 2,000+ clientes
 * usando `texto_busqueda` con índice GIN `pg_trgm`, `numero_digitos` y `correo_normalizado`),
 * filtros por origen, distrito, tipo, último servicio, total comprado, seguimiento,
 * datos faltantes y segmento, y paginación de 50 en 50 (VIT-107 + VIT-108).
 */
export async function listClientsWithSegments(
  empresaId: string,
  rawFilters?: Partial<ClientDirectoryFilters>,
): Promise<ClientDirectorySegmentsBundle> {
  const supabase = await createServerClient();

  const filters: ClientDirectoryFilters = {
    q: (rawFilters?.q ?? "").trim(),
    origen: (rawFilters?.origen ?? "").trim(),
    distrito: (rawFilters?.distrito ?? "").trim(),
    tipo: rawFilters?.tipo,
    segmento: rawFilters?.segmento,
    orden: rawFilters?.orden ?? "recientes",
    ultimo_servicio: rawFilters?.ultimo_servicio,
    total_comprado: rawFilters?.total_comprado,
    seguimiento: rawFilters?.seguimiento,
    faltantes: rawFilters?.faltantes,
    limit: rawFilters?.limit ?? CLIENTS_PAGE_SIZE,
    offset: rawFilters?.offset ?? 0,
  };

  const normalizedQuery = normalizeClientSearchText(filters.q);
  const queryDigits = extractPhoneSearchDigits(filters.q);
  const docQuery = filters.q.replace(/[^A-Za-z0-9]+/g, "").toUpperCase();

  const needsOrderMetrics = Boolean(
    filters.ultimo_servicio || filters.total_comprado || filters.seguimiento,
  );
  const hasSpecificDistrictFilter = Boolean(
    filters.distrito && filters.distrito !== CLIENT_FILTER_NO_DISTRICT,
  );

  // 1. Consultas paralelas de configuración, resumen global de segmentos/distritos y coincidencias secundarias
  const [
    summaryRes,
    configRowRes,
    addressDistrictsRes,
    phoneMatchRes,
    emailMatchRes,
    districtMatchRes,
    ordersMetricsRes,
  ] = await Promise.all([
    supabase
      .from("clientes")
      .select("id, segmento_calculado, segmento_manual, distrito")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
    supabase
      .from("clientes_configuracion")
      .select("*")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null)
      .maybeSingle(),
    supabase
      .from("cliente_direcciones")
      .select("distrito")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null)
      .not("distrito", "is", null)
      .limit(1000),
    queryDigits.length >= 3
      ? supabase
          .from("cliente_telefonos")
          .select("cliente_id")
          .eq("empresa_id", empresaId)
          .is("eliminado_en", null)
          .ilike("numero_digitos", `%${queryDigits}%`)
          .limit(500)
      : Promise.resolve({ data: [], error: null }),
    normalizedQuery.length >= 3
      ? supabase
          .from("cliente_correos")
          .select("cliente_id")
          .eq("empresa_id", empresaId)
          .is("eliminado_en", null)
          .ilike(
            "correo_normalizado",
            `%${escapeSqlLikePattern(normalizedQuery)}%`,
          )
          .limit(500)
      : Promise.resolve({ data: [], error: null }),
    hasSpecificDistrictFilter
      ? supabase
          .from("cliente_direcciones")
          .select("cliente_id")
          .eq("empresa_id", empresaId)
          .is("eliminado_en", null)
          .ilike("distrito", escapeSqlLikePattern(filters.distrito))
          .limit(1000)
      : Promise.resolve({ data: [], error: null }),
    needsOrderMetrics
      ? supabase
          .from("ordenes_trabajo")
          .select(
            "cliente_id, estado, monto_total, completado_en, fecha_programada, creado_en",
          )
          .eq("empresa_id", empresaId)
          .is("eliminado_en", null)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const settings = normalizeClientSettings(
    configRowRes.data ?? DEFAULT_CLIENT_SETTINGS,
  );
  const summaryRows = summaryRes.error ? [] : (summaryRes.data ?? []);
  const totalCompanyClients = summaryRows.length;
  const segmentCounts = countClientsBySegment(
    summaryRows,
    settings.umbrales_segmentos,
  );

  // Distritos dinámicos desde BD (clientes + cliente_direcciones + anillos_cobertura) con fallback Lima/Callao
  const districtSet = new Set<string>();
  for (const row of summaryRows) {
    if (row.distrito && row.distrito.trim()) {
      districtSet.add(row.distrito.trim());
    }
  }
  for (const addrRow of addressDistrictsRes.error
    ? []
    : (addressDistrictsRes.data ?? [])) {
    if (addrRow.distrito && addrRow.distrito.trim()) {
      districtSet.add(addrRow.distrito.trim());
    }
  }
  for (const ringDist of extractDistrictsFromCoverageRings(
    configRowRes.data?.anillos_cobertura,
  )) {
    districtSet.add(ringDist);
  }
  if (districtSet.size === 0) {
    for (const d of getPeruDistricts("Lima", "Lima")) {
      districtSet.add(d);
    }
    for (const d of getPeruDistricts("Callao", "Callao")) {
      districtSet.add(d);
    }
  }
  const availableDistricts = Array.from(districtSet).sort((a, b) =>
    a.localeCompare(b, "es"),
  );

  // Filtro por métricas derivadas de órdenes (ultimo_servicio, total_comprado, seguimiento)
  let metricsMatchedIds: string[] | null = null;
  if (needsOrderMetrics) {
    const orders = ordersMetricsRes.error ? [] : (ordersMetricsRes.data ?? []);
    const purchaseByClient = aggregatePurchaseMetrics(orders);

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const endOfTodayMs = endOfToday.getTime();

    const followUpByClient = new Map<
      string,
      { hasDueOrOverdue: boolean; hasFuture: boolean }
    >();
    for (const order of orders) {
      if (
        order.estado === "completada" ||
        order.estado === "pagada" ||
        order.estado === "cancelada"
      ) {
        continue;
      }
      const scheduledMs = order.fecha_programada
        ? new Date(order.fecha_programada).getTime()
        : Number.NaN;
      if (Number.isNaN(scheduledMs)) continue;
      const entry = followUpByClient.get(order.cliente_id) ?? {
        hasDueOrOverdue: false,
        hasFuture: false,
      };
      if (scheduledMs <= endOfTodayMs) {
        entry.hasDueOrOverdue = true;
      } else {
        entry.hasFuture = true;
      }
      followUpByClient.set(order.cliente_id, entry);
    }

    const now = new Date();
    metricsMatchedIds = summaryRows
      .filter((row) => {
        const metrics = purchaseByClient.get(row.id) ?? {
          comprasCount: 0,
          montoTotal: 0,
          primeraCompraEn: null,
          ultimoServicioEn: null,
        };

        if (filters.ultimo_servicio) {
          const daysSince = calculateDaysBetween(
            typeof metrics.ultimoServicioEn === "string"
              ? metrics.ultimoServicioEn
              : null,
            now,
          );
          if (filters.ultimo_servicio === "nunca_compro") {
            if (metrics.comprasCount > 0) return false;
          } else if (daysSince === null) {
            return false;
          } else if (filters.ultimo_servicio === "ultimos_30d") {
            if (daysSince > 30) return false;
          } else if (filters.ultimo_servicio === "31_a_90d") {
            if (daysSince < 31 || daysSince > 90) return false;
          } else if (filters.ultimo_servicio === "91_a_180d") {
            if (daysSince < 91 || daysSince > 180) return false;
          } else if (filters.ultimo_servicio === "mas_180d") {
            if (daysSince <= 180) return false;
          }
        }

        if (filters.total_comprado) {
          const total = metrics.montoTotal;
          if (filters.total_comprado === "sin_compras" && total > 0) {
            return false;
          }
          if (
            filters.total_comprado === "hasta_300" &&
            (total <= 0 || total > 300)
          ) {
            return false;
          }
          if (
            filters.total_comprado === "300_a_1000" &&
            (total <= 300 || total > 1000)
          ) {
            return false;
          }
          if (filters.total_comprado === "mas_1000" && total <= 1000) {
            return false;
          }
        }

        if (filters.seguimiento) {
          const followUp = followUpByClient.get(row.id);
          if (
            filters.seguimiento === "vencido_o_hoy" &&
            !followUp?.hasDueOrOverdue
          ) {
            return false;
          }
          if (
            filters.seguimiento === "programado_futuro" &&
            (!followUp?.hasFuture || followUp.hasDueOrOverdue)
          ) {
            return false;
          }
          if (
            filters.seguimiento === "sin_seguimiento" &&
            (followUp?.hasDueOrOverdue || followUp?.hasFuture)
          ) {
            return false;
          }
        }

        return true;
      })
      .map((r) => r.id);

    if (metricsMatchedIds.length === 0) {
      return {
        clients: [],
        segmentCounts,
        thresholds: settings.umbrales_segmentos,
        totalCount: 0,
        totalCompanyClients,
        hasMore: false,
        nextOffset: 0,
        availableDistricts,
        appliedFilters: filters,
      };
    }
  }

  // 2. Consulta paginada (50 en 50) con filtros en servidor
  let query = supabase
    .from("clientes")
    .select(
      "id, tipo_persona, nombre_completo, nombres, apellidos, razon_social, nombre_comercial, documento_tipo, documento_numero, origen, telefono, correo, distrito, direccion, segmento_calculado, segmento_manual, creado_en",
      { count: "exact" },
    )
    .eq("empresa_id", empresaId)
    .is("eliminado_en", null);

  if (metricsMatchedIds) {
    query = query.in("id", metricsMatchedIds);
  }

  if (filters.tipo === "persona") {
    query = query.in("tipo_persona", ["persona", "particular"]);
  } else if (filters.tipo === "empresa") {
    query = query.eq("tipo_persona", "empresa");
  }

  if (filters.origen === CLIENT_FILTER_NO_ORIGIN) {
    query = query.or("origen.is.null,origen.eq.");
  } else if (filters.origen) {
    query = query.eq("origen", filters.origen);
  }

  if (filters.distrito === CLIENT_FILTER_NO_DISTRICT) {
    query = query.or("distrito.is.null,distrito.eq.");
  } else if (filters.distrito) {
    const escapedDistrict = escapeSqlLikePattern(filters.distrito);
    const matchedDistrictIds = Array.from(
      new Set(
        (districtMatchRes.error ? [] : (districtMatchRes.data ?? [])).map(
          (r) => r.cliente_id,
        ),
      ),
    );
    if (matchedDistrictIds.length > 0) {
      query = query.or(
        `distrito.ilike.${escapedDistrict},id.in.(${matchedDistrictIds.join(",")})`,
      );
    } else {
      query = query.ilike("distrito", escapedDistrict);
    }
  }

  if (filters.segmento) {
    query = query.or(
      `segmento_manual.eq.${filters.segmento},and(segmento_manual.is.null,segmento_calculado.eq.${filters.segmento})`,
    );
  }

  if (filters.faltantes === "sin_telefono") {
    query = query.or("telefono.is.null,telefono.eq.");
  } else if (filters.faltantes === "sin_correo") {
    query = query.or("correo.is.null,correo.eq.");
  } else if (filters.faltantes === "sin_documento") {
    query = query.or("documento_numero.is.null,documento_numero.eq.");
  } else if (filters.faltantes === "sin_distrito") {
    query = query.or("distrito.is.null,distrito.eq.");
  }

  if (normalizedQuery) {
    const escapedNorm = escapeSqlLikePattern(normalizedQuery);
    const orClauses: string[] = [`texto_busqueda.ilike.%${escapedNorm}%`];

    if (docQuery.length >= 2) {
      orClauses.push(
        `documento_numero_normalizado.ilike.%${escapeSqlLikePattern(docQuery)}%`,
      );
    }

    const matchedContactIds = Array.from(
      new Set([
        ...(phoneMatchRes.error ? [] : (phoneMatchRes.data ?? [])).map(
          (r) => r.cliente_id,
        ),
        ...(emailMatchRes.error ? [] : (emailMatchRes.data ?? [])).map(
          (r) => r.cliente_id,
        ),
      ]),
    );

    if (matchedContactIds.length > 0) {
      orClauses.push(`id.in.(${matchedContactIds.join(",")})`);
    }

    query = query.or(orClauses.join(","));
  }

  const from = filters.offset;
  const to = filters.offset + filters.limit - 1;

  if (filters.orden === "nombre_asc") {
    query = query.order("nombre_completo", { ascending: true });
  } else if (filters.orden === "nombre_desc") {
    query = query.order("nombre_completo", { ascending: false });
  } else if (filters.orden === "distrito_asc") {
    query = query
      .order("distrito", { ascending: true, nullsFirst: false })
      .order("nombre_completo", { ascending: true });
  } else {
    query = query.order("creado_en", { ascending: false });
  }

  const { data: rawClientsData, count, error } = await query.range(from, to);

  const rawClients = error ? [] : (rawClientsData ?? []);
  const totalCount = typeof count === "number" ? count : rawClients.length;

  const clients: ClientDirectorySummaryRow[] = rawClients.map((c) => ({
    id: c.id,
    displayName: buildDisplayName(c),
    tipoPersona: c.tipo_persona,
    documentoTipo: c.documento_tipo,
    documentoNumero: c.documento_numero,
    origen: c.origen,
    origenLabel: resolveOptionLabel(c.origen, settings.origenes_cliente),
    telefonoPrincipal: c.telefono,
    correoPrincipal: c.correo,
    distritoPrincipal: c.distrito,
    direccionPrincipal: c.direccion,
    segment: resolveEffectiveClientSegment(c, settings.umbrales_segmentos),
    creadoEn: c.creado_en,
  }));

  const nextOffset = from + clients.length;
  const hasMore = nextOffset < totalCount;

  return {
    clients,
    segmentCounts,
    thresholds: settings.umbrales_segmentos,
    totalCount,
    totalCompanyClients,
    hasMore,
    nextOffset,
    availableDistricts,
    appliedFilters: filters,
  };
}
