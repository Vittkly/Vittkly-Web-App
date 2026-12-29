import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
  })),
}));

import { getDashboardAvisos } from "../services/avisos.service";

function mockOrdersQuery(result: {
  data: unknown[] | null;
  error: { message: string } | null;
}) {
  const mockNeq2 = vi.fn(async () => result);
  const mockNeq1 = vi.fn(() => ({ neq: mockNeq2 }));
  const mockEq = vi.fn(() => ({ neq: mockNeq1 }));
  const mockSelect = vi.fn(() => ({ eq: mockEq }));
  mockFrom.mockReturnValue({ select: mockSelect });
  return { mockSelect, mockEq, mockNeq1, mockNeq2 };
}

function mockCrmTables(tables: {
  clientes?: unknown[] | null;
  cliente_telefonos?: unknown[] | null;
  cliente_correos?: unknown[] | null;
  cliente_direcciones?: unknown[] | null;
  clientes_configuracion?: Record<string, unknown> | null;
}) {
  mockFrom.mockImplementation((table: string) => {
    if (table === "clientes_configuracion") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            is: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({
                data: tables.clientes_configuracion ?? null,
                error: null,
              })),
            })),
          })),
        })),
      };
    }

    const rows =
      table === "clientes"
        ? (tables.clientes ?? [])
        : table === "cliente_telefonos"
          ? (tables.cliente_telefonos ?? [])
          : table === "cliente_correos"
            ? (tables.cliente_correos ?? [])
            : table === "cliente_direcciones"
              ? (tables.cliente_direcciones ?? [])
              : [];

    return {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          is: vi.fn(async () => ({
            data: rows,
            error: null,
          })),
        })),
      })),
    };
  });
}

