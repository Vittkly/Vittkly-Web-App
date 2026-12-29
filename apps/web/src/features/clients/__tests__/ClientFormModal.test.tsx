import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CLIENT_CONFIG } from "@vittkly/shared";
import { ClientFormModal } from "../components/ClientFormModal";
import { createClientDraftKey } from "../utils/client-format";

const mockRefresh = vi.fn();
const mockSaveClientAction = vi.fn();
const mockCheckDuplicatesAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
    replace: vi.fn(),
  }),
}));

vi.mock("../actions/clients.actions", () => ({
  saveClientAction: (...args: unknown[]) => mockSaveClientAction(...args),
  checkClientDuplicatesAction: (...args: unknown[]) =>
    mockCheckDuplicatesAction(...args),
}));

vi.mock("../actions/client-profile.actions", () => ({
  updateClientManualSegmentAction: vi.fn(),
  recalculateClientSegmentsAction: vi.fn(),
}));

describe("ClientFormModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mockCheckDuplicatesAction.mockResolvedValue({
      duplicateDocument: null,
      phoneWarnings: [],
    });
  });

  it("switches between Persona and Empresa and validates required fields", async () => {
    render(
      <ClientFormModal
        isOpen
        onClose={vi.fn()}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
      />,
    );

    expect(screen.getByLabelText(/Nombres/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Apellidos/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Número de documento/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Guardar cliente/i }));

    expect(
      await screen.findByText("Ingresa los nombres del cliente."),
    ).toBeInTheDocument();
    expect(screen.getByText("Revisa los campos marcados.")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Empresa"));
    expect(screen.getByLabelText(/Razón social/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Nombre comercial/i)).toBeInTheDocument();
  });

  it("shows blocking alert on duplicate document with link to existing client", async () => {
    mockCheckDuplicatesAction.mockResolvedValueOnce({
      duplicateDocument: {
        id: "22222222-2222-4222-8222-222222222222",
        nombre_completo: "Carlos Ramos",
        documento_tipo: "DNI",
        documento_numero: "44556677",
      },
      phoneWarnings: [],
    });

    render(
      <ClientFormModal
        isOpen
        onClose={vi.fn()}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
      />,
    );

    const docInput = screen.getByLabelText(/Número de documento/i);
    fireEvent.change(docInput, { target: { value: "44556677" } });
    fireEvent.blur(docInput);

    const link = await screen.findByRole("link", {
      name: /Abrir ficha de Carlos Ramos/i,
    });
    expect(link).toHaveAttribute(
      "href",
      "/dashboard/clientes/22222222-2222-4222-8222-222222222222",
    );
  });

  it("shows non-blocking warning on repeated phone and allows saving", async () => {
    mockCheckDuplicatesAction.mockResolvedValueOnce({
      duplicateDocument: null,
      phoneWarnings: [
        {
          numero: "+51 987 654 321",
          numero_digitos: "51987654321",
          existingClientId: "33333333-3333-4333-8333-333333333333",
          existingClientName: "Lucía Vega",
        },
      ],
    });
    mockSaveClientAction.mockResolvedValueOnce({
      success: true,
      clienteId: "44444444-4444-4444-8444-444444444444",
    });

    const onClose = vi.fn();
    render(
      <ClientFormModal
        isOpen
        onClose={onClose}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Nombres/i), {
      target: { value: "Pedro" },
    });
    fireEvent.change(screen.getByLabelText(/Apellidos/i), {
      target: { value: "Gómez" },
    });

    const phoneInput = screen.getByLabelText(/Número del teléfono 1/i);
    fireEvent.change(phoneInput, { target: { value: "987 654 321" } });
    fireEvent.blur(phoneInput);

    expect(
      await screen.findByText(/Puedes guardar igual\./i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Guardar cliente/i }));

    await waitFor(() => {
      expect(mockSaveClientAction).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("preserves draft in sessionStorage on network error and shows Reintentar", async () => {
    mockSaveClientAction.mockRejectedValueOnce(new Error("Network down"));
    const draftKey = createClientDraftKey("emp-1", null);

    const onClose = vi.fn();
    render(
      <ClientFormModal
        isOpen
        onClose={onClose}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Nombres/i), {
      target: { value: "Elena" },
    });
    fireEvent.change(screen.getByLabelText(/Apellidos/i), {
      target: { value: "Torres" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Guardar cliente/i }));

    expect(
      await screen.findByText(
        "No se pudo guardar: revisa tu conexión. Tus datos siguen aquí.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Reintentar" }),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(draftKey)).toContain("Elena");
  });

  it("parses pasted Google Maps link without rendering Latitud/Longitud inputs and clears on Quitar", () => {
    render(
      <ClientFormModal
        isOpen
        onClose={vi.fn()}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
      />,
    );

    expect(screen.queryByLabelText(/^Latitud/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Longitud/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Busca la dirección en Google Maps, copia el enlace de la barra y pégalo aquí.",
      ),
    ).toBeInTheDocument();

    const mapsInput = screen.getByLabelText(/Ubicación en Google Maps/i);
    fireEvent.paste(mapsInput, {
      clipboardData: {
        getData: () =>
          "https://www.google.com/maps/place/Test/@-12.11914,-77.0349,15z",
      },
    });

    expect(
      screen.getByText("Ubicación guardada en el mapa"),
    ).toBeInTheDocument();
    const openLink = screen.getByRole("link", { name: /Abrir en Maps/i });
    expect(openLink).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=-12.11914%2C-77.0349",
    );
    expect(openLink).toHaveAttribute("target", "_blank");
    expect(openLink).toHaveAttribute("rel", "noopener noreferrer");

    fireEvent.click(
      screen.getByRole("button", {
        name: /Quitar ubicación de la dirección 1/i,
      }),
    );

    expect(
      screen.queryByText("Ubicación guardada en el mapa"),
    ).not.toBeInTheDocument();
    expect(mapsInput).toHaveValue("");
    expect(
      screen.getByText(
        "Busca la dirección en Google Maps, copia el enlace de la barra y pégalo aquí.",
      ),
    ).toBeInTheDocument();
  });

  it("shows guidance when pasting a short Google Maps link without coordinates", () => {
    render(
      <ClientFormModal
        isOpen
        onClose={vi.fn()}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
      />,
    );

    const mapsInput = screen.getByLabelText(/Ubicación en Google Maps/i);
    fireEvent.change(mapsInput, {
      target: { value: "https://maps.app.goo.gl/abc123" },
    });

    expect(
      screen.getByText(/Este enlace corto no incluye las coordenadas/i),
    ).toBeInTheDocument();
  });
});
