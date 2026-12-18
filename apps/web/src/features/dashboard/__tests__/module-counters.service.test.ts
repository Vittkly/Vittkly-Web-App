import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
  })),
}));

import { getModuleCounters } from "../services/module-counters.service";

describe("getModuleCounters — VIT-46", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("no consulta si 'trabajos' no está en allowedModules", async () => {
    const res = await getModuleCounters("emp-1", ["dashboard", "clientes"]);
    expect(res).toEqual({});
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it("consulta ordenes_trabajo con empresa_id y estados pendientes exactos y retorna count > 0", async () => {
    const mockIn = vi.fn(async () => ({ count: 4, error: null }));
    const mockEq = vi.fn(() => ({ in: mockIn }));
    const mockSelect = vi.fn(() => ({ eq: mockEq }));
    mockFrom.mockReturnValue({ select: mockSelect });

    const res = await getModuleCounters("emp-1", ["dashboard", "trabajos"]);
    expect(res).toEqual({ trabajos: 4 });
    expect(mockFrom).toHaveBeenCalledWith("ordenes_trabajo");
    expect(mockSelect).toHaveBeenCalledWith("id", {
      count: "exact",
      head: true,
    });
    expect(mockEq).toHaveBeenCalledWith("empresa_id", "emp-1");
    expect(mockIn).toHaveBeenCalledWith("estado", [
      "programada",
      "en_ruta",
      "en_curso",
    ]);
  });

  it("omite trabajos cuando count es 0 o si la consulta falla", async () => {
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          in: async () => ({ count: 0, error: null }),
        }),
      }),
    });
    expect(await getModuleCounters("emp-1", ["trabajos"])).toEqual({});

    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          in: async () => ({ count: null, error: { message: "RLS error" } }),
        }),
      }),
    });
    expect(await getModuleCounters("emp-1", ["trabajos"])).toEqual({});
  });
});
