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

  it("auto-assigns coverage ring when selecting a district and clears stale ring when district is uncovered or cleared", () => {
    render(
      <ClientFormModal
        isOpen
        onClose={vi.fn()}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
      />,
    );

    const depSelect = screen.getByLabelText(/DEPARTAMENTO/i);
    const distSelect = screen.getByLabelText(/DISTRITO/i);
    const ringSelect = screen.getByLabelText(/Anillo de cobertura/i);

    expect(ringSelect).toHaveValue("");

    // Anillo 1 district -> Sin recargo
    fireEvent.change(distSelect, { target: { value: "Miraflores" } });
    expect(ringSelect).toHaveValue("Anillo 1");
    expect(
      screen.getByText(/Automático según distrito · Sin recargo/i),
    ).toBeInTheDocument();

    // Anillo 2 district -> Sin recargo
    fireEvent.change(distSelect, { target: { value: "Santa Anita" } });
    expect(ringSelect).toHaveValue("Anillo 2");
    expect(
      screen.getByText(/Automático según distrito · Sin recargo/i),
    ).toBeInTheDocument();

    // Anillo 4 district -> Recargo S/ 35
    fireEvent.change(distSelect, { target: { value: "Carabayllo" } });
    expect(ringSelect).toHaveValue("Anillo 4");
    expect(
      screen.getByText(/Automático según distrito · Recargo S\/ 35/i),
    ).toBeInTheDocument();

    // Anillo 5 grouped beach district -> A cotizar
    fireEvent.change(distSelect, { target: { value: "Punta Hermosa" } });
    expect(ringSelect).toHaveValue("Anillo 5");
    expect(
      screen.getByText(/Automático según distrito · A cotizar/i),
    ).toBeInTheDocument();

    // Switching department clears district and removes stale auto-assigned ring
    fireEvent.change(depSelect, { target: { value: "Arequipa" } });
    expect(distSelect).toHaveValue("");
    expect(ringSelect).toHaveValue("");

    // Selecting an unconfigured district outside Lima/Callao keeps ring empty
    const provSelect = screen.getByLabelText(/PROVINCIA/i);
    fireEvent.change(provSelect, { target: { value: "Arequipa" } });
    fireEvent.change(distSelect, { target: { value: "Cayma" } });
    expect(distSelect).toHaveValue("Cayma");
    expect(ringSelect).toHaveValue("");
    expect(
      screen.getByText(/Distrito fuera de las zonas configuradas/i),
    ).toBeInTheDocument();
  });

  it("preserves manual ring override, shows manual indicator with one-tap restore, and submits manual ring", async () => {
    mockSaveClientAction.mockResolvedValueOnce({
      success: true,
      clienteId: "55555555-5555-4555-8555-555555555555",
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
      target: { value: "Valeria" },
    });
    fireEvent.change(screen.getByLabelText(/Apellidos/i), {
      target: { value: "Salazar" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Dirección exacta de atención"),
      {
        target: { value: "Av. Pardo y Aliaga 640" },
      },
    );

    const distSelect = screen.getByLabelText(/DISTRITO/i);
    const ringSelect = screen.getByLabelText(/Anillo de cobertura/i);

    fireEvent.change(distSelect, { target: { value: "Miraflores" } });
    expect(ringSelect).toHaveValue("Anillo 1");

    // Manual override to Anillo 3
    fireEvent.change(ringSelect, { target: { value: "Anillo 3" } });
    expect(ringSelect).toHaveValue("Anillo 3");
    expect(screen.getByText("Asignado manualmente")).toBeInTheDocument();

    const restoreBtn = screen.getByRole("button", {
      name: /Usar automático \(Anillo 1\)/i,
    });
    expect(restoreBtn).toBeInTheDocument();

    // One-tap restore returns to automatic ring
    fireEvent.click(restoreBtn);
    expect(ringSelect).toHaveValue("Anillo 1");
    expect(
      screen.getByText(/Automático según distrito · Sin recargo/i),
    ).toBeInTheDocument();

    // Override again before saving to verify manual value is preserved in payload
    fireEvent.change(ringSelect, { target: { value: "Anillo 2" } });
    expect(screen.getByText("Asignado manualmente")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Guardar cliente/i }));

    await waitFor(() => {
      expect(mockSaveClientAction).toHaveBeenCalledTimes(1);
    });
    const savedPayload = mockSaveClientAction.mock.calls[0]?.[0];
    expect(savedPayload.direcciones[0].distrito).toBe("Miraflores");
    expect(savedPayload.direcciones[0].anillo_cobertura).toBe("Anillo 2");
  });

  it("offers 1-tap sub-zone selection for multi-zone districts like La Molina and Ate", () => {
    render(
      <ClientFormModal
        isOpen
        onClose={vi.fn()}
        empresaId="emp-1"
        config={DEFAULT_CLIENT_CONFIG}
      />,
    );

    const distSelect = screen.getByLabelText(/DISTRITO/i);
    const ringSelect = screen.getByLabelText(/Anillo de cobertura/i);

    fireEvent.change(distSelect, { target: { value: "La Molina" } });
    expect(ringSelect).toHaveValue("Anillo 1");
    expect(screen.getByText("¿Qué zona de La Molina?")).toBeInTheDocument();

    const subzone1Btn = screen.getByRole("button", {
      name: /La Molina \(hasta Javier Prado \/ La Molina\)/i,
    });
    const subzone2Btn = screen.getByRole("button", {
      name: /La Molina \(Rotonda - Musa\)/i,
    });
    expect(subzone1Btn).toHaveAttribute("aria-pressed", "true");
    expect(subzone2Btn).toHaveAttribute("aria-pressed", "false");

    // Clicking second sub-zone switches ring cleanly to Anillo 2
    fireEvent.click(subzone2Btn);
    expect(ringSelect).toHaveValue("Anillo 2");
    expect(subzone2Btn).toHaveAttribute("aria-pressed", "true");
    expect(subzone1Btn).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByText(/Automático según distrito · Sin recargo/i),
    ).toBeInTheDocument();

    // Switching to Ate (3 sub-zones across Anillo 2, 3, and 4) updates sub-zone pills & mobility rule
    fireEvent.change(distSelect, { target: { value: "Ate" } });
    expect(ringSelect).toHaveValue("Anillo 2");
    expect(screen.getByText("¿Qué zona de Ate?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Ate \(Vitarte\)/i }));
    expect(ringSelect).toHaveValue("Anillo 3");
    expect(
      screen.getByText(/Automático según distrito · Recargo S\/ 20/i),
    ).toBeInTheDocument();
  });
});
