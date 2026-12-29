import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AvisoItem } from "@/features/dashboard/services/avisos.service";
import type { CrmAvisoQuickFixBundle } from "../actions/client-avisos.actions";

const mockLoad = vi.fn();
const mockFixPhone = vi.fn();
const mockFixOrigin = vi.fn();
const mockFixObsolete = vi.fn();

vi.mock("../actions/client-avisos.actions", () => ({
  loadCrmAvisoQuickFixAction: (...args: unknown[]) => mockLoad(...args),
  quickFixClientPhoneAction: (...args: unknown[]) => mockFixPhone(...args),
  quickFixClientOriginAction: (...args: unknown[]) => mockFixOrigin(...args),
  quickFixObsoleteCatalogValueAction: (...args: unknown[]) =>
    mockFixObsolete(...args),
}));

import {
  ClientAvisoQuickFixModal,
  adjustAvisosForNoPhoneClients,
} from "../components/ClientAvisoQuickFixModal";

const MISSING_PHONE_AVISO: AvisoItem = {
  id: "crm-missing-phone-2",
  moduleCode: "clientes",
  moduleLabel: "CRM & CLIENTES",
  title: "2 clientes activos sin celular válido",
  description: "Ana López, Luis Vega",
  href: "/dashboard/clientes",
  severity: "info",
  count: 2,
  actionKind: "crm_missing_phone",
};

const OBSOLETE_AVISO: AvisoItem = {
  id: "crm-obsolete-origen-legacy",
  moduleCode: "clientes",
  moduleLabel: "CRM & CLIENTES",
  title: "2 clientes con origen obsoleto («legacy»)",
  description: "Actualiza al catálogo activo.",
  href: "/dashboard/clientes",
  severity: "warning",
  count: 2,
  actionKind: "crm_obsolete_catalog",
  meta: {
    catalogSection: "origen",
    obsoleteValue: "legacy",
    obsoleteLabel: "Volante antiguo",
  },
};

describe("ClientAvisoQuickFixModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it("permite guardar celular, marcar como «No tiene» y «Volver a avisar»", async () => {
    const bundle: CrmAvisoQuickFixBundle = {
      kind: "crm_missing_phone",
      title: "2 clientes activos sin celular válido",
      subtitle: "Completa el celular para enviar recordatorios.",
      canEdit: true,
      options: [],
      clients: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          nombreCompleto: "Ana López",
          telefono: null,
          origen: null,
          currentValue: null,
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          nombreCompleto: "Luis Vega",
          telefono: null,
          origen: null,
          currentValue: null,
        },
      ],
    };

    mockLoad.mockResolvedValue({ ok: true, data: bundle });
    mockFixPhone.mockResolvedValue({ ok: true, numero: "+51 987654321" });
    const onUpdated = vi.fn();

    render(
      <ClientAvisoQuickFixModal
        aviso={MISSING_PHONE_AVISO}
        empresaId="emp-1"
        onClose={vi.fn()}
        onUpdated={onUpdated}
      />,
    );

    expect(await screen.findByText("Ana López")).toBeInTheDocument();
    expect(screen.getByText("Luis Vega")).toBeInTheDocument();

    // Marcar a Ana como «No tiene»
    const noTieneButtons = screen.getAllByRole("button", { name: /No tiene/i });
    fireEvent.click(noTieneButtons[0]);

    expect(screen.queryByText("Ana López")).not.toBeInTheDocument();
    expect(
      JSON.parse(
        window.localStorage.getItem("vittkly_no_phone_clients_emp-1") ?? "[]",
      ),
    ).toEqual(["11111111-1111-4111-8111-111111111111"]);

    // Expandir sección colapsable y restaurar
    fireEvent.click(
      screen.getByRole("button", { name: /Marcados como «No tiene» \(1\)/i }),
    );
    expect(screen.getByText("Ana López")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Volver a avisar/i }));
    expect(
      JSON.parse(
        window.localStorage.getItem("vittkly_no_phone_clients_emp-1") ?? "[]",
      ),
    ).toEqual([]);

    // Guardar celular de Ana
    const inputAna = screen.getByLabelText("Celular para Ana López");
    fireEvent.change(inputAna, { target: { value: "987654321" } });
    const saveButtons = screen.getAllByRole("button", { name: "Guardar" });
    fireEvent.click(saveButtons[0]);

    await waitFor(() => {
      expect(mockFixPhone).toHaveBeenCalledWith({
        clienteId: "11111111-1111-4111-8111-111111111111",
        prefijo: "+51",
        numeroLocal: "987654321",
      });
    });
    expect(onUpdated).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("Celular actualizado para Ana López."),
    ).toBeInTheDocument();
  });

  it("soporta reemplazo individual y masivo «Aplicar a todos» en catálogo obsoleto", async () => {
    const bundle: CrmAvisoQuickFixBundle = {
      kind: "crm_obsolete_catalog",
      title: "2 clientes con origen obsoleto",
      subtitle: "Reemplaza el valor obsoleto por uno activo.",
      canEdit: true,
      catalogSection: "origen",
      obsoleteValue: "legacy",
      obsoleteLabel: "Volante antiguo",
      options: [
        { codigo: "instagram", nombre: "Instagram" },
        { codigo: "referido", nombre: "Referido" },
      ],
      clients: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          nombreCompleto: "Carlos Ruiz",
          telefono: null,
          origen: "legacy",
          currentValue: "Volante antiguo",
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          nombreCompleto: "Marta Díaz",
          telefono: null,
          origen: "legacy",
          currentValue: "Volante antiguo",
        },
      ],
    };

    mockLoad.mockResolvedValue({ ok: true, data: bundle });
    mockFixObsolete
      .mockResolvedValueOnce({ ok: true, updatedCount: 1 })
      .mockResolvedValueOnce({ ok: true, updatedCount: 1 });
    const onUpdated = vi.fn();

    const { unmount } = render(
      <ClientAvisoQuickFixModal
        aviso={OBSOLETE_AVISO}
        empresaId="emp-1"
        onClose={vi.fn()}
        onUpdated={onUpdated}
      />,
    );

    expect(await screen.findByText("Carlos Ruiz")).toBeInTheDocument();
    expect(screen.getByLabelText("Reemplazar todos por")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Aplicar a todos" }),
    ).toBeInTheDocument();

    // Guardar individual
    const saveButtons = screen.getAllByRole("button", { name: "Guardar" });
    fireEvent.click(saveButtons[0]);

    await waitFor(() => {
      expect(mockFixObsolete).toHaveBeenCalledWith({
        catalogSection: "origen",
        oldValue: "legacy",
        newValue: "instagram",
        clienteIds: ["11111111-1111-4111-8111-111111111111"],
      });
    });

    unmount();

    // Volver a montar para probar "Aplicar a todos"
    mockLoad.mockResolvedValueOnce({ ok: true, data: bundle });
    render(
      <ClientAvisoQuickFixModal
        aviso={OBSOLETE_AVISO}
        empresaId="emp-1"
        onClose={vi.fn()}
        onUpdated={onUpdated}
      />,
    );

    const bulkSelect = await screen.findByLabelText("Reemplazar todos por");
    fireEvent.change(bulkSelect, { target: { value: "referido" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar a todos" }));

    await waitFor(() => {
      expect(mockFixObsolete).toHaveBeenLastCalledWith({
        catalogSection: "origen",
        oldValue: "legacy",
        newValue: "referido",
        clienteIds: [
          "11111111-1111-4111-8111-111111111111",
          "22222222-2222-4222-8222-222222222222",
        ],
      });
    });
  });

  it("muestra modo solo lectura sin botones Guardar cuando canEdit es false", async () => {
    const bundle: CrmAvisoQuickFixBundle = {
      kind: "crm_missing_origin",
      title: "1 cliente sin origen",
      subtitle: "Solo lectura.",
      canEdit: false,
      options: [{ codigo: "instagram", nombre: "Instagram" }],
      clients: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          nombreCompleto: "Elena Torres",
          telefono: null,
          origen: null,
          currentValue: null,
        },
      ],
    };

    mockLoad.mockResolvedValue({ ok: true, data: bundle });

    render(
      <ClientAvisoQuickFixModal
        aviso={{
          ...MISSING_PHONE_AVISO,
          actionKind: "crm_missing_origin",
          title: "1 cliente sin origen",
        }}
        empresaId="emp-1"
        onClose={vi.fn()}
        onUpdated={vi.fn()}
      />,
    );

    expect(await screen.findByText("Elena Torres")).toBeInTheDocument();
    expect(screen.getByText(/Modo solo lectura/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Guardar" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByLabelText("Nueva opción para Elena Torres"),
    ).toBeDisabled();
  });

  it("descuenta clientes marcados como sin celular en adjustAvisosForNoPhoneClients y oculta el aviso cuando todos están marcados", () => {
    const missingPhoneAviso: AvisoItem = {
      ...MISSING_PHONE_AVISO,
      meta: {
        affectedClients: [
          { id: "c1", nombre: "Ana López" },
          { id: "c2", nombre: "Luis Vega" },
        ],
      },
    };
    const otherAviso: AvisoItem = {
      ...MISSING_PHONE_AVISO,
      id: "crm-missing-origin-1",
      actionKind: "crm_missing_origin",
      count: 1,
      title: "1 cliente sin origen",
    };

    const partial = adjustAvisosForNoPhoneClients(
      [missingPhoneAviso, otherAviso],
      new Set(["c1"]),
    );
    expect(partial).toHaveLength(2);
    expect(partial[0]?.count).toBe(1);
    expect(partial[0]?.title).toBe("1 cliente activo sin celular válido");
    expect(partial[0]?.description).toBe(
      "Luis Vega. Toca para ver la lista y completar el número.",
    );
    expect(partial[1]).toBe(otherAviso);

    const allMarked = adjustAvisosForNoPhoneClients(
      [missingPhoneAviso, otherAviso],
      new Set(["c1", "c2"]),
    );
    expect(allMarked).toEqual([otherAviso]);
  });
});
