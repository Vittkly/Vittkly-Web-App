import "server-only";

import {
  buildClientDisplayName,
  countClientsBySegment,
  DEFAULT_CLIENT_SETTINGS,
  normalizeClientConfigFromJson,
  normalizeClientSettings,
  resolveEffectiveClientSegment,
  type ResolvedClientSegment,
} from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";
import type {
  ClientAuditEventItem,
  ClientCommercialMetrics,
  ClientDirectoryBundle,
} from "../types/client-directory.types";
import {
  createEmptyCommercialMetrics,
  normalizeClientRecord,
} from "../utils/client-normalizer.utils";
import { canUserEditClients } from "./clients.repository";
import type {
  ClientHistoryOrderItem,
  ClientHistoryQuoteItem,
} from "./clients-profile.repository";

const OPEN_QUOTE_STATES = new Set(["borrador", "enviada"]);
const SOLD_QUOTE_STATES = new Set(["aprobada", "convertida"]);
const CLIENTS_PAGE_BATCH_SIZE = 1000;
const CLIENTS_MAX_PAGES = 5;

interface PagedQueryLike<T> {
  range?: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>;
  limit: (count: number) => PromiseLike<{ data: T[] | null; error: unknown }>;
}

/**
 * Pagina consultas de PostgREST en lotes de 1000 filas (máx. 5 páginas = 5000)
 * para evitar el recorte silencioso de `max_rows = 1000` en Supabase Cloud.
 */
async function fetchPagedRows<T>(
  buildQuery: () => PagedQueryLike<T>,
): Promise<{ data: T[]; error: unknown }> {
  const probe = buildQuery();
  if (typeof probe.range !== "function") {
    const res = await probe.limit(CLIENTS_PAGE_BATCH_SIZE * CLIENTS_MAX_PAGES);
    return { data: res.data ?? [], error: res.error ?? null };
  }

  const allRows: T[] = [];
  for (let page = 0; page < CLIENTS_MAX_PAGES; page += 1) {
    const from = page * CLIENTS_PAGE_BATCH_SIZE;
    const to = from + CLIENTS_PAGE_BATCH_SIZE - 1;
    const query = page === 0 ? probe : buildQuery();
    if (typeof query.range !== "function") {
      break;
    }
    const res = await query.range(from, to);
    if (res.error) {
      return { data: allRows, error: res.error };
    }
    const batch = res.data ?? [];
    allRows.push(...batch);
    if (batch.length < CLIENTS_PAGE_BATCH_SIZE) {
      break;
    }
  }
  return { data: allRows, error: null };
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

/**
 * Obtiene únicamente el segmento efectivo (manual o automático) de un cliente
 * sin cargar historial de órdenes ni cotizaciones.
 */
export async function getClientEffectiveSegment(
  empresaId: string,
  clienteId: string,
): Promise<ResolvedClientSegment | null> {
  const supabase = await createServerClient();

  const [clientRes, settingsRes] = await Promise.all([
    supabase
      .from("clientes")
      .select("segmento_manual, segmento_calculado")
      .eq("empresa_id", empresaId)
      .eq("id", clienteId)
      .is("eliminado_en", null)
      .maybeSingle(),
    supabase
      .from("clientes_configuracion")
      .select("umbrales_segmentos")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null)
      .maybeSingle(),
  ]);

  if (clientRes.error || !clientRes.data) {
    return null;
  }

  const settings = normalizeClientSettings(
    settingsRes.data ?? DEFAULT_CLIENT_SETTINGS,
  );
  return resolveEffectiveClientSegment(
    clientRes.data,
    settings.umbrales_segmentos,
  );
}

/**
 * Obtiene el historial reciente de órdenes de trabajo y cotizaciones de un cliente
 * para mostrarlo dentro de la ficha modal sin recargar datos base del cliente.
 */
