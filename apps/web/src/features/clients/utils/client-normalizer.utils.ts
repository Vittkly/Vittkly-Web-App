import type {
  ClientPersonType,
  ClientSegmentKey,
  ResolvedClientSegment,
} from "@vittkly/shared";
import type {
  ClientCommercialMetrics,
  ClientDirectoryRow,
} from "../types/client-directory.types";

const VALID_SEGMENTS: ReadonlyArray<ClientSegmentKey> = [
  "vip",
  "recurrente",
  "nuevo",
  "en_riesgo",
  "prospecto",
];

function safeFiniteNumber(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function safeIsoOrNull(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : value;
}

export function createEmptyCommercialMetrics(): ClientCommercialMetrics {
  return {
    quotesCount: 0,
    soldQuotesCount: 0,
    openQuotesCount: 0,
    openPipelineAmount: 0,
    totalPurchasedAmount: 0,
    completedServicesCount: 0,
    lastServiceDate: null,
  };
}

export function normalizeClientMetrics(
  raw?: Partial<ClientCommercialMetrics> | null,
): ClientCommercialMetrics {
  if (!raw) return createEmptyCommercialMetrics();
  return {
    quotesCount: Math.floor(safeFiniteNumber(raw.quotesCount)),
    soldQuotesCount: Math.floor(safeFiniteNumber(raw.soldQuotesCount)),
    openQuotesCount: Math.floor(safeFiniteNumber(raw.openQuotesCount)),
    openPipelineAmount: safeFiniteNumber(raw.openPipelineAmount),
    totalPurchasedAmount: safeFiniteNumber(raw.totalPurchasedAmount),
    completedServicesCount: Math.floor(
      safeFiniteNumber(raw.completedServicesCount),
    ),
    lastServiceDate: safeIsoOrNull(raw.lastServiceDate),
  };
}

export function normalizeSegmentKey(raw: unknown): ClientSegmentKey {
  if (
    typeof raw === "string" &&
    VALID_SEGMENTS.includes(raw as ClientSegmentKey)
  ) {
    return raw as ClientSegmentKey;
  }
  return "prospecto";
}

export function normalizeClientRecord(input: {
  id: string;
  fullName: string;
  companyName?: string | null;
  personType?: string | null;
  documentType?: string | null;
  documentNumber?: string | null;
  segment: ResolvedClientSegment;
  originCode?: string | null;
  originLabel?: string | null;
  phone?: string | null;
  phoneType?: string | null;
  extraPhonesCount?: number;
  email?: string | null;
  district?: string | null;
  address?: string | null;
  reference?: string | null;
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
  extraAddressesCount?: number;
  metrics?: Partial<ClientCommercialMetrics> | null;
  notes?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}): ClientDirectoryRow {
  const personType: ClientPersonType =
    input.personType === "empresa" ? "empresa" : "persona";
  const segmentKey = normalizeSegmentKey(input.segment.key);

  return {
    id: input.id,
    fullName: input.fullName.trim() || "Sin nombre",
    companyName: input.companyName?.trim() || null,
    personType,
    documentType: input.documentType?.trim() || null,
    documentNumber: input.documentNumber?.trim() || null,
    segment: { ...input.segment, key: segmentKey },
    segmentKey,
    isManualSegment: Boolean(input.segment.isManual),
    originCode: input.originCode?.trim() || null,
    originLabel: input.originLabel?.trim() || null,
    phone: input.phone?.trim() || null,
    phoneType: input.phoneType?.trim() || null,
    extraPhonesCount: Math.floor(safeFiniteNumber(input.extraPhonesCount)),
    email: input.email?.trim() || null,
    location: {
      district: input.district?.trim() || null,
      address: input.address?.trim() || null,
      reference: input.reference?.trim() || null,
      city: input.city?.trim() || null,
      lat:
        typeof input.lat === "number" && Number.isFinite(input.lat)
          ? input.lat
          : null,
      lng:
        typeof input.lng === "number" && Number.isFinite(input.lng)
          ? input.lng
          : null,
    },
    extraAddressesCount: Math.floor(
      safeFiniteNumber(input.extraAddressesCount),
    ),
    metrics: normalizeClientMetrics(input.metrics),
    notes: input.notes?.trim() || null,
    createdAt: safeIsoOrNull(input.createdAt) ?? new Date(0).toISOString(),
    updatedAt: safeIsoOrNull(input.updatedAt),
  };
}
