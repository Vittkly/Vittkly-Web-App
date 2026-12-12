import "server-only";

import type { CanonicalModuleCode } from "@vittkly/shared";
import { createClient as createServerClient } from "@/lib/supabase/server";

export interface AvisoItem {
  id: string;
  moduleCode: CanonicalModuleCode;
  moduleLabel: string;
  title: string;
  description: string;
  href: string;
  severity: "urgent" | "warning" | "info";
  count: number;
}

interface OrdenTrabajoAvisoRow {
  id: string;
  codigo: string;
  titulo: string;
  estado: string;
  fecha_programada: string | null;
  hora_inicio_estimada: string | null;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export async function getDashboardAvisos(
  empresaId: string,
  allowedModules: readonly CanonicalModuleCode[],
): Promise<AvisoItem[]> {
  const hasTrabajos = allowedModules.includes("trabajos");
  const hasCalendario = allowedModules.includes("calendario");

  if (!empresaId || (!hasTrabajos && !hasCalendario)) {
    return [];
  }

  try {
    const supabase = await createServerClient();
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
    if (rows.length === 0) {
      return [];
    }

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
    console.warn("[Vittkly Avisos] Error inesperado consultando avisos:", err);
    return [];
  }
}