export async function getClientHistoryById(
  empresaId: string,
  clienteId: string,
): Promise<{
  orders: ClientHistoryOrderItem[];
  quotes: ClientHistoryQuoteItem[];
}> {
  const supabase = await createServerClient();

  const [ordersRes, quotesRes] = await Promise.all([
    supabase
      .from("ordenes_trabajo")
      .select(
        "id, codigo, titulo, estado, fecha_programada, completado_en, monto_total, moneda, distrito",
      )
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .is("eliminado_en", null)
      .order("fecha_programada", { ascending: false })
      .limit(50),
    supabase
      .from("cotizaciones")
      .select("id, codigo, titulo, estado, fecha_emision, total, moneda")
      .eq("empresa_id", empresaId)
      .eq("cliente_id", clienteId)
      .is("eliminado_en", null)
      .order("fecha_emision", { ascending: false })
      .limit(50),
  ]);

  const orders: ClientHistoryOrderItem[] = ordersRes.error
    ? []
    : (ordersRes.data ?? []).map((o) => ({
        id: o.id,
        codigo: o.codigo,
        titulo: o.titulo,
        estado: o.estado,
        fechaProgramada: o.fecha_programada,
        completadoEn: o.completado_en,
        montoTotal: Number(o.monto_total || 0),
        moneda: o.moneda,
        distrito: o.distrito,
      }));

  const quotes: ClientHistoryQuoteItem[] = quotesRes.error
    ? []
    : (quotesRes.data ?? []).map((q) => ({
        id: q.id,
        codigo: q.codigo,
        titulo: q.titulo,
        estado: q.estado,
        fechaEmision: q.fecha_emision,
        total: Number(q.total || 0),
        moneda: q.moneda,
      }));

  return { orders, quotes };
}

