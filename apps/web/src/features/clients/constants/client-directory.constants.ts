import type {
  ClientAdvancedFilters,
  ClientQuickViewPreset,
  ClientSortField,
  ClientSortState,
  SortDirection,
} from "../types/client-directory.types";

export interface ClientSortPresetOption {
  value: string;
  label: string;
  field: ClientSortField;
  direction: SortDirection;
}

export const CLIENT_SORT_PRESET_OPTIONS: ReadonlyArray<ClientSortPresetOption> =
  [
    {
      value: "fullName:asc",
      label: "Nombre: A a Z",
      field: "fullName",
      direction: "asc",
    },
    {
      value: "fullName:desc",
      label: "Nombre: Z a A",
      field: "fullName",
      direction: "desc",
    },
    {
      value: "totalPurchasedAmount:desc",
      label: "Mayor compra",
      field: "totalPurchasedAmount",
      direction: "desc",
    },
    {
      value: "totalPurchasedAmount:asc",
      label: "Menor compra",
      field: "totalPurchasedAmount",
      direction: "asc",
    },
    {
      value: "quotesCount:desc",
      label: "Más cotizaciones",
      field: "quotesCount",
      direction: "desc",
    },
    {
      value: "lastServiceDate:desc",
      label: "Último servicio reciente",
      field: "lastServiceDate",
      direction: "desc",
    },
  ];

export const DEFAULT_CLIENT_SORT: ClientSortState = {
  field: "fullName",
  direction: "asc",
};

export const DEFAULT_CLIENT_ADVANCED_FILTERS: ClientAdvancedFilters = {
  originCode: "all",
  phoneFilter: "all",
  serviceFilter: "all",
  personTypeFilter: "all",
  districtFilter: "all",
  missingDataFilter: "all",
};

export interface ClientQuickViewOption {
  value: ClientQuickViewPreset;
  label: string;
  description: string;
}

export const CLIENT_QUICK_VIEW_OPTIONS: ReadonlyArray<ClientQuickViewOption> = [
  {
    value: "all",
    label: "Vista completa",
    description: "Muestra todos los clientes según los filtros activos",
  },
  {
    value: "with_contact",
    label: "Solo con contacto",
    description: "Clientes que tienen teléfono o correo registrado",
  },
  {
    value: "high_value",
    label: "Clientes de alto valor",
    description: "Clientes VIP o con compras registradas",
  },
];

export const CLIENT_RISK_THRESHOLD_DAYS = 150;

export const CLIENT_TABLE_COLUMNS: ReadonlyArray<{
  key: ClientSortField;
  label: string;
  align: "left" | "right";
}> = [
  { key: "fullName", label: "Cliente", align: "left" },
  { key: "contact", label: "Contacto", align: "left" },
  { key: "location", label: "Ubicación", align: "left" },
  { key: "quotesCount", label: "Cotiz.", align: "right" },
  { key: "totalPurchasedAmount", label: "Comprado", align: "right" },
  { key: "lastServiceDate", label: "Último servicio", align: "left" },
];
