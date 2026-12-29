import { describe, expect, it } from "vitest";
import {
  CLIENT_IMPORT_TEMPLATE_COLUMNS,
  DEFAULT_CLIENT_CONFIG,
  parseXlsxMatrix,
  type ClientConfigCatalog,
} from "@vittkly/shared";
import { buildClientsKpiSummary } from "../utils/client-kpi.calculator";
import {
  computeQuickChipCounts,
  filterClients,
  findDuplicateClientIds,
  isDirectOrigin,
} from "../utils/client-filter.utils";
import {
  buildClientsCsv,
  buildClientsExcelXlsx,
} from "../utils/client-format.utils";
import {
  normalizeClientMetrics,
  normalizeClientRecord,
  normalizeSegmentKey,
} from "../utils/client-normalizer.utils";
import {
  getDefaultSortDirection,
  parseSortState,
  serializeSortState,
  sortClients,
} from "../utils/client-sort.utils";
import { DEFAULT_CLIENT_ADVANCED_FILTERS } from "../constants/client-directory.constants";

function makeClient(
  overrides: Partial<Parameters<typeof normalizeClientRecord>[0]> & {
    id: string;
    fullName: string;
  },
) {
  return normalizeClientRecord({
    segment: {
      key: "nuevo",
      label: "Nuevo",
      color: "#3EC49B",
      isManual: false,
      automaticKey: "nuevo",
      automaticLabel: "Nuevo",
      automaticColor: "#3EC49B",
    },
    createdAt: "2026-12-10T12:00:00.000Z",
    ...overrides,
  });
}

describe("client-kpi.calculator", () => {
  it("degrada de forma segura a 0 cuando no existen datos comerciales", () => {
    const clients = [makeClient({ id: "c1", fullName: "Ana Pérez" })];
    const summary = buildClientsKpiSummary(
      clients,
      new Date("2026-12-28T12:00:00.000Z"),
    );

    expect(summary.totalClients).toBe(1);
    expect(summary.newThisMonth).toBe(1);
    expect(summary.averageLtv).toBe(0);
    expect(summary.averageTicket).toBe(0);
    expect(summary.retentionRate).toBe(0);
    expect(summary.atRiskCount).toBe(0);
    expect(summary.openPipelineAmount).toBe(0);
    expect(summary.openQuotesCount).toBe(0);
  });

  it("calcula correctamente LTV, ticket promedio, retención, riesgo dinámico y pipeline", () => {
    const refDate = new Date("2026-12-28T12:00:00.000Z");
    const clients = [
      makeClient({
        id: "c1",
        fullName: "Carlos Torres",
        createdAt: "2026-12-05T10:00:00.000Z",
        metrics: {
          quotesCount: 2,
          soldQuotesCount: 2,
          openQuotesCount: 1,
          openPipelineAmount: 300,
          totalPurchasedAmount: 400,
          completedServicesCount: 2,
          lastServiceDate: "2026-12-20T10:00:00.000Z",
        },
      }),
      makeClient({
        id: "c2",
        fullName: "Lucía Díaz",
        createdAt: "2026-01-10T10:00:00.000Z",
        metrics: {
          quotesCount: 1,
          soldQuotesCount: 1,
          openQuotesCount: 0,
          openPipelineAmount: 0,
          totalPurchasedAmount: 200,
          completedServicesCount: 1,
          // 90 días atrás: NO es riesgo con umbral 150, SÍ es riesgo con umbral 60
          lastServiceDate: "2026-09-29T12:00:00.000Z",
        },
      }),
    ];

    const summary150 = buildClientsKpiSummary(clients, refDate, 150);
    expect(summary150.totalClients).toBe(2);
    expect(summary150.newThisMonth).toBe(1);
    expect(summary150.totalSold).toBe(600);
    expect(summary150.buyersCount).toBe(2);
    expect(summary150.averageLtv).toBe(300);
    expect(summary150.totalServices).toBe(3);
    expect(summary150.averageTicket).toBe(200);
    expect(summary150.repeatBuyersCount).toBe(1);
    expect(summary150.retentionRate).toBe(50);
    expect(summary150.atRiskCount).toBe(0);
    expect(summary150.openPipelineAmount).toBe(300);
    expect(summary150.openQuotesCount).toBe(1);

    const summary60 = buildClientsKpiSummary(clients, refDate, 60);
    expect(summary60.atRiskCount).toBe(1);
  });

  it("evalúa 'nuevos este mes' en zona horaria America/Lima de forma consistente", () => {
    // 2026-12-01T02:00:00Z = 2026-11-30 21:00 en America/Lima (noviembre, NO diciembre)
    const novInLima = makeClient({
      id: "lima-nov",
      fullName: "Cliente Noviembre",
      createdAt: "2026-12-01T02:00:00.000Z",
    });
    // 2026-12-01T06:00:00Z = 2026-12-01 01:00 en America/Lima (diciembre)
    const decInLima = makeClient({
      id: "lima-dec",
      fullName: "Cliente Diciembre",
      createdAt: "2026-12-01T06:00:00.000Z",
    });

    const summary = buildClientsKpiSummary(
      [novInLima, decInLima],
      new Date("2026-12-15T12:00:00.000Z"),
    );
    expect(summary.newThisMonth).toBe(1);
  });
});

