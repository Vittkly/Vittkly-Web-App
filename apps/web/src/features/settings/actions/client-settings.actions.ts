"use server";

import { revalidatePath } from "next/cache";
import {
  ClientSettingsSectionSchema,
  UpdateClientSettingsSectionSchema,
  getDefaultClientSettingsSection,
  type ClientSettingsSection,
  type UpdateClientSettingsSectionInput,
} from "@vittkly/shared";
import { getDashboardContext } from "@/features/dashboard/services/modules.service";
import { resolveActiveOrganization } from "@/features/tenants/services/tenants.service";
import {
  updateClientSettingsSection,
  type ClientSettingsBundle,
} from "../services/client-settings.repository";

export type ClientSettingsActionErrorCode =
  "UNAUTHORIZED" | "FORBIDDEN" | "VALIDATION_ERROR" | "PERSISTENCE_ERROR";

export type ClientSettingsActionResult =
  | {
      ok: true;
      data: ClientSettingsBundle;
      preservedInUseCodes: string[];
    }
  | {
      ok: false;
      code: ClientSettingsActionErrorCode;
      error: string;
      fieldErrors?: Record<string, string>;
    };

const CLIENT_SETTINGS_REVALIDATE_PATHS = [
  "/dashboard/configuraciones/crm-clientes",
  "/dashboard/configuraciones/clientes",
  "/dashboard/clientes",
] as const;

function revalidateClientSettingsPaths(): void {
  for (const path of CLIENT_SETTINGS_REVALIDATE_PATHS) {
    revalidatePath(path);
  }
}

async function authorizeClientSettingsMutation(): Promise<
  | { ok: true; empresaId: string; userId: string }
  | { ok: false; code: "UNAUTHORIZED" | "FORBIDDEN"; error: string }
> {
  const { active, userId } = await resolveActiveOrganization();

  if (userId === null) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      error:
        "Debes iniciar sesión para modificar la configuración de clientes.",
    };
  }

  if (!active) {
    return {
      ok: false,
      code: "UNAUTHORIZED",
      error: "No hay una empresa activa seleccionada en la sesión actual.",
    };
  }

  const context = await getDashboardContext(active.id);
  const canEdit =
    Boolean(context?.canAccessConfig) &&
    context?.globalCapabilities?.canEditConfig !== false;

  if (!canEdit) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Sin permiso para modificar la configuración de clientes.",
    };
  }

  return {
    ok: true,
    empresaId: active.id,
    userId: context?.user?.id || userId || "",
  };
}

export async function updateClientSettingsSectionAction(
  input: UpdateClientSettingsSectionInput,
): Promise<ClientSettingsActionResult> {
  const auth = await authorizeClientSettingsMutation();
  if (!auth.ok) {
    return auth;
  }

  const parsed = UpdateClientSettingsSectionSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join(".") : "form";
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }

    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsed.error.issues[0]?.message ||
        "Revisa los datos ingresados en la configuración de clientes.",
      fieldErrors,
    };
  }

  try {
    const result = await updateClientSettingsSection(
      auth.empresaId,
      auth.userId,
      parsed.data.section,
      parsed.data.data,
    );

    revalidateClientSettingsPaths();

    return {
      ok: true,
      data: result.bundle,
      preservedInUseCodes: result.preservedInUseCodes,
    };
  } catch (err) {
    return {
      ok: false,
      code: "PERSISTENCE_ERROR",
      error:
        err instanceof Error
          ? err.message
          : "No se pudieron guardar los cambios en la configuración de clientes.",
    };
  }
}

export async function resetClientSettingsSectionAction(
  section: ClientSettingsSection,
): Promise<ClientSettingsActionResult> {
  const auth = await authorizeClientSettingsMutation();
  if (!auth.ok) {
    return auth;
  }

  const parsedSection = ClientSettingsSectionSchema.safeParse(section);
  if (!parsedSection.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsedSection.error.issues[0]?.message ||
        "Sección de configuración de clientes inválida.",
      fieldErrors: {
        section:
          parsedSection.error.issues[0]?.message ||
          "Sección de configuración de clientes inválida.",
      },
    };
  }

  try {
    const defaults = getDefaultClientSettingsSection(parsedSection.data);
    const result = await updateClientSettingsSection(
      auth.empresaId,
      auth.userId,
      parsedSection.data,
      defaults,
    );

    revalidateClientSettingsPaths();

    return {
      ok: true,
      data: result.bundle,
      preservedInUseCodes: result.preservedInUseCodes,
    };
  } catch (err) {
    return {
      ok: false,
      code: "PERSISTENCE_ERROR",
      error:
        err instanceof Error
          ? err.message
          : "No se pudo restablecer la configuración de clientes.",
    };
  }
}
