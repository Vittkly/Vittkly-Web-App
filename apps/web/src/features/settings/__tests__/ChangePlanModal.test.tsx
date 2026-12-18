import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockRefresh = vi.fn();
const mockChangeCompanyPlanAction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

vi.mock("../actions/plan-subscription.actions", () => ({
  changeCompanyPlanAction: (...args: unknown[]) =>
    mockChangeCompanyPlanAction(...args),
}));

import { ChangePlanModal } from "../components/ChangePlanModal";

describe("ChangePlanModal — VIT-43", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("preselecciona initialPlanCode, permite cambiar periodo y muestra errores del servidor sin cerrar el modal", async () => {
    mockChangeCompanyPlanAction.mockResolvedValue({
      ok: false,
      error: "Código promocional no válido o no disponible.",
    });

    const onClose = vi.fn();
    render(
      <ChangePlanModal
        isOpen
        onClose={onClose}
        currentPlanCode="inicia"
        initialPlanCode="crece"
      />,
    );

    const creceRadio = screen.getByRole("radio", { name: /Crece/i });
    expect(creceRadio).toBeChecked();

    const anualBtn = screen.getByRole("button", { name: /Anual/i });
    fireEvent.click(anualBtn);

    const couponInput = screen.getByPlaceholderText(
      /Ingresa tu código promocional/i,
    );
    fireEvent.change(couponInput, { target: { value: "BADCODE" } });

    const submitBtn = screen.getByRole("button", {
      name: /^Confirmar$/i,
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockChangeCompanyPlanAction).toHaveBeenCalledWith({
        planCodigo: "crece",
        periodo: "anual",
        cupon: "BADCODE",
      });
    });

    expect(
      screen.getByText("Código promocional no válido o no disponible."),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("refresca el router y cierra el modal cuando el cambio de plan es exitoso", async () => {
    mockChangeCompanyPlanAction.mockResolvedValue({
      ok: true,
      planCodigo: "empresa",
      periodo: "mensual",
    });

    const onClose = vi.fn();
    render(
      <ChangePlanModal
        isOpen
        onClose={onClose}
        currentPlanCode="inicia"
        initialPlanCode="empresa"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Confirmar$/i }));

    await waitFor(() => {
      expect(mockRefresh).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });
});
