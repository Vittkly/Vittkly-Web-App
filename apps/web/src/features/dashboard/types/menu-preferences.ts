import type { ProcessKey } from "@vittkly/shared";

export type ProcessGroupKey = Exclude<ProcessKey, "root">;

export const PROCESS_GROUP_KEYS: readonly ProcessGroupKey[] = [
  "ventas",
  "operacion",
  "finanzas",
  "equipo",
  "crecimiento",
] as const;

export type OpenGroupsPreferences = Partial<Record<ProcessGroupKey, boolean>>;

export interface UserMenuPreferences {
  menuContraido: boolean;
  gruposAbiertos: OpenGroupsPreferences;
}

export function sanitizeOpenGroups(raw: unknown): OpenGroupsPreferences {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const source = raw as Record<string, unknown>;
  const result: OpenGroupsPreferences = {};
  for (const key of PROCESS_GROUP_KEYS) {
    if (typeof source[key] === "boolean") {
      result[key] = source[key];
    }
  }
  return result;
}
