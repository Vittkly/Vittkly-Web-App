import "server-only";

import {
  isValidMobileForWhatsApp,
  normalizeClientSettings,
  resolveEffectiveClientSegment,
  type CanonicalModuleCode,
  type OrderableOption,
} from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";

export type CrmAvisoCatalogSection =
  "telefono" | "correo" | "direccion" | "documento" | "origen";

export type CrmAvisoActionKind =
  | "crm_missing_phone"
  | "crm_missing_origin"
  | "crm_obsolete_catalog"
  | "crm_at_risk";

export interface AvisoItemMeta {
  catalogSection?: CrmAvisoCatalogSection;
  obsoleteValue?: string;
  obsoleteLabel?: string;
  affectedClients?: Array<{ id: string; nombre: string }>;
}

export interface AvisoItem {
  id: string;
  moduleCode: CanonicalModuleCode;
  moduleLabel: string;
  title: string;
  description: string;
  href: string;
  severity: "urgent" | "warning" | "info";
  count: number;
  actionKind?: CrmAvisoActionKind;
  meta?: AvisoItemMeta;
}

interface OrdenTrabajoAvisoRow {
  id: string;
  codigo: string;
  titulo: string;
  estado: string;
  fecha_programada: string | null;
  hora_inicio_estimada: string | null;
}

interface ClienteAvisoRow {
  id: string;
  nombre_completo: string;
  activo?: boolean | null;
  telefono: string | null;
  documento_tipo: string | null;
  origen: string | null;
  segmento_manual: string | null;
  segmento_calculado: string | null;
}

interface ClienteTelefonoAvisoRow {
  cliente_id: string;
  numero: string | null;
  tipo: string | null;
}

interface ClienteTipoAvisoRow {
  cliente_id: string;
  tipo: string | null;
}

const CATALOG_SECTION_LABELS: Record<CrmAvisoCatalogSection, string> = {
  telefono: "tipo de teléfono",
  correo: "tipo de correo",
  direccion: "tipo de dirección",
  documento: "tipo de documento",
  origen: "origen",
};

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function buildNamesPreview(names: string[]): string {
  const clean = names.map((n) => n.trim()).filter((n) => n.length > 0);
  if (clean.length === 0) return "";
  const shown = clean.slice(0, 3).join(", ");
  const remaining = clean.length - 3;
  return remaining > 0 ? `${shown} y ${remaining} más.` : `${shown}.`;
}

function normalizeLookupKey(value: string): string {
  return value.trim().toLowerCase();
}

