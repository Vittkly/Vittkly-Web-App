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
