// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { CANONICAL_MODULES } from "@vittkly/shared";
import { describe, expect, it } from "vitest";

function findRepoRoot(): string {
  let current = process.cwd();
  for (let i = 0; i < 8; i++) {
    if (
      fs.existsSync(path.join(current, "turbo.json")) &&
      fs.existsSync(path.join(current, "supabase", "migrations"))
    ) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error("Could not locate monorepo root");
}

function stripSqlCommentsAndLiterals(sql: string): {
  unquotedSql: string;
  dollarDelimiterCount: number;
  parenBalance: number;
} {
  let i = 0;
  let dollarDelimiterCount = 0;
  let inDollarQuote = false;
  let inSingleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;
  let parenBalance = 0;
  const out: string[] = [];

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1] ?? "";

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        out.push("\n");
      }
      i++;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 2;
      } else {
        i++;
      }
      continue;
    }
    if (inSingleQuote) {
      if (ch === "'" && next === "'") {
        i += 2;
      } else if (ch === "'") {
        inSingleQuote = false;
        i++;
      } else {
        i++;
      }
      continue;
    }
    if (ch === "-" && next === "-") {
      inLineComment = true;
      i += 2;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 2;
      continue;
    }
    if (ch === "$" && next === "$") {
      dollarDelimiterCount++;
      inDollarQuote = !inDollarQuote;
      out.push("$$");
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingleQuote = true;
      i++;
      continue;
    }
    if (ch === "(") parenBalance++;
    if (ch === ")") {
      parenBalance--;
      if (parenBalance < 0) {
        return {
          unquotedSql: out.join(""),
          dollarDelimiterCount,
          parenBalance,
        };
      }
    }
    if (!inDollarQuote) {
      out.push(ch);
    }
    i++;
  }

  return {
    unquotedSql: out.join(""),
    dollarDelimiterCount,
    parenBalance,
  };
}

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function extractPolicyStatement(sql: string, policyName: string): string {
  const escaped = policyName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = sql.match(
    new RegExp(`create\\s+policy\\s+"${escaped}"[\\s\\S]*?;`, "i"),
  );
  if (!match) {
    throw new Error(`Policy "${policyName}" not found`);
  }
  return match[0];
}

const repoRoot = findRepoRoot();
const migrationsDir = path.join(repoRoot, "supabase", "migrations");
const vit104Sql = fs.readFileSync(
  path.join(migrationsDir, "20261226000100_VIT-104_tablas_base_etapa1.sql"),
  "utf8",
);
const vit46Sql = fs.readFileSync(
  path.join(
    migrationsDir,
    "20261210000100_VIT-46_menu_modulos_y_preferencias.sql",
  ),
  "utf8",
);

const VIT104_NEW_TABLES = [
  "clientes_configuracion",
  "cliente_telefonos",
  "cliente_correos",
  "cliente_direcciones",
  "cliente_sedes",
  "contratos",
  "servicios_tarifario",
  "cotizaciones",
  "cotizacion_items",
] as const;

const VIT104_TENANT_POLICIES_TABLES = [
  "clientes",
  ...VIT104_NEW_TABLES,
] as const;

const VIT104_SECURITY_DEFINER_FNS = [
  "inicializar_configuracion_clientes_empresa",
  "cliente_pertenece_empresa",
  "direccion_pertenece_empresa",
  "sede_pertenece_empresa",
  "contrato_pertenece_empresa",
  "servicio_pertenece_empresa",
  "cotizacion_pertenece_empresa",
] as const;