function resolveCatalogEntryStatus(
  items: readonly OrderableOption[],
  rawValue: string | null | undefined,
): { obsolete: boolean; value: string; label: string } | null {
  const trimmed = (rawValue ?? "").trim();
  if (!trimmed) return null;

  const key = normalizeLookupKey(trimmed);
  const exactActive = items.some(
    (item) =>
      item.activo &&
      (normalizeLookupKey(item.codigo) === key ||
        normalizeLookupKey(item.nombre) === key),
  );
  if (exactActive) return null;

  const archived = items.find(
    (item) =>
      normalizeLookupKey(item.codigo) === key ||
      normalizeLookupKey(item.nombre) === key,
  );

  const canonicalValue = archived ? archived.codigo : key;

  return {
    obsolete: true,
    value: canonicalValue,
    label: archived?.nombre ?? trimmed,
  };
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

async function getOperacionesAvisos(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  empresaId: string,
  hasTrabajos: boolean,
  hasCalendario: boolean,
): Promise<AvisoItem[]> {
  try {
    const { data, error } = await supabase
      .from("ordenes_trabajo")
      .select(
        "id, codigo, titulo, estado, fecha_programada, hora_inicio_estimada",
      )
      .eq("empresa_id", empresaId)
      .neq("estado", "completada")
      .neq("estado", "cancelada");

    if (error) {
      console.warn(
        "[Vittkly Avisos] Error consultando ordenes_trabajo:",
        error.message,
      );
      return [];
    }

    const rows = (data ?? []) as OrdenTrabajoAvisoRow[];
    if (rows.length === 0) return [];

    const todayStr = getTodayIsoDate();
    const overdue: OrdenTrabajoAvisoRow[] = [];
    const unscheduled: OrdenTrabajoAvisoRow[] = [];
    const scheduledToday: OrdenTrabajoAvisoRow[] = [];

    for (const row of rows) {
      const fecha = row.fecha_programada?.slice(0, 10) ?? null;
      if (fecha && fecha < todayStr) {
        overdue.push(row);
      } else if (
        !fecha ||
        row.estado === "pendiente" ||
        row.estado === "por_programar"
      ) {
        unscheduled.push(row);
      } else if (fecha === todayStr) {
        scheduledToday.push(row);
      }
    }

    const avisos: AvisoItem[] = [];
    const trabajosHref = hasTrabajos
      ? "/dashboard/trabajos"
      : "/dashboard/calendario";
    const agendaHref = hasCalendario
      ? "/dashboard/calendario"
      : "/dashboard/trabajos";

    if (overdue.length > 0) {
      const first = overdue[0];
      const count = overdue.length;
      avisos.push({
        id: `trabajos-vencidos-${count}-${first.codigo}`,
        moduleCode: hasTrabajos ? "trabajos" : "calendario",
        moduleLabel: "TRABAJOS",
        title:
          count === 1
            ? "1 servicio con fecha vencida"
            : `${count} servicios con fecha vencida`,
        description:
          count === 1
            ? `${first.codigo} · ${first.titulo} — Ya pasó la fecha y sigue sin marcarse como realizado.`
            : `${first.codigo} · ${first.titulo} y ${count - 1} más — Ya pasó la fecha y siguen sin marcarse como realizados.`,
        href: trabajosHref,
        severity: "urgent",
        count,
      });
    }

    if (unscheduled.length > 0) {
      const first = unscheduled[0];
      const count = unscheduled.length;
      avisos.push({
        id: `trabajos-por-programar-${count}-${first.codigo}`,
        moduleCode: hasTrabajos ? "trabajos" : "calendario",
        moduleLabel: "TRABAJOS",
        title:
          count === 1
            ? "1 servicio por programar"
            : `${count} servicios por programar`,
        description:
          count === 1
            ? `${first.codigo} · ${first.titulo}`
            : `${first.codigo} · ${first.titulo} y ${count - 1} más`,
        href: trabajosHref,
        severity: "warning",
        count,
      });
    }

    if (scheduledToday.length > 0) {
      const first = scheduledToday[0];
      const count = scheduledToday.length;
      const timeHint = first.hora_inicio_estimada
        ? `El primero inicia a las ${first.hora_inicio_estimada.slice(0, 5)}.`
        : `${first.codigo} · ${first.titulo}`;
      avisos.push({
        id: `agenda-hoy-${count}-${first.codigo}`,
        moduleCode: hasCalendario ? "calendario" : "trabajos",
        moduleLabel: "AGENDA",
        title:
          count === 1
            ? "1 servicio programado para hoy"
            : `${count} servicios programados para hoy`,
        description: timeHint,
        href: agendaHref,
        severity: "info",
        count,
      });
    }

    return avisos;
  } catch (err) {
    console.warn("[Vittkly Avisos] Error inesperado en operaciones:", err);
    return [];
  }
}

async function getClientesAvisos(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  empresaId: string,
): Promise<AvisoItem[]> {
  try {
    const [clientesRes, telefonosRes, correosRes, direccionesRes, configRes] =
      await Promise.all([
        fetchAllRows<ClienteAvisoRow>(
          supabase
            .from("clientes")
            .select(
              "id, nombre_completo, activo, telefono, documento_tipo, origen, segmento_manual, segmento_calculado",
            )
            .eq("empresa_id", empresaId)
            .is("eliminado_en", null),
        ),
        fetchAllRows<ClienteTelefonoAvisoRow>(
          supabase
            .from("cliente_telefonos")
            .select("cliente_id, numero, tipo")
            .eq("empresa_id", empresaId)
            .is("eliminado_en", null),
        ),
        fetchAllRows<ClienteTipoAvisoRow>(
          supabase
            .from("cliente_correos")
            .select("cliente_id, tipo")
            .eq("empresa_id", empresaId)
            .is("eliminado_en", null),
        ),
        fetchAllRows<ClienteTipoAvisoRow>(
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
      console.warn(
        "[Vittkly Avisos] Error consultando clientes:",
        clientesRes.error.message,
      );
      return [];
    }

    const clientes = (clientesRes.data ?? []) as ClienteAvisoRow[];
    if (clientes.length === 0) return [];

    const activeClientes = clientes.filter((c) => c.activo !== false);
    const activeClienteMap = new Map<string, ClienteAvisoRow>();
    for (const c of activeClientes) {
      activeClienteMap.set(c.id, c);
    }

    const telefonos = (telefonosRes.data ?? []) as ClienteTelefonoAvisoRow[];
    const correos = (correosRes.data ?? []) as ClienteTipoAvisoRow[];
    const direcciones = (direccionesRes.data ?? []) as ClienteTipoAvisoRow[];
    const settings = normalizeClientSettings(configRes.data ?? null);

    const phonesByClient = new Map<string, ClienteTelefonoAvisoRow[]>();
    for (const p of telefonos) {
      const list = phonesByClient.get(p.cliente_id) ?? [];
      list.push(p);
      phonesByClient.set(p.cliente_id, list);
    }

    const missingPhoneClients: Array<{ id: string; nombre: string }> = [];
    const missingOriginNames: string[] = [];
    const atRiskNames: string[] = [];

    for (const c of activeClientes) {
      const clientPhones = phonesByClient.get(c.id) ?? [];
      const hasValidPhone =
        clientPhones.some((p) => isValidMobileForWhatsApp(p.numero)) ||
        isValidMobileForWhatsApp(c.telefono);
      if (!hasValidPhone) {
        missingPhoneClients.push({ id: c.id, nombre: c.nombre_completo });
      }

      if (!(c.origen ?? "").trim()) {
        missingOriginNames.push(c.nombre_completo);
      }

      const segment = resolveEffectiveClientSegment(
        c,
        settings.umbrales_segmentos,
      );
      if (segment.key === "en_riesgo") {
        atRiskNames.push(c.nombre_completo);
      }
    }

    const obsoleteBuckets = new Map<
      string,
      {
        catalogSection: CrmAvisoCatalogSection;
        obsoleteValue: string;
        obsoleteLabel: string;
        clientIds: Set<string>;
      }
    >();

    const registerObsolete = (
      catalogSection: CrmAvisoCatalogSection,
      clienteId: string,
      items: readonly OrderableOption[],
      rawValue: string | null | undefined,
    ) => {
      if (!activeClienteMap.has(clienteId)) return;
      const status = resolveCatalogEntryStatus(items, rawValue);
      if (!status) return;
      const bucketKey = `${catalogSection}::${status.value}`;
      const existing = obsoleteBuckets.get(bucketKey);
      if (existing) {
        existing.clientIds.add(clienteId);
      } else {
        obsoleteBuckets.set(bucketKey, {
          catalogSection,
          obsoleteValue: status.value,
          obsoleteLabel: status.label,
          clientIds: new Set([clienteId]),
        });
      }
    };

    for (const p of telefonos) {
      registerObsolete(
        "telefono",
        p.cliente_id,
        settings.tipos_telefono,
        p.tipo,
      );
    }
    for (const m of correos) {
      registerObsolete("correo", m.cliente_id, settings.tipos_correo, m.tipo);
    }
    for (const d of direcciones) {
      registerObsolete(
        "direccion",
        d.cliente_id,
        settings.tipos_direccion,
        d.tipo,
      );
    }
    for (const c of activeClientes) {
      registerObsolete(
        "documento",
        c.id,
        settings.tipos_documento,
        c.documento_tipo,
      );
      registerObsolete("origen", c.id, settings.origenes_cliente, c.origen);
    }

    const avisos: AvisoItem[] = [];

    if (missingPhoneClients.length > 0) {
      const count = missingPhoneClients.length;
      const preview = buildNamesPreview(
        missingPhoneClients.map((c) => c.nombre),
      );
      avisos.push({
        id: `crm-missing-phone-${count}`,
        moduleCode: "clientes",
        moduleLabel: "CRM & CLIENTES",
        title:
          count === 1
            ? "1 cliente activo sin celular válido"
            : `${count} clientes activos sin celular válido`,
        description: `${preview} Toca para ver la lista y completar el número.`,
        href: "/dashboard/clientes",
        severity: "info",
        count,
        actionKind: "crm_missing_phone",
        meta: {
          affectedClients: missingPhoneClients,
        },
      });
    }

    if (missingOriginNames.length > 0) {
      const count = missingOriginNames.length;
      const preview = buildNamesPreview(missingOriginNames);
      avisos.push({
        id: `crm-missing-origin-${count}`,
        moduleCode: "clientes",
        moduleLabel: "CRM & CLIENTES",
        title:
          count === 1 ? "1 cliente sin origen" : `${count} clientes sin origen`,
        description: `${preview} No sabes de dónde llegaron: toca para completarlo.`,
        href: "/dashboard/clientes",
        severity: "info",
        count,
        actionKind: "crm_missing_origin",
      });
    }

    for (const bucket of obsoleteBuckets.values()) {
      const count = bucket.clientIds.size;
      const names = Array.from(bucket.clientIds)
        .map((id) => activeClienteMap.get(id)?.nombre_completo ?? "")
        .filter(Boolean);
      const preview = buildNamesPreview(names);
      const sectionLabel = CATALOG_SECTION_LABELS[bucket.catalogSection];
      const displayLabel = bucket.obsoleteLabel || bucket.obsoleteValue;

      avisos.push({
        id: `crm-obsolete-${bucket.catalogSection}-${bucket.obsoleteValue}-${count}`,
        moduleCode: "clientes",
        moduleLabel: "CRM & CLIENTES",
        title:
          count === 1
            ? `1 cliente con ${sectionLabel} obsoleto («${displayLabel}»)`
            : `${count} clientes con ${sectionLabel} obsoleto («${displayLabel}»)`,
        description: `${preview} Toca para actualizarlo a una opción activa.`,
        href: "/dashboard/clientes",
        severity: "warning",
        count,
        actionKind: "crm_obsolete_catalog",
        meta: {
          catalogSection: bucket.catalogSection,
          obsoleteValue: bucket.obsoleteValue,
          obsoleteLabel: bucket.obsoleteLabel,
        },
      });
    }

    if (atRiskNames.length > 0) {
      const count = atRiskNames.length;
      const preview = buildNamesPreview(atRiskNames);
      avisos.push({
        id: `crm-at-risk-${count}`,
        moduleCode: "clientes",
        moduleLabel: "CRM & CLIENTES",
        title:
          count === 1 ? "1 cliente en riesgo" : `${count} clientes en riesgo`,
        description: `${preview} Toca para revisar su seguimiento.`,
        href: "/dashboard/clientes",
        severity: "warning",
        count,
        actionKind: "crm_at_risk",
      });
    }

    return avisos;
  } catch (err) {
    console.warn("[Vittkly Avisos] Error inesperado en CRM & Clientes:", err);
    return [];
  }
}

export async function getDashboardAvisos(
  empresaId: string,
  allowedModules: readonly CanonicalModuleCode[],
): Promise<AvisoItem[]> {
  const hasTrabajos = allowedModules.includes("trabajos");
  const hasCalendario = allowedModules.includes("calendario");
  const hasClientes = allowedModules.includes("clientes");

  if (!empresaId || (!hasTrabajos && !hasCalendario && !hasClientes)) {
    return [];
  }

  try {
    const supabase = await createServerClient();
    const tasks: Array<Promise<AvisoItem[]>> = [];

    if (hasTrabajos || hasCalendario) {
      tasks.push(
        getOperacionesAvisos(supabase, empresaId, hasTrabajos, hasCalendario),
      );
    }

    if (hasClientes) {
      tasks.push(getClientesAvisos(supabase, empresaId));
    }

    const results = await Promise.all(tasks);
    return results.flat();
  } catch (err) {
    console.warn("[Vittkly Avisos] Error inesperado consultando avisos:", err);
    return [];
  }
}
