import { normalizeClientDocument, normalizePhoneDigits } from "@vittkly/shared";
import type {
  ClientAdvancedFilters,
  ClientDirectoryRow,
  ClientQuickViewPreset,
  ClientSegmentChipFilter,
} from "../types/client-directory.types";

function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function matchesClientSearch(
  client: ClientDirectoryRow,
  rawQuery: string,
): boolean {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;

  const queryDigits = normalizePhoneDigits(rawQuery);
  const phoneDigits = normalizePhoneDigits(client.phone ?? "");

  if (queryDigits.length >= 3 && phoneDigits.includes(queryDigits)) {
    return true;
  }

  const haystack = [
    client.fullName,
    client.companyName,
    client.documentNumber,
    client.phone,
    client.email,
    client.location.district,
    client.location.address,
    client.location.reference,
    client.originLabel,
  ]
    .map(normalizeSearchText)
    .join(" ");

  return haystack.includes(query);
}

const EXTERNAL_ORIGIN_TOKENS = [
  "a365",
  "convenio",
  "tercero",
  "alianza",
  "extern",
];

export function isDirectOrigin(client: ClientDirectoryRow): boolean {
  const code = normalizeSearchText(client.originCode);
  const label = normalizeSearchText(client.originLabel);
  if (!code && !label) return true;
  return !EXTERNAL_ORIGIN_TOKENS.some(
    (token) => code.includes(token) || label.includes(token),
  );
}

export function matchesSegmentOrOriginChip(
  client: ClientDirectoryRow,
  chip: ClientSegmentChipFilter,
): boolean {
  if (chip === "all") return true;
  if (chip === "with_services") {
    return client.metrics.completedServicesCount > 0;
  }
  if (chip === "direct") {
    return isDirectOrigin(client);
  }
  return client.segmentKey === chip;
}

export function matchesAdvancedFilters(
  client: ClientDirectoryRow,
  filters: ClientAdvancedFilters,
): boolean {
  if (
    filters.originCode !== "all" &&
    (client.originCode ?? "").toLowerCase() !== filters.originCode.toLowerCase()
  ) {
    return false;
  }

  if (
    filters.personTypeFilter &&
    filters.personTypeFilter !== "all" &&
    client.personType !== filters.personTypeFilter
  ) {
    return false;
  }

  if (filters.districtFilter && filters.districtFilter !== "all") {
    const district = normalizeSearchText(client.location.district);
    if (filters.districtFilter === "sin_distrito") {
      if (district) return false;
    } else if (district !== normalizeSearchText(filters.districtFilter)) {
      return false;
    }
  }

  if (filters.missingDataFilter && filters.missingDataFilter !== "all") {
    if (filters.missingDataFilter === "sin_telefono" && client.phone?.trim()) {
      return false;
    }
    if (
      filters.missingDataFilter === "sin_documento" &&
      client.documentNumber?.trim()
    ) {
      return false;
    }
    if (filters.missingDataFilter === "sin_correo" && client.email?.trim()) {
      return false;
    }
    if (
      filters.missingDataFilter === "sin_distrito" &&
      client.location.district?.trim()
    ) {
      return false;
    }
  }

  if (filters.phoneFilter === "with_phone" && !client.phone) {
    return false;
  }
  if (filters.phoneFilter === "without_phone" && client.phone) {
    return false;
  }

  if (
    filters.serviceFilter === "with_services" &&
    client.metrics.completedServicesCount === 0
  ) {
    return false;
  }
  if (
    filters.serviceFilter === "without_services" &&
    client.metrics.completedServicesCount > 0
  ) {
    return false;
  }

  return true;
}

export function matchesQuickViewPreset(
  client: ClientDirectoryRow,
  preset: ClientQuickViewPreset,
): boolean {
  if (preset === "with_contact") {
    return Boolean(client.phone || client.email);
  }
  if (preset === "high_value") {
    return (
      client.segmentKey === "vip" || client.metrics.totalPurchasedAmount > 0
    );
  }
  return true;
}

/**
 * Encuentra IDs de clientes que comparten número de documento normalizado
 * o teléfono normalizado con al menos otro cliente de la lista.
 */
export function findDuplicateClientIds(
  clients: ReadonlyArray<ClientDirectoryRow>,
): Set<string> {
  const byDoc = new Map<string, string[]>();
  const byPhone = new Map<string, string[]>();

  for (const client of clients) {
    const doc = normalizeClientDocument(client.documentNumber ?? "");
    if (doc.length >= 6) {
      const list = byDoc.get(doc) ?? [];
      list.push(client.id);
      byDoc.set(doc, list);
    }

    const phone = normalizePhoneDigits(client.phone ?? "");
    if (phone.length >= 7) {
      const key = phone.slice(-9);
      const list = byPhone.get(key) ?? [];
      list.push(client.id);
      byPhone.set(key, list);
    }
  }

  const duplicates = new Set<string>();
  for (const ids of byDoc.values()) {
    if (ids.length > 1) ids.forEach((id) => duplicates.add(id));
  }
  for (const ids of byPhone.values()) {
    if (ids.length > 1) ids.forEach((id) => duplicates.add(id));
  }
  return duplicates;
}

export function computeQuickChipCounts(
  clients: ReadonlyArray<ClientDirectoryRow>,
): {
  withServices: number;
  direct: number;
} {
  let withServices = 0;
  let direct = 0;

  for (const client of clients) {
    if (client.metrics.completedServicesCount > 0) withServices += 1;
    if (isDirectOrigin(client)) direct += 1;
  }

  return { withServices, direct };
}

export function filterClients(
  clients: ReadonlyArray<ClientDirectoryRow>,
  params: {
    searchQuery: string;
    chipFilter: ClientSegmentChipFilter;
    advancedFilters: ClientAdvancedFilters;
    quickView: ClientQuickViewPreset;
    onlyDuplicates: boolean;
    duplicateIds: ReadonlySet<string>;
  },
): ClientDirectoryRow[] {
  return clients.filter((client) => {
    if (params.onlyDuplicates && !params.duplicateIds.has(client.id)) {
      return false;
    }
    if (!matchesQuickViewPreset(client, params.quickView)) {
      return false;
    }
    if (!matchesSegmentOrOriginChip(client, params.chipFilter)) {
      return false;
    }
    if (!matchesAdvancedFilters(client, params.advancedFilters)) {
      return false;
    }
    return matchesClientSearch(client, params.searchQuery);
  });
}
