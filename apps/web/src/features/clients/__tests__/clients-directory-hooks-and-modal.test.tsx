import React from "react";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ClientBulkWhatsAppModal } from "../components/ClientBulkWhatsAppModal";
import { useClientsFiltering } from "../hooks/useClientsFiltering";
import { useClientsSelection } from "../hooks/useClientsSelection";
import { normalizeClientRecord } from "../utils/client-normalizer.utils";

function makeRow(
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

describe("useClientsFiltering", () => {
  const ana = makeRow({
    id: "c1",
    fullName: "Ana Pérez",
    phone: "+51 987654321",
    documentNumber: "12345678",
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
      quotesCount: 2,
      totalPurchasedAmount: 1500,
      completedServicesCount: 2,
    },
  });

  const beto = makeRow({
    id: "c2",
    fullName: "Beto Gómez",
    phone: "+51 987654321", // teléfono duplicado con Ana
    originCode: "a365",
    originLabel: "A365",
    metrics: {
      quotesCount: 0,
      totalPurchasedAmount: 0,
      completedServicesCount: 0,
    },
  });

  const carla = makeRow({
    id: "c3",
    fullName: "Carla Díaz",
    phone: null,
    email: null,
    originCode: "web",
    originLabel: "Web",
  });

  it("aplica búsqueda con debounce de 150ms, chips, filtros avanzados, duplicados y resetAllFilters", () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() =>
        useClientsFiltering([ana, beto, carla]),
      );

      expect(result.current.availableOrigins).toEqual([
        { code: "whatsapp", label: "WhatsApp" },
        { code: "a365", label: "A365" },
        { code: "web", label: "Web" },
      ]);
      expect(result.current.duplicatesCount).toBe(2);
      expect(result.current.hasActiveFilters).toBe(false);

      act(() => {
        result.current.setSearchInput("carla");
      });
      // Antes de 150ms todavía no se filtra
      expect(result.current.filteredClients).toHaveLength(3);

      act(() => {
        vi.advanceTimersByTime(160);
      });
      expect(result.current.filteredClients.map((c) => c.id)).toEqual(["c3"]);
      expect(result.current.hasActiveFilters).toBe(true);

      act(() => {
        result.current.resetAllFilters();
        result.current.setOnlyDuplicates(true);
      });
      expect(result.current.filteredClients.map((c) => c.id)).toEqual([
        "c1",
        "c2",
      ]);

      act(() => {
        result.current.setChipFilter("with_services");
      });
      expect(result.current.filteredClients.map((c) => c.id)).toEqual(["c1"]);

      act(() => {
        result.current.resetAllFilters();
        result.current.setAdvancedFilters({
          originCode: "web",
          phoneFilter: "without_phone",
          serviceFilter: "without_services",
        });
      });
      expect(result.current.hasAdvancedFilters).toBe(true);
      expect(result.current.filteredClients.map((c) => c.id)).toEqual(["c3"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("alterna orden por columna, ignora presets inválidos y sincroniza serializeSortState", () => {
    const { result } = renderHook(() => useClientsFiltering([ana, beto]));

    act(() => {
      result.current.handleSortByColumn("totalPurchasedAmount");
    });
    expect(result.current.sortState).toEqual({
      field: "totalPurchasedAmount",
      direction: "desc",
    });
    expect(result.current.filteredClients.map((c) => c.id)).toEqual([
      "c1",
      "c2",
    ]);

    act(() => {
      result.current.handleSortByColumn("totalPurchasedAmount");
    });
    expect(result.current.sortPresetValue).toBe("totalPurchasedAmount:asc");

    act(() => {
      result.current.handleSortPresetChange("invalid:sideways");
    });
    expect(result.current.sortPresetValue).toBe("totalPurchasedAmount:asc");
  });
});

describe("useClientsSelection", () => {
  it("intersecta selección con IDs visibles y soporta selección parcial, total, remoción y limpieza", () => {
    const { result, rerender } = renderHook(
      ({ visibleIds }) => useClientsSelection(visibleIds),
      { initialProps: { visibleIds: ["c1", "c2", "c3"] } },
    );

    act(() => {
      result.current.toggleSelect("c1");
    });
    expect(result.current.selectedCount).toBe(1);
    expect(result.current.isPartiallySelected).toBe(true);
    expect(result.current.isAllVisibleSelected).toBe(false);

    act(() => {
      result.current.toggleSelectAllVisible();
    });
    expect(result.current.selectedCount).toBe(3);
    expect(result.current.isAllVisibleSelected).toBe(true);

    // Filtrar ocultando c2 y c3 -> la selección visible baja a 1
    rerender({ visibleIds: ["c1"] });
    expect(result.current.selectedCount).toBe(1);
    expect(result.current.selectedIdList).toEqual(["c1"]);
    expect(result.current.isAllVisibleSelected).toBe(true);

    act(() => {
      result.current.removeSelection("c1");
    });
    expect(result.current.selectedCount).toBe(0);

    rerender({ visibleIds: ["c1", "c2"] });
    // c2 seguía seleccionado en el set interno
    expect(result.current.selectedIdList).toEqual(["c2"]);

    act(() => {
      result.current.clearSelection();
    });
    expect(result.current.selectedCount).toBe(0);
  });
});

describe("ClientBulkWhatsAppModal", () => {
  it("muestra estado vacío cuando ningún cliente seleccionado tiene teléfono válido", () => {
    const onClose = vi.fn();
    render(
      <ClientBulkWhatsAppModal
        isOpen
        onClose={onClose}
        selectedClients={[makeRow({ id: "c1", fullName: "Sin Teléfono" })]}
      />,
    );

    expect(
      screen.getByText(/Ninguno de los clientes seleccionados/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/1 cliente\(s\) seleccionado\(s\) no tienen teléfono/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renderiza enlaces wa.me seguros para clientes con teléfono válido y contabiliza los sin teléfono", () => {
    render(
      <ClientBulkWhatsAppModal
        isOpen
        onClose={vi.fn()}
        selectedClients={[
          makeRow({
            id: "c1",
            fullName: "Ana Pérez",
            phone: "+51 987 654 321",
          }),
          makeRow({
            id: "c2",
            fullName: "Beto Sin Tel",
            phone: null,
          }),
        ]}
      />,
    );

    expect(
      screen.getByText("1 de 2 seleccionado(s) tienen teléfono válido."),
    ).toBeInTheDocument();

    const waLink = screen.getByRole("link", {
      name: /Abrir WhatsApp de Ana Pérez/i,
    });
    expect(waLink).toHaveAttribute("href", "https://wa.me/51987654321");
    expect(waLink).toHaveAttribute("target", "_blank");
    expect(waLink).toHaveAttribute("rel", "noopener noreferrer");

    expect(
      screen.getByText(
        "1 cliente(s) seleccionado(s) no tienen teléfono registrado.",
      ),
    ).toBeInTheDocument();
  });
});
