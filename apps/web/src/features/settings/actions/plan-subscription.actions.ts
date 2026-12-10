"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { PlanCode } from "@vittkly/shared";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import { createClient as createServerClient } from "@/lib/supabase/server";
import {
  canUserManagePlan,
  type BillingPeriod,
} from "../services/plan-subscription.repository";

const changeCompanyPlanSchema = z.object({
  planCodigo: z.enum(["inicia", "crece", "empresa"], {
    error: "Selecciona un plan válido (Inicia, Crece o Empresa).",
  }),
  periodo: z.enum(["mensual", "anual"]).default("mensual"),
  cupon: z
    .string()
    .trim()
    .max(64, "El cupón no puede superar los 64 caracteres.")
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});

export type ChangeCompanyPlanInput = z.input<typeof changeCompanyPlanSchema>;

export type ChangeCompanyPlanResult =
  | {
      ok: true;
      planCodigo: PlanCode;
      periodo: BillingPeriod;
    }
  | {
      ok: false;
      error: string;
      fieldErrors?: Record<string, string>;
    };

export async function changeCompanyPlanAction(
  input: ChangeCompanyPlanInput,
): Promise<ChangeCompanyPlanResult> {
  const parsed = changeCompanyPlanSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] || "form");
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ||
        "Revisa los datos seleccionados para el plan.",
      fieldErrors,
    };
  }

  const { active } = await resolveActiveOrganization();
  if (!active) {
    return {
      ok: false,
      error: "No hay una empresa activa seleccionada en la sesión actual.",
    };
  }

  const canManage = await canUserManagePlan(active.id);
  if (!canManage) {
    return {
      ok: false,
      error:
        "Solo el propietario o administrador de la cuenta puede cambiar el plan.",
    };
  }

  const supabase = await createServerClient();
  const { error: rpcError } = await supabase.rpc("cambiar_plan_empresa", {
    p_empresa_id: active.id,
    p_plan_codigo: parsed.data.planCodigo,
    p_periodo: parsed.data.periodo,
    p_cupon: parsed.data.cupon,
  });

  if (rpcError) {
    return {
      ok: false,
      error: rpcError.message || "No se pudo actualizar el plan de la empresa.",
    };
  }

  revalidatePath("/", "layout");
  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/configuraciones/plan");
  revalidatePath("/dashboard/configuraciones/mi-plan");
  revalidatePath("/dashboard/configuraciones");

  return {
    ok: true,
    planCodigo: parsed.data.planCodigo,
    periodo: parsed.data.periodo,
  };
}
