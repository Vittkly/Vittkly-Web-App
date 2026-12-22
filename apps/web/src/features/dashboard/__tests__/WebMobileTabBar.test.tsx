import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

const mockUsePathname = vi.fn(() => "/dashboard");
const mockRouterReplace = vi.fn();
const mockSetTheme = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
  useRouter: () => ({
    replace: mockRouterReplace,
  }),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({
    resolvedTheme: "dark",
    setTheme: mockSetTheme,
  }),
}));

vi.mock("@/features/auth/actions/auth.actions", () => ({
  logoutAction: vi.fn(),
}));

import { WebMobileTabBar } from "../components/WebMobileTabBar";

describe("WebMobileTabBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsePathname.mockReturnValue("/dashboard");
  });

  it("retorna null cuando no hay módulos ni acceso a configuraciones", () => {
    const { container } = render(
      <WebMobileTabBar allowedModules={[]} canAccessConfig={false} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("muestra hasta 4 accesos primarios más 'Más' con breakpoint min-[900px]:hidden, sin Avisos y con sección CUENTA Y AYUDA + Mi cuenta", () => {
    render(
      <WebMobileTabBar
        allowedModules={[
          "dashboard",
          "calendario",
          "trabajos",
          "clientes",
          "cotizaciones",
          "cobranzas",
          "reportes",
        ]}
        canAccessConfig
        canAccessAcademy
        activeOrganizationId="org-1"
        organizations={[
          {
            id: "org-1",
            name: "Vitta Norte",
            roleName: "Dueño",
            isOwner: true,
          },
          { id: "org-2", name: "Vitta Sur", roleName: "Admin", isOwner: false },
        ]}
        pendingInvitationsCount={2}
        user={{ nombre: "Carlos Ramos", correo: "carlos@vittkly.com" }}
        activeProfile={{
          nombre: "Dueño",
          codigo: "owner",
          esPropietario: true,
        }}
      />,
    );

    const nav = screen.getByRole("navigation", { name: "Navegación móvil" });
    expect(nav.className).toContain("min-[900px]:hidden");
    expect(nav.className).not.toContain("lg:hidden");

    expect(
      within(nav).getByRole("link", { name: "Inicio" }),
    ).toBeInTheDocument();
    expect(
      within(nav).getByRole("link", { name: "Calendario" }),
    ).toBeInTheDocument();
    expect(
      within(nav).getByRole("link", { name: "Trabajos" }),
    ).toBeInTheDocument();
    expect(
      within(nav).getByRole("link", { name: "Clientes" }),
    ).toBeInTheDocument();
    expect(
      within(nav).queryByRole("link", { name: /Avisos/i }),
    ).not.toBeInTheDocument();

    const moreBtn = within(nav).getByRole("button", { name: "Más" });
    expect(moreBtn).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(moreBtn);
    expect(moreBtn).toHaveAttribute("aria-expanded", "true");

    const drawer = screen.getByRole("dialog", { name: "Más módulos" });
    expect(drawer).toHaveAttribute("aria-modal", "true");

    // Módulos restantes agrupados sin duplicar los 4 de la barra principal
    expect(within(drawer).getByText("Ventas")).toBeInTheDocument();
    expect(
      within(drawer).getByRole("link", { name: "Cotizaciones" }),
    ).toBeInTheDocument();
    expect(within(drawer).getByText("Finanzas")).toBeInTheDocument();
    expect(
      within(drawer).getByRole("link", { name: "Cobranzas" }),
    ).toBeInTheDocument();
    expect(within(drawer).getByText("General")).toBeInTheDocument();
    expect(
      within(drawer).getByRole("link", { name: "Reportes" }),
    ).toBeInTheDocument();
    expect(
      within(drawer).queryByRole("link", { name: "Clientes" }),
    ).not.toBeInTheDocument();

    // CUENTA Y AYUDA (sin "Chat con soporte")
    expect(within(drawer).getByText("CUENTA Y AYUDA")).toBeInTheDocument();
    expect(
      within(drawer).queryByText(/Chat con soporte/i),
    ).not.toBeInTheDocument();
    expect(
      within(drawer).getByRole("link", { name: "Configuraciones" }),
    ).toHaveAttribute("href", "/dashboard/configuraciones");
    expect(
      within(drawer).getByRole("link", { name: "Comunidad" }),
    ).toHaveAttribute("href", "/dashboard/comunidad");
    expect(
      within(drawer).getByRole("button", { name: "Ayuda" }),
    ).toBeInTheDocument();

    // Subpanel Mi cuenta
    fireEvent.click(within(drawer).getByRole("button", { name: /Mi cuenta/i }));
    const accountDrawer = screen.getByRole("dialog", { name: "Mi cuenta" });
    expect(within(accountDrawer).getByText("C")).toBeInTheDocument();
    expect(within(accountDrawer).getByText("Carlos Ramos")).toBeInTheDocument();
    expect(
      within(accountDrawer).getByText("carlos@vittkly.com"),
    ).toBeInTheDocument();
    expect(
      within(accountDrawer).getByText("Dueño en Vitta Norte"),
    ).toBeInTheDocument();
    expect(
      within(accountDrawer).getByRole("button", { name: /Mi perfil/i }),
    ).toBeInTheDocument();
    expect(
      within(accountDrawer).getByRole("link", { name: /Seguridad/i }),
    ).toHaveAttribute("href", "/dashboard/configuraciones/seguridad");
    expect(
      within(accountDrawer).getByRole("link", { name: /Cambiar de empresa/i }),
    ).toHaveAttribute("href", "/accesos?stay=1");
    expect(
      within(accountDrawer).getByRole("button", { name: /Atajos de teclado/i }),
    ).toBeInTheDocument();
    expect(
      within(accountDrawer).getByRole("button", { name: /Cerrar sesión/i }),
    ).toBeInTheDocument();

    fireEvent.click(
      within(accountDrawer).getByRole("button", {
        name: /Cambiar a modo claro/i,
      }),
    );
    expect(mockSetTheme).toHaveBeenCalledWith("light");

    // Volver al grid Más
    fireEvent.click(
      within(accountDrawer).getByRole("button", { name: /Volver/i }),
    );
    expect(
      screen.getByRole("dialog", { name: "Más módulos" }),
    ).toBeInTheDocument();

    // Cierre con Escape restaura foco al botón 'Más'
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Más módulos" }),
    ).not.toBeInTheDocument();
    expect(moreBtn).toHaveFocus();

    // Cierre con botón Cerrar también restaura foco al botón 'Más'
    fireEvent.click(moreBtn);
    const closeBtn = screen.getByRole("button", { name: "Cerrar menú Más" });
    fireEvent.click(closeBtn);
    expect(
      screen.queryByRole("dialog", { name: "Más módulos" }),
    ).not.toBeInTheDocument();
    expect(moreBtn).toHaveFocus();
  });

  it("usa el orden de Técnico con 'Mi jornada' para tiempo, sin Avisos y sin huecos cuando falta algún módulo", () => {
    render(
      <WebMobileTabBar
        allowedModules={[
          "dashboard",
          "calendario",
          "trabajos",
          "tiempo",
          "clientes",
          "biblioteca_academia",
        ]}
        activeProfile={{
          nombre: "Técnico",
          codigo: "tecnico",
          esPropietario: false,
        }}
      />,
    );

    const nav = screen.getByRole("navigation", { name: "Navegación móvil" });
    const links = within(nav).getAllByRole("link");
    // inventario no está permitido -> rellena con clientes sin dejar huecos
    expect(links.map((el) => el.textContent?.trim())).toEqual([
      "Mi jornada",
      "Calendario",
      "Trabajos",
      "Clientes",
    ]);
    expect(
      within(nav).queryByRole("link", { name: /Avisos/i }),
    ).not.toBeInTheDocument();
  });

  it("abre el modal de Ayuda desde la sección CUENTA Y AYUDA", () => {
    render(
      <WebMobileTabBar
        allowedModules={["dashboard", "trabajos"]}
        canAccessAcademy
        activeProfile={{ nombre: "Admin", codigo: "admin" }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Más" }));
    fireEvent.click(screen.getByRole("button", { name: "Ayuda" }));

    const helpDialog = screen.getByRole("dialog", {
      name: /Centro de Ayuda Vittkly/i,
    });
    expect(helpDialog).toHaveAttribute("aria-modal", "true");
    expect(
      within(helpDialog).getByRole("link", {
        name: /Manuales del perfil y Academy/i,
      }),
    ).toHaveAttribute("href", "/dashboard/academia");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: /Centro de Ayuda Vittkly/i }),
    ).not.toBeInTheDocument();
  });

  it("oculta la barra inferior cuando se enfoca un input de texto o se reduce el visualViewport y la restaura al salir", () => {
    render(
      <div>
        <input aria-label="Campo prueba" type="text" />
        <WebMobileTabBar allowedModules={["dashboard", "trabajos"]} />
      </div>,
    );

    expect(
      screen.getByRole("navigation", { name: "Navegación móvil" }),
    ).toBeInTheDocument();

    const input = screen.getByLabelText("Campo prueba");
    fireEvent.focusIn(input);
    expect(
      screen.queryByRole("navigation", { name: "Navegación móvil" }),
    ).not.toBeInTheDocument();

    fireEvent.focusOut(input, { relatedTarget: document.body });
    expect(
      screen.getByRole("navigation", { name: "Navegación móvil" }),
    ).toBeInTheDocument();
  });

  it("cierra el cajón 'Más' con gesto swipe-down >= 80px, no cierra con < 80px, reemplaza ruta al navegar y soporta popstate", () => {
    const pushStateSpy = vi.spyOn(window.history, "pushState");
    const backSpy = vi
      .spyOn(window.history, "back")
      .mockImplementation(() => {});

    render(
      <WebMobileTabBar
        allowedModules={["dashboard", "trabajos", "cotizaciones"]}
      />,
    );

    const moreBtn = screen.getByRole("button", { name: "Más" });
    fireEvent.click(moreBtn);
    expect(pushStateSpy).toHaveBeenCalledWith({ mobileMoreOpen: true }, "");
    expect(
      screen.getByRole("dialog", { name: "Más módulos" }),
    ).toBeInTheDocument();

    // Swipe < 80px no cierra el cajón
    const handle = screen.getByTestId("mobile-more-drag-handle");
    fireEvent.touchStart(handle, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(handle, { touches: [{ clientY: 150 }] });
    fireEvent.touchEnd(handle);
    expect(
      screen.getByRole("dialog", { name: "Más módulos" }),
    ).toBeInTheDocument();
    expect(backSpy).not.toHaveBeenCalled();

    // Simular swipe-down >= 80px
    fireEvent.touchStart(handle, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(handle, { touches: [{ clientY: 200 }] });
    fireEvent.touchEnd(handle);

    expect(
      screen.queryByRole("dialog", { name: "Más módulos" }),
    ).not.toBeInTheDocument();
    expect(backSpy).toHaveBeenCalledTimes(1);

    // Abrir nuevamente y hacer clic en un enlace del cajón -> usa router.replace sin duplicar historial
    fireEvent.click(moreBtn);
    const cotizacionesLink = screen.getByRole("link", {
      name: "Cotizaciones",
    });
    fireEvent.click(cotizacionesLink);
    expect(mockRouterReplace).toHaveBeenCalledWith("/dashboard/cotizaciones");
    expect(backSpy).toHaveBeenCalledTimes(1);

    // Abrir nuevamente y cerrar vía popstate (sin llamar history.back otra vez)
    fireEvent.click(moreBtn);
    expect(
      screen.getByRole("dialog", { name: "Más módulos" }),
    ).toBeInTheDocument();
    fireEvent(window, new PopStateEvent("popstate"));
    expect(
      screen.queryByRole("dialog", { name: "Más módulos" }),
    ).not.toBeInTheDocument();
    expect(backSpy).toHaveBeenCalledTimes(1);

    pushStateSpy.mockRestore();
    backSpy.mockRestore();
  });

  it("restaura la barra inferior al cambiar de ruta si el input enfocado se desmontó", () => {
    const { rerender } = render(
      <div>
        <input aria-label="Campo ruta" type="text" />
        <WebMobileTabBar allowedModules={["dashboard", "trabajos"]} />
      </div>,
    );

    fireEvent.focusIn(screen.getByLabelText("Campo ruta"));
    expect(
      screen.queryByRole("navigation", { name: "Navegación móvil" }),
    ).not.toBeInTheDocument();

    mockUsePathname.mockReturnValue("/dashboard/trabajos");
    rerender(
      <div>
        <WebMobileTabBar allowedModules={["dashboard", "trabajos"]} />
      </div>,
    );

    expect(
      screen.getByRole("navigation", { name: "Navegación móvil" }),
    ).toBeInTheDocument();
  });

  it("oculta Configuraciones en el cajón 'Más' cuando canAccessConfig es false", () => {
    render(
      <WebMobileTabBar
        allowedModules={[
          "dashboard",
          "calendario",
          "trabajos",
          "clientes",
          "cotizaciones",
        ]}
        canAccessConfig={false}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Más" }));
    const drawer = screen.getByRole("dialog", { name: "Más módulos" });
    expect(
      within(drawer).queryByRole("link", { name: "Configuraciones" }),
    ).not.toBeInTheDocument();
    expect(
      within(drawer).getByRole("link", { name: "Cotizaciones" }),
    ).toBeInTheDocument();
  });

  it("muestra planLockedModules en el cajón 'Más' con candado, tooltip y enlace, ocultando módulos restringidos por rol", () => {
    render(
      <WebMobileTabBar
        allowedModules={["dashboard", "trabajos"]}
        planLockedModules={[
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

    fireEvent.click(screen.getByRole("button", { name: "Más" }));
    const drawer = screen.getByRole("dialog", { name: "Más módulos" });

    const marketingLink = within(drawer).getByRole("link", {
      name: /Marketing.*Disponible desde el plan Empresa/i,
    });
    expect(marketingLink).toHaveAttribute("href", "/dashboard/marketing");
    expect(marketingLink).toHaveAttribute(
      "title",
      "Disponible desde el plan Empresa",
    );
    expect(marketingLink.querySelectorAll("svg").length).toBeGreaterThanOrEqual(
      2,
    );
    expect(
      within(drawer).queryByRole("link", { name: "Inventario" }),
    ).not.toBeInTheDocument();
  });

  it("muestra contadores en tabs primarios y en el cajón 'Más' con targets táctiles >= 44px", () => {
    render(
      <WebMobileTabBar
        allowedModules={[
          "dashboard",
          "calendario",
          "trabajos",
          "clientes",
          "cobranzas",
        ]}
        moduleCounters={{ trabajos: 7, cobranzas: 3 }}
        canAccessConfig={false}
      />,
    );

    const nav = screen.getByRole("navigation", { name: "Navegación móvil" });
    const trabajosTab = within(nav).getByRole("link", { name: /Trabajos/i });
    expect(trabajosTab).toHaveTextContent("7");
    expect(trabajosTab.className).toContain("min-h-[44px]");

    const moreBtn = within(nav).getByRole("button", { name: "Más" });
    expect(moreBtn.className).toContain("min-h-[44px]");
    fireEvent.click(moreBtn);

    const drawer = screen.getByRole("dialog", { name: "Más módulos" });
    const cobranzasCard = within(drawer).getByRole("link", {
      name: /Cobranzas/i,
    });
    expect(cobranzasCard).toHaveTextContent("3");
    expect(
      within(drawer).getByRole("button", { name: "Cerrar menú Más" }).className,
    ).toContain("min-h-[44px]");
  });
});