describe("client-filter, sort & csv utils", () => {
  it("filtra sin tildes, detecta duplicados y ordena asc/desc", () => {
    const a = makeClient({
      id: "1",
      fullName: "Álvaro Núñez",
      documentNumber: "12345678",
      phone: "+51 987654321",
      metrics: { totalPurchasedAmount: 100 },
    });
    const b = makeClient({
      id: "2",
      fullName: "Beatriz Ramos",
      documentNumber: "12345678",
      phone: "+51 911222333",
      metrics: { totalPurchasedAmount: 500 },
    });

    const dupIds = findDuplicateClientIds([a, b]);
    expect(dupIds.has("1")).toBe(true);
    expect(dupIds.has("2")).toBe(true);

    const bySearch = filterClients([a, b], {
      searchQuery: "nunez",
      chipFilter: "all",
      advancedFilters: DEFAULT_CLIENT_ADVANCED_FILTERS,
      quickView: "all",
      onlyDuplicates: false,
      duplicateIds: dupIds,
    });
    expect(bySearch.map((c) => c.id)).toEqual(["1"]);

    const sortedDesc = sortClients([a, b], {
      field: "totalPurchasedAmount",
      direction: "desc",
    });
    expect(sortedDesc.map((c) => c.id)).toEqual(["2", "1"]);
  });

  it("clasifica correctamente origen 'Directos' excluyendo canales externos", () => {
    const webClient = makeClient({
      id: "w1",
      fullName: "Web Client",
      originCode: "web",
      originLabel: "Web",
    });
    const socialClient = makeClient({
      id: "s1",
      fullName: "Redes Client",
      originCode: "redes_sociales",
      originLabel: "Redes sociales",
    });
    const waClient = makeClient({
      id: "wa1",
      fullName: "WA Client",
      originCode: "whatsapp",
      originLabel: "WhatsApp",
    });
    const emptyClient = makeClient({
      id: "e1",
      fullName: "Sin origen",
      originCode: null,
      originLabel: null,
    });
    const extClient = makeClient({
      id: "x1",
      fullName: "A365 Client",
      originCode: "a365",
      originLabel: "A365",
    });

    expect(isDirectOrigin(webClient)).toBe(true);
    expect(isDirectOrigin(socialClient)).toBe(true);
    expect(isDirectOrigin(waClient)).toBe(true);
    expect(isDirectOrigin(emptyClient)).toBe(true);
    expect(isDirectOrigin(extClient)).toBe(false);

    const counts = computeQuickChipCounts([
      webClient,
      socialClient,
      waClient,
      emptyClient,
      extClient,
    ]);
    expect(counts.direct).toBe(4);
  });

  it("neutraliza formula injection y protege teléfonos en CSV", () => {
    const risky = makeClient({
      id: "csv-1",
      fullName: '=HYPERLINK("https://evil.example","Click")',
      phone: "+51 970140370",
      notes: "ok",
    });
    const csv = buildClientsCsv([risky]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""https://evil.example"",""Click"")"`);
    expect(csv).toContain("'+51 970140370");
  });

  it("exporta Excel completo con 28 columnas base, campos personalizados activos y 4 métricas", async () => {
    const config: ClientConfigCatalog = {
      ...DEFAULT_CLIENT_CONFIG,
      tipos_telefono: [
        { codigo: "movil", nombre: "Móvil", orden: 1, activo: true },
        { codigo: "fijo", nombre: "Fijo", orden: 2, activo: true },
      ],
      tipos_correo: [
        {
          codigo: "corporativo",
          nombre: "Corporativo",
          orden: 1,
          activo: true,
        },
      ],
      tipos_direccion: [
        {
          codigo: "principal",
          nombre: "Sede Principal",
          orden: 1,
          activo: true,
        },
      ],
      anillos_cobertura: [
        {
          codigo: "anillo_1",
          nombre: "Anillo 1",
          descripcion: "Sin recargo",
          movilidad_tipo: "sin_recargo",
          monto_sugerido: 0,
          sin_cobro_desde: 0,
          distritos: ["Miraflores"],
          orden: 1,
          activo: true,
        },
      ],
      origenes_cliente: [
        { codigo: "web", nombre: "Sitio Web", orden: 1, activo: true },
      ],
      campos_personalizados: [
        {
          codigo: "tiene_mascotas",
          nombre: "Tiene mascotas",
          tipo: "booleano",
          orden: 2,
          activo: true,
        },
        {
          codigo: "tipo_inmueble",
          nombre: "Tipo de inmueble",
          tipo: "texto",
          orden: 1,
          activo: true,
        },
        {
          codigo: "campo_inactivo",
          nombre: "Inactivo",
          tipo: "texto",
          orden: 3,
          activo: false,
        },
      ],
    };

    const row = {
      ...makeClient({
        id: "xlsx-1",
        fullName: "ACME S.A.C.",
        companyName: "ACME",
        personType: "empresa",
        documentType: "RUC",
        documentNumber: "20123456789",
        originCode: "web",
        originLabel: "Sitio Web",
        phone: "+51 987654321",
        phoneType: "movil",
        email: "contacto@acme.pe",
        district: "Miraflores",
        address: "Av. Larco 123",
        reference: "Frente al parque",
        lat: -12.1211,
        lng: -77.0299,
        notes: "Cliente clave",
        metrics: {
          quotesCount: 4,
          soldQuotesCount: 3,
          totalPurchasedAmount: 1500.5,
          lastServiceDate: "2026-12-20T15:00:00.000Z",
        },
      }),
      firstName: null,
      lastName: null,
      legalName: "ACME S.A.C.",
      tradeName: "ACME",
      phoneContact: "Ana",
      secondaryPhone: "+593 991234567",
      secondaryPhoneType: "fijo",
      emailType: "corporativo",
      emailContact: "Gerencia",
      addressType: "principal",
      department: "Lima",
      province: "Lima",
      coverageRing: "anillo_1",
      customFields: {
        tipo_inmueble: "Oficina",
        tiene_mascotas: true,
        campo_inactivo: "no exportar",
      },
    };

    const bytes = buildClientsExcelXlsx([row], config);
    const matrix = await parseXlsxMatrix(bytes);

    expect(matrix).toHaveLength(2);
    const [headers, values] = matrix;

    expect(headers).toEqual([
      ...CLIENT_IMPORT_TEMPLATE_COLUMNS,
      "Tipo de inmueble",
      "Tiene mascotas",
      "Cotizaciones",
      "Vendidas",
      "Total comprado (PEN)",
      "Último servicio",
    ]);
    expect(headers).toHaveLength(34);

    const byHeader = Object.fromEntries(
      headers.map((header, idx) => [header, values[idx] ?? ""]),
    );
    expect(byHeader["Tipo"]).toBe("Empresa");
    expect(byHeader["Razón social"]).toBe("ACME S.A.C.");
    expect(byHeader["Nombre comercial"]).toBe("ACME");
    expect(byHeader["Tipo de documento"]).toBe("RUC");
    expect(byHeader["Número de documento"]).toBe("20123456789");
    expect(byHeader["Tipo de teléfono"]).toBe("Móvil");
    expect(byHeader["Código de país"]).toBe("+51");
    expect(byHeader["Teléfono"]).toBe("987654321");
    expect(byHeader["Contacto del teléfono"]).toBe("Ana");
    expect(byHeader["Tipo de teléfono 2"]).toBe("Fijo");
    expect(byHeader["Código de país 2"]).toBe("+593");
    expect(byHeader["Teléfono 2"]).toBe("991234567");
    expect(byHeader["Tipo de correo"]).toBe("Corporativo");
    expect(byHeader["Correo"]).toBe("contacto@acme.pe");
    expect(byHeader["Contacto del correo"]).toBe("Gerencia");
    expect(byHeader["Tipo de dirección"]).toBe("Sede Principal");
    expect(byHeader["Departamento"]).toBe("Lima");
    expect(byHeader["Provincia"]).toBe("Lima");
    expect(byHeader["Distrito"]).toBe("Miraflores");
    expect(byHeader["Dirección"]).toBe("Av. Larco 123");
    expect(byHeader["Referencia"]).toBe("Frente al parque");
    expect(byHeader["Anillo de cobertura"]).toBe("Anillo 1");
    expect(byHeader["Enlace Google Maps"]).toBe(
      "https://www.google.com/maps?q=-12.1211,-77.0299",
    );
    expect(byHeader["Origen"]).toBe("Sitio Web");
    expect(byHeader["Segmento"]).toBe("Nuevo");
    expect(byHeader["Notas"]).toBe("Cliente clave");
    expect(byHeader["Tipo de inmueble"]).toBe("Oficina");
    expect(byHeader["Tiene mascotas"]).toBe("Sí");
    expect(byHeader["Cotizaciones"]).toBe("4");
    expect(byHeader["Vendidas"]).toBe("3");
    expect(byHeader["Total comprado (PEN)"]).toBe("1500.5");
    expect(byHeader["Último servicio"]).not.toBe("");
  });

  it("sanitiza métricas negativas, NaN, fechas inválidas y segmentos desconocidos en client-normalizer.utils", () => {
    expect(normalizeSegmentKey("vip")).toBe("vip");
    expect(normalizeSegmentKey("segmento_inexistente")).toBe("prospecto");
    expect(normalizeSegmentKey(null)).toBe("prospecto");

    expect(
      normalizeClientMetrics({
        quotesCount: 3.9,
        soldQuotesCount: -2,
        openQuotesCount: Number.NaN,
        openPipelineAmount: -100,
        totalPurchasedAmount: Number.POSITIVE_INFINITY,
        completedServicesCount: 2.7,
        lastServiceDate: "no-es-fecha",
      }),
    ).toEqual({
      quotesCount: 3,
      soldQuotesCount: 0,
      openQuotesCount: 0,
      openPipelineAmount: 0,
      totalPurchasedAmount: 0,
      completedServicesCount: 2,
      lastServiceDate: null,
    });

    const emp = makeClient({
      id: "n-1",
      fullName: "   ",
      personType: "empresa",
      lat: Number.NaN,
      lng: -77.03,
      createdAt: "fecha-invalida",
    });
    expect(emp.fullName).toBe("Sin nombre");
    expect(emp.personType).toBe("empresa");
    expect(emp.location.lat).toBeNull();
    expect(emp.location.lng).toBe(-77.03);
    expect(emp.createdAt).toBe(new Date(0).toISOString());
  });

  it("ordena todas las columnas de client-sort.utils con nulos al final y valida presets", () => {
    expect(getDefaultSortDirection("fullName")).toBe("asc");
    expect(getDefaultSortDirection("quotesCount")).toBe("desc");
    expect(getDefaultSortDirection("totalPurchasedAmount")).toBe("desc");
    expect(getDefaultSortDirection("lastServiceDate")).toBe("desc");
    expect(
      serializeSortState({ field: "lastServiceDate", direction: "desc" }),
    ).toBe("lastServiceDate:desc");
    expect(parseSortState("quotesCount:asc")).toEqual({
      field: "quotesCount",
      direction: "asc",
    });
    expect(parseSortState("unknown:asc")).toBeNull();
    expect(parseSortState("fullName:sideways")).toBeNull();

    const c1 = makeClient({
      id: "1",
      fullName: "Zeta",
      phone: null,
      email: null,
      district: null,
      metrics: { quotesCount: 5, lastServiceDate: null },
    });
    const c2 = makeClient({
      id: "2",
      fullName: "Alfa",
      phone: "+51 999000111",
      district: "Surco",
      metrics: { quotesCount: 2, lastServiceDate: "2026-12-01T10:00:00.000Z" },
    });
    const c3 = makeClient({
      id: "3",
      fullName: "Beta",
      phone: "+51 911000222",
      district: "Miraflores",
      metrics: { quotesCount: 8, lastServiceDate: "2026-12-20T10:00:00.000Z" },
    });

    expect(
      sortClients([c1, c2, c3], { field: "contact", direction: "asc" }).map(
        (c) => c.id,
      ),
    ).toEqual(["3", "2", "1"]);
    expect(
      sortClients([c1, c2, c3], { field: "location", direction: "asc" }).map(
        (c) => c.id,
      ),
    ).toEqual(["3", "2", "1"]);
    expect(
      sortClients([c1, c2, c3], {
        field: "quotesCount",
        direction: "desc",
      }).map((c) => c.id),
    ).toEqual(["3", "1", "2"]);
    expect(
      sortClients([c1, c2, c3], {
        field: "lastServiceDate",
        direction: "desc",
      }).map((c) => c.id),
    ).toEqual(["3", "2", "1"]);
  });

  it("calcula KPIs vacíos sin NaN y excluye clientes sin fecha de servicio del conteo en riesgo", () => {
    const empty = buildClientsKpiSummary([], new Date("2026-12-28T12:00:00Z"));
    expect(empty).toMatchObject({
      totalClients: 0,
      newThisMonth: 0,
      averageLtv: 0,
      averageTicket: 0,
      retentionRate: 0,
      atRiskCount: 0,
      openPipelineAmount: 0,
      openQuotesCount: 0,
    });

    const prospectWithoutService = makeClient({
      id: "p1",
      fullName: "Prospecto",
      metrics: { lastServiceDate: null, completedServicesCount: 0 },
    });
    const kpi = buildClientsKpiSummary(
      [prospectWithoutService],
      new Date("2026-12-28T12:00:00Z"),
      30,
    );
    expect(kpi.atRiskCount).toBe(0);
  });

  it("detecta duplicados por últimos 9 dígitos de teléfono y filtra por dígitos y quickView", () => {
    const x = makeClient({
      id: "x",
      fullName: "Juan",
      phone: "+51 987 654 321",
      email: null,
      metrics: { totalPurchasedAmount: 0 },
    });
    const y = makeClient({
      id: "y",
      fullName: "Luis",
      phone: "987654321",
      email: "luis@test.pe",
      metrics: { totalPurchasedAmount: 500 },
    });
    const z = makeClient({
      id: "z",
      fullName: "Marta",
      phone: null,
      email: null,
      metrics: { totalPurchasedAmount: 0 },
    });

    const dups = findDuplicateClientIds([x, y, z]);
    expect(Array.from(dups).sort()).toEqual(["x", "y"]);

    expect(
      filterClients([x, y, z], {
        searchQuery: "98765",
        chipFilter: "all",
        advancedFilters: DEFAULT_CLIENT_ADVANCED_FILTERS,
        quickView: "high_value",
        onlyDuplicates: true,
        duplicateIds: dups,
      }).map((c) => c.id),
    ).toEqual(["y"]);

    expect(
      filterClients([x, y, z], {
        searchQuery: "",
        chipFilter: "all",
        advancedFilters: DEFAULT_CLIENT_ADVANCED_FILTERS,
        quickView: "with_contact",
        onlyDuplicates: false,
        duplicateIds: dups,
      }).map((c) => c.id),
    ).toEqual(["x", "y"]);
  });
});
