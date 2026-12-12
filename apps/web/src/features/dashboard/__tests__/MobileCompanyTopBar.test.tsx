import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/features/tenants/actions/tenants.actions", () => ({
  selectOrganizationAction: vi.fn(),
}));

import { MobileCompanyTopBar } from "../components/MobileCompanyTopBar";

describe("MobileCompanyTopBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("muestra la barra superior solo < 900px con empresa, perfil y target táctil >= 44px", () => {
    const { container } = render(
      <MobileCompanyTopBar
        companyName="Vitta Kleanly"
        roleName="Técnico"
        activeOrganizationId="org-1"
        organizations={[
          {
            id: "org-1",
            name: "Vitta Kleanly",
            roleName: "Técnico",
            isOwner: false,
          },
        ]}
      />,
    );

    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper.className).toContain("min-[900px]:hidden");

    const trigger = screen.getByRole("button", {
      name: /Cambiar de empresa: Vitta Kleanly/i,
    });
    expect(trigger.className).toContain("min-h-[44px]");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Vitta Kleanly")).toBeInTheDocument();
    expect(screen.getByText("Perfil: Técnico")).toBeInTheDocument();
  });

  it("abre el dropdown 'TUS EMPRESAS', marca la organización activa, muestra 'Accesos a empresa' con badge y cierra con Escape o clic fuera", () => {
    render(
      <MobileCompanyTopBar
        companyName="Vitta Kleanly"
        roleName="Administrador"
        activeOrganizationId="org-1"
        pendingInvitationsCount={3}
        organizations={[
          {
            id: "org-1",
            name: "Vitta Kleanly",
            roleName: "Administrador",
            isOwner: true,
          },
          {
            id: "org-2",
            name: "Vitta Sur",
            roleName: "Técnico",
            isOwner: false,
          },
        ]}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: /Cambiar de empresa: Vitta Kleanly/i,
    });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const dialog = screen.getByRole("dialog", { name: "Tus empresas" });
    expect(within(dialog).getByText("TUS EMPRESAS")).toBeInTheDocument();

    const activeOrgBtn = within(dialog).getByRole("button", {
      name: /Vitta Kleanly/i,
    });
    expect(activeOrgBtn.className).toContain("min-h-[44px]");
    expect(activeOrgBtn.className).toContain("bg-primary-soft/60");

    const secondOrgBtn = within(dialog).getByRole("button", {
      name: /Vitta Sur/i,
    });
    expect(secondOrgBtn.className).toContain("min-h-[44px]");

    const accesosLink = within(dialog).getByRole("link", {
      name: /Accesos a empresa/i,
    });
    expect(accesosLink).toHaveAttribute("href", "/accesos?stay=1");
    expect(accesosLink.className).toContain("min-h-[44px]");
    expect(accesosLink).toHaveTextContent("3");

    // Escape cierra y restaura foco
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Tus empresas" }),
    ).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Clic fuera también cierra
    fireEvent.click(trigger);
    expect(
      screen.getByRole("dialog", { name: "Tus empresas" }),
    ).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(
      screen.queryByRole("dialog", { name: "Tus empresas" }),
    ).not.toBeInTheDocument();
  });
});
