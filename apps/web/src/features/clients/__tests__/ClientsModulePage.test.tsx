import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CLIENT_CONFIG,
  DEFAULT_UMBRALES_SEGMENTOS,
} from "@vittkly/shared";
import { ClientsModulePage } from "../components/ClientsModulePage";
import type { ClientDirectoryBundle } from "../types/client-directory.types";
import type { ClientDetail } from "../types/client.types";
import { normalizeClientRecord } from "../utils/client-normalizer.utils";

const mockReplace = vi.fn();
const mockRefresh = vi.fn();
const mockGetClientFichaDataAction = vi.fn();
const mockSaveClientAction = vi.fn();
const mockUpdateSegmentAction = vi.fn();
const mockListClientSavedViewsAction = vi.fn();
const mockCreateClientSavedViewAction = vi.fn();
const mockDeleteClientSavedViewAction = vi.fn();
const mockMergeDuplicateClientsAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: mockReplace,
    refresh: mockRefresh,
  }),
}));

vi.mock("../actions/clients.actions", () => ({
  getClientFichaDataAction: (...args: unknown[]) =>
    mockGetClientFichaDataAction(...args),
  saveClientAction: (...args: unknown[]) => mockSaveClientAction(...args),
  checkClientDuplicatesAction: vi.fn().mockResolvedValue({
    duplicateDocument: null,
    phoneWarnings: [],
  }),
}));

vi.mock("../actions/client-profile.actions", () => ({
  updateClientManualSegmentAction: (...args: unknown[]) =>
    mockUpdateSegmentAction(...args),
  recalculateClientSegmentsAction: vi.fn(),
}));

vi.mock("../actions/client-import.actions", () => ({
  previewClientImportAction: vi.fn(),
  confirmClientImportAction: vi.fn(),
}));

vi.mock("../actions/client-saved-views.actions", () => ({
  listClientSavedViewsAction: (...args: unknown[]) =>
    mockListClientSavedViewsAction(...args),
  createClientSavedViewAction: (...args: unknown[]) =>
    mockCreateClientSavedViewAction(...args),
  deleteClientSavedViewAction: (...args: unknown[]) =>
    mockDeleteClientSavedViewAction(...args),
}));

vi.mock("../actions/client-duplicates.actions", () => ({
  mergeDuplicateClientsAction: (...args: unknown[]) =>
    mockMergeDuplicateClientsAction(...args),
}));

const sampleDetail: ClientDetail = {
  id: "11111111-1111-4111-8111-111111111111",
  empresa_id: "emp-1",
  tipo_persona: "persona",
  nombre_completo: "Ana Pérez",
  nombres: "Ana",
  apellidos: "Pérez",
  razon_social: null,
  nombre_comercial: null,
  documento_tipo: "DNI",
  documento_numero: "12345678",
  origen: "whatsapp",
  notas: null,
  campos_personalizados: {},
  telefonos: [],
  correos: [],
  direcciones: [],
  creado_por: { id: "u-1", nombre: "Wilmer" },
  actualizado_por: null,
  creado_en: "2026-12-10T12:00:00.000Z",
  actualizado_en: "2026-12-10T12:00:00.000Z",
  creado_en_formatted: "10 dic 2026, 7:00 a. m.",
  actualizado_en_formatted: "10 dic 2026, 7:00 a. m.",
  registrado_fecha_corta: "10 dic 2026",
  fue_editado: false,
};

