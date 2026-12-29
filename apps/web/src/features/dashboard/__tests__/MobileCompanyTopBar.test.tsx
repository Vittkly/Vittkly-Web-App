import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

const mockSelectOrganizationAction = vi.fn<
  (formData: FormData) => Promise<void>
>(() => Promise.resolve());

vi.mock("@/features/tenants/actions/tenants.actions", () => ({
  selectOrganizationAction: (formData: FormData) =>
    mockSelectOrganizationAction(formData),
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

  it("invoca selectOrganizationAction al elegir otra empresa en móvil, muestra 'Cargando tus empresas...' y evita llamada redundante en la activa", async () => {
    let resolveSwitch!: () => void;
    mockSelectOrganizationAction.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSwitch = resolve;
        }),
    );

    render(
      <MobileCompanyTopBar
        companyName="Prueba SAC"
        roleName="Administrador"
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

    const trigger = screen.getByRole("button", {
      name: /Cambiar de empresa: Prueba SAC/i,
    });

    fireEvent.click(trigger);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Tus empresas" })).getByRole(
        "button",
        { name: /Prueba SAC/i },
      ),
    );
    expect(mockSelectOrganizationAction).not.toHaveBeenCalled();

    fireEvent.click(trigger);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Tus empresas" })).getByRole(
        "button",
        { name: /Tienda SAC/i },
      ),
    );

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

    // Clic en "Accesos a empresa" en móvil también muestra la pantalla de carga
    fireEvent.click(trigger);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Tus empresas" })).getByRole(
        "link",
        { name: /Accesos a empresa/i },
      ),
    );
    expect(screen.getByText("Cargando tus empresas...")).toBeInTheDocument();
  });
});
