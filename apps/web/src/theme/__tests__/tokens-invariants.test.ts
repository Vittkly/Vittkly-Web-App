import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  borderWidth,
  brand,
  colors as uiColors,
  controlCss,
  controlNumbers,
  duration,
  fontFamiliesBase,
  fontWeights,
  layout,
  opacity,
  radiusCss,
  radiusNumbers,
  spacingCss,
  spacingNumbers,
  typographyMetrics,
} from "@vittkly/ui-tokens";
import {
  colors as themeColors,
  control as themeControl,
  radius as themeRadius,
  shadows,
  spacing as themeSpacing,
  tokens,
  typography as themeTypography,
} from "../index";

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const RGBA_COLOR_RE =
  /^rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(?:0|1|0?\.\d+)\s*\)$/;
const KLEANLY_HEX = "#3EC49B";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function parseCssVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const match of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[match[1]!.trim()] = match[2]!.trim();
  }
  return vars;
}

function toKebabVar(tokenName: string): string {
  return `--${tokenName.replace(/([A-Z])/g, "-$1").toLowerCase()}`;
}

describe("Design System tokens invariants (@vittkly/ui-tokens & apps/web/src/theme)", () => {
  it("re-exports canonical @vittkly/ui-tokens references from apps/web/src/theme", () => {
    expect(themeColors).toBe(uiColors);
    expect(themeSpacing).toBe(spacingCss);
    expect(themeRadius).toBe(radiusCss);
    expect(themeControl).toBe(controlCss);

    expect(tokens.colors).toBe(uiColors);
    expect(tokens.spacing).toBe(spacingCss);
    expect(tokens.radius).toBe(radiusCss);
    expect(tokens.control).toBe(controlCss);
    expect(tokens.shadows).toBe(shadows);
    expect(tokens.typography).toBe(themeTypography);
  });

  it("maintains full Light/Dark semantic key parity and valid color formats", () => {
    const lightKeys = Object.keys(uiColors.light).sort();
    const darkKeys = Object.keys(uiColors.dark).sort();

    expect(lightKeys).toEqual(darkKeys);
    expect(lightKeys.length).toBeGreaterThanOrEqual(40);

    for (const mode of ["light", "dark"] as const) {
      const palette = uiColors[mode];
      for (const [key, value] of Object.entries(palette)) {
        const isValid = HEX_COLOR_RE.test(value) || RGBA_COLOR_RE.test(value);
        expect(
          isValid,
          `invalid color format for ${mode}.${key}: ${value}`,
        ).toBe(true);
      }
    }

    expect(Object.keys(shadows.light).sort()).toEqual(
      Object.keys(shadows.dark).sort(),
    );
  });

  it("reserves Kleanly green #3EC49B strictly for success/kleanly/isotype/tenantAccent and never for primary CTAs or text on white", () => {
    for (const mode of ["light", "dark"] as const) {
      const palette = uiColors[mode];

      expect(palette.kleanly.toUpperCase()).toBe(KLEANLY_HEX);
      expect(palette.success.toUpperCase()).toBe(KLEANLY_HEX);
      expect(palette.tenantAccent.toUpperCase()).toBe(KLEANLY_HEX);

      const forbiddenKeys: Array<keyof typeof palette> = [
        "primary",
        "primaryHover",
        "primaryInk",
        "focus",
        "ink",
        "inkMuted",
        "surface",
        "surfaceRaised",
        "surfaceSunken",
        "warning",
        "danger",
        "dangerInk",
      ];

      for (const key of forbiddenKeys) {
        expect(
          palette[key].toUpperCase(),
          `${mode}.${key} must NOT use reserved Kleanly green ${KLEANLY_HEX}`,
        ).not.toBe(KLEANLY_HEX);
      }

      // Contrast of onSuccess ink against #3EC49B must pass WCAG AA (>= 4.5:1)
      expect(
        contrastRatio(palette.onSuccess, palette.success),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("meets WCAG AA (>= 4.5:1) contrast for core light and dark semantic text pairings", () => {
    const pairs: Array<
      [keyof typeof uiColors.light, keyof typeof uiColors.light]
    > = [
      ["ink", "surface"],
      ["ink", "surfaceRaised"],
      ["inkMuted", "surfaceRaised"],
      ["onPrimary", "primary"],
      ["primaryInk", "surfaceRaised"],
      ["successInk", "surfaceRaised"],
      ["dangerInk", "surfaceRaised"],
      ["warningInk", "surfaceRaised"],
      ["onWarning", "warning"],
      ["onDanger", "danger"],
    ];

    for (const mode of ["light", "dark"] as const) {
      const palette = uiColors[mode];
      for (const [fg, bg] of pairs) {
        const ratio = contrastRatio(palette[fg], palette[bg]);
        expect(
          ratio,
          `${mode} contrast ${fg}(${palette[fg]}) on ${bg}(${palette[bg]}) = ${ratio.toFixed(2)}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("enforces minimum field touch target (control.lg >= 48) and monotonic scales", () => {
    expect(controlNumbers.lg).toBeGreaterThanOrEqual(48);
    expect(controlNumbers.lg).toBe(48);
    expect(controlCss.lg).toBe(`${controlNumbers.lg}px`);
    expect(controlNumbers.sm).toBeLessThan(controlNumbers.md);
    expect(controlNumbers.md).toBeLessThan(controlNumbers.lg);

    const spacingVals = Object.values(spacingNumbers);
    for (let i = 1; i < spacingVals.length; i += 1) {
      expect(spacingVals[i]).toBeGreaterThan(spacingVals[i - 1]!);
    }
    for (const [key, num] of Object.entries(spacingNumbers)) {
      expect(spacingCss[key as keyof typeof spacingCss]).toBe(`${num}px`);
    }

    for (const [key, num] of Object.entries(radiusNumbers)) {
      expect(radiusCss[key as keyof typeof radiusCss]).toBe(`${num}px`);
    }

    expect(layout.formMaxWidth).toBeGreaterThan(0);
    expect(layout.contentMaxWidth).toBeGreaterThanOrEqual(layout.formMaxWidth);
    expect(borderWidth.focus).toBeGreaterThanOrEqual(2);
    expect(opacity.disabled).toBeLessThan(opacity.full);
    expect(duration.instant).toBeLessThan(duration.fast);
    expect(duration.fast).toBeLessThan(duration.normal);
  });

  it("locks official typography families (Manrope & JetBrains Mono) and metric parity with web theme", () => {
    expect(fontFamiliesBase.sans).toBe("Manrope");
    expect(fontFamiliesBase.mono).toBe("JetBrains Mono");
    expect(fontWeights).toEqual({
      regular: "400",
      medium: "500",
      semiBold: "600",
      bold: "700",
      extraBold: "800",
    });

    for (const [name, webStyle] of Object.entries(themeTypography)) {
      const canonical =
        typographyMetrics[name as keyof typeof typographyMetrics];
      expect(
        canonical,
        `missing canonical typography token: ${name}`,
      ).toBeDefined();
      expect(webStyle.fontSize).toBe(`${canonical.fontSize}px`);
      expect(webStyle.lineHeight).toBe(`${canonical.lineHeight}px`);
      expect(webStyle.fontWeight).toBe(canonical.fontWeight);
    }
  });

  it("keeps apps/web/src/app/globals.css semantic color variables synchronized with @vittkly/ui-tokens", () => {
    const cssPath = path.resolve(process.cwd(), "src/app/globals.css");
    const css = readFileSync(cssPath, "utf8");

    const lightBlock = css.match(
      /:root,\s*\[data-theme="light"\]\s*\{([^}]+)\}/,
    )?.[1];
    const darkBlock = css.match(
      /\.dark,\s*\[data-theme="dark"\]\s*\{([^}]+)\}/,
    )?.[1];
    expect(lightBlock).toBeDefined();
    expect(darkBlock).toBeDefined();

    const lightVars = parseCssVars(lightBlock!);
    const darkVars = parseCssVars(darkBlock!);

    const syncedTokens: Array<keyof typeof uiColors.light> = [
      "surface",
      "surfaceRaised",
      "surfaceSunken",
      "line",
      "lineStrong",
      "ink",
      "inkMuted",
      "vitta",
      "kleanly",
      "primary",
      "primaryHover",
      "onPrimary",
      "primaryInk",
      "primarySoft",
      "success",
      "onSuccess",
      "successInk",
      "successSoft",
      "warning",
      "onWarning",
      "warningInk",
      "warningSoft",
      "danger",
      "onDanger",
      "dangerInk",
      "dangerSoft",
      "focus",
      "tenantAccent",
      "onTenantAccent",
      "tenantAccentSoft",
      "heroFrom",
      "heroTo",
      "heroInk",
    ];

    for (const token of syncedTokens) {
      const cssVar = toKebabVar(token);
      expect(lightVars[cssVar]?.toUpperCase(), `light CSS var ${cssVar}`).toBe(
        uiColors.light[token].toUpperCase(),
      );
      expect(darkVars[cssVar]?.toUpperCase(), `dark CSS var ${cssVar}`).toBe(
        uiColors.dark[token].toUpperCase(),
      );
    }

    expect(lightVars["--control-lg"]).toBe(controlCss.lg);
  });

  it("defines valid canonical brand metadata and ships required public web brand assets on disk", () => {
    expect(brand.name).toBe("Vittkly");
    expect(brand.domains.production).toBe("https://vittkly.com");
    expect(brand.domains.app).toBe("https://app.vittkly.com");

    for (const [key, assetPath] of Object.entries(brand.assets)) {
      expect(
        assetPath.startsWith("/"),
        `brand.assets.${key} must start with "/"`,
      ).toBe(true);
    }

    const publicDir = path.resolve(process.cwd(), "public");
    // 100% of brand assets declared in @vittkly/ui-tokens must exist on disk
    for (const [key, assetPath] of Object.entries(brand.assets)) {
      expect(
        existsSync(path.join(publicDir, assetPath)),
        `missing public asset for brand.assets.${key}: ${assetPath}`,
      ).toBe(true);
    }
  });
});
