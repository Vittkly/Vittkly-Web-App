import "server-only";

import {
  PLANS_CATALOG,
  type PlanCatalogItem,
  type PlanCode,
} from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";

export type BillingPeriod = "mensual" | "anual";

export interface PlanOptionItem {
  codigo: PlanCode;
  nombre: string;
  bajada: string;
  precioMensual: number;
  precioAnual: number;
  usuariosIncluidos: number;
  recomendado?: boolean;
  bullets: readonly string[];
  moneda: string;
}

export interface PlanSubscriptionBundle {
  empresaId: string;
  canManagePlan: boolean;
  subscription: {
    plan_codigo: PlanCode;
    plan_nombre: string;
    estado: string;
    periodo: BillingPeriod;
    prueba_hasta: string | null;
    usuarios_incluidos: number;
    is_active_trial: boolean;
  };
  activeMemberCount: number;
  plans: PlanOptionItem[];
}

function normalizePlanCode(raw?: string | null): PlanCode | null {
  const clean = (raw ?? "").trim().toLowerCase();
  if (clean === "inicia" || clean === "crece" || clean === "empresa") {
    return clean;
  }
  return null;
}

function normalizeBillingPeriod(raw?: string | null): BillingPeriod {
  return (raw ?? "").trim().toLowerCase() === "anual" ? "anual" : "mensual";
}

function mapCatalogItemToPlanOption(
  item: PlanCatalogItem,
  moneda = "PEN",
): PlanOptionItem {
  return {
    codigo: item.codigo,
    nombre: item.nombre,
    bajada: item.bajada,
    precioMensual: item.precioMensual,
    precioAnual: item.precioAnual,
    usuariosIncluidos: item.usuariosIncluidos,
    recomendado: item.recomendado,
    bullets: item.bullets,
    moneda,
  };
}

export async function canUserManagePlan(empresaId: string): Promise<boolean> {
  if (!empresaId) return false;

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return false;

  const { data: rpcAllowed, error: rpcError } = await supabase.rpc(
    "puede_gestionar_plan_empresa",
    { p_empresa_id: empresaId },
  );

  if (!rpcError && typeof rpcAllowed === "boolean") {
    return rpcAllowed;
  }

  const [{ data: membership }, { data: empresaRow }] = await Promise.all([
    supabase
      .from("membresias")
      .select("es_propietario, activo, estado")
      .eq("empresa_id", empresaId)
      .eq("usuario_id", user.id)
      .eq("activo", true)
      .maybeSingle(),
    supabase
      .from("empresas")
      .select("cuenta_id, cuentas(propietario_id)")
      .eq("id", empresaId)
      .maybeSingle(),
  ]);

  if (membership?.es_propietario && membership.estado === "activa") {
    return true;
  }

  const cuentaRel = empresaRow?.cuentas as
    { propietario_id?: string | null } | null | undefined;
  return cuentaRel?.propietario_id === user.id;
}

