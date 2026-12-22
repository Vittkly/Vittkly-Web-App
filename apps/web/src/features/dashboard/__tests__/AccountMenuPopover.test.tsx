import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/features/auth/actions/auth.actions", () => ({
  logoutAction: vi.fn(),
}));

import { AccountMenuPopover } from "../components/AccountMenuPopover";

describe("AccountMenuPopover — VIT-47", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("muestra datos de cuenta, enlace Seguridad solo para admins y Cambiar de empresa hacia /accesos?stay=1", () => {
    const onOpenProfile = vi.fn();
    const onOpenShortcuts = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <AccountMenuPopover
        user={{ nombre: "Prueba Plan Crece", correo: "plan@vittkly.com" }}
        userRole="Administrador"
        companyName="Vitta Kleanly"
        canAccessConfig
        onClose={onClose}
        onOpenProfile={onOpenProfile}
        onOpenShortcuts={onOpenShortcuts}
      />,
    );

    expect(screen.getByText("Prueba Plan Crece")).toBeInTheDocument();
    expect(screen.getByText("plan@vittkly.com")).toBeInTheDocument();
    expect(
      screen.getByText("Administrador en Vitta Kleanly"),
    ).toBeInTheDocument();

    const seguridadLink = screen.getByRole("link", { name: /Seguridad/i });
    expect(seguridadLink).toHaveAttribute(
      "href",
      "/dashboard/configuraciones/seguridad",
    );

    const switchLink = screen.getByRole("link", {
      name: /Cambiar de empresa/i,
    });
    expect(switchLink).toHaveAttribute("href", "/accesos?stay=1");

    fireEvent.click(screen.getByRole("button", { name: /Mi perfil/i }));
    expect(onClose).toHaveBeenCalled();
    expect(onOpenProfile).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Atajos de teclado/i }));
    expect(onOpenShortcuts).toHaveBeenCalled();

    rerender(
      <AccountMenuPopover
        user={{ nombre: "Técnico Campo", correo: "tec@vittkly.com" }}
        userRole="Técnico"
        companyName="Vitta Kleanly"
        canAccessConfig={false}
        onClose={onClose}
        onOpenProfile={onOpenProfile}
        onOpenShortcuts={onOpenShortcuts}
      />,
    );

    expect(
      screen.queryByRole("link", { name: /Seguridad/i }),
    ).not.toBeInTheDocument();
  });
});
