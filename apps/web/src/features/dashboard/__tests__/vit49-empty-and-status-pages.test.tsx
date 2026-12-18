import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/dashboard",
}));

import { EmptyDashboardWelcomeView } from "../components/EmptyDashboardWelcomeView";
import { CentralAccessDeniedView } from "../components/CentralAccessDeniedView";
import { CentralNotFoundView } from "../components/CentralNotFoundView";
import GlobalNotFoundPage from "@/app/not-found";

describe("VIT-49 — Inicio vacío, sin permiso y no encontrada", () => {
  it("EmptyDashboardWelcomeView muestra bienvenida y accesos de configuración para administradores", () => {
    render(
      <EmptyDashboardWelcomeView
        companyName="Vitta Kleanly"
        userName="Ana"
        profileName="Administrador"
        canAccessConfig
      />,
    );

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Bienvenido, Ana",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Vitta Kleanly · Perfil: Administrador"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Tu Central de Servicios está lista/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Usuarios y perfiles/i }),
    ).toHaveAttribute("href", "/dashboard/configuraciones/usuarios-perfiles");
    expect(
      screen.getByRole("link", { name: /Configurar empresa/i }),
    ).toHaveAttribute("href", "/dashboard/configuraciones/empresa");
  });

  it("EmptyDashboardWelcomeView muestra bienvenida y accesos básicos para perfiles sin configuración", () => {
    render(
      <EmptyDashboardWelcomeView
        companyName="Vitta Kleanly"
        userName="Carlos"
        profileName="Operaciones"
        canAccessConfig={false}
      />,
    );

    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Bienvenido, Carlos",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Tu perfil aún no tiene módulos operativos habilitados. Contacta al administrador de tu empresa para solicitar acceso.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Usuarios y perfiles/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Cambiar de empresa/i }),
    ).toHaveAttribute("href", "/accesos");
    expect(
      screen.getByRole("link", { name: /Seguridad de cuenta/i }),
    ).toHaveAttribute("href", "/dashboard/configuraciones/seguridad");
  });

  it("CentralAccessDeniedView renderiza el diseño de la Central sin chip 403 y con enlaces reales", () => {
    render(
      <CentralAccessDeniedView
        userName="Carlos"
        userRole="Operaciones"
        canAccessConfig={false}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "Sin permiso" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/403 · Acceso restringido/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "No tienes permiso para ver esta página",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Volver al Inicio/i }),
    ).toHaveAttribute("href", "/dashboard");
    expect(
      screen.getByRole("link", { name: /Cambiar de empresa/i }),
    ).toHaveAttribute("href", "/accesos");
  });

  it("CentralNotFoundView renderiza el diseño de la Central sin chip 404 y con enlace al inicio", () => {
    render(<CentralNotFoundView />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Página no encontrada" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/404 · No encontrada/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "No encontramos esta página",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Volver al Inicio/i }),
    ).toHaveAttribute("href", "/dashboard");
  });

  it("GlobalNotFoundPage renderiza la página no encontrada global con un único CTA hacia /dashboard y sin chip 404", () => {
    render(<GlobalNotFoundPage />);

    expect(
      screen.queryByText(/404 · Página no encontrada/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "No encontramos esta página",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("La dirección que buscas no existe o fue movida."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Volver al Inicio/i }),
    ).toHaveAttribute("href", "/dashboard");
    expect(
      screen.queryByRole("link", { name: /Iniciar sesión/i }),
    ).not.toBeInTheDocument();
  });
});
