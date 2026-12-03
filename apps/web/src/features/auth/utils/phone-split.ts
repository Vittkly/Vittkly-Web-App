import { SUPPORTED_COUNTRY_DIAL_CODES } from "@vittkly/shared";

/**
 * Separa un teléfono almacenado en E.164 (`+51987654321`) en código de país y número local
 * para pre-llenar selectores de país + campo numérico en formularios.
 */
export function splitPhoneForInput(rawPhone: string | null | undefined): {
  countryPrefix: string;
  localPhone: string;
} {
  const trimmed = (rawPhone ?? "").trim();
  if (!trimmed) {
    return { countryPrefix: "+51", localPhone: "" };
  }

  // Ordenar por longitud descendente para priorizar prefijos más largos (ej. +593 antes de +51/+1)
  const sortedPrefixes = [...SUPPORTED_COUNTRY_DIAL_CODES].sort(
    (a, b) => b.code.length - a.code.length,
  );

  for (const item of sortedPrefixes) {
    if (trimmed.startsWith(item.code)) {
      return {
        countryPrefix: item.code,
        localPhone: trimmed.slice(item.code.length).replace(/\D/g, ""),
      };
    }
  }

  return {
    countryPrefix: "+51",
    localPhone: trimmed.replace(/\D/g, ""),
  };
}