describe("Seguridad SQL y RLS — VIT-104 (Tablas base Etapa 1)", () => {
  it("mantiene transacción válida, delimitadores $$ y paréntesis balanceados sin DDL destructivo ni políticas true", () => {
    const normalized = vit104Sql.toLowerCase();
    expect(normalized).toContain("begin;");
    expect(normalized).toContain("commit;");

    const analysis = stripSqlCommentsAndLiterals(vit104Sql);
    expect(analysis.dollarDelimiterCount % 2).toBe(0);
    expect(analysis.dollarDelimiterCount).toBeGreaterThanOrEqual(20);
    expect(analysis.parenBalance).toBe(0);

    expect(analysis.unquotedSql).not.toMatch(/\bdrop\s+table\b/i);
    expect(analysis.unquotedSql).not.toMatch(/\btruncate\b/i);
    expect(analysis.unquotedSql).not.toMatch(/using\s*\(\s*true\s*\)/i);
    expect(analysis.unquotedSql).not.toMatch(/with\s+check\s*\(\s*true\s*\)/i);
  });

  it("habilita ENABLE + FORCE RLS, revoca public/anon y define empresa_id + índice + triggers en las 9 tablas nuevas", () => {
    for (const table of VIT104_NEW_TABLES) {
      expect(vit104Sql).toMatch(
        new RegExp(
          `alter\\s+table\\s+public\\.${table}\\s+enable\\s+row\\s+level\\s+security`,
          "i",
        ),
      );
      expect(vit104Sql).toMatch(
        new RegExp(
          `alter\\s+table\\s+public\\.${table}\\s+force\\s+row\\s+level\\s+security`,
          "i",
        ),
      );
      expect(vit104Sql).toMatch(
        new RegExp(
          `create\\s+table\\s+if\\s+not\\s+exists\\s+public\\.${table}[\\s\\S]*?empresa_id\\s+uuid\\s+not\\s+null\\s+references\\s+public\\.empresas\\(id\\)`,
          "i",
        ),
      );
      expect(vit104Sql).toMatch(
        new RegExp(
          `create\\s+index\\s+if\\s+not\\s+exists\\s+${table}_empresa_idx\\s+on\\s+public\\.${table}\\s*\\(\\s*empresa_id\\s*\\)`,
          "i",
        ),
      );
      expect(vit104Sql).toMatch(
        new RegExp(
          `create\\s+trigger\\s+tocar_${table}\\s+before\\s+update\\s+on\\s+public\\.${table}`,
          "i",
        ),
      );
      expect(vit104Sql).toMatch(
        new RegExp(
          `create\\s+trigger\\s+auditar\\s+after\\s+insert\\s+or\\s+update\\s+or\\s+delete\\s+on\\s+public\\.${table}`,
          "i",
        ),
      );
    }

    expect(vit104Sql).toMatch(
      /revoke\s+all\s+on\s+table[\s\S]*?public\.cotizacion_items\s+from\s+public,\s*anon;/i,
    );
  });

  it("descompone políticas atómicas (SELECT/INSERT/UPDATE/DELETE) con aislamiento empresa_id y WITH CHECK", () => {
    for (const table of VIT104_TENANT_POLICIES_TABLES) {
      const selectSql = extractPolicyStatement(vit104Sql, `${table}_select`);
      const insertSql = extractPolicyStatement(vit104Sql, `${table}_insert`);
      const updateSql = extractPolicyStatement(vit104Sql, `${table}_update`);
      const deleteSql = extractPolicyStatement(vit104Sql, `${table}_delete`);

      expect(selectSql).toMatch(/for\s+select\s+to\s+authenticated/i);
      expect(selectSql).toMatch(/empresa_id/i);

      expect(insertSql).toMatch(/for\s+insert\s+to\s+authenticated/i);
      expect(insertSql).toMatch(/with\s+check\s*\(/i);
      expect(insertSql).toMatch(/empresa_id/i);

      expect(updateSql).toMatch(/for\s+update\s+to\s+authenticated/i);
      expect(updateSql).toMatch(/using\s*\(/i);
      expect(updateSql).toMatch(/with\s+check\s*\(/i);
      expect(updateSql).toMatch(/empresa_id/i);

      expect(deleteSql).toMatch(/for\s+delete\s+to\s+authenticated/i);
      expect(deleteSql).toMatch(/empresa_id/i);
    }
  });

  it("blinda integridad cross-tenant en FKs de tablas hijas y ordenes_trabajo y fija search_path en todas las funciones SECURITY DEFINER", () => {
    for (const fn of VIT104_SECURITY_DEFINER_FNS) {
      const match = vit104Sql.match(
        new RegExp(
          `create\\s+or\\s+replace\\s+function\\s+public\\.${fn}\\s*\\([\\s\\S]*?as\\s+\\$\\$`,
          "i",
        ),
      );
      expect(match).not.toBeNull();
      expect(match![0]).toMatch(/security\s+definer/i);
      expect(match![0]).toMatch(/set\s+search_path\s*=\s*public,\s*pg_temp/i);
      expect(vit104Sql).toMatch(
        new RegExp(
          `revoke\\s+all\\s+on\\s+function\\s+public\\.${fn}\\([^)]*\\)\\s+from\\s+public,\\s*anon`,
          "i",
        ),
      );
    }

    const otInsert = extractPolicyStatement(
      vit104Sql,
      "ordenes_trabajo_insert",
    );
    const otUpdate = extractPolicyStatement(
      vit104Sql,
      "ordenes_trabajo_update",
    );
    for (const helper of [
      "cliente_pertenece_empresa",
      "cotizacion_pertenece_empresa",
      "sede_pertenece_empresa",
      "direccion_pertenece_empresa",
      "contrato_pertenece_empresa",
    ]) {
      expect(otInsert).toContain(`public.${helper}(`);
      expect(otUpdate).toContain(`public.${helper}(`);
    }

    expect(vit104Sql).toMatch(
      /create\s+unique\s+index\s+if\s+not\s+exists\s+clientes_empresa_doc_unico_uq[\s\S]*?where\s+documento_numero_normalizado\s+is\s+not\s+null\s+and\s+eliminado_en\s+is\s+null/i,
    );
  });
});

describe("Seguridad SQL y RLS — VIT-46 (Menú de módulos y preferencias_usuario)", () => {
  it("mantiene sintaxis balanceada sin DDL destructivo ni políticas true", () => {
    const normalized = vit46Sql.toLowerCase();
    expect(normalized).toContain("begin;");
    expect(normalized).toContain("commit;");

    const analysis = stripSqlCommentsAndLiterals(vit46Sql);
    expect(analysis.dollarDelimiterCount % 2).toBe(0);
    expect(analysis.parenBalance).toBe(0);
    expect(analysis.unquotedSql).not.toMatch(/\bdrop\s+table\b/i);
    expect(analysis.unquotedSql).not.toMatch(/\btruncate\b/i);
    expect(analysis.unquotedSql).not.toMatch(/using\s*\(\s*true\s*\)/i);
    expect(analysis.unquotedSql).not.toMatch(/with\s+check\s*\(\s*true\s*\)/i);
  });

  it("protege public.preferencias_usuario con ENABLE + FORCE RLS y 4 políticas atómicas scoped a auth.uid()", () => {
    expect(vit46Sql).toMatch(
      /revoke\s+all\s+on\s+public\.preferencias_usuario\s+from\s+public,\s*anon/i,
    );
    expect(vit46Sql).toMatch(
      /alter\s+table\s+public\.preferencias_usuario\s+enable\s+row\s+level\s+security/i,
    );
    expect(vit46Sql).toMatch(
      /alter\s+table\s+public\.preferencias_usuario\s+force\s+row\s+level\s+security/i,
    );

    const selectSql = extractPolicyStatement(
      vit46Sql,
      "preferencias_usuario_select_own",
    );
    const insertSql = extractPolicyStatement(
      vit46Sql,
      "preferencias_usuario_insert_own",
    );
    const updateSql = extractPolicyStatement(
      vit46Sql,
      "preferencias_usuario_update_own",
    );
    const deleteSql = extractPolicyStatement(
      vit46Sql,
      "preferencias_usuario_delete_own",
    );

    expect(selectSql).toMatch(/for\s+select\s+to\s+authenticated/i);
    expect(selectSql).toMatch(
      /usuario_id\s*=\s*\(\s*select\s+auth\.uid\(\)\)/i,
    );

    expect(insertSql).toMatch(/for\s+insert\s+to\s+authenticated/i);
    expect(insertSql).toMatch(
      /with\s+check\s*\(\s*usuario_id\s*=\s*\(\s*select\s+auth\.uid\(\)\)\s*\)/i,
    );

    expect(updateSql).toMatch(/for\s+update\s+to\s+authenticated/i);
    expect(updateSql).toMatch(/using\s*\(/i);
    expect(updateSql).toMatch(
      /with\s+check\s*\(\s*usuario_id\s*=\s*\(\s*select\s+auth\.uid\(\)\)\s*\)/i,
    );

    expect(deleteSql).toMatch(/for\s+delete\s+to\s+authenticated/i);
    expect(deleteSql).toMatch(
      /usuario_id\s*=\s*\(\s*select\s+auth\.uid\(\)\)/i,
    );
  });

  it("sincroniza todos los módulos canónicos y mapea los 4 nuevos módulos Pronto en permisos y plan_modulos", () => {
    for (const mod of CANONICAL_MODULES) {
      expect(vit46Sql).toContain(`'${mod.code}'`);
    }
    expect(vit46Sql).toContain("'configuraciones'");

    for (const pronto of [
      "contratos",
      "ocurrencias",
      "calidad",
      "valorizaciones",
    ]) {
      expect(vit46Sql).toMatch(new RegExp(`'${pronto}'`, "i"));
      expect(vit46Sql).toMatch(
        new RegExp(`where\\s+m\\.codigo\\s+in\\s*\\([^)]*'${pronto}'`, "i"),
      );
    }
  });
});

describe("Guardias arquitectónicos del monorepo (AppSec & Patrón Repositorio)", () => {
  it("restringe SUPABASE_SERVICE_ROLE_KEY exclusivamente a apps/web/src/lib/supabase/admin.ts protegido con server-only", () => {
    const adminPath = path.join(
      repoRoot,
      "apps",
      "web",
      "src",
      "lib",
      "supabase",
      "admin.ts",
    );
    const adminContent = fs.readFileSync(adminPath, "utf8");
    expect(adminContent).toMatch(/import\s+["']server-only["']/);
    expect(adminContent).toContain("SUPABASE_SERVICE_ROLE_KEY");

    const roots = [
      path.join(repoRoot, "apps", "web", "src"),
      path.join(repoRoot, "apps", "mobile", "src"),
      path.join(repoRoot, "packages"),
    ];

    const offenders: string[] = [];
    for (const root of roots) {
      for (const file of collectSourceFiles(root)) {
        if (path.resolve(file) === path.resolve(adminPath)) continue;
        const content = fs.readFileSync(file, "utf8");
        if (content.includes("SUPABASE_SERVICE_ROLE_KEY")) {
          offenders.push(path.relative(repoRoot, file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("impide importar @supabase/* directamente desde apps/web/src/app o apps/web/src/components", () => {
    const uiDirs = [
      path.join(repoRoot, "apps", "web", "src", "app"),
      path.join(repoRoot, "apps", "web", "src", "components"),
    ];

    const offenders: string[] = [];
    for (const dir of uiDirs) {
      for (const file of collectSourceFiles(dir)) {
        const content = fs.readFileSync(file, "utf8");
        if (/from\s+["']@supabase\//.test(content)) {
          offenders.push(path.relative(repoRoot, file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("impide importaciones cruzadas desde apps/web hacia apps/mobile", () => {
    const webSrc = path.join(repoRoot, "apps", "web", "src");
    const offenders: string[] = [];
    for (const file of collectSourceFiles(webSrc)) {
      const content = fs.readFileSync(file, "utf8");
      if (/from\s+["'][^"']*apps\/mobile/.test(content)) {
        offenders.push(path.relative(repoRoot, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
