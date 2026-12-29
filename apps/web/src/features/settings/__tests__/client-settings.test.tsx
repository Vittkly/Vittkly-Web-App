import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CLIENT_SETTINGS,
  EMPTY_CLIENT_SETTINGS_IN_USE,
  cloneCoverageRings,
  type ClientSettingsData,
} from "@vittkly/shared";

vi.mock("server-only", () => ({}));

const mockRefresh = vi.fn();
let mockPathname = "/dashboard/configuraciones/crm-clientes";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: mockRefresh,
  }),
  usePathname: () => mockPathname,
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

const mockUpdateClientSettingsSectionAction = vi.fn();

vi.mock("../actions/client-settings.actions", () => ({
  updateClientSettingsSectionAction: (...args: unknown[]) =>
    mockUpdateClientSettingsSectionAction(...args),
  resetClientSettingsSectionAction: vi.fn(),
}));

const mockResolveActiveOrganization = vi.fn();
const mockGetDashboardContext = vi.fn();
const mockGetClientSettingsBundle = vi.fn();

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: (...args: unknown[]) =>
    mockResolveActiveOrganization(...args),
}));

vi.mock("@/features/dashboard/services/modules.service", () => ({
  getDashboardContext: (...args: unknown[]) => mockGetDashboardContext(...args),
}));

vi.mock("../services/client-settings.repository", () => ({
  getClientSettingsBundle: (...args: unknown[]) =>
    mockGetClientSettingsBundle(...args),
}));

import { ClientSettingsView } from "../components/ClientSettingsView";
import { SettingsSecondaryNav } from "../components/SettingsSecondaryNav";
import type { ClientSettingsBundle } from "../services/client-settings.repository";
import SettingsSectionPage from "@/app/(dashboard)/dashboard/configuraciones/[section]/page";

function createTestBundle(
  overrides?: Partial<ClientSettingsBundle>,
): ClientSettingsBundle {
  const settings: ClientSettingsData = {
    tipos_telefono: DEFAULT_CLIENT_SETTINGS.tipos_telefono.map((i) => ({
      ...i,
    })),
    tipos_correo: DEFAULT_CLIENT_SETTINGS.tipos_correo.map((i) => ({ ...i })),
    tipos_direccion: DEFAULT_CLIENT_SETTINGS.tipos_direccion.map((i) => ({
      ...i,
    })),
    origenes_cliente: DEFAULT_CLIENT_SETTINGS.origenes_cliente.map((i) => ({
      ...i,
    })),
    anillos_cobertura: cloneCoverageRings(
      DEFAULT_CLIENT_SETTINGS.anillos_cobertura,
    ),
    tipos_documento: DEFAULT_CLIENT_SETTINGS.tipos_documento.map((i) => ({
      ...i,
    })),
    campos_personalizados: [],
    umbrales_segmentos: {
      vip: { ...DEFAULT_CLIENT_SETTINGS.umbrales_segmentos.vip },
      recurrente: { ...DEFAULT_CLIENT_SETTINGS.umbrales_segmentos.recurrente },
      nuevo: { ...DEFAULT_CLIENT_SETTINGS.umbrales_segmentos.nuevo },
      en_riesgo: { ...DEFAULT_CLIENT_SETTINGS.umbrales_segmentos.en_riesgo },
      prospecto: { ...DEFAULT_CLIENT_SETTINGS.umbrales_segmentos.prospecto },
    },
  };

  return {
    id: "cfg-1",
    empresaId: "emp-1",
    settings,
    inUse: {
      ...EMPTY_CLIENT_SETTINGS_IN_USE,
      tipos_telefono: { movil: 4 },
      tipos_documento: { DNI: 12 },
      anillos_cobertura: { Miraflores: 24, Barranco: 2 },
    },
    actualizadoEn: "2026-12-26T20:00:00Z",
    ...overrides,
  };
}

