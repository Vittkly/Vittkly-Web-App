"use server";

import { z } from "zod";
import { createClient as createServerClient } from "@/lib/supabase/server";
import {
  sanitizeOpenGroups,
  type OpenGroupsPreferences,
} from "../types/menu-preferences";

const OpenGroupsSchema = z
  .object({
    ventas: z.boolean().optional(),
    operacion: z.boolean().optional(),
    finanzas: z.boolean().optional(),
    equipo: z.boolean().optional(),
    crecimiento: z.boolean().optional(),
  })
  .strict();

const SaveMenuPreferencesSchema = z
  .object({
    menuContraido: z.boolean().optional(),
    gruposAbiertos: OpenGroupsSchema.optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.menuContraido !== undefined || data.gruposAbiertos !== undefined,
    {
      message: "Debe especificar al menos una preferencia de menú.",
    },
  );

export type SaveMenuPreferencesInput = z.infer<
  typeof SaveMenuPreferencesSchema
>;

export interface SaveMenuPreferencesResult {
  ok: boolean;
  error?: string;
}

export async function saveMenuPreferencesAction(
  input: SaveMenuPreferencesInput,
): Promise<SaveMenuPreferencesResult> {
  const parsed = SaveMenuPreferencesSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Preferencias de menú inválidas.",
    };
  }

  try {
    const supabase = await createServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        ok: false,
        error: "Sesión no válida.",
      };
    }

    const { data: existing, error: fetchError } = await supabase
      .from("preferencias_usuario")
      .select("menu_contraido, grupos_abiertos")
      .eq("usuario_id", user.id)
      .maybeSingle();

    if (fetchError) {
      console.warn(
        "[Vittkly Dashboard] Error leyendo preferencias previas:",
        fetchError.message,
      );
      return {
        ok: false,
        error: "No se pudieron leer las preferencias actuales.",
      };
    }

    const nextMenuContraido =
      parsed.data.menuContraido ?? Boolean(existing?.menu_contraido);

    const existingGroups = sanitizeOpenGroups(existing?.grupos_abiertos);
    const nextGruposAbiertos: OpenGroupsPreferences =
      parsed.data.gruposAbiertos !== undefined
        ? { ...existingGroups, ...parsed.data.gruposAbiertos }
        : existingGroups;

    const { error: upsertError } = await supabase
      .from("preferencias_usuario")
      .upsert(
        {
          usuario_id: user.id,
          menu_contraido: nextMenuContraido,
          grupos_abiertos: nextGruposAbiertos,
          actualizado_en: new Date().toISOString(),
        },
        { onConflict: "usuario_id" },
      );

    if (upsertError) {
      console.warn(
        "[Vittkly Dashboard] Error guardando preferencias de menú:",
        upsertError.message,
      );
      return {
        ok: false,
        error: "No se pudieron guardar las preferencias del menú.",
      };
    }

    return { ok: true };
  } catch (err) {
    console.warn(
      "[Vittkly Dashboard] Error inesperado guardando preferencias:",
      err,
    );
    return {
      ok: false,
      error: "Error inesperado al guardar preferencias.",
    };
  }
}
