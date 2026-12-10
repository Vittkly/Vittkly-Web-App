import { describe, expect, it } from "vitest";
import manifest from "../manifest";

describe("manifest — VIT-48 PWA", () => {
  it("retorna un Web App Manifest válido para Vittkly", () => {
    const result = manifest();

    expect(result.name).toBe("Vittkly · Central de Servicios");
    expect(result.short_name).toBe("Vittkly");
    expect(result.description).toBeTruthy();
    expect(result.start_url).toBe("/dashboard");
    expect(result.display).toBe("standalone");
    expect(result.background_color).toBe("#0F1E2E");
    expect(result.theme_color).toBe("#22C4F0");
    expect(result.orientation).toBe("portrait-primary");
    expect(result.lang).toBe("es");

    expect(result.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          src: "/favicon-192px.png",
          sizes: "192x192",
          type: "image/png",
        }),
        expect.objectContaining({
          src: "/brand/app-icon-1024px.png",
          sizes: "1024x1024",
          type: "image/png",
          purpose: "any",
        }),
        expect.objectContaining({
          src: "/brand/app-icon-1024px.png",
          sizes: "1024x1024",
          type: "image/png",
          purpose: "maskable",
        }),
      ]),
    );
  });
});