describe("Configuración de clientes — UI, navegación y control de acceso (VIT-105)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = "/dashboard/configuraciones/crm-clientes";
  });

  it("renders all Central-style parameter rows for lists, documents, custom fields, and segments", () => {
    const bundle = createTestBundle();
    render(
      <ClientSettingsView initialBundle={bundle} companyName="Vitta Kleanly" />,
    );

    expect(
      screen.getByRole("heading", { name: "CRM & Clientes" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Tipos de teléfono" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Tipos de correo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Tipos de dirección" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Zonas y anillos de cobertura" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Origen del cliente" }),
    ).toBeInTheDocument();
    expect(screen.getByText("56 zonas en 5 anillos")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Anillo 1: 16 · Anillo 2: 13 · Anillo 3: 10 · Anillo 4: 15 · Anillo 5: 2",
      ),
    ).toBeInTheDocument();

    // Verify Zonas y anillos de cobertura appears right after Tipos de dirección and before Origen del cliente
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((el) => el.textContent);
    const idxDireccion = headings.indexOf("Tipos de dirección");
    const idxAnillos = headings.indexOf("Zonas y anillos de cobertura");
    const idxOrigen = headings.indexOf("Origen del cliente");
    expect(idxAnillos).toBe(idxDireccion + 1);
    expect(idxOrigen).toBe(idxAnillos + 1);
    expect(
      screen.getByRole("heading", { name: "Tipos de documento por país" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Campos personalizados" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /Días para considerar «En riesgo»/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Monto para ser cliente VIP/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /Nombre del segmento «VIP»/i }),
    ).toBeInTheDocument();
  });

  it("opens Option List Modal, adds/archives an in-use option, and saves cleanly", async () => {
    const bundle = createTestBundle();
    mockUpdateClientSettingsSectionAction.mockImplementation(async (input) => ({
      ok: true,
      data: {
        ...bundle,
        settings: {
          ...bundle.settings,
          [input.section]: input.data,
        },
      },
      preservedInUseCodes: ["movil"],
    }));

    render(<ClientSettingsView initialBundle={bundle} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Editar Tipos de teléfono" }),
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Tipos de teléfono" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        /Los registros ya guardados conservan el valor que tenían/i,
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("En uso (4)")).toBeInTheDocument();

    // Add a new option
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Agregar opción/i }),
    );
    const newOptionInput = within(dialog).getByLabelText("Nombre de opción 5");
    fireEvent.change(newOptionInput, {
      target: { value: "WhatsApp Corporativo" },
    });

    // Archive in-use option "Móvil" -> moves to Archivadas section instead of deleting
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Archivar opción Móvil" }),
    );
    expect(
      within(dialog).getByText(/Archivadas \(conservadas en historial\)/i),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /Reactivar/i }),
    ).toBeInTheDocument();

    // Save
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => {
      expect(mockUpdateClientSettingsSectionAction).toHaveBeenCalledTimes(1);
    });

    const callArg = mockUpdateClientSettingsSectionAction.mock.calls[0][0];
    expect(callArg.section).toBe("tipos_telefono");
    expect(callArg.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          nombre: "WhatsApp Corporativo",
          activo: true,
        }),
        expect.objectContaining({
          codigo: "movil",
          activo: false,
        }),
      ]),
    );

    expect(screen.getByTestId("client-settings-feedback")).toHaveTextContent(
      /opciones en uso se archivaron/i,
    );
  });

  it("opens Document Types Modal and validates live via «número de documento» tester", async () => {
    const bundle = createTestBundle();
    render(<ClientSettingsView initialBundle={bundle} />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Editar Tipos de documento por país",
      }),
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(/Probar número de documento/i),
    ).toBeInTheDocument();

    const testerInput = within(dialog).getByLabelText(
      /Número de documento de prueba/i,
    );

    // Invalid short value -> error message references «número de documento»
    fireEvent.change(testerInput, { target: { value: "1234" } });
    expect(within(dialog).getByTestId("doc-tester-result")).toHaveTextContent(
      /número de documento.*8 dígitos/i,
    );

    // Valid 8-digit value -> green confirmation
    fireEvent.change(testerInput, { target: { value: "71234568" } });
    expect(within(dialog).getByTestId("doc-tester-result")).toHaveTextContent(
      /Número de documento válido/i,
    );
  });

  it("opens Custom Fields Modal, creates lista and medida fields, and saves", async () => {
    const bundle = createTestBundle();
    mockUpdateClientSettingsSectionAction.mockImplementation(async (input) => ({
      ok: true,
      data: {
        ...bundle,
        settings: {
          ...bundle.settings,
          campos_personalizados: input.data,
        },
      },
      preservedInUseCodes: [],
    }));

    render(<ClientSettingsView initialBundle={bundle} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Gestionar Campos personalizados" }),
    );

    const dialog = screen.getByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Crear primer campo/i }),
    );

    // Field 1: Lista desplegable
    const nameInputs =
      within(dialog).getAllByPlaceholderText(/Ej\. Área aproximada/i);
    fireEvent.change(nameInputs[0], {
      target: { value: "Tipo de propiedad" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Lista desplegable" }),
    );

    const listOptionInput = within(dialog).getByPlaceholderText(
      /Escribe una opción y pulsa Agregar/i,
    );
    fireEvent.change(listOptionInput, { target: { value: "Departamento" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));
    fireEvent.change(listOptionInput, { target: { value: "Casa" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Agregar" }));

    // Field 2: Medida
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Agregar otro campo/i }),
    );
    const updatedNameInputs =
      within(dialog).getAllByPlaceholderText(/Ej\. Área aproximada/i);
    fireEvent.change(updatedNameInputs[1], {
      target: { value: "Superficie del local" },
    });

    const medidaButtons = within(dialog).getAllByRole("button", {
      name: "Medida",
    });
    fireEvent.click(medidaButtons[1]);
    fireEvent.click(within(dialog).getByRole("button", { name: "m²" }));

    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => {
      expect(mockUpdateClientSettingsSectionAction).toHaveBeenCalledTimes(1);
    });

    const callArg = mockUpdateClientSettingsSectionAction.mock.calls[0][0];
    expect(callArg.section).toBe("campos_personalizados");
    expect(callArg.data).toHaveLength(2);
    expect(callArg.data[0]).toMatchObject({
      nombre: "Tipo de propiedad",
      tipo: "lista",
      opciones: ["Departamento", "Casa"],
    });
    expect(callArg.data[1]).toMatchObject({
      nombre: "Superficie del local",
      tipo: "medida",
      unidad: "m²",
    });
  });

  it("opens Segments Modal, updates thresholds and custom segment names, and saves", async () => {
    const bundle = createTestBundle();
    mockUpdateClientSettingsSectionAction.mockImplementation(async (input) => ({
      ok: true,
      data: {
        ...bundle,
        settings: {
          ...bundle.settings,
          umbrales_segmentos: input.data,
        },
      },
      preservedInUseCodes: [],
    }));

    render(<ClientSettingsView initialBundle={bundle} />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Editar Días para considerar En riesgo",
      }),
    );
    const dialog = screen.getByRole("dialog");

    const enRiesgoInput = within(dialog).getByLabelText(
      /Días para «En riesgo»/i,
    );
    fireEvent.change(enRiesgoInput, { target: { value: "120" } });

    // Switch to Nombres y colores tab
    fireEvent.click(
      within(dialog).getByRole("tab", { name: /Nombres y colores/i }),
    );
    const vipNameInput = within(dialog).getByPlaceholderText("VIP");
    fireEvent.change(vipNameInput, { target: { value: "Cliente Oro" } });

    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));

    await waitFor(() => {
      expect(mockUpdateClientSettingsSectionAction).toHaveBeenCalledTimes(1);
    });

    const callArg = mockUpdateClientSettingsSectionAction.mock.calls[0][0];
    expect(callArg.section).toBe("umbrales_segmentos");
    expect(callArg.data.en_riesgo.dias_sin_servicio).toBe(120);
    expect(callArg.data.vip.nombre).toBe("Cliente Oro");
  });

  it("renders «Sin permiso» (CentralAccessDeniedView) when non-admin opens /crm-clientes or /clientes", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-non-admin",
      active: { id: "emp-1", name: "Vitta Kleanly" },
    });
    mockGetDashboardContext.mockResolvedValue({
      canAccessConfig: false,
      user: { id: "user-non-admin", nombre: "Operador Campo" },
      activeProfile: { nombre: "Operador" },
      allowedModules: ["clientes"],
    });

    for (const slug of ["crm-clientes", "clientes"]) {
      const element = await SettingsSectionPage({
        params: Promise.resolve({ section: slug }),
      });
      const { unmount } = render(element);

      expect(
        screen.getByRole("heading", { name: "Sin permiso" }),
      ).toBeInTheDocument();
      expect(mockGetClientSettingsBundle).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("opens Coverage Rings Modal, filters zones, switches mobility modes, moves/adds zones & rings, resets to original table, and saves", async () => {
    const bundle = createTestBundle();
    mockUpdateClientSettingsSectionAction.mockImplementation(async (input) => ({
      ok: true,
      data: {
        ...bundle,
        settings: {
          ...bundle.settings,
          anillos_cobertura: input.data,
        },
      },
      preservedInUseCodes: [],
    }));

    render(<ClientSettingsView initialBundle={bundle} />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Editar Zonas y anillos de cobertura",
      }),
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", {
        name: "Zonas y anillos de cobertura",
      }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/· 24 cliente\(s\)/i)).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        /Si quitas una zona o le cambias el nombre, los clientes que ya la tienen conservan el texto/i,
      ),
    ).toBeInTheDocument();

    // 1. Filter zones with «Buscar distrito...»
    const searchInput =
      within(dialog).getByPlaceholderText("Buscar distrito...");
    fireEvent.change(searchInput, { target: { value: "Miraflores" } });
    expect(within(dialog).getByText("Miraflores")).toBeInTheDocument();
    expect(within(dialog).queryByText("Ventanilla")).not.toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: "" } });
    expect(within(dialog).getByText("Ventanilla")).toBeInTheDocument();

    // 2. Switch mobility modes on Anillo 1 (Sin recargo -> Recargo de movilidad -> A cotizar -> Sin recargo)
    const ring1Card = within(dialog).getByTestId("coverage-ring-card-1");
    expect(
      within(ring1Card).queryByLabelText("Monto sugerido (S/)"),
    ).not.toBeInTheDocument();
    expect(
      within(ring1Card).queryByLabelText("Sin cobro desde un consumo de (S/)"),
    ).not.toBeInTheDocument();

    const ring1MobilitySelect = within(ring1Card).getByLabelText("Movilidad");
    fireEvent.change(ring1MobilitySelect, { target: { value: "recargo" } });

    const montoInput = within(ring1Card).getByLabelText("Monto sugerido (S/)");
    const sinCobroInput = within(ring1Card).getByLabelText(
      "Sin cobro desde un consumo de (S/)",
    );
    expect(montoInput).toBeInTheDocument();
    expect(sinCobroInput).toBeInTheDocument();

    fireEvent.change(montoInput, { target: { value: "15" } });
    fireEvent.change(sinCobroInput, { target: { value: "180" } });

    // Switch to «A cotizar» -> only Sin cobro desde un consumo de (S/) remains
    fireEvent.change(ring1MobilitySelect, { target: { value: "a_cotizar" } });
    expect(
      within(ring1Card).queryByLabelText("Monto sugerido (S/)"),
    ).not.toBeInTheDocument();
    expect(
      within(ring1Card).getByLabelText("Sin cobro desde un consumo de (S/)"),
    ).toBeInTheDocument();

    // 3. Move «Barranco» from Anillo 1 to Anillo 2 via inline mover select
    const ring2Card = within(dialog).getByTestId("coverage-ring-card-2");
    expect(within(ring1Card).getByText("Barranco")).toBeInTheDocument();
    expect(within(ring2Card).queryByText("Barranco")).not.toBeInTheDocument();

    fireEvent.change(
      within(ring1Card).getByLabelText("Mover Barranco a otro anillo"),
      { target: { value: "2" } },
    );
    expect(within(ring1Card).queryByText("Barranco")).not.toBeInTheDocument();
    expect(within(ring2Card).getByText("Barranco")).toBeInTheDocument();

    // 4. Reset to original 5-ring / 56-zone table («Volver a la tabla original»)
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: /Volver a la tabla original/i,
      }),
    );
    const restoredRing1 = within(dialog).getByTestId("coverage-ring-card-1");
    expect(within(restoredRing1).getByText("Barranco")).toBeInTheDocument();

    // 5. Add a custom zone to Anillo 1 and add a new ring («+ Agregar anillo»)
    const addZoneInput1 = within(restoredRing1).getByPlaceholderText(
      "Agregar distrito o zona a «Anillo 1»",
    );
    fireEvent.focus(addZoneInput1);
    fireEvent.change(addZoneInput1, {
      target: { value: "San Isidro (El Olivar)" },
    });
    fireEvent.click(
      within(restoredRing1).getByRole("button", { name: /^Agregar$/i }),
    );
    expect(
      within(restoredRing1).getByText("San Isidro (El Olivar)"),
    ).toBeInTheDocument();

    fireEvent.click(
      within(dialog).getByRole("button", { name: /Agregar anillo/i }),
    );
    const ring6Card = within(dialog).getByTestId("coverage-ring-card-6");
    expect(within(ring6Card).getByDisplayValue("Anillo 6")).toBeInTheDocument();

    // Add an official Ubigeo suggestion to Anillo 6
    const addZoneInput6 = within(ring6Card).getByPlaceholderText(
      "Agregar distrito o zona a «Anillo 6»",
    );
    fireEvent.focus(addZoneInput6);
    fireEvent.change(addZoneInput6, { target: { value: "Asia" } });
    const suggestionListbox = within(ring6Card).getByRole("listbox");
    fireEvent.click(
      within(suggestionListbox).getByRole("option", { name: /Asia/i }),
    );
    expect(within(ring6Card).getByText("Asia")).toBeInTheDocument();

    // 6. Save with «Guardar zonas»
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Guardar zonas/i }),
    );

    await waitFor(() => {
      expect(mockUpdateClientSettingsSectionAction).toHaveBeenCalledTimes(1);
    });

    const callArg = mockUpdateClientSettingsSectionAction.mock.calls[0][0];
    expect(callArg.section).toBe("anillos_cobertura");
    expect(callArg.data).toHaveLength(6);
    expect(callArg.data[0].distritos).toContain("San Isidro (El Olivar)");
    expect(callArg.data[5]).toMatchObject({
      nombre: "Anillo 6",
      movilidad_tipo: "sin_recargo",
      distritos: ["Asia"],
    });
  });

  it("handles duplicate zone move prompts, ring deletion feedback, and zero-zone summary cleanly", () => {
    const emptyBundle = createTestBundle();
    emptyBundle.settings.anillos_cobertura = [
      {
        codigo: "anillo_1",
        nombre: "Anillo 1",
        descripcion: "Sin recargo",
        movilidad_tipo: "sin_recargo",
        monto_sugerido: 0,
        sin_cobro_desde: 0,
        distritos: [],
        orden: 1,
        activo: true,
      },
    ];

    const { unmount } = render(
      <ClientSettingsView initialBundle={emptyBundle} />,
    );
    expect(screen.getByText("Sin zonas configuradas")).toBeInTheDocument();
    unmount();

    const bundle = createTestBundle();
    render(<ClientSettingsView initialBundle={bundle} />);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Editar Zonas y anillos de cobertura",
      }),
    );

    const dialog = screen.getByRole("dialog");
    const ring2Card = within(dialog).getByTestId("coverage-ring-card-2");

    // Attempting to add «Miraflores» (already in Anillo 1) into Anillo 2 prompts 1-tap move
    const addInput2 = within(ring2Card).getByPlaceholderText(
      "Agregar distrito o zona a «Anillo 2»",
    );
    fireEvent.change(addInput2, { target: { value: "Miraflores" } });
    fireEvent.click(
      within(ring2Card).getByRole("button", { name: /^Agregar$/i }),
    );
    expect(
      within(ring2Card).getByText(/«Miraflores» ya pertenece a «Anillo 1»/i),
    ).toBeInTheDocument();

    fireEvent.click(
      within(ring2Card).getByRole("button", { name: /Mover a «Anillo 2»/i }),
    );
    expect(within(ring2Card).getByText("Miraflores")).toBeInTheDocument();

    // Deleting Anillo 5 shows feedback with zone count
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Eliminar Anillo 5" }),
    );
    expect(
      within(dialog).getByText(
        /Se quitó «Anillo 5» \(2 zona\(s\) quedaron sin anillo asignado\)/i,
      ),
    ).toBeInTheDocument();
  });

  it("marks CRM & Clientes active in SettingsSecondaryNav for both /crm-clientes and /clientes", () => {
    mockPathname = "/dashboard/configuraciones/clientes";
    render(<SettingsSecondaryNav canAccessConfig={true} />);

    const mobileTab = screen.getByRole("tab", { name: /CRM & Clientes/i });
    expect(mobileTab).toHaveAttribute("aria-selected", "true");
  });
});
