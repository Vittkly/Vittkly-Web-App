import "server-only";

import type { CanonicalModuleCode } from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";

export type ModuleCountersMap = Partial<Record<CanonicalModuleCode, number>>;

const PENDING_WORK_ORDER_STATUSES = [
  "programada",
  "en_ruta",
  "en_curso",
] as const;

export async function getModuleCounters(
  empresaId: string,
  allowedModules: readonly CanonicalModuleCode[],
): Promise<ModuleCountersMap> {
  if (!empresaId || !allowedModules.includes("trabajos")) {
    return {};
  }

  try {
    const supabase = await createServerClient();
    const { count, error } = await supabase
      .from("ordenes_trabajo")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", empresaId)
      .in("estado", [...PENDING_WORK_ORDER_STATUSES]);

    if (error) {
      console.warn(
        "[Vittkly Dashboard] Error consultando contador de trabajos:",
        error.message,
      );
      return {};
    }

    if (typeof count === "number" && count > 0) {
      return { trabajos: count };
    }

    return {};
  } catch (err) {
    console.warn(
      "[Vittkly Dashboard] Error inesperado consultando contadores:",
      err,
    );
    return {};
  }
}
