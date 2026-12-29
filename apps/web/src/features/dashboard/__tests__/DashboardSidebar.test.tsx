import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockUsePathname = vi.fn(() => "/dashboard/trabajos");

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

vi.mock("@/features/auth/actions/auth.actions", () => ({
  logoutAction: vi.fn(),
}));

const mockSaveMenuPreferencesAction = vi.fn(() =>
  Promise.resolve({ ok: true }),
);

vi.mock("@/features/dashboard/actions/menu-preferences.actions", () => ({
  saveMenuPreferencesAction: (input: unknown) =>
    (
      mockSaveMenuPreferencesAction as (
        arg: unknown,
      ) => Promise<{ ok: boolean }>
    )(input),
}));

const mockSelectOrganizationAction = vi.fn<
  (formData: FormData) => Promise<void>
>(() => Promise.resolve());

vi.mock("@/features/tenants/actions/tenants.actions", () => ({
  selectOrganizationAction: (formData: FormData) =>
    mockSelectOrganizationAction(formData),
}));

import { DashboardSidebar } from "../components/DashboardSidebar";

describe("DashboardSidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockUsePathname.mockReturnValue("/dashboard/trabajos");
  });

  it("usa superficie bg-surface-sunken y ancho de 240px tanto en el espaciador como en el aside", () => {
    const { container } = render(
      <DashboardSidebar
        allowedModules={["dashboard", "clientes", "trabajos"]}
        canAccessConfig
      />,
    );

    const aside = screen.getByRole("complementary", {
      name: "Menú principal de la empresa",
    });
    expect(aside.className).toContain("bg-surface-sunken");
    expect(aside.className).toContain("w-[240px]");
    expect(aside.className).toContain("min-[900px]:flex");
    expect(aside.className).not.toContain("lg:flex");

    const spacer = container.querySelector('[aria-hidden="true"]');
    expect(spacer?.className).toContain("w-[240px]");
    expect(spacer?.className).toContain("min-[900px]:block");
    expect(spacer?.className).not.toContain("lg:block");
  });

  it("auto-abre el proceso activo para el pathname actual y se adapta al navegar", () => {
    const { rerender } = render(
      <DashboardSidebar
        allowedModules={["clientes", "trabajos", "cobranzas"]}
        canAccessConfig={false}
      />,
    );

    expect(screen.getByRole("button", { name: /Operación/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByRole("button", { name: /Ventas/i })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByText("Trabajos")).toBeInTheDocument();

    mockUsePathname.mockReturnValue("/dashboard/cobranzas");
    rerender(
      <DashboardSidebar
        allowedModules={["clientes", "trabajos", "cobranzas"]}
        canAccessConfig={false}
      />,
    );

    expect(screen.getByRole("button", { name: /Finanzas/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("Cobranzas")).toBeInTheDocument();
  });

  it("expande el riel colapsado al recibir foco de teclado y cierra menús con Escape o clic fuera", () => {
    render(
      <DashboardSidebar
        initialCollapsed
        allowedModules={["dashboard", "cotizaciones", "clientes"]}
        organizations={[
          {
            id: "org-1",
            name: "Empresa Uno",
            roleName: "Dueño",
            isOwner: true,
          },
        ]}
        activeOrganizationId="org-1"
      />,
    );

    const aside = screen.getByRole("complementary", {
      name: "Menú principal de la empresa",
    });
    expect(aside.className).toContain("w-[64px]");

    fireEvent.focus(aside);
    expect(aside.className).toContain("w-[240px]");
    expect(aside.className).toContain("bg-surface-raised");
    expect(aside.className).toContain("shadow-2");

    const inicioLink = screen.getByRole("link", { name: "Inicio" });
    expect(inicioLink.className).toContain("hover:bg-surface-sunken");
    expect(inicioLink.className).not.toContain("hover:bg-surface-raised");

    const orgBtn = screen.getByRole("button", { name: "Cambiar de empresa" });
    fireEvent.click(orgBtn);
    expect(orgBtn).toHaveAttribute("aria-expanded", "true");

    // Abrir menú Crear cierra menú Empresa
    const crearBtn = screen.getByRole("button", { name: "Crear" });
    fireEvent.click(crearBtn);
    expect(orgBtn).toHaveAttribute("aria-expanded", "false");
    expect(crearBtn).toHaveAttribute("aria-expanded", "true");

    // Escape cierra menú Crear
    fireEvent.keyDown(document, { key: "Escape" });
    expect(crearBtn).toHaveAttribute("aria-expanded", "false");

    // Clic fuera cierra menú Empresa
    fireEvent.click(orgBtn);
    expect(orgBtn).toHaveAttribute("aria-expanded", "true");
    fireEvent.pointerDown(document.body);
    expect(orgBtn).toHaveAttribute("aria-expanded", "false");
  });

  it("abre 'Resumen del grupo' como diálogo accesible, lo cierra con Escape y restaura el foco", () => {
    render(
      <DashboardSidebar
        allowedModules={["dashboard", "reportes"]}
        canAccessConfig
        organizations={[
          {
            id: "org-1",
            name: "Empresa Uno",
            roleName: "Dueño",
            isOwner: true,
          },
        ]}
        activeOrganizationId="org-1"
      />,
    );

    const grupoBtn = screen.getByRole("button", { name: "Resumen del grupo" });
    fireEvent.click(grupoBtn);
    const dialog = screen.getByRole("dialog", { name: /Resumen del grupo/i });
    expect(dialog).toHaveAttribute("aria-modal", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: /Resumen del grupo/i }),
    ).not.toBeInTheDocument();
    expect(grupoBtn).toHaveFocus();
  });

  it("aplica text-primary-ink a los íconos de Reportes y Configuraciones cuando están activos", () => {
    mockUsePathname.mockReturnValue("/dashboard/reportes");
    const { rerender } = render(
      <DashboardSidebar allowedModules={["reportes"]} canAccessConfig />,
    );
    const reportesLink = screen.getByRole("link", { name: "Reportes" });
    expect(reportesLink.querySelector("svg")?.getAttribute("class")).toContain(
      "text-primary-ink",
    );

    mockUsePathname.mockReturnValue("/dashboard/configuraciones");
    rerender(
      <DashboardSidebar allowedModules={["reportes"]} canAccessConfig />,
    );
    const configLink = screen.getByRole("link", { name: "Configuraciones" });
    expect(configLink.querySelector("svg")?.getAttribute("class")).toContain(
      "text-primary-ink",
    );
  });

  it("muestra módulos bloqueados por plan con ícono candado, tooltip 'Disponible desde el plan ...' y enlace navegable, ocultando los restringidos por perfil", () => {
    render(
      <DashboardSidebar
        allowedModules={["dashboard", "trabajos"]}
        planLockedModules={[
          {
            codigo: "post_venta",
            nombre: "Post venta",
            grupo: "operacion",
            minPlan: "crece",
            requiredPlan: "Crece",
            tooltip: "Disponible desde el plan Crece",
            description: "Post venta",
            href: "/dashboard/postventa",
          },
          {
            codigo: "marketing",
            nombre: "Marketing",
            grupo: "crecimiento",
            minPlan: "empresa",
            requiredPlan: "Empresa",
            tooltip: "Disponible desde el plan Empresa",
            description: "Marketing",
            href: "/dashboard/marketing",
          },
        ]}
        canAccessConfig={false}
      />,
    );

    // Operación ya está abierto porque pathname=/dashboard/trabajos
    const postVentaLink = screen.getByRole("link", {
      name: /Post venta.*Disponible desde el plan Crece/i,
    });
    expect(postVentaLink).toHaveAttribute("href", "/dashboard/postventa");
    expect(postVentaLink).toHaveAttribute(
      "title",
      "Disponible desde el plan Crece",
    );
    expect(postVentaLink.querySelectorAll("svg").length).toBeGreaterThanOrEqual(
      2,
    );

    // Abrir grupo Crecimiento para ver Marketing (bloqueado por plan Empresa)
    const crecimientoBtn = screen.getByRole("button", { name: /Crecimiento/i });
    fireEvent.click(crecimientoBtn);

    const marketingLink = screen.getByRole("link", {
      name: /Marketing.*Disponible desde el plan Empresa/i,
    });
    expect(marketingLink).toHaveAttribute("href", "/dashboard/marketing");
    expect(marketingLink).toHaveAttribute(
      "title",
      "Disponible desde el plan Empresa",
    );

    // Módulos restringidos por perfil (no en allowedModules ni en planLockedModules) permanecen ocultos
    expect(screen.queryByText("Inventario")).not.toBeInTheDocument();
    expect(screen.queryByText("Cobranzas")).not.toBeInTheDocument();
  });

  it("muestra módulos bloqueados en rail colapsado y grupos con solo módulos bloqueados", () => {
    render(
      <DashboardSidebar
        allowedModules={["dashboard"]}
        planLockedModules={[
          {
            codigo: "reportes",
            nombre: "Reportes",
            grupo: "reportes",
            minPlan: "crece",
            requiredPlan: "Crece",
            tooltip: "Disponible desde el plan Crece",
            description: "Reportes",
            href: "/dashboard/reportes",
          },
          {
            codigo: "marketing",
            nombre: "Marketing",
            grupo: "crecimiento",
            minPlan: "empresa",
            requiredPlan: "Empresa",
            tooltip: "Disponible desde el plan Empresa",
            description: "Marketing",
            href: "/dashboard/marketing",
          },
        ]}
        canAccessConfig={false}
      />,
    );

    // El grupo Crecimiento tiene solo un módulo bloqueado por plan y debe mostrarse
    const crecimientoBtn = screen.getByRole("button", { name: /Crecimiento/i });
    expect(crecimientoBtn).toBeInTheDocument();
    fireEvent.click(crecimientoBtn);
    expect(
      screen.getByRole("link", {
        name: /Marketing.*Disponible desde el plan Empresa/i,
      }),
    ).toHaveAttribute("href", "/dashboard/marketing");

    // Colapsar la barra lateral
    const collapseBtn = screen.getByRole("button", {
      name: /Contraer menú/i,
    });
    fireEvent.click(collapseBtn);

    // En el rail colapsado, el módulo raíz bloqueado (Reportes) y el grupo Crecimiento siguen visibles
    const collapsedReportesLink = screen.getByRole("link", {
      name: /Reportes.*Disponible desde el plan Crece/i,
    });
    expect(collapsedReportesLink).toHaveAttribute(
      "href",
      "/dashboard/reportes",
    );
    expect(collapsedReportesLink).toHaveAttribute(
      "title",
      "Disponible desde el plan Crece",
    );
    expect(
      screen.getByRole("button", { name: /Crecimiento/i }),
    ).toBeInTheDocument();
  });

  it("muestra contadores en ítems y suma agregada en grupo colapsado o riel colapsado", () => {
    render(
      <DashboardSidebar
        allowedModules={["dashboard", "trabajos", "cobranzas", "liquidaciones"]}
        moduleCounters={{ trabajos: 5, cobranzas: 6, liquidaciones: 4 }}
        canAccessConfig={false}
      />,
    );

    // Operación está abierto (pathname=/dashboard/trabajos): muestra 5 en Trabajos y NO muestra suma en header
    const trabajosLink = screen.getByRole("link", { name: /Trabajos/i });
    expect(trabajosLink).toHaveTextContent("5");
    const opHeader = screen.getByRole("button", { name: /Operación/i });
    expect(opHeader).toHaveAttribute("aria-expanded", "true");
    expect(opHeader).not.toHaveTextContent("5");

    // Finanzas está cerrado: muestra la suma (6 + 4 = 10) en el header del grupo
    const finanzasHeader = screen.getByRole("button", { name: /Finanzas/i });
    expect(finanzasHeader).toHaveAttribute("aria-expanded", "false");
    expect(finanzasHeader).toHaveTextContent("10");

    // Al abrir Finanzas, desaparece la suma del header y aparecen los contadores individuales
    fireEvent.click(finanzasHeader);
    expect(finanzasHeader).toHaveAttribute("aria-expanded", "true");
    expect(finanzasHeader).not.toHaveTextContent("10");
    expect(screen.getByRole("link", { name: /Cobranzas/i })).toHaveTextContent(
      "6",
    );
    expect(
      screen.getByRole("link", { name: /Liquidaciones/i }),
    ).toHaveTextContent("4");

    // Al contraer el sidebar, el riel colapsado vuelve a mostrar la suma en los headers
    fireEvent.click(screen.getByRole("button", { name: /Contraer menú/i }));
    expect(opHeader).toHaveTextContent("5");
    expect(finanzasHeader).toHaveTextContent("10");
  });

  it("restaura initialOpenGroups respetando grupo activo contraído y persiste cambios en localStorage y server action", async () => {
    vi.useFakeTimers();
    try {
      window.localStorage.clear();
      render(
        <DashboardSidebar
          allowedModules={["clientes", "trabajos", "cobranzas"]}
          initialOpenGroups={{
            ventas: true,
            operacion: false,
            finanzas: false,
          }}
          canAccessConfig={false}
        />,
      );

      // Ventas restaurado abierto; Operación respeta preferencia contraída pero mantiene efecto de selección
      const opBtn = screen.getByRole("button", { name: /Operación/i });
      expect(screen.getByRole("button", { name: /Ventas/i })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      expect(opBtn).toHaveAttribute("aria-expanded", "false");
      expect(opBtn.className).toContain("bg-primary-soft");
      expect(opBtn.className).toContain("text-primary-ink");
      expect(opBtn.className).toContain("ring-1");
      expect(screen.queryByRole("link", { name: /Trabajos/i })).toBeNull();
      expect(screen.getByRole("button", { name: /Finanzas/i })).toHaveAttribute(
        "aria-expanded",
        "false",
      );

      // No llama saveMenuPreferencesAction en el montaje inicial
      vi.advanceTimersByTime(500);
      expect(mockSaveMenuPreferencesAction).not.toHaveBeenCalled();

      // Al abrir Finanzas, persiste en localStorage y llama saveMenuPreferencesAction (debounced)
      fireEvent.click(screen.getByRole("button", { name: /Finanzas/i }));
      const stored = JSON.parse(
        window.localStorage.getItem("vittkly_sidebar_open_groups") ?? "{}",
      );
      expect(stored.finanzas).toBe(true);

      vi.advanceTimersByTime(350);
      expect(mockSaveMenuPreferencesAction).toHaveBeenCalledWith(
        expect.objectContaining({
          gruposAbiertos: expect.objectContaining({
            ventas: true,
            operacion: false,
            finanzas: true,
          }),
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("permite contraer el contenedor del grupo activo (incluso si el módulo hijo está bloqueado por plan) conservando el efecto de selección", () => {
    window.localStorage.clear();
    render(
      <DashboardSidebar
        allowedModules={["clientes"]}
        planLockedModules={[
          {
            codigo: "trabajos",
            nombre: "Trabajos",
            grupo: "operacion",
            minPlan: "crece",
            requiredPlan: "Crece",
            tooltip: "Disponible desde el plan Crece",
            description: "Trabajos",
            href: "/dashboard/trabajos",
          },
        ]}
        canAccessConfig={false}
      />,
    );

    // Por defecto (sin preferencias previas) el grupo activo inicia abierto
    const opBtn = screen.getByRole("button", { name: /Operación/i });
    expect(opBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: /Trabajos/i })).toBeInTheDocument();

    // Al hacer clic en el contenedor Operación, se contrae y conserva el estilo seleccionado
    fireEvent.click(opBtn);
    expect(opBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: /Trabajos/i })).toBeNull();
    expect(opBtn.className).toContain("bg-primary-soft");
    expect(opBtn.className).toContain("text-primary-ink");
    expect(opBtn.className).toContain("ring-1");

    // Se puede volver a expandir
    fireEvent.click(opBtn);
    expect(opBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: /Trabajos/i })).toBeInTheDocument();

    // "Plegar todo" también contrae el grupo activo conservando su efecto de selección
    fireEvent.click(screen.getByRole("button", { name: /Plegar todo/i }));
    expect(opBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: /Trabajos/i })).toBeNull();
    expect(opBtn.className).toContain("bg-primary-soft");
    expect(opBtn.className).toContain("text-primary-ink");
  });

  it("abre '+ Crear' con atajo 'C' fuera de inputs, muestra pill 'Pronto', y muestra buscador en TUS EMPRESAS solo cuando hay > 5 empresas", () => {
    const sixOrgs = Array.from({ length: 6 }, (_, i) => ({
      id: `org-${i + 1}`,
      name: `Empresa ${i + 1}`,
      roleName: i === 0 ? "Propietario" : "Administrador",
      isOwner: i === 0,
    }));

    render(
      <div>
        <input aria-label="Campo prueba" />
        <textarea aria-label="Área prueba" />
        <DashboardSidebar
          allowedModules={["dashboard", "cotizaciones", "clientes"]}
          organizations={sixOrgs}
          activeOrganizationId="org-1"
        />
      </div>,
    );

    const crearBtn = screen.getByRole("button", { name: "Crear" });
    expect(crearBtn).toHaveAttribute("aria-expanded", "false");

    // 'c' dentro de input, textarea o con modificadores no abre + Crear
    const input = screen.getByLabelText("Campo prueba");
    const textarea = screen.getByLabelText("Área prueba");
    fireEvent.keyDown(input, { key: "c" });
    fireEvent.keyDown(textarea, { key: "c" });
    fireEvent.keyDown(document, { key: "c", ctrlKey: true });
    expect(crearBtn).toHaveAttribute("aria-expanded", "false");

    // 'c' fuera de input sí abre + Crear; Cliente ya no tiene pill Pronto y apunta a ?nuevo=1
    fireEvent.keyDown(document, { key: "c" });
    expect(crearBtn).toHaveAttribute("aria-expanded", "true");
    const clienteCrearLink = screen.getByRole("link", { name: "Cliente" });
    expect(clienteCrearLink).toHaveAttribute(
      "href",
      "/dashboard/clientes?nuevo=1",
    );
    expect(clienteCrearLink).not.toHaveTextContent("Pronto");
    expect(screen.getAllByText("Pronto").length).toBeGreaterThanOrEqual(1);

    // Dropdown TUS EMPRESAS con >5 empresas muestra buscador y roleName
    fireEvent.click(screen.getByRole("button", { name: "Cambiar de empresa" }));
    const searchInput = screen.getByRole("searchbox", {
      name: "Buscar empresa",
    });
    expect(searchInput).toBeInTheDocument();
    expect(screen.getAllByText("Propietario").length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("link", { name: /Accesos a empresa/i }),
    ).toHaveAttribute("href", "/accesos?stay=1");

    fireEvent.change(searchInput, { target: { value: "Empresa 5" } });
    expect(screen.getByText("Empresa 5")).toBeInTheDocument();
    expect(screen.queryByText("Empresa 2")).not.toBeInTheDocument();
  });

  it("cambia de empresa al hacer clic en otra organización del selector, muestra 'Cargando tus empresas...' mientras carga y no dispara acción si ya es la activa", async () => {
    let resolveSwitch!: () => void;
    mockSelectOrganizationAction.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSwitch = resolve;
        }),
    );

    render(
      <DashboardSidebar
        allowedModules={["dashboard", "clientes"]}
        activeOrganizationId="org-1"
        organizations={[
          {
            id: "org-1",
            name: "Prueba SAC",
            roleName: "Administrador",
            isOwner: true,
          },
          {
            id: "org-2",
            name: "Tienda SAC",
            roleName: "Administrador",
            isOwner: true,
          },
        ]}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Cambiar de empresa" });

    // Clic en la empresa ya activa solo cierra el menú
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: /Prueba SAC/i }));
    expect(mockSelectOrganizationAction).not.toHaveBeenCalled();

    // Clic en otra empresa invoca selectOrganizationAction y muestra pantalla de carga
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: /Tienda SAC/i }));

    await waitFor(() => {
      expect(mockSelectOrganizationAction).toHaveBeenCalledTimes(1);
    });
    expect(
      await screen.findByText("Cargando tus empresas..."),
    ).toBeInTheDocument();

    const sentFormData = mockSelectOrganizationAction.mock
      .calls[0]?.[0] as FormData;
    expect(sentFormData).toBeInstanceOf(FormData);
    expect(sentFormData.get("organizationId")).toBe("org-2");

    resolveSwitch();
    await waitFor(() => {
      expect(
        screen.queryByText("Cargando tus empresas..."),
      ).not.toBeInTheDocument();
    });

    // Clic en "Accesos a empresa" también muestra la pantalla de carga
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("link", { name: /Accesos a empresa/i }));
    expect(screen.getByText("Cargando tus empresas...")).toBeInTheDocument();
  });
});
