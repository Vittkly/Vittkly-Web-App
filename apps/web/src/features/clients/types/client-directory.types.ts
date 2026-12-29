import type {
  ClientConfigCatalog,
  ClientPersonType,
  ClientSegmentCounts,
  ClientSegmentKey,
  ClientSegmentThresholds,
  ResolvedClientSegment,
} from "@vittkly/shared";
import type { ClientDetail } from "./client.types";
import type {
  ClientHistoryOrderItem,
  ClientHistoryQuoteItem,
} from "../services/clients-profile.repository";

export interface ClientLocationSummary {
  district: string | null;
  address: string | null;
  reference: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
}

export interface ClientCommercialMetrics {
  quotesCount: number;
  soldQuotesCount: number;
  openQuotesCount: number;
  openPipelineAmount: number;
  totalPurchasedAmount: number;
  completedServicesCount: number;
  lastServiceDate: string | null;
}

export interface ClientDirectoryRow {
  id: string;
  fullName: string;
  companyName: string | null;
  personType: ClientPersonType;
  firstName?: string | null;
  lastName?: string | null;
  legalName?: string | null;
  tradeName?: string | null;
  documentType: string | null;
  documentNumber: string | null;
  segment: ResolvedClientSegment;
  segmentKey: ClientSegmentKey;
  isManualSegment: boolean;
  originCode: string | null;
  originLabel: string | null;
  phone: string | null;
  phoneType: string | null;
  phoneContact?: string | null;
  secondaryPhone?: string | null;
  secondaryPhoneType?: string | null;
  extraPhonesCount: number;
  email: string | null;
  emailType?: string | null;
  emailContact?: string | null;
  location: ClientLocationSummary;
  addressType?: string | null;
  department?: string | null;
  province?: string | null;
  coverageRing?: string | null;
  extraAddressesCount: number;
  metrics: ClientCommercialMetrics;
  customFields?: Record<string, unknown> | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string | null;
}

export interface ClientsKpiSummary {
  totalClients: number;
  newThisMonth: number;
  averageLtv: number;
  totalSold: number;
  buyersCount: number;
  averageTicket: number;
  totalServices: number;
  retentionRate: number;
  repeatBuyersCount: number;
  atRiskCount: number;
  openPipelineAmount: number;
  openQuotesCount: number;
}

export type ClientSortField =
  | "fullName"
  | "contact"
  | "location"
  | "quotesCount"
  | "totalPurchasedAmount"
  | "lastServiceDate";

export type SortDirection = "asc" | "desc";

export interface ClientSortState {
  field: ClientSortField;
  direction: SortDirection;
}

export type ClientSegmentChipFilter =
  "all" | ClientSegmentKey | "with_services" | "direct";

export type ClientPhoneFilter = "all" | "with_phone" | "without_phone";
export type ClientServiceFilter = "all" | "with_services" | "without_services";
export type ClientPersonTypeFilter = "all" | "persona" | "empresa";
export type ClientMissingDataFilterOption =
  "all" | "sin_telefono" | "sin_documento" | "sin_correo" | "sin_distrito";

export interface ClientAdvancedFilters {
  originCode: string;
  phoneFilter: ClientPhoneFilter;
  serviceFilter: ClientServiceFilter;
  personTypeFilter?: ClientPersonTypeFilter;
  districtFilter?: string;
  missingDataFilter?: ClientMissingDataFilterOption;
}

export type ClientQuickViewPreset = "all" | "with_contact" | "high_value";

export interface ClientSavedViewFilters {
  search: string;
  segmentTab: ClientSegmentChipFilter;
  sortPreset: string;
  advancedFilters: ClientAdvancedFilters;
}

export interface ClientSavedView {
  id: string;
  nombre: string;
  filtros: ClientSavedViewFilters;
  creadoEn: string;
}

export interface ClientDirectoryBundle {
  clients: ClientDirectoryRow[];
  segmentCounts: ClientSegmentCounts;
  thresholds: ClientSegmentThresholds;
  config: ClientConfigCatalog;
  canEdit: boolean;
  loadError?: string | null;
}

export interface ClientAuditEventItem {
  id: string;
  actorNombre: string;
  accion: string;
  resumen: string;
  camposModificados: string[];
  creadoEnFormatted: string;
}

export interface ClientFichaData {
  clientDetail: ClientDetail;
  segment: ResolvedClientSegment | null;
  orders?: ClientHistoryOrderItem[];
  quotes?: ClientHistoryQuoteItem[];
  auditEvents?: ClientAuditEventItem[];
}