describe("getDashboardAvisos — VIT-47", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("no consulta ordenes_trabajo si ni trabajos ni calendario están en allowedModules", async () => {
    mockCrmTables({ clientes: [] });
    const res = await getDashboardAvisos("emp-1", ["dashboard", "clientes"]);
    expect(res).toEqual([]);
    const queriedTables = mockFrom.mock.calls.map((c) => c[0]);
    expect(queriedTables).not.toContain("ordenes_trabajo");
  });

  it("no consulta tablas de clientes si clientes no está en allowedModules", async () => {
    mockOrdersQuery({ data: [], error: null });
    const res = await getDashboardAvisos("emp-1", ["trabajos"]);
    expect(res).toEqual([]);
    const queriedTables = mockFrom.mock.calls.map((c) => c[0]);
    expect(queriedTables).toEqual(["ordenes_trabajo"]);
  });

  it("retorna [] cuando no hay órdenes pendientes o cuando falla la consulta", async () => {
    mockOrdersQuery({ data: [], error: null });
    expect(await getDashboardAvisos("emp-1", ["trabajos"])).toEqual([]);

    mockOrdersQuery({ data: null, error: { message: "RLS denied" } });
    expect(await getDashboardAvisos("emp-1", ["calendario"])).toEqual([]);
  });

  it("clasifica órdenes vencidas (urgent), por programar (warning) y programadas hoy (info)", async () => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    mockOrdersQuery({
      data: [
        {
          id: "ot-1",
          codigo: "OT-001",
          titulo: "Limpieza Surco",
          estado: "programada",
          fecha_programada: "2020-01-01",
          hora_inicio_estimada: "09:00:00",
        },
        {
          id: "ot-2",
          codigo: "OT-002",
          titulo: "Fumigación Miraflores",
          estado: "pendiente",
          fecha_programada: todayStr,
          hora_inicio_estimada: null,
        },
        {
          id: "ot-3",
          codigo: "OT-003",
          titulo: "Mantenimiento San Borja",
          estado: "programada",
          fecha_programada: todayStr,
          hora_inicio_estimada: "14:30:00",
        },
      ],
      error: null,
    });

    const res = await getDashboardAvisos("emp-1", ["trabajos", "calendario"]);
    expect(res).toHaveLength(3);

    expect(res[0]).toMatchObject({
      id: "trabajos-vencidos-1-OT-001",
      moduleCode: "trabajos",
      moduleLabel: "TRABAJOS",
      severity: "urgent",
      count: 1,
      href: "/dashboard/trabajos",
    });

    expect(res[1]).toMatchObject({
      id: "trabajos-por-programar-1-OT-002",
      moduleCode: "trabajos",
      moduleLabel: "TRABAJOS",
      severity: "warning",
      count: 1,
      href: "/dashboard/trabajos",
    });

    expect(res[2]).toMatchObject({
      id: "agenda-hoy-1-OT-003",
      moduleCode: "calendario",
      moduleLabel: "AGENDA",
      severity: "info",
      count: 1,
      href: "/dashboard/calendario",
    });
    expect(res[2].description).toContain("14:30");
  });

  it("genera avisos CRM & CLIENTES: sin celular, sin origen, catálogo obsoleto y en riesgo", async () => {
    mockCrmTables({
      clientes: [
        {
          id: "c-1",
          nombre_completo: "Ana Pérez",
          activo: true,
          telefono: "014445555",
          documento_tipo: "dni",
          origen: "",
          segmento_manual: null,
          segmento_calculado: "en_riesgo",
        },
        {
          id: "c-2",
          nombre_completo: "Luis Torres",
          activo: true,
          telefono: "+51987654321",
          documento_tipo: "dni",
          origen: "instagram_legacy",
          segmento_manual: null,
          segmento_calculado: "nuevo",
        },
      ],
      cliente_telefonos: [
        {
          cliente_id: "c-2",
          numero: "+51987654321",
          tipo: "fax_antiguo",
        },
      ],
      cliente_correos: [],
      cliente_direcciones: [],
      clientes_configuracion: {
        tipos_telefono: [
          { codigo: "celular", nombre: "Celular", orden: 1, activo: true },
          {
            codigo: "fax_antiguo",
            nombre: "Fax Antiguo",
            orden: 2,
            activo: false,
          },
        ],
        origenes_cliente: [
          { codigo: "referido", nombre: "Referido", orden: 1, activo: true },
        ],
      },
    });

    const res = await getDashboardAvisos("emp-1", ["clientes"]);

    const missingPhone = res.find((a) => a.actionKind === "crm_missing_phone");
    expect(missingPhone).toMatchObject({
      moduleCode: "clientes",
      moduleLabel: "CRM & CLIENTES",
      severity: "info",
      count: 1,
      title: "1 cliente activo sin celular válido",
    });

    const missingOrigin = res.find(
      (a) => a.actionKind === "crm_missing_origin",
    );
    expect(missingOrigin).toMatchObject({
      moduleCode: "clientes",
      moduleLabel: "CRM & CLIENTES",
      severity: "info",
      count: 1,
      title: "1 cliente sin origen",
    });

    const obsoletePhone = res.find(
      (a) =>
        a.actionKind === "crm_obsolete_catalog" &&
        a.meta?.catalogSection === "telefono",
    );
    expect(obsoletePhone).toMatchObject({
      severity: "warning",
      count: 1,
      meta: {
        catalogSection: "telefono",
        obsoleteValue: "fax_antiguo",
        obsoleteLabel: "Fax Antiguo",
      },
    });

    const obsoleteOrigin = res.find(
      (a) =>
        a.actionKind === "crm_obsolete_catalog" &&
        a.meta?.catalogSection === "origen",
    );
    expect(obsoleteOrigin).toMatchObject({
      severity: "warning",
      count: 1,
      meta: {
        catalogSection: "origen",
        obsoleteValue: "instagram_legacy",
      },
    });

    const atRisk = res.find((a) => a.actionKind === "crm_at_risk");
    expect(atRisk).toMatchObject({
      moduleCode: "clientes",
      moduleLabel: "CRM & CLIENTES",
      severity: "warning",
      count: 1,
      title: "1 cliente en riesgo",
    });
  });
});
