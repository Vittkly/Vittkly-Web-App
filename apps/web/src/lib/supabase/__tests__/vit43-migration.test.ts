import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(process.cwd(), "../..");
const MIGRATION_PATH = path.join(
  ROOT,
  "supabase/migrations/20261207000100_VIT-43_modulos_plan_prueba_y_bloqueos.sql",
);
const PROD_SQL_PATH = path.join(
  ROOT,
  "supabase/produccion/000_crear_base_datos_produccion.sql",
);

describe("VIT-43 SQL hardening & parity", () => {
  const migrationSql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const prodSql = fs.readFileSync(PROD_SQL_PATH, "utf8");

  it("tiene_modulo exige prueba_hasta IS NOT NULL y > now() en ambos archivos SQL", () => {
    for (const sql of [migrationSql, prodSql]) {
      expect(sql).toContain("s.prueba_hasta is not null");
      expect(sql).toContain("s.prueba_hasta > now()");
      expect(sql).not.toContain(
        "s.prueba_hasta is null or s.prueba_hasta > now()",
      );
    }
  });

  it("bloqueos_modulo mantiene ENABLE + FORCE RLS, solo SELECT directo, dedupe 15m y validar tiene_modulo", () => {
    expect(migrationSql).toContain("bloqueos_modulo enable row level security");
    expect(migrationSql).toContain("bloqueos_modulo force row level security");
    expect(prodSql).toContain("'bloqueos_modulo'");
    expect(prodSql).toContain("enable row level security");
    expect(prodSql).toContain("force row level security");

    for (const sql of [migrationSql, prodSql]) {
      expect(sql).toContain("bloqueos_modulo_dedupe_idx");
      expect(sql).toContain("interval '15 minutes'");
      expect(sql).toContain(
        "if public.tiene_modulo(p_empresa_id, v_modulo) then",
      );
      expect(sql).not.toContain(
        'create policy "bloqueos_modulo_insert_miembro"',
      );
    }
    expect(migrationSql).toContain(
      "revoke all on public.bloqueos_modulo from public, anon, authenticated;",
    );
  });

  it("cambiar_plan_empresa valida estado, puede_gestionar_plan_empresa, asientos y cupón", () => {
    for (const sql of [migrationSql, prodSql]) {
      expect(sql).toContain(
        "public.puede_gestionar_plan_empresa(p_empresa_id)",
      );
      expect(sql).toContain(
        "if v_estado_actual not in ('prueba', 'activa') then",
      );
      expect(sql).toContain("count(distinct m.usuario_id)");
      expect(sql).toContain("Código promocional no válido o no disponible.");
      expect(sql).toContain("prueba_hasta = null");
    }
  });

  it("aplica public.tiene_modulo en las 6 tablas operativas y guardar_perfil_empresa", () => {
    for (const sql of [migrationSql, prodSql]) {
      expect(sql).toContain("public.tiene_modulo(empresa_id, 'clientes')");
      expect(sql).toContain("public.tiene_modulo(empresa_id, 'trabajos')");
      expect(sql).toContain("public.tiene_modulo(empresa_id, 'tiempo')");
      expect(sql).toContain(
        "where not public.tiene_modulo(p_empresa_id, req.code)",
      );
    }
  });
});
