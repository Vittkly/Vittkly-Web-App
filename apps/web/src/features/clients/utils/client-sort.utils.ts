import type {
  ClientDirectoryRow,
  ClientSortField,
  ClientSortState,
  SortDirection,
} from "../types/client-directory.types";

const collator = new Intl.Collator("es-PE", {
  sensitivity: "base",
  numeric: true,
});

function getDateTimestamp(iso: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function getDefaultSortDirection(field: ClientSortField): SortDirection {
  if (
    field === "quotesCount" ||
    field === "totalPurchasedAmount" ||
    field === "lastServiceDate"
  ) {
    return "desc";
  }
  return "asc";
}

export function compareClients(
  a: ClientDirectoryRow,
  b: ClientDirectoryRow,
  sort: ClientSortState,
): number {
  const multiplier = sort.direction === "asc" ? 1 : -1;

  switch (sort.field) {
    case "fullName":
      return collator.compare(a.fullName, b.fullName) * multiplier;
    case "contact": {
      const valA = a.phone ?? a.email ?? "";
      const valB = b.phone ?? b.email ?? "";
      if (!valA && !valB) return collator.compare(a.fullName, b.fullName);
      if (!valA) return 1;
      if (!valB) return -1;
      return collator.compare(valA, valB) * multiplier;
    }
    case "location": {
      const valA = a.location.district ?? a.location.address ?? "";
      const valB = b.location.district ?? b.location.address ?? "";
      if (!valA && !valB) return collator.compare(a.fullName, b.fullName);
      if (!valA) return 1;
      if (!valB) return -1;
      return collator.compare(valA, valB) * multiplier;
    }
    case "quotesCount": {
      const diff = a.metrics.quotesCount - b.metrics.quotesCount;
      if (diff !== 0) return diff * multiplier;
      return collator.compare(a.fullName, b.fullName);
    }
    case "totalPurchasedAmount": {
      const diff =
        a.metrics.totalPurchasedAmount - b.metrics.totalPurchasedAmount;
      if (diff !== 0) return diff * multiplier;
      return collator.compare(a.fullName, b.fullName);
    }
    case "lastServiceDate": {
      const tsA = getDateTimestamp(a.metrics.lastServiceDate);
      const tsB = getDateTimestamp(b.metrics.lastServiceDate);
      if (tsA === null && tsB === null) {
        return collator.compare(a.fullName, b.fullName);
      }
      if (tsA === null) return 1;
      if (tsB === null) return -1;
      const diff = tsA - tsB;
      if (diff !== 0) return diff * multiplier;
      return collator.compare(a.fullName, b.fullName);
    }
  }
}

export function sortClients(
  clients: ReadonlyArray<ClientDirectoryRow>,
  sort: ClientSortState,
): ClientDirectoryRow[] {
  return [...clients].sort((a, b) => compareClients(a, b, sort));
}

export function serializeSortState(sort: ClientSortState): string {
  return `${sort.field}:${sort.direction}`;
}

export function parseSortState(raw: string): ClientSortState | null {
  const [field, direction] = raw.split(":");
  const validFields: ReadonlyArray<ClientSortField> = [
    "fullName",
    "contact",
    "location",
    "quotesCount",
    "totalPurchasedAmount",
    "lastServiceDate",
  ];
  if (
    !validFields.includes(field as ClientSortField) ||
    (direction !== "asc" && direction !== "desc")
  ) {
    return null;
  }
  return { field: field as ClientSortField, direction };
}
