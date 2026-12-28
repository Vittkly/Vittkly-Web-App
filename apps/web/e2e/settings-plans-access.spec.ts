import { test, expect } from "@playwright/test";
import { TEST_PERSONAS, resetMockSupabase } from "./helpers/fixtures";
import {
  applyTheme,
  loginAndOpenClientSettings,
  loginAndOpenDashboard,
  loginViaUi,
  setViewportMode,
} from "./helpers/auth";
import {
  assertNoHorizontalOverflow,
  assertWcagAaContrast,
} from "./helpers/a11y-layout";

test.describe("Configuraciones de Clientes, Bloqueo por Plan, Estados 404/Sin-permiso y Acceso 100% Web (VIT-43 / VIT-47 / VIT-49 / VIT-105)", () => {
  test.beforeEach(async () => {
    await resetMockSupabase();
  });

  test("E2E-CFG-01: admin gestiona y guarda opciones en Configuraciones › CRM & Clientes (VIT-105)", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginAndOpenClientSettings(page, TEST_PERSONAS.admin);

    const main = page.getByRole("main");
    await expect(main.getByText("Tipos de teléfono")).toBeVisible();
    await expect(main.getByText("Tipos de correo")).toBeVisible();
    await expect(main.getByText("Tipos de dirección")).toBeVisible();
    await expect(main.getByText("Origen del cliente")).toBeVisible();
    await expect(
      main.getByRole("button", { name: "Editar Tipos de documento por país" }),
    ).toBeVisible();

    // Open "Tipos de teléfono" modal and add a new option
    const editPhonesBtn = main.getByRole("button", {
      name: "Editar Tipos de teléfono",
    });
    const modal = page.getByRole("dialog");
    await expect(async () => {
      if (!(await modal.isVisible())) {
        await editPhonesBtn.click();
      }
      await expect(modal).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 15_000 });

    await modal.getByRole("button", { name: /Agregar/i }).click();
    const newInput = modal.locator('input[type="text"]').last();
    await newInput.fill("Central");

    await modal.getByRole("button", { name: /Guardar/i }).click();
    await expect(modal).toBeHidden({ timeout: 15_000 });
    await expect(main.getByText(/\+1/)).toBeVisible();

    // Reopen modal to verify persistence in mock DB
    await editPhonesBtn.click();
    await expect(modal).toBeVisible();
    await expect(modal.locator('input[value="Central"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();

    for (const theme of ["light", "dark"] as const) {
      await applyTheme(page, theme);
      await assertNoHorizontalOverflow(page);
      await assertWcagAaContrast(page, "main h1, main h2, main button");
    }
  });

  test("E2E-CFG-02: usuario no administrador recibe 'Sin permiso' explícito al abrir /dashboard/configuraciones/crm-clientes", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginViaUi(page, TEST_PERSONAS.operator);
    await page.goto("/dashboard/configuraciones/crm-clientes");

    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { name: "Sin permiso" }),
    ).toBeVisible();
    await expect(
      main.getByText(/no cuenta con permisos de administrador/i),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: /Volver al Inicio/i }),
    ).toBeVisible();
  });

  test("E2E-PLN-01: módulo no incluido en plan Crece renderiza ModulePlanLockedView con comparativa de planes (VIT-43)", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginAndOpenDashboard(page, TEST_PERSONAS.creceAdmin);

    await page.goto("/dashboard/marketing");
    const main = page.getByRole("main");

    await expect(
      main.getByRole("heading", {
        name: /Marketing no está incluido en tu plan Crece/i,
      }),
    ).toBeVisible();
    await expect(main.getByText(/Tu plan/i).first()).toBeVisible();
    await expect(
      main.getByRole("button", { name: /Cambiar al plan Empresa/i }),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: /Volver al Inicio/i }),
    ).toBeVisible();

    await assertNoHorizontalOverflow(page);
    await applyTheme(page, "dark");
    await assertWcagAaContrast(page, "main h1, main h2, main a, main button");
  });

  test("E2E-ERR-01: páginas 404 (módulo o cliente inexistente) y /sin-permiso renderizan vistas sobrias (VIT-49)", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginAndOpenDashboard(page, TEST_PERSONAS.admin);

    // Unknown module slug
    await page.goto("/dashboard/modulo-inexistente-e2e");
    await expect(
      page.getByRole("heading", { name: /No encontramos esta página/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Volver al Inicio/i }),
    ).toBeVisible();

    // Unknown client UUID
    await page.goto("/dashboard/clientes/00000000-0000-4000-8000-000000000999");
    await expect(
      page.getByRole("heading", { name: /No encontramos esta página/i }),
    ).toBeVisible();

    // Access denied page
    await page.goto("/sin-permiso");
    await expect(
      page.getByRole("heading", {
        name: /No tienes permiso para ver esta página/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Cambiar de empresa/i }),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("E2E-ACC-01: bajo acceso 100% Web (VIT-47), usuario con acceso_web=false ingresa con su perfil y sin bloqueo modal móvil", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginViaUi(page, TEST_PERSONAS.mobileOnly);

    // Must not show legacy MobileOnlyAccessModal
    await expect(
      page.getByText(/Acceso exclusivo desde la app móvil/i),
    ).toHaveCount(0);

    // Técnico profile is scoped to its assigned modules (calendario, trabajos, tiempo)
    await page.goto("/dashboard/calendario");
    const sidebar = page.locator(
      'aside[aria-label="Menú principal de la empresa"]',
    );
    await expect(sidebar).toBeVisible();
    await expect(
      sidebar.getByRole("link", { name: /Calendario/i }),
    ).toBeVisible();

    // Configuraciones link points strictly to Seguridad and blocks crm-clientes
    await expect(
      sidebar.getByRole("link", { name: "Configuraciones" }),
    ).toHaveAttribute("href", "/dashboard/configuraciones/seguridad");
    await page.goto("/dashboard/configuraciones/crm-clientes");
    await expect(
      page.getByRole("heading", { name: "Sin permiso" }),
    ).toBeVisible();
  });

  test("E2E-ACC-02: usuario con 0 módulos asignados ve pantalla limpia NoModulesAssignedView sin bucle", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginViaUi(page, TEST_PERSONAS.noModules);
    if (!page.url().includes("/dashboard")) {
      await page.goto("/dashboard");
    }

    await expect(
      page.getByRole("heading", {
        name: /Sin módulos asignados, Elena Salas/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Cambiar de empresa/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Cerrar sesión/i }),
    ).toBeVisible();
  });
});