function formatAuditTimestampEsPe(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function translateAuditAction(rawAction: string): string {
  const normalized = rawAction.trim().toLowerCase();
  if (normalized === "crear" || normalized === "insert") return "Creado";
  if (normalized === "editar" || normalized === "update") return "Editado";
  if (normalized === "borrar" || normalized === "delete") return "Eliminado";
  return rawAction.trim() || "Actualizado";
}

function readClientLoadModeFromAudit(
  despues: unknown,
): "Carga masiva" | "Carga individual" {
  if (!despues || typeof despues !== "object" || Array.isArray(despues)) {
    return "Carga individual";
  }
  const custom = (despues as Record<string, unknown>).campos_personalizados;
  if (!custom || typeof custom !== "object" || Array.isArray(custom)) {
    return "Carga individual";
  }
  return (custom as Record<string, unknown>)._origen_carga === "masiva"
    ? "Carga masiva"
    : "Carga individual";
}

/**
 * Obtiene el historial de auditoría de un cliente desde `auditoria`.
 * Si falla la consulta o RLS restringe el acceso, degrada de forma segura a `[]`.
 */
export async function getClientAuditHistoryById(
  empresaId: string,
  clienteId: string,
): Promise<ClientAuditEventItem[]> {
  try {
    const supabase = await createServerClient();
    const { data, error } = await supabase
      .from("auditoria")
      .select(
        "id, accion, actor_nombre, actor_correo, detalle, campos_modificados, despues, creado_en",
      )
      .eq("empresa_id", empresaId)
      .eq("registro_id", clienteId)
      .eq("tabla", "clientes")
      .order("creado_en", { ascending: false })
      .limit(50);

    if (error || !data) {
      return [];
    }

    return data.map((row) => {
      const normalizedAction = row.accion.trim().toLowerCase();
      const isCreateAction =
        normalizedAction === "crear" || normalizedAction === "insert";
      const actionLabel = translateAuditAction(row.accion);
      const campos = Array.isArray(row.campos_modificados)
        ? row.campos_modificados.filter(
            (c): c is string => typeof c === "string" && c.trim().length > 0,
          )
        : [];
      const detalle = row.detalle?.trim() || "";
      const resumen = isCreateAction
        ? `Creado · ${readClientLoadModeFromAudit(row.despues)}`
        : detalle ||
          (campos.length > 0
            ? `${actionLabel} (${campos.join(", ")})`
            : actionLabel);

      return {
        id: String(row.id),
        actorNombre:
          row.actor_nombre?.trim() || row.actor_correo?.trim() || "Usuario",
        accion: actionLabel,
        resumen,
        camposModificados: campos,
        creadoEnFormatted: formatAuditTimestampEsPe(row.creado_en),
      };
    });
  } catch {
    return [];
  }
}

/**
 * Carga el directorio completo de clientes con métricas reales agregadas desde
 * `ordenes_trabajo` y `cotizaciones` (con degradación segura a 0 / null).
 */
export async function listClientsDirectoryBundle(
  empresaId: string,
): Promise<ClientDirectoryBundle> {
  const supabase = await createServerClient();

  const [
    clientsRes,
    settingsRes,
    phonesRes,
    emailsRes,
    addressesRes,
    ordersRes,
    quotesRes,
    canEdit,
  ] = await Promise.all([
    fetchPagedRows(() =>
      supabase
        .from("clientes")
        .select(
          "id, tipo_persona, nombre_completo, nombres, apellidos, razon_social, nombre_comercial, documento_tipo, documento_numero, origen, telefono, correo, direccion, distrito, referencia, latitud, longitud, notas, campos_personalizados, segmento_calculado, segmento_manual, creado_en, actualizado_en",
        )
        .eq("empresa_id", empresaId)
        .is("eliminado_en", null)
        .order("creado_en", { ascending: false }),
    ),
    supabase
      .from("clientes_configuracion")
      .select("*")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null)
      .maybeSingle(),
    supabase
      .from("cliente_telefonos")
      .select("cliente_id, numero, tipo, etiqueta_contacto, es_principal")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
    supabase
      .from("cliente_correos")
      .select("cliente_id, correo, tipo, etiqueta_contacto, es_principal")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
    supabase
      .from("cliente_direcciones")
      .select(
        "cliente_id, tipo, direccion, distrito, provincia, departamento, referencia, anillo_cobertura, latitud, longitud, es_principal",
      )
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
    supabase
      .from("ordenes_trabajo")
      .select(
        "cliente_id, estado, monto_total, completado_en, fecha_programada, creado_en",
      )
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
    supabase
      .from("cotizaciones")
      .select("cliente_id, estado, total")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
    canUserEditClients(empresaId),
  ]);

  const settings = normalizeClientSettings(
    settingsRes.data ?? DEFAULT_CLIENT_SETTINGS,
  );
  const config = normalizeClientConfigFromJson(settingsRes.data);
  const rawClients = clientsRes.error ? [] : (clientsRes.data ?? []);

  const phonesByClient = new Map<
    string,
    Array<{
      numero: string;
      tipo: string;
      etiqueta_contacto: string | null;
      es_principal: boolean;
    }>
  >();
  if (!phonesRes.error && phonesRes.data) {
    for (const phone of phonesRes.data) {
      const list = phonesByClient.get(phone.cliente_id) ?? [];
      list.push(phone);
      phonesByClient.set(phone.cliente_id, list);
    }
  }

  const emailsByClient = new Map<
    string,
    Array<{
      correo: string;
      tipo: string;
      etiqueta_contacto: string | null;
      es_principal: boolean;
    }>
  >();
  if (!emailsRes.error && emailsRes.data) {
    for (const email of emailsRes.data) {
      const list = emailsByClient.get(email.cliente_id) ?? [];
      list.push(email);
      emailsByClient.set(email.cliente_id, list);
    }
  }

  const addressesByClient = new Map<
    string,
    Array<{
      tipo: string;
      direccion: string;
      distrito: string | null;
      provincia: string | null;
      departamento: string | null;
      referencia: string | null;
      anillo_cobertura: string | null;
      latitud: number | null;
      longitud: number | null;
      es_principal: boolean;
    }>
  >();
  if (!addressesRes.error && addressesRes.data) {
    for (const addr of addressesRes.data) {
      const list = addressesByClient.get(addr.cliente_id) ?? [];
      list.push(addr);
      addressesByClient.set(addr.cliente_id, list);
    }
  }

  const metricsByClient = new Map<string, ClientCommercialMetrics>();
  const ensureMetrics = (clientId: string): ClientCommercialMetrics => {
    const existing = metricsByClient.get(clientId);
    if (existing) return existing;
    const empty = createEmptyCommercialMetrics();
    metricsByClient.set(clientId, empty);
    return empty;
  };

  if (!ordersRes.error && ordersRes.data) {
    for (const order of ordersRes.data) {
      if (order.estado === "cancelada") continue;
      const agg = ensureMetrics(order.cliente_id);
      agg.completedServicesCount += 1;
      agg.totalPurchasedAmount += Number(order.monto_total || 0);

      const dateStr =
        order.completado_en || order.fecha_programada || order.creado_en;
      if (dateStr) {
        const nextMs = new Date(dateStr).getTime();
        const prevMs = agg.lastServiceDate
          ? new Date(agg.lastServiceDate).getTime()
          : Number.NaN;
        if (
          !Number.isNaN(nextMs) &&
          (Number.isNaN(prevMs) || nextMs > prevMs)
        ) {
          agg.lastServiceDate = dateStr;
        }
      }
    }
  }

  if (!quotesRes.error && quotesRes.data) {
    for (const quote of quotesRes.data) {
      const agg = ensureMetrics(quote.cliente_id);
      agg.quotesCount += 1;
      if (SOLD_QUOTE_STATES.has(quote.estado)) {
        agg.soldQuotesCount += 1;
      }
      if (OPEN_QUOTE_STATES.has(quote.estado)) {
        agg.openQuotesCount += 1;
        agg.openPipelineAmount += Number(quote.total || 0);
      }
    }
  }

  const segmentCounts = countClientsBySegment(
    rawClients,
    settings.umbrales_segmentos,
  );

  const clients = rawClients.map((c) => {
    const phones = phonesByClient.get(c.id) ?? [];
    const primaryPhone = phones.find((p) => p.es_principal) ?? phones[0];
    const secondaryPhone = phones.find((p) => p !== primaryPhone) ?? null;
    const emails = emailsByClient.get(c.id) ?? [];
    const primaryEmail = emails.find((e) => e.es_principal) ?? emails[0];
    const addresses = addressesByClient.get(c.id) ?? [];
    const primaryAddress =
      addresses.find((a) => a.es_principal) ?? addresses[0];
    const companyName =
      c.tipo_persona === "empresa"
        ? c.nombre_comercial?.trim() || c.razon_social?.trim() || null
        : null;
    const computedDisplayName =
      buildClientDisplayName(c) || c.nombre_completo.trim() || "Sin nombre";
    const customFields =
      c.campos_personalizados &&
      typeof c.campos_personalizados === "object" &&
      !Array.isArray(c.campos_personalizados)
        ? (c.campos_personalizados as Record<string, unknown>)
        : null;

    return {
      ...normalizeClientRecord({
        id: c.id,
        fullName: computedDisplayName,
        companyName,
        personType: c.tipo_persona,
        documentType: c.documento_tipo,
        documentNumber: c.documento_numero,
        segment: resolveEffectiveClientSegment(c, settings.umbrales_segmentos),
        originCode: c.origen,
        originLabel: resolveOptionLabel(c.origen, settings.origenes_cliente),
        phone: primaryPhone?.numero ?? c.telefono,
        phoneType: primaryPhone?.tipo ?? null,
        extraPhonesCount: Math.max(0, phones.length - 1),
        email: primaryEmail?.correo ?? c.correo,
        district: primaryAddress?.distrito ?? c.distrito,
        address: primaryAddress?.direccion ?? c.direccion,
        reference: primaryAddress?.referencia ?? c.referencia,
        city: primaryAddress?.provincia ?? primaryAddress?.departamento ?? null,
        lat:
          primaryAddress?.latitud !== null &&
          primaryAddress?.latitud !== undefined
            ? Number(primaryAddress.latitud)
            : c.latitud !== null && c.latitud !== undefined
              ? Number(c.latitud)
              : null,
        lng:
          primaryAddress?.longitud !== null &&
          primaryAddress?.longitud !== undefined
            ? Number(primaryAddress.longitud)
            : c.longitud !== null && c.longitud !== undefined
              ? Number(c.longitud)
              : null,
        extraAddressesCount: Math.max(0, addresses.length - 1),
        metrics: metricsByClient.get(c.id) ?? createEmptyCommercialMetrics(),
        notes: c.notas,
        createdAt: c.creado_en,
        updatedAt: c.actualizado_en,
      }),
      firstName: c.nombres?.trim() || null,
      lastName: c.apellidos?.trim() || null,
      legalName: c.razon_social?.trim() || null,
      tradeName: c.nombre_comercial?.trim() || null,
      phoneContact: primaryPhone?.etiqueta_contacto?.trim() || null,
      secondaryPhone: secondaryPhone?.numero?.trim() || null,
      secondaryPhoneType: secondaryPhone?.tipo?.trim() || null,
      emailType: primaryEmail?.tipo?.trim() || null,
      emailContact: primaryEmail?.etiqueta_contacto?.trim() || null,
      addressType: primaryAddress?.tipo?.trim() || null,
      department: primaryAddress?.departamento?.trim() || null,
      province: primaryAddress?.provincia?.trim() || null,
      coverageRing: primaryAddress?.anillo_cobertura?.trim() || null,
      customFields,
    };
  });

  return {
    clients,
    segmentCounts,
    thresholds: settings.umbrales_segmentos,
    config,
    canEdit,
    loadError: clientsRes.error
      ? "No se pudo cargar el directorio de clientes."
      : null,
  };
}
