import { expect, type Page } from "@playwright/test";
import type { TestPersona } from "./fixtures";

export const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  mobile: { width: 375, height: 812 },
} as const;

export type ThemeMode = "light" | "dark";

export async function setViewportMode(
  page: Page,
  mode: keyof typeof VIEWPORTS,
): Promise<void> {
  await page.setViewportSize(VIEWPORTS[mode]);
}

export async function applyTheme(page: Page, theme: ThemeMode): Promise<void> {
  await page.emulateMedia({ colorScheme: theme });
  await page.evaluate((targetTheme) => {
    try {
      window.localStorage.setItem("theme", targetTheme);
    } catch {
      // Ignore storage access restrictions
    }
    const root = document.documentElement;
    root.setAttribute("data-theme", targetTheme);
    if (targetTheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, theme);
  await page.waitForTimeout(350);
}

export async function loginViaUi(
  page: Page,
  persona: TestPersona,
): Promise<void> {
  await page.goto("/login");
  await page.locator("#lgU").fill(persona.email);
  await page.locator("#lgP").fill(persona.password);
  await page.getByRole("button", { name: /^Iniciar sesión$/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), {
    timeout: 30_000,
  });
}

export async function loginAndOpenDashboard(
  page: Page,
  persona: TestPersona,
): Promise<void> {
  await loginViaUi(page, persona);
  if (!page.url().includes("/dashboard")) {
    await page.goto("/dashboard");
  }
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
    timeout: 15_000,
  });
}

export async function loginAndOpenActivityTab(
  page: Page,
  persona: TestPersona,
): Promise<void> {
  await loginViaUi(page, persona);
  await page.goto("/dashboard/configuraciones?tab=actividad");
  const activityTab = page.getByRole("tab", { name: /^Actividad$/i });
  await expect(activityTab).toBeVisible({ timeout: 15_000 });
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    if ((await activityTab.getAttribute("aria-selected")) !== "true") {
      await activityTab.click();
    }
    await expect(activityTab).toHaveAttribute("aria-selected", "true", {
      timeout: 1_000,
    });
  }).toPass({ timeout: 15_000 });
}

export async function selectAuditTimeRange(
  page: Page,
  range: "1d" | "7d" | "15d" | "30d" | "all",
): Promise<void> {
  const labels: Record<typeof range, string> = {
    "1d": "1 día",
    "7d": "7 días",
    "15d": "15 días",
    "30d": "30 días",
    all: "Sin límite",
  };
  const btn = page
    .getByRole("group", { name: /Rango de tiempo/i })
    .getByRole("button", { name: labels[range], exact: true });
  await expect(async () => {
    if ((await btn.getAttribute("aria-pressed")) !== "true") {
      await btn.click();
    }
    await expect(btn).toHaveAttribute("aria-pressed", "true", {
      timeout: 1_000,
    });
  }).toPass({ timeout: 15_000 });
}

export async function loginAndOpenClients(
  page: Page,
  persona: TestPersona,
): Promise<void> {
  await loginViaUi(page, persona);
  await page.goto("/dashboard/clientes");
  await expect(
    page.getByRole("region", { name: /Directorio de clientes/i }),
  ).toBeVisible({ timeout: 15_000 });
  await page.waitForLoadState("networkidle");
}

export async function loginAndOpenClientSettings(
  page: Page,
  persona: TestPersona,
): Promise<void> {
  await loginViaUi(page, persona);
  await page.goto("/dashboard/configuraciones/crm-clientes");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({
    timeout: 15_000,
  });
  await page.waitForLoadState("networkidle");
}
