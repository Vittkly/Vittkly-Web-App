import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const mockSetTheme = vi.fn();
const mockPush = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: vi.fn(),
    refresh: mockRefresh,
  }),
}));

vi.mock("@/features/auth/actions/auth.actions", () => ({
  logoutAction: vi.fn(),
}));

vi.mock("@/features/clients/actions/client-avisos.actions", () => ({
  loadCrmAvisoQuickFixAction: vi.fn(async () => ({
    ok: true,
    data: {
      kind: "crm_missing_phone",
      title: "1 cliente activo sin celular válido",
      subtitle: "Completa el celular para contactar por WhatsApp.",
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
      ],
    },
  })),
  quickFixClientPhoneAction: vi.fn(),
  quickFixClientOriginAction: vi.fn(),
  quickFixObsoleteCatalogValueAction: vi.fn(),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({
    resolvedTheme: "light",
    setTheme: mockSetTheme,
  }),
}));

import { DashboardHeader } from "../components/DashboardHeader";

describe("DashboardHeader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.unstubAllEnvs();
  });

  it("no muestra badge falso '1' ni alertas ficticias cuando notificationCount es 0 o se omite", () => {
    render(
      <DashboardHeader
        title="Inicio"
        subtitle="Resumen del negocio: ventas, servicios, distritos y cobros"
        userName="Carlos Pérez"
        userRole="Propietario"
      />,
    );

    expect(screen.queryByText("Manuel Arteaga")).not.toBeInTheDocument();
    expect(screen.queryByText(/Mantenimiento Surco/i)).not.toBeInTheDocument();
    expect(screen.queryByText("1 urgente")).not.toBeInTheDocument();

    const bell = screen.getByRole("button", { name: /^Avisos$/i });
    expect(bell).toBeInTheDocument();
    expect(bell.textContent?.trim()).toBe("");

    fireEvent.click(bell);
    const dialog = screen.getByRole("dialog", { name: "Avisos" });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText("No tienes avisos pendientes")).toBeInTheDocument();
    expect(dialog.className).toContain("max-w-[calc(100vw-24px)]");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Avisos" }),
    ).not.toBeInTheDocument();
  });

  it("muestra el contador real de notificaciones y '99+' cuando supera 99", () => {
    const { rerender } = render(<DashboardHeader notificationCount={4} />);

    const bell = screen.getByRole("button", { name: /Avisos: 4 por atender/i });
    expect(bell).toHaveTextContent("4");
    fireEvent.click(bell);
    expect(screen.getByText("Tienes 4 avisos por atender")).toBeInTheDocument();

    rerender(<DashboardHeader notificationCount={120} />);
    expect(
      screen.getByRole("button", { name: /Avisos: 120/i }),
    ).toHaveTextContent("99+");
  });

  it("no trunca el subtítulo y oculta el enlace de Configuraciones en móvil", () => {
    const longSubtitle =
      "Resumen completo del negocio sin recorte involuntario en pantallas pequeñas";
    render(<DashboardHeader subtitle={longSubtitle} canAccessConfig />);

    const sub = screen.getByText(longSubtitle);
    expect(sub.className).not.toContain("truncate");
    expect(sub.className).toContain("hidden");
    expect(sub.className).toContain("min-[900px]:block");

    const configLink = screen.getByRole("link", { name: "Configuraciones" });
    expect(configLink).toHaveAttribute("href", "/dashboard/configuraciones");
    expect(configLink.className).toContain("hidden");
    expect(configLink.className).toContain("min-[900px]:inline-flex");

    const helpBtn = screen.getByRole("button", { name: "Centro de ayuda" });
    expect(helpBtn.className).toContain("h-11");
    expect(helpBtn.className).toContain("w-11");
    expect(helpBtn.className).toContain("rounded-xl");

    const bellBtn = screen.getByRole("button", { name: /^Avisos$/i });
    expect(bellBtn.className).toContain("h-11");
    expect(bellBtn.className).toContain("w-11");
    expect(bellBtn.className).toContain("rounded-xl");
  });

  it("abre el modal de ayuda accesible fuera del banner (sin backdrop-blur-md) y lo cierra con Escape o clic en el fondo", () => {
    render(
      <DashboardHeader
        userRole="Administrador"
        canAccessConfig={false}
        canAccessAcademy
      />,
    );

    const banner = screen.getByRole("banner");
    expect(banner.className).toContain("bg-surface-raised");
    expect(banner.className).not.toContain("backdrop-blur-md");

    expect(
      screen.queryByRole("link", { name: "Configuraciones" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Centro de ayuda" }));
    const dialog = screen.getByRole("dialog", {
      name: /Centro de Ayuda Vittkly/i,
    });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(banner).not.toContainElement(dialog);
    expect(
      screen.getByRole("link", { name: /Manuales del perfil y Academy/i }),
    ).toHaveAttribute("href", "/dashboard/academia");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: /Centro de Ayuda Vittkly/i }),
    ).not.toBeInTheDocument();
  });

  it("incluye el selector de tema claro/oscuro y el acceso a Comunidad con ícono de foco", () => {
    render(<DashboardHeader />);
    const toggle = screen.getByRole("button", {
      name: /Cambiar a modo oscuro/i,
    });
    fireEvent.click(toggle);
    expect(mockSetTheme).toHaveBeenCalledWith("dark");

    const comunidadLink = screen.getByRole("link", { name: "Comunidad" });
    expect(comunidadLink).toHaveAttribute("href", "/dashboard/comunidad");
    expect(
      screen.queryByRole("link", { name: "Accesos y perfil de usuario" }),
    ).not.toBeInTheDocument();
  });

  it("renderiza el breadcrumb opcional en <nav aria-label='Breadcrumb'> sobre el título y la barra de búsqueda visual 'Buscar... Ctrl K'", () => {
    render(
      <DashboardHeader
        title="Liquidaciones"
        subtitle="Control de liquidaciones"
        breadcrumb="Finanzas › Liquidaciones"
      />,
    );

    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(nav).toHaveTextContent("Finanzas");
    expect(nav).toHaveTextContent("Liquidaciones");
    expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent(
      "Liquidaciones",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Liquidaciones" }),
    ).toBeInTheDocument();

    const searchBtns = screen.getAllByRole("button", { name: "Buscar" });
    expect(searchBtns).toHaveLength(2);

    const mobileSearchBtn = searchBtns.find((btn) =>
      btn.className.includes("min-[900px]:hidden"),
    );
    expect(mobileSearchBtn).toBeDefined();
    expect(mobileSearchBtn).not.toBeDisabled();
    expect(mobileSearchBtn?.className).toContain("h-11");
    expect(mobileSearchBtn?.className).toContain("w-11");
    expect(mobileSearchBtn?.className).toContain("rounded-xl");

    const desktopSearchBtn = searchBtns.find((btn) =>
      btn.textContent?.includes("Ctrl K"),
    );
    expect(desktopSearchBtn).toBeDefined();
    expect(desktopSearchBtn).not.toBeDisabled();
    expect(desktopSearchBtn).toHaveTextContent("Buscar...");
    expect(desktopSearchBtn).toHaveTextContent("Ctrl K");

    fireEvent.click(desktopSearchBtn!);
    expect(
      screen.getByRole("dialog", { name: "Buscador global" }),
    ).toBeInTheDocument();
  });

  it("muestra badge PRUEBAS en staging/preview y no en production", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "staging");
    const { rerender } = render(<DashboardHeader />);
    expect(screen.getByText("PRUEBAS")).toBeInTheDocument();

    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
    rerender(<DashboardHeader />);
    expect(screen.queryByText("PRUEBAS")).not.toBeInTheDocument();
  });

  it("permite ocultar avisos 1x1, marcar todos como listos y restaurar avisos ocultos en localStorage", () => {
    render(
      <DashboardHeader
        user={{ id: "usr-1", nombre: "Prueba", correo: "p@v.com" }}
        activeOrganizationId="emp-1"
        avisos={[
          {
            id: "trabajos-vencidos",
            moduleCode: "trabajos",
            moduleLabel: "TRABAJOS",
            title: "1 servicio con fecha vencida",
            description: "OT-001 · Limpieza",
            href: "/dashboard/trabajos",
            severity: "urgent",
            count: 1,
          },
          {
            id: "agenda-hoy",
            moduleCode: "calendario",
            moduleLabel: "AGENDA",
            title: "2 servicios programados para hoy",
            description: "El primero inicia a las 09:00.",
            href: "/dashboard/calendario",
            severity: "info",
            count: 2,
          },
        ]}
      />,
    );

    const bell = screen.getByRole("button", { name: /Avisos: 2 por atender/i });
    fireEvent.click(bell);

    expect(screen.getByText("TRABAJOS")).toBeInTheDocument();
    expect(screen.getByText("AGENDA")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Marcar como listo: 1 servicio con fecha vencida",
      }),
    );
    expect(
      screen.queryByText("1 servicio con fecha vencida"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Mostrar avisos ocultos \(1\)/i }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Mostrar avisos ocultos \(1\)/i }),
    );
    expect(
      screen.getByText("1 servicio con fecha vencida"),
    ).toBeInTheDocument();

    fireEvent.keyDown(
      screen.getByRole("button", { name: /Marcar todos como listos/i }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Marcar todos como listos/i }),
    );
    expect(screen.getByText("No tienes avisos pendientes")).toBeInTheDocument();
    expect(
      JSON.parse(
        window.localStorage.getItem("vittkly_dismissed_avisos_usr-1_emp-1") ??
          "[]",
      ),
    ).toEqual(["trabajos-vencidos", "agenda-hoy"]);
  });

  it("ignora JSON corrupto en localStorage para avisos ocultos", () => {
    window.localStorage.setItem(
      "vittkly_dismissed_avisos_usr-1_emp-1",
      "{bad-json",
    );
    render(
      <DashboardHeader
        user={{ id: "usr-1", nombre: "Prueba", correo: "p@v.com" }}
        activeOrganizationId="emp-1"
        avisos={[
          {
            id: "trabajos-vencidos-1-OT-001",
            moduleCode: "trabajos",
            moduleLabel: "TRABAJOS",
            title: "1 servicio con fecha vencida",
            description: "OT-001 · Limpieza",
            href: "/dashboard/trabajos",
            severity: "urgent",
            count: 1,
          },
        ]}
      />,
    );
    expect(
      screen.getByRole("button", { name: /Avisos: 1 por atender/i }),
    ).toBeInTheDocument();
  });

  it("abre Mi cuenta desde el saludo y abre Mi perfil y Atajos de teclado; atajos '/' y 'Ctrl+K' se ignoran dentro de inputs o con otro modal abierto", () => {
    render(
      <div>
        <input aria-label="Campo externo" />
        <DashboardHeader
          user={{
            id: "usr-1",
            nombre: "Prueba Plan Crece",
            correo: "plan@v.com",
            documento: "DNI 12345678",
          }}
          userRole="Administrador"
          activeOrganizationName="Vitta Kleanly"
          organizations={[
            {
              id: "org-1",
              name: "Vitta Kleanly",
              roleName: "Propietario",
              isOwner: true,
            },
          ]}
          canAccessConfig
        />
      </div>,
    );

    // '/' y 'Ctrl+K' dentro de input no abren el buscador; '/' con modificador tampoco
    const extInput = screen.getByLabelText("Campo externo");
    fireEvent.keyDown(extInput, { key: "/" });
    fireEvent.keyDown(extInput, { key: "k", ctrlKey: true });
    fireEvent.keyDown(document, { key: "/", ctrlKey: true });
    expect(
      screen.queryByRole("dialog", { name: "Buscador global" }),
    ).not.toBeInTheDocument();

    // Ctrl+K fuera de input sí abre el buscador
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(
      screen.getByRole("dialog", { name: "Buscador global" }),
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });

    // Clic en Mi cuenta abre popover
    fireEvent.click(screen.getByRole("button", { name: "Mi cuenta" }));
    expect(
      screen.getByRole("dialog", { name: "Mi cuenta" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Mi perfil/i }));
    expect(
      screen.getByRole("dialog", { name: /Mi perfil/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("DNI 12345678")).toBeInTheDocument();

    // Con otro modal abierto, Ctrl+K no abre el buscador
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(
      screen.queryByRole("dialog", { name: "Buscador global" }),
    ).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Mi cuenta" }));
    fireEvent.click(screen.getByRole("button", { name: /Atajos de teclado/i }));
    expect(
      screen.getByRole("dialog", { name: /Atajos de teclado/i }),
    ).toBeInTheDocument();
  });

  it("abre ClientAvisoQuickFixModal al hacer clic en un aviso con actionKind", async () => {
    render(
      <DashboardHeader
        user={{ id: "usr-1", nombre: "Prueba", correo: "p@v.com" }}
        activeOrganizationId="emp-1"
        avisos={[
          {
            id: "crm-missing-phone-1",
            moduleCode: "clientes",
            moduleLabel: "CRM & CLIENTES",
            title: "1 cliente activo sin celular válido",
            description: "Ana López",
            href: "/dashboard/clientes",
            severity: "info",
            count: 1,
            actionKind: "crm_missing_phone",
          },
        ]}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Avisos: 1 por atender/i }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: /Ana López/i,
      }),
    );

    expect(
      screen.queryByRole("dialog", { name: "Avisos" }),
    ).not.toBeInTheDocument();
    expect(await screen.findByText("Ana López")).toBeInTheDocument();
  });
});