function makeBundle(): ClientDirectoryBundle {
  const ana = normalizeClientRecord({
    id: "11111111-1111-4111-8111-111111111111",
    fullName: "Ana Pérez",
    documentType: "DNI",
    documentNumber: "12345678",
    phone: "+51 987654321",
    originCode: "whatsapp",
    originLabel: "WhatsApp",
    segment: {
      key: "vip",
      label: "VIP",
      color: "#F2A93B",
      isManual: false,
      automaticKey: "vip",
      automaticLabel: "VIP",
      automaticColor: "#F2A93B",
    },
    metrics: {
      quotesCount: 3,
      soldQuotesCount: 2,
      openQuotesCount: 1,
      openPipelineAmount: 500,
      totalPurchasedAmount: 1800,
      completedServicesCount: 2,
      lastServiceDate: "2026-12-20T12:00:00.000Z",
    },
    createdAt: "2026-12-10T12:00:00.000Z",
  });

  const beto = normalizeClientRecord({
    id: "22222222-2222-4222-8222-222222222222",
    fullName: "Beto Gómez",
    documentType: "DNI",
    documentNumber: "87654321",
    phone: "+51 911222333",
    originCode: "a365",
    originLabel: "A365",
    segment: {
      key: "nuevo",
      label: "Nuevo",
      color: "#3EC49B",
      isManual: false,
      automaticKey: "nuevo",
      automaticLabel: "Nuevo",
      automaticColor: "#3EC49B",
    },
    metrics: {
      quotesCount: 1,
      soldQuotesCount: 1,
      openQuotesCount: 0,
      openPipelineAmount: 0,
      totalPurchasedAmount: 300,
      completedServicesCount: 1,
      // 90 días antes de 2026-12-28: riesgo con umbral 60
      lastServiceDate: "2026-09-29T12:00:00.000Z",
    },
    createdAt: "2026-11-05T12:00:00.000Z",
  });

  return {
    clients: [ana, beto],
    segmentCounts: {
      total: 2,
      counts: {
        vip: 1,
        recurrente: 0,
        nuevo: 1,
        en_riesgo: 0,
        prospecto: 0,
      },
    },
    thresholds: {
      ...DEFAULT_UMBRALES_SEGMENTOS,
      en_riesgo: {
        ...DEFAULT_UMBRALES_SEGMENTOS.en_riesgo,
        dias_sin_servicio: 60,
      },
    },
    config: DEFAULT_CLIENT_CONFIG,
    canEdit: true,
    loadError: null,
  };
}

