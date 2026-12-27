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
      screen.getByRole("heading", { name: "Origen del cliente" }),
    ).toBeInTheDocument();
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

  it("marks CRM & Clientes active in SettingsSecondaryNav for both /crm-clientes and /clientes", () => {
    mockPathname = "/dashboard/configuraciones/clientes";
    render(<SettingsSecondaryNav canAccessConfig={true} />);

    const mobileTab = screen.getByRole("tab", { name: /CRM & Clientes/i });
    expect(mobileTab).toHaveAttribute("aria-selected", "true");
  });
});
