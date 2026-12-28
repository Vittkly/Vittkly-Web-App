import { test, expect } from "@playwright/test";

test.describe("Vittkly Web Smoke Tests", () => {
  test("la landing page carga con el título y accesos principales", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Vittkly/i);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Iniciar Sesión/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Registrar Empresa/i }),
    ).toBeVisible();
  });

  test("la pantalla de login carga con formulario accesible y navegación a registro", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(
      page.getByRole("heading", { level: 1, name: /Te damos la bienvenida/i }),
    ).toBeVisible();
    await expect(page.getByLabel(/^CORREO$/i)).toBeVisible();
    await expect(page.getByLabel(/^CONTRASEÑA$/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /^Iniciar sesión$/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /^Crear cuenta$/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /¿Olvidaste tu contraseña\?/i }),
    ).toBeVisible();
  });

  test("las rutas públicas de acceso (/register, /olvide-contrasena, /invitado) cargan sin errores", async ({
    page,
  }) => {
    for (const route of ["/register", "/olvide-contrasena", "/invitado"]) {
      const response = await page.goto(route);
      expect(response?.status(), `Route ${route} failed`).toBeLessThan(400);
      await expect(page.locator("body")).not.toBeEmpty();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  });
});
