import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const mockSelectOrganizationAction = vi.fn();

vi.mock("../actions/tenants.actions", () => ({
  selectOrganizationAction: (formData: FormData) =>
    mockSelectOrganizationAction(formData),
}));

import { CompanySwitchOverlay } from "../components/CompanySwitchOverlay";
import { CreateCompanyFlow } from "../components/CreateCompanyFlow";
import {
  PlanSelectorStep,
  resolvePlanSelectorMode,
} from "../components/PlanSelectorStep";
import { OrganizationPicker } from "../components/OrganizationPicker";
import type {
  CuentaActualInfo,
  UserOrganization,
} from "../types/tenants.types";

const sampleCuentaInicia: CuentaActualInfo = {
  cuenta_id: "cta-1",
  cuenta_nombre: "Cuenta Demo",
  empresa_actual_nombre: "Vitta Kleanly",
  plan_codigo: "inicia",
  plan_nombre: "Inicia",
  precio_mensual_centimos: 8900,
};

const sampleCuentaEmpresa: CuentaActualInfo = {
  ...sampleCuentaInicia,
  plan_codigo: "empresa",
  plan_nombre: "Empresa",
  precio_mensual_centimos: 34900,
};

const sampleOrgs: UserOrganization[] = [
  {
    id: "org-1",
    name: "Vitta Kleanly",
    roleName: "Propietario",
    isOwner: true,
  },
  {
    id: "org-2",
    name: "ClimaTech Peru",
    roleName: "Administrador",
    isOwner: false,
  },
];

describe("CompanySwitchOverlay", () => {
  it("no renderiza nada cuando visible=false y muestra status accesible cuando visible=true", () => {
    const { container, rerender } = render(
      <CompanySwitchOverlay visible={false} />,
    );
    expect(container.firstChild).toBeNull();

    rerender(<CompanySwitchOverlay visible />);
    const status = screen.getByRole("status", { name: "Cambiando de empresa" });
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Cargando tus empresas...");
  });
});

describe("CreateCompanyFlow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("expande el formulario, exige nombre y distrito peruano, valida RUC de 11 dígitos y envía el draft completo", () => {
    const onContinueToPlan = vi.fn();
    const onCancel = vi.fn();

    render(
      <CreateCompanyFlow
        onContinueToPlan={onContinueToPlan}
        onCancel={onCancel}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Crear una empresa nueva/i }),
    );

    const submitBtn = screen.getByRole("button", {
      name: /Continuar: elegir plan/i,
    });
    expect(submitBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText("NOMBRE DE LA EMPRESA"), {
      target: { value: "  Servicios Sur SAC  " },
    });
    // Sin distrito seleccionado aún sigue deshabilitado
    expect(submitBtn).toBeDisabled();

    // Limpia caracteres no numéricos y valida longitud de RUC
    const rucInput = screen.getByLabelText("RUC (OPCIONAL)");
    fireEvent.change(rucInput, { target: { value: "20AB123" } });
    expect(rucInput).toHaveValue("20123");

    fireEvent.change(screen.getByLabelText("DISTRITO"), {
      target: { value: "Miraflores" },
    });
    expect(submitBtn).toBeEnabled();

    fireEvent.click(submitBtn);
    expect(
      screen.getByText("El RUC debe tener 11 dígitos numéricos."),
    ).toBeInTheDocument();
    expect(onContinueToPlan).not.toHaveBeenCalled();

    fireEvent.change(rucInput, { target: { value: "20123456789" } });
    fireEvent.change(screen.getByLabelText("A QUÉ SE DEDICA (OPCIONAL)"), {
      target: { value: "Limpieza" },
    });
    fireEvent.click(submitBtn);

    expect(onContinueToPlan).toHaveBeenCalledWith({
      nombreEmpresa: "Servicios Sur SAC",
      ruc: "20123456789",
      rubro: "Limpieza",
      ciudad: "Lima / Lima / Miraflores",
      departamento: "Lima",
      provincia: "Lima",
      distrito: "Miraflores",
    });

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: /Crear una empresa nueva/i }),
    ).toBeInTheDocument();
  });
});

