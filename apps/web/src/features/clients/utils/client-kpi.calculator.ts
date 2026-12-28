import { CLIENT_RISK_THRESHOLD_DAYS } from "../constants/client-directory.constants";
import type {
  ClientDirectoryRow,
  ClientsKpiSummary,
} from "../types/client-directory.types";

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const LIMA_YEAR_MONTH_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Lima",
  year: "numeric",
  month: "2-digit",
});

function getLimaYearMonth(date: Date): string {
  return LIMA_YEAR_MONTH_FORMATTER.format(date).slice(0, 7);
}

function getSafeNumber(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function getDaysSince(
  isoDate: string | null,
  referenceDate: Date,
): number | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  const diffMs = referenceDate.getTime() - parsed.getTime();
  return Math.floor(diffMs / MS_PER_DAY);
}

/**
 * Cuenta clientes cuyo `createdAt` pertenece al mes y año de `referenceDate`
 * evaluados en la zona horaria `America/Lima` (evita mismatch SSR UTC vs CSR).
 * Alimentado por `clientes.creado_en`.
 */
export function countNewClientsThisMonth(
  clients: ReadonlyArray<ClientDirectoryRow>,
  referenceDate: Date = new Date(),
): number {
  const targetYearMonth = getLimaYearMonth(referenceDate);

  return clients.reduce((count, client) => {
    if (!client.createdAt) return count;
    const created = new Date(client.createdAt);
    if (Number.isNaN(created.getTime())) return count;
    return getLimaYearMonth(created) === targetYearMonth ? count + 1 : count;
  }, 0);
}

/**
 * Calcula el total vendido, la cantidad de compradores y el Valor Promedio (LTV).
 * Alimentado por la suma de `ordenes_trabajo.monto_total` no canceladas por cliente.
 */
export function calculateAverageLtv(
  clients: ReadonlyArray<ClientDirectoryRow>,
): { averageLtv: number; totalSold: number; buyersCount: number } {
  let totalSold = 0;
  let buyersCount = 0;

  for (const client of clients) {
    const purchased = getSafeNumber(client.metrics.totalPurchasedAmount);
    if (purchased > 0) {
      totalSold += purchased;
      buyersCount += 1;
    }
  }

  return {
    averageLtv: buyersCount > 0 ? totalSold / buyersCount : 0,
    totalSold,
    buyersCount,
  };
}

/**
 * Calcula el ticket promedio por servicio vendido/completado.
 * Alimentado por `ordenes_trabajo` (no canceladas).
 */
export function calculateAverageTicket(
  clients: ReadonlyArray<ClientDirectoryRow>,
): { averageTicket: number; totalServices: number } {
  let totalSold = 0;
  let totalServices = 0;

  for (const client of clients) {
    const purchased = getSafeNumber(client.metrics.totalPurchasedAmount);
    const services = getSafeNumber(client.metrics.completedServicesCount);
    if (purchased > 0) totalSold += purchased;
    if (services > 0) totalServices += services;
  }

  return {
    averageTicket: totalServices > 0 ? totalSold / totalServices : 0,
    totalServices,
  };
}

/**
 * Calcula la tasa de retención (compradores con 2 o más servicios completados).
 * Alimentado por `ordenes_trabajo` (no canceladas) por cliente.
 */
export function calculateRetentionRate(
  clients: ReadonlyArray<ClientDirectoryRow>,
): { retentionRate: number; repeatBuyersCount: number } {
  let buyersCount = 0;
  let repeatBuyersCount = 0;

  for (const client of clients) {
    const purchased = getSafeNumber(client.metrics.totalPurchasedAmount);
    const services = getSafeNumber(client.metrics.completedServicesCount);
    if (purchased > 0) buyersCount += 1;
    if (services >= 2) repeatBuyersCount += 1;
  }

  return {
    retentionRate:
      buyersCount > 0 ? (repeatBuyersCount / buyersCount) * 100 : 0,
    repeatBuyersCount,
  };
}

/**
 * Cuenta clientes en riesgo por segmento `en_riesgo` o por tener >= `riskThresholdDays`
 * días desde su último servicio, sin duplicar registros.
 * Alimentado por `clientes.segmento_manual`/`segmento_calculado` y `ordenes_trabajo.completado_en`.
 */
export function countClientsAtRisk(
  clients: ReadonlyArray<ClientDirectoryRow>,
  referenceDate: Date = new Date(),
  riskThresholdDays: number = CLIENT_RISK_THRESHOLD_DAYS,
): number {
  let count = 0;

  for (const client of clients) {
    if (client.segmentKey === "en_riesgo") {
      count += 1;
      continue;
    }
    const days = getDaysSince(client.metrics.lastServiceDate, referenceDate);
    if (days !== null && days >= riskThresholdDays) {
      count += 1;
    }
  }

  return count;
}

/**
 * Calcula el monto y cantidad de cotizaciones abiertas en pipeline comercial.
 * Alimentado por `cotizaciones` con estado `borrador` o `enviada`.
 */
export function calculateOpenPipelineMetrics(
  clients: ReadonlyArray<ClientDirectoryRow>,
): { openPipelineAmount: number; openQuotesCount: number } {
  let openPipelineAmount = 0;
  let openQuotesCount = 0;

  for (const client of clients) {
    openPipelineAmount += getSafeNumber(client.metrics.openPipelineAmount);
    openQuotesCount += getSafeNumber(client.metrics.openQuotesCount);
  }

  return { openPipelineAmount, openQuotesCount };
}

/**
 * Orquesta el resumen completo de las 6 tarjetas KPI del módulo Clientes.
 */
export function buildClientsKpiSummary(
  clients: ReadonlyArray<ClientDirectoryRow>,
  referenceDate: Date = new Date(),
  riskThresholdDays: number = CLIENT_RISK_THRESHOLD_DAYS,
): ClientsKpiSummary {
  const newThisMonth = countNewClientsThisMonth(clients, referenceDate);
  const { averageLtv, totalSold, buyersCount } = calculateAverageLtv(clients);
  const { averageTicket, totalServices } = calculateAverageTicket(clients);
  const { retentionRate, repeatBuyersCount } = calculateRetentionRate(clients);
  const atRiskCount = countClientsAtRisk(
    clients,
    referenceDate,
    riskThresholdDays,
  );
  const { openPipelineAmount, openQuotesCount } =
    calculateOpenPipelineMetrics(clients);

  return {
    totalClients: clients.length,
    newThisMonth,
    averageLtv,
    totalSold,
    buyersCount,
    averageTicket,
    totalServices,
    retentionRate,
    repeatBuyersCount,
    atRiskCount,
    openPipelineAmount,
    openQuotesCount,
  };
}
