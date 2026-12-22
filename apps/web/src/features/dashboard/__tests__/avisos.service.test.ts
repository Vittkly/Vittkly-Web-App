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

describe("getDashboardAvisos — VIT-47", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("no consulta ordenes_trabajo si ni trabajos ni calendario están en allowedModules", async () => {
    const res = await getDashboardAvisos("emp-1", ["dashboard", "clientes"]);
    expect(res).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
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
});
