import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const mockRedirect = vi.fn((href: string) => {
  throw new Error(`NEXT_REDIRECT:${href}`);
});
const mockNotFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const mockResolveActiveOrganization = vi.fn();
const mockGetDashboardContext = vi.fn();
const mockLogModuleLockView = vi.fn();
const mockAfterCallbacks: Array<() => Promise<void> | void> = [];

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  redirect: (href: string) => mockRedirect(href),
  notFound: () => mockNotFound(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/dashboard/cotizaciones",
}));

vi.mock("next/server", () => ({
  after: (cb: () => Promise<void> | void) => {
    mockAfterCallbacks.push(cb);
  },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ rpc: vi.fn() })),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: () => mockResolveActiveOrganization(),
}));

vi.mock("@/features/dashboard/services/modules.service", () => ({
  getDashboardContext: (...args: unknown[]) => mockGetDashboardContext(...args),
  logModuleLockView: (...args: unknown[]) => mockLogModuleLockView(...args),
}));

vi.mock("@/features/settings/actions/plan-subscription.actions", () => ({
  changeCompanyPlanAction: vi.fn(),
}));

import DynamicModulePage from "../page";

describe("[module]/page.tsx — VIT-43", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAfterCallbacks.length = 0;
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1" },
    });
  });

  it("renderiza ModulePlanLockedView sin bloquearse aunque logModuleLockView rechace dentro de after()", async () => {
    mockLogModuleLockView.mockRejectedValueOnce(new Error("RPC failure"));
    mockGetDashboardContext.mockResolvedValue({
      user: {
        id: "user-1",
        nombre: "Admin",
        correo: "a@v.com",
        avatarRuta: null,
      },
      activePlan: {
        id: "plan-1",
        codigo: "inicia",
        nombre: "Inicia",
        estado: "activa",
        estadoSuscripcion: "activa",
        pruebaHasta: null,
        usuariosIncluidos: 3,
      },
      activeProfile: {
        id: "perf-1",
        codigo: "admin",
        nombre: "Administrador",
        descripcion: null,
        esPropietario: true,
        accesoWeb: true,
      },
      globalCapabilities: {
        canViewPrices: true,
        canValidateServices: true,
        canEditConfig: true,
        canManageUsers: true,
        canManagePlan: true,
      },
      canAccessConfig: true,
      allowedModules: ["dashboard", "trabajos"],
      allowedByPlanModules: ["dashboard", "trabajos"],
      enabledModules: [],
      planLockedModules: [
        {
          codigo: "cotizaciones",
          nombre: "Cotizaciones",
          grupo: "ventas",
          minPlan: "crece",
          requiredPlan: "Crece",
          tooltip: "Disponible desde el plan Crece",
          description: "Propuestas comerciales.",
          href: "/dashboard/cotizaciones",
        },
      ],
      roleRestrictedModules: [],
      availableOrganizations: [],
      availableProfilesForPreview: [],
    });

    const jsx = await DynamicModulePage({
      params: Promise.resolve({ module: "cotizaciones" }),
    });
    render(jsx);

    expect(
      screen.getByText("Cotizaciones no está incluido en tu plan Inicia"),
    ).toBeInTheDocument();
    expect(mockAfterCallbacks).toHaveLength(1);

    // Ejecutar el callback de after() verificando que no lanza si logModuleLockView rechaza
    await expect(mockAfterCallbacks[0]()).resolves.toBeUndefined();
    expect(mockLogModuleLockView).toHaveBeenCalledWith(
      "emp-1",
      "cotizaciones",
      expect.any(Object),
    );
  });

  it("redirige a firstAllowed en acceso directo por URL cuando el módulo está oculto por modelo_operacion o Pronto no-admin, y permite Pronto para admin", async () => {
    const baseCtx = {
      user: {
        id: "user-1",
        nombre: "User",
        correo: "u@v.com",
        avatarRuta: null,
      },
      activePlan: {
        id: "plan-1",
        codigo: "empresa",
        nombre: "Empresa",
        estado: "activa",
        estadoSuscripcion: "activa",
        pruebaHasta: null,
        usuariosIncluidos: 15,
      },
      activeProfile: {
        id: "perf-1",
        codigo: "operaciones",
        nombre: "Operaciones",
        descripcion: null,
        esPropietario: false,
        accesoWeb: true,
      },
      globalCapabilities: {
        canViewPrices: false,
        canValidateServices: false,
        canEditConfig: false,
        canManageUsers: false,
        canManagePlan: false,
      },
      canAccessConfig: false,
      allowedModules: ["dashboard", "trabajos"],
      allowedByPlanModules: ["dashboard", "trabajos"],
      enabledModules: [],
      planLockedModules: [],
      roleRestrictedModules: [],
      availableOrganizations: [],
      availableProfilesForPreview: [],
    };

    // 1. marketing con empresa 'contrato' (no en allowedModules ni planLockedModules) -> redirige a /dashboard
    mockGetDashboardContext.mockResolvedValueOnce(baseCtx);
    await expect(
      DynamicModulePage({ params: Promise.resolve({ module: "marketing" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/dashboard");

    // 2. calidad con empresa 'visita' o usuario no-admin (Pronto oculto) -> redirige a /dashboard
    mockGetDashboardContext.mockResolvedValueOnce(baseCtx);
    await expect(
      DynamicModulePage({ params: Promise.resolve({ module: "calidad" }) }),
    ).rejects.toThrow("NEXT_REDIRECT:/dashboard");

    // 3. calidad (Pronto) para admin -> renderiza placeholder con breadcrumb y título único
    mockGetDashboardContext.mockResolvedValueOnce({
      ...baseCtx,
      activeProfile: {
        ...baseCtx.activeProfile,
        codigo: "admin",
        nombre: "Administrador",
        esPropietario: true,
      },
      allowedModules: ["dashboard", "trabajos", "calidad"],
    });
    const jsx = await DynamicModulePage({
      params: Promise.resolve({ module: "calidad" }),
    });
    render(jsx);

    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(nav).toHaveTextContent("Operación");
    expect(nav).toHaveTextContent("Calidad");
    expect(
      screen.getByRole("heading", { level: 1, name: "Calidad" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 2, name: "Calidad" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Pronto")).toBeInTheDocument();
  });

  it("llama a notFound() cuando el slug del módulo no existe en el catálogo", async () => {
    mockGetDashboardContext.mockResolvedValueOnce({
      user: {
        id: "user-1",
        nombre: "User",
        correo: "u@v.com",
        avatarRuta: null,
      },
      activePlan: {
        id: "plan-1",
        codigo: "empresa",
        nombre: "Empresa",
        estado: "activa",
        estadoSuscripcion: "activa",
        pruebaHasta: null,
        usuariosIncluidos: 15,
      },
      activeProfile: {
        id: "perf-1",
        codigo: "admin",
        nombre: "Administrador",
        descripcion: null,
        esPropietario: true,
        accesoWeb: true,
      },
      globalCapabilities: {
        canViewPrices: true,
        canValidateServices: true,
        canEditConfig: true,
        canManageUsers: true,
        canManagePlan: true,
      },
      canAccessConfig: true,
      allowedModules: ["dashboard", "trabajos"],
      allowedByPlanModules: ["dashboard", "trabajos"],
      enabledModules: [],
      planLockedModules: [],
      roleRestrictedModules: [],
      availableOrganizations: [],
      availableProfilesForPreview: [],
    });

    await expect(
      DynamicModulePage({
        params: Promise.resolve({ module: "ruta-inexistente" }),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mockNotFound).toHaveBeenCalledTimes(1);
  });
});
