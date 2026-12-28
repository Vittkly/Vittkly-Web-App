import path from "node:path";
import { test, expect } from "@playwright/test";
import { TEST_IDS, TEST_PERSONAS, resetMockSupabase } from "./helpers/fixtures";
import {
  applyTheme,
  loginAndOpenClients,
  setViewportMode,
} from "./helpers/auth";
import {
  assertNoHorizontalOverflow,
  assertNoOverlappingInteractiveControls,
  assertWcagAaContrast,
  collectTsxFiles,
  scanFilesForTokenViolations,
} from "./helpers/a11y-layout";

const REPO_ROOT = path.resolve(process.cwd(), "../..");

test.describe("Clientes — Directorio, CRUD Persona/Empresa, Ficha y Segmentos (VIT-106 / VIT-108)", () => {
  test.beforeEach(async () => {
    await resetMockSupabase();
  });

  test("E2E-CLI-01: directorio carga KPIs reales, clientes de la empresa y aísla otros tenants", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginAndOpenClients(page, TEST_PERSONAS.admin);

    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", { level: 1, name: "Clientes" }),
    ).toBeVisible();
    await expect(main.getByText(/2 cliente\(s\)/i)).toBeVisible();

    // Seeded clients in ORG_PRIMARY appear with real computed metrics
    await expect(
      main.locator("tbody").getByText("Clínica San Gabriel"),
    ).toBeVisible();
    await expect(
      main.locator("tbody").getByText("Luciana Vega Paredes"),
    ).toBeVisible();

    // Isolated client from ORG_SECONDARY must NOT leak
    await expect(main.getByText("Cliente Exclusivo Express")).toHaveCount(0);

    // KPI grid reflects real orders and quotes
    const kpiRegion = main.getByRole("region", {
      name: "Indicadores clave de clientes",
    });
    await expect(
      kpiRegion.getByText("S/ 2,050.00", { exact: true }),
    ).toBeVisible();
    await expect(main.getByText(/1 cotización\(es\) abiertas/i)).toBeVisible();
  });

  test("E2E-CLI-02: búsqueda, chips de segmento y filtro avanzado funcionan y se limpian correctamente", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginAndOpenClients(page, TEST_PERSONAS.admin);

    const searchInput = page.getByLabel("Buscar clientes");
    await searchInput.fill("Luciana");
    await expect(page.getByText(/1 cliente\(s\)/i)).toBeVisible();
    await expect(
      page.locator("main tbody").getByText("Luciana Vega Paredes"),
    ).toBeVisible();
    await expect(
      page.locator("main tbody").getByText("Clínica San Gabriel"),
    ).toHaveCount(0);

    await page.getByRole("button", { name: /Limpiar todo/i }).click();
    await expect(page.getByText(/2 cliente\(s\)/i)).toBeVisible();

    // Segment chips filter
    const segmentTabs = page.getByRole("tablist", {
      name: /Filtrar clientes por segmento/i,
    });
    await segmentTabs.getByRole("tab", { name: /Con servicios/i }).click();
    await expect(page.getByText(/1 cliente\(s\)/i)).toBeVisible();
    await expect(
      page.locator("main tbody").getByText("Clínica San Gabriel"),
    ).toBeVisible();

    // Impossible search shows clean empty state
    await searchInput.fill("cliente-inexistente-xyz");
    await expect(
      page.getByText(/No se encontraron clientes con los filtros actuales/i),
    ).toBeVisible();
    await page.getByRole("button", { name: /Limpiar filtros/i }).click();
    await expect(page.getByText(/2 cliente\(s\)/i)).toBeVisible();
  });

  test("E2E-CLI-03: crear cliente Persona (DNI) desde ClientFormModal y validar su aparición en el directorio", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginAndOpenClients(page, TEST_PERSONAS.admin);

    const newClientBtn = page.getByRole("button", { name: /Nuevo cliente/i });
    const modal = page.getByRole("dialog");
    await expect(async () => {
      if (!(await modal.isVisible())) {
        await newClientBtn.click();
      }
      await expect(modal).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 15_000 });

    // Persona is selected by default
    await expect(modal.getByRole("radio", { name: "Persona" })).toBeChecked();
    await modal.getByLabel(/^Nombres/i).fill("Martín");
    await modal.getByLabel(/^Apellidos/i).fill("Huamán Soto");
    await modal.getByLabel(/Número de documento/i).fill("72345678");
    await modal.getByLabel(/¿De dónde salió este cliente\?/i).selectOption({
      label: "WhatsApp",
    });

    await modal.getByRole("button", { name: /Guardar cliente/i }).click();
    await expect(modal).toBeHidden({ timeout: 15_000 });

    await expect(
      page.locator("main tbody").getByText("Martín Huamán Soto"),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/3 cliente\(s\)/i)).toBeVisible();
  });

  test("E2E-CLI-04: crear cliente Empresa (RUC) desde ClientFormModal y verificar persistencia", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginAndOpenClients(page, TEST_PERSONAS.admin);

    const newClientBtn = page.getByRole("button", { name: /Nuevo cliente/i });
    const modal = page.getByRole("dialog");
    await expect(async () => {
      if (!(await modal.isVisible())) {
        await newClientBtn.click();
      }
      await expect(modal).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 15_000 });

    await modal.getByRole("radio", { name: "Empresa" }).check({ force: true });
    await modal.getByLabel(/^Razón social/i).fill("Hotel Pacífico Norte SAC");
    await modal.getByLabel(/^Nombre comercial/i).fill("Hotel Pacífico Norte");
    await modal.getByLabel(/Número de documento/i).fill("20604455667");

    await modal.getByRole("button", { name: /Guardar cliente/i }).click();
    await expect(modal).toBeHidden({ timeout: 15_000 });

    await expect(
      page.locator("main tbody").getByText("Hotel Pacífico Norte"),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/3 cliente\(s\)/i)).toBeVisible();
  });

  test("E2E-CLI-05: ficha del cliente (/dashboard/clientes/[id]) muestra historial, permite cambiar segmento manual y editar", async ({
    page,
  }) => {
    await setViewportMode(page, "desktop");
    await loginAndOpenClients(page, TEST_PERSONAS.admin);

    await page.goto(`/dashboard/clientes/${TEST_IDS.CLIENTE_1}`);
    const main = page.getByRole("main");

    await expect(
      main.getByRole("heading", { name: "Clínica San Gabriel" }).first(),
    ).toBeVisible();
    await expect(main.getByText("20512345678")).toBeVisible();
    await expect(main.getByText("OT-2041")).toBeVisible();
    await expect(main.getByText("OT-2042")).toBeVisible();

    // Update manual segment selector
    const segmentSelect = main.getByLabel(/Segmento/i).first();
    await segmentSelect.selectOption("recurrente");
    await expect(page.getByTestId("client-segment-feedback")).toContainText(
      /fijado manualmente/i,
    );

    // Edit client from profile modal
    const editBtn = main.getByRole("button", { name: /^Editar$/i });
    const modal = page.getByRole("dialog");
    await expect(async () => {
      if (!(await modal.isVisible())) {
        await editBtn.click();
      }
      await expect(modal).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 15_000 });
    await modal
      .getByLabel(/^Nombre comercial/i)
      .fill("Clínica San Gabriel Sede Central");
    await modal.getByRole("button", { name: /Guardar cambios/i }).click();
    await expect(modal).toBeHidden({ timeout: 15_000 });

    await expect(
      main
        .getByRole("heading", { name: /Clínica San Gabriel Sede Central/i })
        .first(),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("E2E-CLI-06: directorio de clientes pasa overflow, no-solapamiento y contraste WCAG AA en light/dark (desktop y móvil)", async ({
    page,
  }) => {
    await loginAndOpenClients(page, TEST_PERSONAS.admin);

    for (const vp of ["desktop", "mobile"] as const) {
      await setViewportMode(page, vp);
      for (const theme of ["light", "dark"] as const) {
        await applyTheme(page, theme);
        await assertNoHorizontalOverflow(page);
        await assertNoOverlappingInteractiveControls(page, "main");
        await assertWcagAaContrast(
          page,
          vp === "desktop"
            ? "main h1, main h2, main button, main tbody td a"
            : "main h1, main h2, main button",
        );
      }
    }
  });

  test("E2E-CLI-07: auditoría estática de tokens en componentes de Clientes confirma 0 HEX y 0 text-kleanly", async () => {
    const clientFiles = collectTsxFiles(
      path.join(REPO_ROOT, "apps/web/src/features/clients/components"),
    );
    expect(clientFiles.length).toBeGreaterThan(5);
    expect(scanFilesForTokenViolations(clientFiles, REPO_ROOT)).toEqual([]);
  });
});