describe("PlanSelectorStep y resolvePlanSelectorMode", () => {
  it("resolvePlanSelectorMode selecciona correctamente los 3 modos", () => {
    expect(resolvePlanSelectorMode(sampleCuentaInicia, null)).toBe(
      "additional_company",
    );
    expect(resolvePlanSelectorMode(null, null)).toBe("new_registration");
    expect(resolvePlanSelectorMode(null, "2026-01-01T00:00:00Z")).toBe(
      "standalone_no_trial",
    );
  });

  it("en additional_company sube de Inicia a Crece, preserva Empresa sin degradar y permite elegir plan propio/anual", () => {
    const onConfirm = vi.fn();
    const { container, rerender } = render(
      <PlanSelectorStep
        mode="additional_company"
        companyName="Tienda SAC"
        cuentaActual={sampleCuentaInicia}
        onBack={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByText(/Sube a Crece: S\/ 189/i)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Subir a Crece y crear empresa/i }),
    );
    expect(onConfirm).toHaveBeenLastCalledWith({
      modo: "sumar_cuenta",
      planCodigo: "crece",
      periodo: "mensual",
    });

    // Cambiar a Anual y elegir plan propio Empresa
    fireEvent.click(screen.getByRole("button", { name: /Anual/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Empresa/i }));
    expect(
      (container.querySelector('input[name="planCode"]') as HTMLInputElement)
        .value,
    ).toBe("empresa");
    expect(
      (container.querySelector('input[name="periodo"]') as HTMLInputElement)
        .value,
    ).toBe("anual");

    fireEvent.click(
      screen.getByRole("button", {
        name: /Contratar Empresa y crear empresa/i,
      }),
    );
    expect(onConfirm).toHaveBeenLastCalledWith({
      modo: "plan_propio",
      planCodigo: "empresa",
      periodo: "anual",
    });

    // Si la cuenta ya es Empresa, sumar_cuenta mantiene planCodigo="empresa" (sin degradación silenciosa)
    rerender(
      <PlanSelectorStep
        mode="additional_company"
        companyName="Sede Norte"
        cuentaActual={sampleCuentaEmpresa}
        error="Error de prueba"
        onBack={vi.fn()}
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Error de prueba");
    fireEvent.click(
      screen.getByRole("button", { name: /Sumarla a mi cuenta/i }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: /Sumar a mi cuenta y crear empresa/i,
      }),
    );
    expect(onConfirm).toHaveBeenLastCalledWith({
      modo: "sumar_cuenta",
      planCodigo: "empresa",
      periodo: "anual",
    });
  });

  it("en new_registration muestra 30 días gratis y emite plan_propio", () => {
    const onConfirm = vi.fn();
    render(
      <PlanSelectorStep
        mode="new_registration"
        companyName="Nueva SAC"
        onBack={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(
      screen.getByText(/30 días gratis con todos los módulos abiertos/i),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Empezar mis 30 días gratis/i }),
    );
    expect(onConfirm).toHaveBeenCalledWith({
      modo: "plan_propio",
      planCodigo: "crece",
      periodo: "mensual",
    });
  });
});

describe("OrganizationPicker", () => {
  it("renderiza la lista de empresas, destaca la última usada y prepara hidden inputs organizationId", () => {
    const { container } = render(
      <OrganizationPicker
        organizations={sampleOrgs}
        lastOrganizationId="org-2"
      />,
    );

    expect(
      screen.getByRole("list", { name: "Tus empresas" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Vitta Kleanly")).toBeInTheDocument();
    expect(screen.getByText("ClimaTech Peru")).toBeInTheDocument();
    expect(screen.getAllByText("Última usada")).toHaveLength(1);

    const ids = Array.from(
      container.querySelectorAll('input[type="hidden"][name="organizationId"]'),
    ).map((el) => (el as HTMLInputElement).value);
    expect(ids).toEqual(["org-1", "org-2"]);
  });
});
