import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ResponsiveModal } from "../ResponsiveModal";

describe("ResponsiveModal — VIT-48", () => {
  beforeEach(() => {
    document.body.style.overflow = "";
  });

  it("no renderiza nada cuando isOpen es false", () => {
    render(
      <ResponsiveModal
        isOpen={false}
        onClose={vi.fn()}
        title="Título"
        titleId="modal-title"
      >
        <p>Contenido</p>
      </ResponsiveModal>,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renderiza título, subtítulo, cuerpo, headerAction y footer con atributos ARIA y bloqueo de scroll", () => {
    render(
      <ResponsiveModal
        isOpen
        onClose={vi.fn()}
        title="Editar perfil"
        subtitle="Configura los permisos del usuario"
        titleId="edit-profile-title"
        headerAction={<span data-testid="header-action">Paso 1</span>}
        footer={<button type="button">Guardar cambios</button>}
      >
        <p>Cuerpo del modal</p>
      </ResponsiveModal>,
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("aria-labelledby", "edit-profile-title");
    expect(screen.getByText("Editar perfil")).toHaveAttribute(
      "id",
      "edit-profile-title",
    );
    expect(
      screen.getByText("Configura los permisos del usuario"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("header-action")).toBeInTheDocument();
    expect(screen.getByText("Cuerpo del modal")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Guardar cambios" }),
    ).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("cierra con botón X, tecla Escape y clic en backdrop", () => {
    const onClose = vi.fn();
    render(
      <ResponsiveModal
        isOpen
        onClose={onClose}
        title="Modal interactivo"
        titleId="interactive-title"
      >
        <p>Contenido</p>
      </ResponsiveModal>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Cerrar modal" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);

    const dialog = screen.getByRole("dialog");
    fireEvent.mouseDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("NO cierra el modal si mousedown inicia dentro del panel y click termina en el backdrop", () => {
    const onClose = vi.fn();
    render(
      <ResponsiveModal
        isOpen
        onClose={onClose}
        title="Modal con input"
        titleId="drag-select-title"
      >
        <input
          type="text"
          aria-label="Dirección"
          defaultValue="Av. Larco 123"
        />
      </ResponsiveModal>,
    );

    const input = screen.getByLabelText("Dirección");
    const dialog = screen.getByRole("dialog");

    fireEvent.mouseDown(input);
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();

    // Un clic legítimo completo en el backdrop sí cierra
    fireEvent.mouseDown(dialog);
    fireEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("respeta disableClose bloqueando X, Escape y backdrop", () => {
    const onClose = vi.fn();
    render(
      <ResponsiveModal
        isOpen
        onClose={onClose}
        title="Guardando"
        titleId="saving-title"
        disableClose
      >
        <p>Procesando...</p>
      </ResponsiveModal>,
    );

    const closeBtn = screen.getByRole("button", { name: "Cerrar modal" });
    expect(closeBtn).toBeDisabled();
    fireEvent.click(closeBtn);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("dialog"));

    expect(onClose).not.toHaveBeenCalled();
  });

  it("restaura el overflow del body y el foco previo al desmontar", () => {
    document.body.style.overflow = "auto";
    const trigger = document.createElement("button");
    trigger.textContent = "Abrir";
    document.body.appendChild(trigger);
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const { unmount } = render(
      <ResponsiveModal
        isOpen
        onClose={vi.fn()}
        title="Modal"
        titleId="scroll-title"
      >
        <p>Body</p>
      </ResponsiveModal>,
    );

    expect(document.body.style.overflow).toBe("hidden");
    expect(document.activeElement).not.toBe(trigger);
    unmount();
    expect(document.body.style.overflow).toBe("auto");
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("mantiene el foco dentro del modal al tabular", () => {
    render(
      <ResponsiveModal
        isOpen
        onClose={vi.fn()}
        title="Trampa de foco"
        titleId="focus-trap-title"
        footer={<button type="button">Guardar</button>}
      >
        <input type="text" aria-label="Campo" />
      </ResponsiveModal>,
    );

    const closeBtn = screen.getByRole("button", { name: "Cerrar modal" });
    const saveBtn = screen.getByRole("button", { name: "Guardar" });

    saveBtn.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(saveBtn);
  });
});
