import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../../../../../../");
const MIGRATION_PATH = path.join(
  REPO_ROOT,
  "supabase/migrations/20261123000100_VIT-32_oauth_identidad_y_correo_corporativo.sql",
);
const DB_TYPES_PATH = path.join(
  REPO_ROOT,
  "packages/db-types/src/database.types.ts",
);

describe("Auditoría de migración VIT-32 (OAuth identidad, invitaciones y correo_corporativo)", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const normalizedSql = sql.toLowerCase();
  const dbTypes = fs.readFileSync(DB_TYPES_PATH, "utf8");

  it("mantiene transacción completa, delimitadores $$ balanceados y ausencia de DDL destructivo", () => {
    expect(normalizedSql).toContain("begin;");
    expect(normalizedSql).toContain("commit;");

    const dollarCount = (sql.match(/\$\$/g) ?? []).length;
    expect(dollarCount % 2).toBe(0);

    let depth = 0;
    for (const ch of sql) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      expect(depth).toBeGreaterThanOrEqual(0);
    }
    expect(depth).toBe(0);

    expect(normalizedSql).not.toMatch(/\bdrop\s+table\b/);
    expect(normalizedSql).not.toMatch(/\btruncate\b/);
    expect(normalizedSql).not.toMatch(/\bdelete\s+from\b/);
  });

  it("declara set search_path = public, pg_temp y revoca ejecución pública en todas las funciones SECURITY DEFINER", () => {
    expect(normalizedSql).toContain(
      "create or replace function public.crear_invitacion_empresa(",
    );
    expect(normalizedSql).toContain(
      "create or replace function public.mis_accesos()",
    );
    expect(normalizedSql).toContain(
      "create or replace function public.responder_invitacion(",
    );

    const searchPathMatches = normalizedSql.match(
      /security\s+definer[\s\S]*?set\s+search_path\s*=\s*public,\s*pg_temp/g,
    );
    expect(searchPathMatches).toHaveLength(3);

    expect(normalizedSql).toContain("from public, anon;");
    expect(normalizedSql).toContain(
      "revoke all on function public.mis_accesos() from public, anon;",
    );
    expect(normalizedSql).toContain(
      "revoke all on function public.responder_invitacion(uuid, boolean, text) from public, anon;",
    );
  });

  it("agrega correo_corporativo en membresias con constraint idempotente, RLS forzado y paridad en @vittkly/db-types", () => {
    expect(normalizedSql).toContain("alter table public.membresias");
    expect(normalizedSql).toContain(
      "add column if not exists correo_corporativo text",
    );
    expect(normalizedSql).toContain("membresias_correo_corporativo_check");
    expect(normalizedSql).toContain(
      "alter table public.membresias enable row level security;",
    );
    expect(normalizedSql).toContain(
      "alter table public.membresias force row level security;",
    );

    const membresiasSectionMatch = dbTypes.match(
      /membresias:\s*\{[\s\S]*?Relationships:/,
    );
    expect(membresiasSectionMatch).not.toBeNull();
    const membresiasBlock = membresiasSectionMatch![0];
    const occ = membresiasBlock.match(/correo_corporativo/g) ?? [];
    // Presente en Row, Insert y Update
    expect(occ.length).toBeGreaterThanOrEqual(3);
  });

  it("crear_invitacion_empresa ignora cuentas OAuth incompletas (sin documento, sin membresías ni cuentas)", () => {
    const fnStart = normalizedSql.indexOf(
      "create or replace function public.crear_invitacion_empresa",
    );
    const fnEnd = normalizedSql.indexOf(
      "create or replace function public.mis_accesos",
    );
    const fnBody = normalizedSql.slice(fnStart, fnEnd);

    expect(fnBody).toContain("u.tipo_documento is not null");
    expect(fnBody).toContain("u.numero_documento");
    expect(fnBody).toContain(
      "exists (select 1 from public.membresias m where m.usuario_id = u.id)",
    );
    expect(fnBody).toContain(
      "exists (select 1 from public.cuentas c where c.propietario_id = u.id",
    );
  });

  it("mis_accesos expone correo_corporativo, perfil_completo, tipo, correo_invitacion y conserva branding (logo_ruta, icono_menu_ruta, color_marca)", () => {
    const fnStart = normalizedSql.indexOf(
      "create or replace function public.mis_accesos",
    );
    const fnEnd = normalizedSql.indexOf(
      "create or replace function public.responder_invitacion",
    );
    const fnBody = normalizedSql.slice(fnStart, fnEnd);

    expect(fnBody).toContain("'correo_corporativo', m.correo_corporativo");
    expect(fnBody).toContain("'perfil_completo', v_perfil_completo");
    expect(fnBody).toContain("'tipo', i.tipo");
    expect(fnBody).toContain("'correo_invitacion'");
    expect(fnBody).toContain("'logo_ruta', e.logo_ruta");
    expect(fnBody).toContain("'icono_menu_ruta', e.icono_menu_ruta");
    expect(fnBody).toContain("'color_marca', e.color_marca");
  });

  it("responder_invitacion guarda correo_corporativo solo cuando difiere y protege los datos globales existentes de public.usuarios", () => {
    const fnStart = normalizedSql.indexOf(
      "create or replace function public.responder_invitacion",
    );
    const fnBody = normalizedSql.slice(fnStart);

    expect(fnBody).toContain("v_correo_corporativo");
    expect(fnBody).toContain("v_inv_correo <> v_correo");
    expect(fnBody).toContain(
      "u.tipo_documento is null or u.numero_documento is null",
    );
    expect(fnBody).toContain("usuario_id = coalesce(usuario_id, v_uid)");
    expect(fnBody).not.toMatch(
      /set\s+nombres\s*=|set\s+apellidos\s*=|set\s+correo\s*=/,
    );
  });
});