describe("ClientsModulePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mockListClientSavedViewsAction.mockResolvedValue({ ok: true, data: [] });
    mockGetClientFichaDataAction.mockResolvedValue({
      ok: true,
      data: {
        clientDetail: sampleDetail,
        segment: {
          key: "vip",
          label: "VIP",
          color: "#F2A93B",
          isManual: false,
          automaticKey: "vip",
          automaticLabel: "VIP",
          automaticColor: "#F2A93B",
        },
        orders: [
          {
            id: "ot-1",
            codigo: "OT-001",
            titulo: "Limpieza de cisterna",
            estado: "completada",
            fechaProgramada: "2026-12-20T12:00:00.000Z",
            completadoEn: "2026-12-20T16:00:00.000Z",
            montoTotal: 450,
            moneda: "PEN",
            distrito: "Miraflores",
          },
        ],
        quotes: [
          {
            id: "cot-1",
            codigo: "COT-010",
            titulo: "Mantenimiento preventivo",
            estado: "enviada",
            fechaEmision: "2026-12-18T12:00:00.000Z",
            total: 320,
            moneda: "PEN",
          },
        ],
        auditEvents: [
          {
            id: "aud-1",
            actorNombre: "Wilmer Abanto",
            accion: "Editado",
            resumen: "Editado (telefono, notas)",
            camposModificados: ["telefono", "notas"],
            creadoEnFormatted: "20/12/2026, 10:15 a. m.",
          },
        ],
      },
    });
  });

  it("renders 6 KPI cards with dynamic risk threshold and retention positive accent", () => {
    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    const kpiSection = screen.getByRole("region", {
      name: "Indicadores clave de clientes",
    });
    expect(within(kpiSection).getByText("CLIENTES")).toBeInTheDocument();
    expect(
      within(kpiSection).getByText("VALOR PROMEDIO (LTV)"),
    ).toBeInTheDocument();
    expect(within(kpiSection).getByText("TICKET PROMEDIO")).toBeInTheDocument();
    expect(within(kpiSection).getByText("RETENCIÓN")).toBeInTheDocument();
    expect(within(kpiSection).getByText("50.0%")).toHaveClass(
      "text-success-ink",
    );
    expect(within(kpiSection).getByText("EN RIESGO")).toBeInTheDocument();
    expect(
      within(kpiSection).getByText("sin servicio hace 60+ días"),
    ).toBeInTheDocument();
    expect(
      within(kpiSection).getByText("EN JUEGO (PIPELINE)"),
    ).toBeInTheDocument();
  });

  it("renders Directorio, Analítica and Pipeline tabs with disabled future tabs", () => {
    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    const tablist = screen.getByRole("tablist", {
      name: "Vistas del módulo Clientes",
    });
    expect(
      within(tablist).getByRole("tab", { name: /Directorio \(2\)/i }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      within(tablist).getByRole("tab", { name: /Analítica/i }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      within(tablist).getByRole("tab", { name: /Pipeline/i }),
    ).toHaveAttribute("aria-disabled", "true");
    expect(within(tablist).getAllByText("Próximamente")).toHaveLength(2);
  });

  it("sorts ascending and descending via column arrows synchronized with dropdown", () => {
    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    const nameHeader = screen
      .getByRole("button", { name: "Cliente" })
      .closest("th")!;
    expect(nameHeader).toHaveAttribute("aria-sort", "ascending");

    fireEvent.click(screen.getByRole("button", { name: "Cliente" }));
    expect(nameHeader).toHaveAttribute("aria-sort", "descending");
    expect(screen.getByLabelText("Ordenar clientes")).toHaveValue(
      "fullName:desc",
    );

    const firstRow = screen.getAllByRole("row")[1];
    expect(within(firstRow).getByText("Beto Gómez")).toBeInTheDocument();
  });

  it("keeps zero-count segment chips visible, shows Limpiar todo above chips and segment description below", () => {
    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    const chipsTablist = screen.getByRole("tablist", {
      name: "Filtrar clientes por segmento",
    });
    expect(
      within(chipsTablist).getByRole("tab", { name: /Recurrentes\s*\(0\)/i }),
    ).toBeInTheDocument();
    expect(
      within(chipsTablist).getByRole("tab", { name: /En riesgo\s*\(0\)/i }),
    ).toBeInTheDocument();
    expect(
      within(chipsTablist).getByRole("tab", { name: /Prospectos\s*\(0\)/i }),
    ).toBeInTheDocument();

    const vipChip = within(chipsTablist).getByRole("tab", {
      name: /VIP\s*\(1\)/i,
    });
    fireEvent.click(vipChip);

    const clearBtn = screen.getByRole("button", { name: "Limpiar todo" });
    expect(
      clearBtn.compareDocumentPosition(chipsTablist) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    const description = screen.getByText(
      /Los umbrales se cambian en Configuraciones › CRM & Clientes\./i,
    );
    expect(
      chipsTablist.compareDocumentPosition(description) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("tracks bulk selection intersected with active filters", async () => {
    vi.useFakeTimers();
    try {
      render(
        <ClientsModulePage
          empresaId="emp-1"
          bundle={makeBundle()}
          canAccessConfig
          referenceNowIso="2026-12-28T12:00:00.000Z"
        />,
      );

      // Select both via master checkbox in table
      fireEvent.click(
        screen.getByRole("checkbox", {
          name: "Seleccionar todos los clientes visibles",
        }),
      );
      expect(screen.getByText("2 seleccionado(s)")).toBeInTheDocument();

      // Filter down to only Ana Pérez -> visible selection count drops to 1
      fireEvent.change(screen.getByLabelText("Buscar clientes"), {
        target: { value: "Ana" },
      });
      act(() => {
        vi.advanceTimersByTime(200);
      });

      expect(screen.getByText("1 seleccionado(s)")).toBeInTheDocument();
      const bulkRegion = screen.getByRole("region", {
        name: "Acciones masivas sobre clientes seleccionados",
      });
      expect(
        within(bulkRegion).getByRole("button", { name: /WhatsApp/i }),
      ).toBeInTheDocument();

      fireEvent.click(
        within(bulkRegion).getByRole("button", { name: "Limpiar selección" }),
      );
      expect(screen.queryByText(/seleccionado\(s\)/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens ClientFormModal on clicking Ficha button (no navigation) with Segmento and Cotizaciones y órdenes (N)", async () => {
    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        initialFilters={{ q: "Ana" }}
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    // No kebab menu button
    expect(
      screen.queryByRole("button", { name: /más acciones/i }),
    ).not.toBeInTheDocument();

    const fichaButtons = screen.getAllByRole("button", { name: "Ficha" });
    fireEvent.click(fichaButtons[0]!);

    await waitFor(() => {
      expect(mockGetClientFichaDataAction).toHaveBeenCalledWith(
        "11111111-1111-4111-8111-111111111111",
      );
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Segmento")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Nombres/i)).toHaveValue("Ana");
    expect(
      within(dialog).getByText("Cotizaciones y órdenes (2)"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("OT-001")).toBeInTheDocument();
    expect(within(dialog).getByText("COT-010")).toBeInTheDocument();
    expect(within(dialog).getByText(/450\.00/)).toBeInTheDocument();
    expect(within(dialog).getByText(/320\.00/)).toBeInTheDocument();

    // Abrir modal anidado de Historial de cambios
    const historyBtn = within(dialog).getByRole("button", {
      name: /Historial de cambios/i,
    });
    fireEvent.click(historyBtn);

    const historyDialog = screen.getByRole("dialog", {
      name: "Historial de cambios",
    });
    expect(
      within(historyDialog).getByText("Wilmer Abanto"),
    ).toBeInTheDocument();
    expect(
      within(historyDialog).getByText("Editado (telefono, notas)"),
    ).toBeInTheDocument();
    expect(
      within(historyDialog).getByText("20/12/2026, 10:15 a. m."),
    ).toBeInTheDocument();

    // Escape cierra solo el historial manteniendo abierta la ficha
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Historial de cambios" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Reabrir y cerrar con el botón Cerrar manteniendo abierta la ficha
    fireEvent.click(historyBtn);
    const reopenedHistory = screen.getByRole("dialog", {
      name: "Historial de cambios",
    });
    fireEvent.click(
      within(reopenedHistory).getByRole("button", { name: "Cerrar" }),
    );
    expect(
      screen.queryByRole("dialog", { name: "Historial de cambios" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("opens ClientImportModal from the Importar clientes button", () => {
    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    const importBtn = screen.getByRole("button", {
      name: /Importar clientes/i,
    });
    expect(importBtn).toBeEnabled();
    fireEvent.click(importBtn);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Importar clientes/i }),
    ).toBeInTheDocument();
  });

  it("renders Descargar clientes button with accessible label and tooltip", () => {
    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    const exportBtn = screen.getByRole("button", {
      name: "Descargar clientes en Excel",
    });
    expect(exportBtn).toBeEnabled();
    expect(exportBtn).toHaveAttribute(
      "title",
      "Descargar clientes en Excel (.xlsx)",
    );
    expect(
      within(exportBtn).getByText("Descargar clientes"),
    ).toBeInTheDocument();
  });

  it("applies URL initialFilters and advanced filters (tipo, distrito, datos faltantes)", () => {
    const bundle = makeBundle();
    bundle.clients[0]!.location.district = "Miraflores";
    bundle.clients[0]!.email = "ana@correo.com";
    bundle.clients[1]!.location.district = null;
    bundle.clients[1]!.email = null;

    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={bundle}
        canAccessConfig
        initialFilters={{ distrito: "Miraflores" }}
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    expect(screen.getByText("1 cliente(s)")).toBeInTheDocument();
    expect(screen.getAllByText("Ana Pérez").length).toBeGreaterThan(0);
    expect(screen.queryByText("Beto Gómez")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpiar todo" }));
    expect(screen.getByText("2 cliente(s)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Filtros$/i }));
    const filtersRegion = screen.getByRole("region", {
      name: "Filtros avanzados de clientes",
    });
    expect(filtersRegion).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Datos que faltan"), {
      target: { value: "sin_correo" },
    });
    expect(screen.getByText("1 cliente(s)")).toBeInTheDocument();
    expect(screen.getAllByText("Beto Gómez").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Listo" }));
    expect(
      screen.queryByRole("region", { name: "Filtros avanzados de clientes" }),
    ).not.toBeInTheDocument();
  });

  it("shows both Nuevo cliente and Importar clientes buttons in empty state", () => {
    const emptyBundle: ClientDirectoryBundle = {
      ...makeBundle(),
      clients: [],
      segmentCounts: {
        total: 0,
        counts: {
          vip: 0,
          recurrente: 0,
          nuevo: 0,
          en_riesgo: 0,
          prospecto: 0,
        },
      },
      canEdit: true,
    };

    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={emptyBundle}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    expect(
      screen.getByText("Aún no tienes clientes registrados"),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /Nuevo cliente/i }).length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      screen.getAllByRole("button", { name: /Importar clientes/i }).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("renders removable active filter pills and removes them with 1 click", () => {
    const bundle = makeBundle();
    bundle.clients[0]!.location.district = "Miraflores";
    bundle.clients[1]!.location.district = "Surco";

    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={bundle}
        canAccessConfig
        initialFilters={{ distrito: "Miraflores", origen: "whatsapp" }}
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    expect(screen.getByText("1 cliente(s)")).toBeInTheDocument();
    const removeDistrictBtn = screen.getByRole("button", {
      name: "Quitar filtro distrito",
    });
    const removeOriginBtn = screen.getByRole("button", {
      name: "Quitar filtro origen",
    });
    expect(removeDistrictBtn).toBeInTheDocument();
    expect(removeOriginBtn).toBeInTheDocument();

    fireEvent.click(removeDistrictBtn);
    expect(
      screen.queryByRole("button", { name: "Quitar filtro distrito" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Quitar filtro origen" }),
    ).toBeInTheDocument();

    fireEvent.click(removeOriginBtn);
    expect(screen.getByText("2 cliente(s)")).toBeInTheDocument();
  });

  it("paginates clients in chunks of 50 with Ver más button", () => {
    const clients = Array.from({ length: 55 }, (_, i) => {
      const idx = String(i + 1).padStart(2, "0");
      return normalizeClientRecord({
        id: `00000000-0000-4000-8000-0000000000${idx}`,
        fullName: `Cliente ${idx}`,
        documentType: "DNI",
        documentNumber: `100000${idx}`,
        phone: `+51 9876500${idx}`,
        originCode: "whatsapp",
        originLabel: "WhatsApp",
        segment: {
          key: "nuevo",
          label: "Nuevo",
          color: "#3EC49B",
          isManual: false,
          automaticKey: "nuevo",
          automaticLabel: "Nuevo",
          automaticColor: "#3EC49B",
        },
        metrics: {
          quotesCount: 0,
          soldQuotesCount: 0,
          openQuotesCount: 0,
          openPipelineAmount: 0,
          totalPurchasedAmount: 0,
          completedServicesCount: 0,
          lastServiceDate: null,
        },
        createdAt: "2026-12-10T12:00:00.000Z",
      });
    });

    const largeBundle: ClientDirectoryBundle = {
      ...makeBundle(),
      clients,
      segmentCounts: {
        total: 55,
        counts: {
          vip: 0,
          recurrente: 0,
          nuevo: 55,
          en_riesgo: 0,
          prospecto: 0,
        },
      },
    };

    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={largeBundle}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    // Table renders header + 50 rows initially
    expect(screen.getAllByRole("row")).toHaveLength(51);
    const loadMoreBtn = screen.getByRole("button", { name: "Ver más (5)" });
    fireEvent.click(loadMoreBtn);

    expect(screen.getAllByRole("row")).toHaveLength(56);
    expect(screen.queryByRole("button", { name: /Ver más/i })).toBeNull();
  });

  it("renders tel: links, Google Maps external links and Registrado date in rows", () => {
    const bundle = makeBundle();
    bundle.clients[0]!.location = {
      district: "Miraflores",
      address: "Av. Larco 123",
      reference: null,
      city: "Lima",
      lat: -12.1211,
      lng: -77.0297,
    };

    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={bundle}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    const anaRow = screen.getAllByRole("row")[1]!;
    const phoneLink = within(anaRow).getByRole("link", {
      name: "+51 987654321",
    });
    expect(phoneLink).toHaveAttribute("href", "tel:+51987654321");

    const mapsLink = within(anaRow).getByRole("link", {
      name: "Abrir ubicación de Ana Pérez en Google Maps",
    });
    expect(mapsLink).toHaveAttribute("target", "_blank");
    expect(mapsLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(mapsLink.getAttribute("href")).toContain(
      "https://www.google.com/maps/search/?api=1&query=",
    );

    expect(within(anaRow).getByText(/Registrado\s+/i)).toBeInTheDocument();
  });

  it("renders saved views empty state, saves current view, applies it, and deletes it", async () => {
    const savedView = {
      id: "33333333-3333-4333-8333-333333333333",
      nombre: "VIP WhatsApp",
      filtros: {
        search: "",
        segmentTab: "vip" as const,
        sortPreset: "totalPurchasedAmount:desc",
        advancedFilters: {
          originCode: "whatsapp",
          phoneFilter: "all" as const,
          serviceFilter: "all" as const,
          personTypeFilter: "all" as const,
          districtFilter: "all",
          missingDataFilter: "all" as const,
        },
      },
      creadoEn: "2026-12-29T10:00:00.000Z",
    };

    mockCreateClientSavedViewAction.mockResolvedValueOnce({
      ok: true,
      data: savedView,
    });
    mockDeleteClientSavedViewAction.mockResolvedValueOnce({
      ok: true,
      data: { id: savedView.id },
    });

    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    // Wait for initial mount fetch
    await waitFor(() => {
      expect(mockListClientSavedViewsAction).toHaveBeenCalledTimes(1);
    });

    // Open Vistas panel
    const vistasBtn = screen.getByRole("button", { name: /^Vistas/i });
    fireEvent.click(vistasBtn);

    const viewsPanel = screen.getByRole("region", { name: "Vistas guardadas" });
    expect(
      within(viewsPanel).getByText(
        "Guarda la combinación actual de búsqueda, filtros y orden para volver a ella con un clic.",
      ),
    ).toBeInTheDocument();
    expect(
      within(viewsPanel).getByText(
        "Aún no hay vistas guardadas en esta lista.",
      ),
    ).toBeInTheDocument();
    expect(
      within(viewsPanel).queryByText("Vista completa"),
    ).not.toBeInTheDocument();

    // Save button is disabled when input is empty
    const saveBtn = within(viewsPanel).getByRole("button", {
      name: "Guardar vista actual",
    });
    expect(saveBtn).toBeDisabled();

    // Enter name and save
    const nameInput = within(viewsPanel).getByLabelText("Nombre de la vista");
    fireEvent.change(nameInput, { target: { value: "VIP WhatsApp" } });
    expect(saveBtn).toBeEnabled();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockCreateClientSavedViewAction).toHaveBeenCalledWith(
        expect.objectContaining({
          nombre: "VIP WhatsApp",
        }),
      );
      expect(within(viewsPanel).getByText("VIP WhatsApp")).toBeInTheDocument();
    });

    expect(nameInput).toHaveValue("");
    expect(
      within(viewsPanel).getByText(
        "Segmento: VIP · Origen: WhatsApp · Orden: Mayor compra",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Vistas (1)" }),
    ).toBeInTheDocument();

    // Click saved view to apply filters/segment/sort and close panel
    fireEvent.click(within(viewsPanel).getByText("VIP WhatsApp"));
    expect(
      screen.queryByRole("region", { name: "Vistas guardadas" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("1 cliente(s)")).toBeInTheDocument();
    expect(screen.getByLabelText("Ordenar clientes")).toHaveValue(
      "totalPurchasedAmount:desc",
    );

    // Reopen panel and delete saved view
    fireEvent.click(screen.getByRole("button", { name: "Vistas (1)" }));
    const reopenedPanel = screen.getByRole("region", {
      name: "Vistas guardadas",
    });
    fireEvent.click(
      within(reopenedPanel).getByRole("button", {
        name: "Eliminar vista VIP WhatsApp",
      }),
    );

    await waitFor(() => {
      expect(mockDeleteClientSavedViewAction).toHaveBeenCalledWith(
        savedView.id,
      );
      expect(
        within(reopenedPanel).getByText(
          "Aún no hay vistas guardadas en esta lista.",
        ),
      ).toBeInTheDocument();
    });

    // Opening Filtros closes Vistas panel
    fireEvent.click(screen.getByRole("button", { name: /^Filtros$/i }));
    expect(
      screen.queryByRole("region", { name: "Vistas guardadas" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Filtros avanzados de clientes" }),
    ).toBeInTheDocument();

    // Escape closes Filtros panel
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("region", { name: "Filtros avanzados de clientes" }),
    ).not.toBeInTheDocument();
  });

  it("uses type=text on search input so browser does not render a second clear button", () => {
    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    const searchInput = screen.getByLabelText("Buscar clientes");
    expect(searchInput).toHaveAttribute("type", "text");

    fireEvent.change(searchInput, { target: { value: "Ana" } });
    expect(
      screen.getAllByRole("button", { name: "Limpiar búsqueda" }),
    ).toHaveLength(1);
  });

  it("opens Clientes duplicados modal showing empty message when no duplicates exist", () => {
    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={makeBundle()}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Duplicados/i }));

    const dialog = screen.getByRole("dialog", { name: "Clientes duplicados" });
    expect(
      within(dialog).getByText("No se encontraron clientes duplicados."),
    ).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    expect(
      screen.queryByRole("dialog", { name: "Clientes duplicados" }),
    ).not.toBeInTheDocument();
  });

  it("groups duplicate clients and merges a single group via mergeDuplicateClientsAction", async () => {
    mockMergeDuplicateClientsAction.mockResolvedValueOnce({
      ok: true,
      mergedCount: 1,
    });

    const bundle = makeBundle();
    const anaCopy = normalizeClientRecord({
      id: "44444444-4444-4444-8444-444444444444",
      fullName: "Ana Pérez Duplicada",
      documentType: "DNI",
      documentNumber: null,
      phone: "987654321",
      originCode: "web",
      originLabel: "Web",
      district: "Miraflores",
      segment: bundle.clients[0]!.segment,
      metrics: {
        quotesCount: 1,
        soldQuotesCount: 0,
        openQuotesCount: 1,
        openPipelineAmount: 100,
        totalPurchasedAmount: 0,
        completedServicesCount: 0,
        lastServiceDate: null,
      },
      createdAt: "2026-12-15T12:00:00.000Z",
    });
    bundle.clients.push(anaCopy);

    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={bundle}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Duplicados \(2\)/i }));

    const dialog = screen.getByRole("dialog", { name: "Clientes duplicados" });
    expect(within(dialog).getByText("mismo celular")).toBeInTheDocument();
    expect(
      within(dialog).getByText("1 cotización(es) · sin ventas"),
    ).toBeInTheDocument();

    const radios = within(dialog).getAllByRole("radio");
    expect(radios).toHaveLength(2);
    // Default selected is Ana Pérez (more quotes: 3 vs 1)
    expect(radios[0]).toBeChecked();

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Fusionar en el elegido" }),
    );

    await waitFor(() => {
      expect(mockMergeDuplicateClientsAction).toHaveBeenCalledWith({
        keepClientId: "11111111-1111-4111-8111-111111111111",
        duplicateClientIds: ["44444444-4444-4444-8444-444444444444"],
      });
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  it("supports two-click Fusionar todos when multiple duplicate groups exist", async () => {
    mockMergeDuplicateClientsAction
      .mockResolvedValueOnce({ ok: true, mergedCount: 1 })
      .mockResolvedValueOnce({ ok: true, mergedCount: 1 });

    const bundle = makeBundle();
    // Group 1: same document as Ana
    const anaDocCopy = normalizeClientRecord({
      id: "44444444-4444-4444-8444-444444444444",
      fullName: "Ana P.",
      documentType: "DNI",
      documentNumber: "12345678",
      phone: null,
      segment: bundle.clients[0]!.segment,
      metrics: { quotesCount: 0, totalPurchasedAmount: 0 },
      createdAt: "2026-12-20T12:00:00.000Z",
    });
    // Group 2: same normalized name without phone/doc
    const carlos1 = normalizeClientRecord({
      id: "55555555-5555-4555-8555-555555555555",
      fullName: "Carlos Méndez",
      phone: null,
      documentNumber: null,
      segment: bundle.clients[1]!.segment,
      metrics: { quotesCount: 2, totalPurchasedAmount: 200 },
      createdAt: "2026-11-01T12:00:00.000Z",
    });
    const carlos2 = normalizeClientRecord({
      id: "66666666-6666-4666-8666-666666666666",
      fullName: "carlos mendez",
      phone: null,
      documentNumber: null,
      segment: bundle.clients[1]!.segment,
      metrics: { quotesCount: 0, totalPurchasedAmount: 0 },
      createdAt: "2026-12-01T12:00:00.000Z",
    });
    bundle.clients.push(anaDocCopy, carlos1, carlos2);

    render(
      <ClientsModulePage
        empresaId="emp-1"
        bundle={bundle}
        canAccessConfig
        referenceNowIso="2026-12-28T12:00:00.000Z"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Duplicados \(4\)/i }));
    const dialog = screen.getByRole("dialog", { name: "Clientes duplicados" });

    expect(within(dialog).getByText("mismo DNI/RUC")).toBeInTheDocument();
    expect(within(dialog).getByText("mismo nombre")).toBeInTheDocument();

    // First click switches to confirmation
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Fusionar todos" }),
    );
    const confirmBtn = within(dialog).getByRole("button", {
      name: "Confirmar: eliminar 2 copia(s)",
    });
    expect(mockMergeDuplicateClientsAction).not.toHaveBeenCalled();

    // Second click merges all groups sequentially
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockMergeDuplicateClientsAction).toHaveBeenCalledTimes(2);
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
  });
});
