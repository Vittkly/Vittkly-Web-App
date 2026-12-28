import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccesosEmpresaView } from "../components/AccesosEmpresaView";
import { LoginForm } from "../../auth/components/LoginForm";
import type { MisAccesosData } from "../types/tenants.types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("../../auth/actions/auth.actions", () => ({
  loginAction: vi.fn(),
  logoutAction: vi.fn(),
}));

const mockEnterCompanyAction = vi.fn();

vi.mock("../actions/tenants.actions", () => ({
  enterCompanyAction: (...args: unknown[]) => mockEnterCompanyAction(...args),
  respondInvitationAction: vi.fn(),
  requestExitAction: vi.fn(),
  requestExitSupportAction: vi.fn(),
  createAdditionalCompanyAction: vi.fn(),
}));

describe("Acceso 100% Web en AccesosEmpresaView y LoginForm (VIT-47)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows entering any active company directly in AccesosEmpresaView even when acceso_web=false (100% Web)", async () => {
    mockEnterCompanyAction.mockResolvedValue({ ok: true });

    const mobileOnlyData: MisAccesosData = {
      usuario: {
        id: "user-mob-1",
        nombre: "Andrea López",
        correo: "andrea@vittkly.com",
        ultima_empresa_id: "emp-1",
        prueba_usada_en: null,
      },
      cuenta_actual: null,
      empresas_propias: [],
      empresas_miembro: [
        {
          membresia_id: "mem-1",
          empresa_id: "emp-1",
          nombre: "ClimaTech Peru",
          rubro: "Climatización",
          ciudad: "Lima",
          perfil_id: "perf-1",
          perfil_nombre: "Supervisor de Ruta",
          perfil_codigo: "supervisor",
          es_propietario: false,
          acceso_web: false,
          acceso_app: true,
        },
        {
          membresia_id: "mem-2",
          empresa_id: "emp-2",
          nombre: "Vitta Norte",
          rubro: "Saneamiento",
          ciudad: "Trujillo",
          perfil_id: "perf-2",
          perfil_nombre: "Operario Senior",
          perfil_codigo: "",
          es_propietario: false,
          acceso_web: false,
          acceso_app: false,
        },
      ],
      invitaciones: [],
    };

    render(<AccesosEmpresaView data={mobileOnlyData} />);

    // Sin banner de bloqueo móvil ni badges de "Solo app" / "Sin acceso"
    expect(
      screen.queryByTestId("all-mobile-only-banner"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Solo app")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin acceso")).not.toBeInTheDocument();
    expect(screen.queryByText("Solo web")).not.toBeInTheDocument();

    // Sigue disponible el flujo para crear empresa propia
    expect(screen.getByText(/Crear una empresa/i)).toBeInTheDocument();

    // Hacer clic en "ClimaTech Peru" llama enterCompanyAction directamente sin abrir modal móvil
    const climatechBtn = screen.getByRole("button", {
      name: /ClimaTech Peru/i,
    });
    fireEvent.click(climatechBtn);
    await waitFor(() => {
      expect(mockEnterCompanyAction).toHaveBeenCalledWith("emp-1");
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Hacer clic en "Vitta Norte" también llama enterCompanyAction directamente
    const vittaNorteBtn = screen.getByRole("button", { name: /Vitta Norte/i });
    await waitFor(() => expect(vittaNorteBtn).not.toBeDisabled());
    fireEvent.click(vittaNorteBtn);
    await waitFor(() => {
      expect(mockEnterCompanyAction).toHaveBeenCalledWith("emp-2");
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not render 'Soy técnico' mobile-only modal trigger or 'Tengo una invitación' link in LoginForm", () => {
    render(<LoginForm />);

    expect(
      screen.queryByRole("button", { name: /Soy técnico/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Tengo una invitación/i }),
    ).not.toBeInTheDocument();
  });
});
