import "server-only";

import { createClient as createServerClient } from "@/lib/supabase/server";
import {
  sanitizeOpenGroups,
  type UserMenuPreferences,
} from "../types/menu-preferences";

export {
  PROCESS_GROUP_KEYS,
  sanitizeOpenGroups,
  type OpenGroupsPreferences,
  type ProcessGroupKey,
  type UserMenuPreferences,
} from "../types/menu-preferences";

export async function getUserMenuPreferences(
  userId: string,
): Promise<UserMenuPreferences | null> {
  if (!userId) return null;

  try {
    const supabase = await createServerClient();
    const { data, error } = await supabase
      .from("preferencias_usuario")
      .select("menu_contraido, grupos_abiertos")
      .eq("usuario_id", userId)
      .maybeSingle();

    if (error) {
      console.warn(
        "[Vittkly Dashboard] Error obteniendo preferencias de menú:",
        error.message,
      );
      return null;
    }

    if (!data) return null;

    return {
      menuContraido: Boolean(data.menu_contraido),
      gruposAbiertos: sanitizeOpenGroups(data.grupos_abiertos),
    };
  } catch (err) {
    console.warn(
      "[Vittkly Dashboard] Error inesperado leyendo preferencias de menú:",
      err,
    );
    return null;
  }
}
