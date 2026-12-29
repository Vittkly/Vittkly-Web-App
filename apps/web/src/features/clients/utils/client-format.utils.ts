import {
  buildFormattedXlsx,
  CLIENT_IMPORT_TEMPLATE_COLUMNS,
  splitPhonePrefix,
  type ClientCatalogOption,
  type ClientConfigCatalog,
  type ClientCustomFieldDef,
} from "@vittkly/shared";
import type { ClientDirectoryRow } from "../types/client-directory.types";

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function formatPenCurrency(amount: number | null | undefined): string {
  const safe =
    typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  return `S/ ${safe.toLocaleString("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatShortDateEsPe(
  isoDate: string | null | undefined,
): string {
  if (!isoDate) return "—";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Lima",
  });
}

export function formatRelativeDaysLabel(
  isoDate: string | null | undefined,
  referenceDate: Date = new Date(),
): string | null {
  if (!isoDate) return null;
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return null;
  const days = Math.max(
    0,
    Math.floor((referenceDate.getTime() - date.getTime()) / MS_PER_DAY),
  );
  if (days === 0) return "hoy";
  return `hace ${days} día(s)`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? "");
  const isFormulaRisk = typeof value === "string" && /^[=+\-@\t\r]/.test(raw);
  const str = isFormulaRisk ? `'${raw}` : raw;
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializa los clientes filtrados a CSV UTF-8 con BOM para compatibilidad directa con Excel.
 */
export function buildClientsCsv(
  clients: ReadonlyArray<ClientDirectoryRow>,
): string {
  const headers = [
    "Cliente",
    "Tipo",
    "Tipo documento",
    "Número de documento",
    "Segmento",
    "Origen",
    "Teléfono",
    "Correo",
    "Distrito",
    "Dirección",
    "Cotizaciones",
    "Vendidas",
    "Total comprado (PEN)",
    "Último servicio",
  ];

  const rows = clients.map((client) => [
    client.fullName,
    client.personType === "empresa" ? "Empresa" : "Persona",
    client.documentType ?? "",
    client.documentNumber ?? "",
    client.segment.label,
    client.originLabel ?? "",
    client.phone ?? "",
    client.email ?? "",
    client.location.district ?? "",
    client.location.address ?? "",
    client.metrics.quotesCount,
    client.metrics.soldQuotesCount,
    client.metrics.totalPurchasedAmount.toFixed(2),
    client.metrics.lastServiceDate
      ? formatShortDateEsPe(client.metrics.lastServiceDate)
      : "",
  ]);

  const lines = [headers, ...rows].map((row) =>
    row.map(escapeCsvCell).join(","),
  );
  return `\uFEFF${lines.join("\r\n")}`;
}

export function downloadClientsCsv(
  clients: ReadonlyArray<ClientDirectoryRow>,
  filename = "clientes-vittkly.csv",
): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const csv = buildClientsCsv(clients);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const CLIENT_EXPORT_METRIC_HEADERS = [
  "Cotizaciones",
  "Vendidas",
  "Total comprado (PEN)",
  "Último servicio",
] as const;

function resolveCatalogOptionLabel(
  code: string | null | undefined,
  options?: ReadonlyArray<ClientCatalogOption>,
): string {
  if (!code || !code.trim()) return "";
  const target = code.trim().toLowerCase();
  const match = options?.find(
    (opt) =>
      opt.codigo.trim().toLowerCase() === target ||
      opt.nombre.trim().toLowerCase() === target,
  );
  return match ? match.nombre : code.trim();
}

function getSortedActiveCustomFields(
  config?: ClientConfigCatalog,
): ClientCustomFieldDef[] {
  return (config?.campos_personalizados ?? [])
    .filter((field) => field.activo !== false)
    .sort((a, b) => (a.orden ?? 999) - (b.orden ?? 999));
}

function formatCustomFieldExportValue(value: unknown): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "number") return Number.isFinite(value) ? value : "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(String).join(", ");
  return JSON.stringify(value);
}

/**
 * Serializa los clientes filtrados a un archivo Excel (.xlsx) completo y formateado:
 * 28 columnas base (compatibles con la plantilla de importación) + campos
 * personalizados activos + 4 métricas comerciales.
 */
export function buildClientsExcelXlsx(
  clients: ReadonlyArray<ClientDirectoryRow>,
  config?: ClientConfigCatalog,
): Uint8Array {
  const customFields = getSortedActiveCustomFields(config);
  const headers: string[] = [
    ...CLIENT_IMPORT_TEMPLATE_COLUMNS,
    ...customFields.map((field) => field.nombre),
    ...CLIENT_EXPORT_METRIC_HEADERS,
  ];

  const rows: Array<Array<string | number>> = clients.map((client) => {
    const primaryPhone = client.phone ? splitPhonePrefix(client.phone) : null;
    const secondaryPhone = client.secondaryPhone
      ? splitPhonePrefix(client.secondaryPhone)
      : null;
    const hasCoords =
      client.location.lat !== null && client.location.lng !== null;
    const mapsUrl = hasCoords
      ? `https://www.google.com/maps?q=${client.location.lat},${client.location.lng}`
      : "";

    const baseCells: Array<string | number> = [
      client.personType === "empresa" ? "Empresa" : "Persona",
      client.firstName ?? "",
      client.lastName ?? "",
      client.legalName ?? "",
      client.tradeName ?? client.companyName ?? "",
      client.documentType ?? "",
      client.documentNumber ?? "",
      resolveCatalogOptionLabel(client.phoneType, config?.tipos_telefono),
      primaryPhone?.localNumber ? primaryPhone.prefix : "",
      primaryPhone?.localNumber ?? "",
      client.phoneContact ?? "",
      resolveCatalogOptionLabel(
        client.secondaryPhoneType,
        config?.tipos_telefono,
      ),
      secondaryPhone?.localNumber ? secondaryPhone.prefix : "",
      secondaryPhone?.localNumber ?? "",
      resolveCatalogOptionLabel(client.emailType, config?.tipos_correo),
      client.email ?? "",
      client.emailContact ?? "",
      resolveCatalogOptionLabel(client.addressType, config?.tipos_direccion),
      client.department ?? "",
      client.province ?? "",
      client.location.district ?? "",
      client.location.address ?? "",
      client.location.reference ?? "",
      resolveCatalogOptionLabel(client.coverageRing, config?.anillos_cobertura),
      mapsUrl,
      client.originLabel ||
        resolveCatalogOptionLabel(client.originCode, config?.origenes_cliente),
      client.segment.label,
      client.notes ?? "",
    ];

    const customCells = customFields.map((field) =>
      formatCustomFieldExportValue(client.customFields?.[field.codigo]),
    );

    const metricCells: Array<string | number> = [
      client.metrics.quotesCount,
      client.metrics.soldQuotesCount,
      Number(client.metrics.totalPurchasedAmount.toFixed(2)),
      client.metrics.lastServiceDate
        ? formatShortDateEsPe(client.metrics.lastServiceDate)
        : "",
    ];

    return [...baseCells, ...customCells, ...metricCells];
  });

  return buildFormattedXlsx({
    sheetName: "Clientes",
    headers,
    rows,
  });
}

export function downloadClientsExcel(
  clients: ReadonlyArray<ClientDirectoryRow>,
  config?: ClientConfigCatalog,
  filename = "clientes-vittkly.xlsx",
): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const bytes = buildClientsExcelXlsx(clients, config);
  const blob = new Blob([bytes as unknown as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