export async function getPlanSubscriptionBundle(
  empresaId: string,
): Promise<PlanSubscriptionBundle | null> {
  if (!empresaId) return null;

  const supabase = await createServerClient();

  const { data: empresaRow, error: empresaError } = await supabase
    .from("empresas")
    .select("id, cuenta_id")
    .eq("id", empresaId)
    .maybeSingle();

  if (empresaError || !empresaRow) {
    return null;
  }

  const [cuentaResult, membersCountResult, planesResult, canManagePlan] =
    await Promise.all([
      supabase
        .from("cuentas")
        .select(
          "id, suscripciones(estado, periodo, prueba_hasta, planes(id, codigo, nombre, usuarios_incluidos))",
        )
        .eq("id", empresaRow.cuenta_id)
        .maybeSingle(),
      supabase
        .from("membresias")
        .select("id", { count: "exact", head: true })
        .eq("empresa_id", empresaId)
        .eq("activo", true),
      supabase
        .from("planes")
        .select("*")
        .eq("activo", true)
        .order("orden", { ascending: true }),
      canUserManagePlan(empresaId),
    ]);

  if (cuentaResult.error) {
    console.error(
      "[Vittkly Plan] Error obteniendo suscripción:",
      cuentaResult.error,
    );
    throw new Error("No se pudo verificar la suscripción de la cuenta.");
  }

  const catalogByCode = new Map<PlanCode, PlanCatalogItem>(
    PLANS_CATALOG.map((item) => [item.codigo, item]),
  );

  const dbPlanes = (planesResult.data ??
    []) as Database["public"]["Tables"]["planes"]["Row"][];

  const mappedPlans: PlanOptionItem[] = [];
  for (const dbPlan of dbPlanes) {
    const code = normalizePlanCode(dbPlan.codigo);
    if (!code) continue;
    const catalogItem = catalogByCode.get(code);
    if (!catalogItem) continue;

    mappedPlans.push({
      codigo: code,
      nombre: dbPlan.nombre || catalogItem.nombre,
      bajada: catalogItem.bajada,
      precioMensual:
        dbPlan.precio_mensual_centimos != null
          ? Math.round(dbPlan.precio_mensual_centimos / 100)
          : catalogItem.precioMensual,
      precioAnual:
        dbPlan.precio_anual_centimos != null
          ? Math.round(dbPlan.precio_anual_centimos / 100)
          : catalogItem.precioAnual,
      usuariosIncluidos:
        dbPlan.usuarios_incluidos || catalogItem.usuariosIncluidos,
      recomendado: catalogItem.recomendado,
      bullets: catalogItem.bullets,
      moneda: dbPlan.moneda || "PEN",
    });
  }

  const plans =
    mappedPlans.length > 0
      ? mappedPlans
      : PLANS_CATALOG.map((item) => mapCatalogItemToPlanOption(item));

  const rawSuscripciones = cuentaResult.data?.suscripciones;
  const rawSuscripcion = (Array.isArray(rawSuscripciones)
    ? rawSuscripciones[0]
    : rawSuscripciones) as unknown as
    | (Pick<
        Database["public"]["Tables"]["suscripciones"]["Row"],
        "estado" | "periodo" | "prueba_hasta"
      > & {
        planes?: Pick<
          Database["public"]["Tables"]["planes"]["Row"],
          "id" | "codigo" | "nombre" | "usuarios_incluidos"
        > | null;
      })
    | null
    | undefined;

  const planCode =
    normalizePlanCode(rawSuscripcion?.planes?.codigo) ?? "inicia";
  const matchedPlan =
    plans.find((p) => p.codigo === planCode) ??
    mapCatalogItemToPlanOption(catalogByCode.get(planCode) ?? PLANS_CATALOG[0]);

  const estado = rawSuscripcion?.estado || "suspendida";
  const pruebaHasta = rawSuscripcion?.prueba_hasta ?? null;
  const pruebaHastaMs = pruebaHasta
    ? new Date(pruebaHasta).getTime()
    : Number.NaN;
  const isActiveTrial =
    estado.trim().toLowerCase() === "prueba" &&
    Boolean(pruebaHasta) &&
    Number.isFinite(pruebaHastaMs) &&
    pruebaHastaMs > Date.now();

  return {
    empresaId,
    canManagePlan,
    subscription: {
      plan_codigo: planCode,
      plan_nombre: rawSuscripcion
        ? rawSuscripcion.planes?.nombre || matchedPlan.nombre
        : "Sin suscripción",
      estado,
      periodo: normalizeBillingPeriod(rawSuscripcion?.periodo),
      prueba_hasta: pruebaHasta,
      usuarios_incluidos: rawSuscripcion
        ? (rawSuscripcion.planes?.usuarios_incluidos ??
          matchedPlan.usuariosIncluidos)
        : 0,
      is_active_trial: isActiveTrial,
    },
    activeMemberCount: membersCountResult.count ?? 0,
    plans,
  };
}
