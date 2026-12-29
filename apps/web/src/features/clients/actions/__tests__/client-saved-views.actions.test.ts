import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockResolveActiveOrganization = vi.fn();
const mockGetDashboardContext = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: (...args: unknown[]) =>
    mockResolveActiveOrganization(...args),
}));

vi.mock("@/features/dashboard/services/modules.service", () => ({
  getDashboardContext: (...args: unknown[]) => mockGetDashboardContext(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

import {
  createClientSavedViewAction,
  deleteClientSavedViewAction,
  listClientSavedViewsAction,
} from "../client-saved-views.actions";
import type { ClientSavedViewFilters } from "../../types/client-directory.types";

const VALID_VIEW_ID = "22222222-2222-4222-8222-222222222222";

const SAMPLE_FILTERS: ClientSavedViewFilters = {
  search: "lima",
  segmentTab: "vip",
  sortPreset: "totalPurchasedAmount:desc",
  advancedFilters: {
    originCode: "referido",
    phoneFilter: "with_phone",
    serviceFilter: "with_services",
    personTypeFilter: "empresa",
    districtFilter: "Miraflores",
    missingDataFilter: "all",
  },
};

function makeListQueryChain(result: { data: unknown; error: unknown }) {
  const order = vi.fn().mockResolvedValue(result);
  const eqUser = vi.fn().mockReturnValue({ order });
  const eqEmpresa = vi.fn().mockReturnValue({ eq: eqUser });
  const select = vi.fn().mockReturnValue({ eq: eqEmpresa });
  return { select, eqEmpresa, eqUser, order };
}

function makeInsertQueryChain(result: { data: unknown; error: unknown }) {
  const single = vi.fn().mockResolvedValue(result);
  const select = vi.fn().mockReturnValue({ single });
  const insert = vi.fn().mockReturnValue({ select });
  return { insert, select, single };
}

function makeDeleteQueryChain(result: { error: unknown }) {
  const eqUser = vi.fn().mockResolvedValue(result);
  const eqEmpresa = vi.fn().mockReturnValue({ eq: eqUser });
  const eqId = vi.fn().mockReturnValue({ eq: eqEmpresa });
  const del = vi.fn().mockReturnValue({ eq: eqId });
  return { del, eqId, eqEmpresa, eqUser };
}

describe("client-saved-views.actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1" },
    });
    mockGetDashboardContext.mockResolvedValue({
      allowedModules: ["clientes"],
      canAccessConfig: false,
    });
  });

  describe("listClientSavedViewsAction", () => {
    it("rechaza cuando no hay sesión o empresa activa", async () => {
      mockResolveActiveOrganization.mockResolvedValueOnce({
        userId: null,
        active: null,
      });

      const res = await listClientSavedViewsAction();
      expect(res).toEqual({
        ok: false,
        error: expect.stringContaining("empresa activa"),
      });
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("rechaza cuando el usuario no tiene permiso de clientes ni config", async () => {
      mockGetDashboardContext.mockResolvedValueOnce({
        allowedModules: [],
        canAccessConfig: false,
      });

      const res = await listClientSavedViewsAction();
      expect(res).toEqual({
        ok: false,
        error: "Sin permiso para gestionar vistas de clientes.",
      });
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("lista vistas filtrando por empresa_id y usuario_id y normaliza filtros", async () => {
      const chain = makeListQueryChain({
        data: [
          {
            id: VALID_VIEW_ID,
            nombre: "VIP Lima",
            filtros: { search: "lima", segmentTab: "vip" },
            creado_en: "2026-12-29T10:00:00.000Z",
          },
        ],
        error: null,
      });
      mockFrom.mockReturnValueOnce({ select: chain.select });

      const res = await listClientSavedViewsAction();
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.data).toEqual([
          {
            id: VALID_VIEW_ID,
            nombre: "VIP Lima",
            creadoEn: "2026-12-29T10:00:00.000Z",
            filtros: {
              search: "lima",
              segmentTab: "vip",
              sortPreset: "fullName:asc",
              advancedFilters: {
                originCode: "all",
                phoneFilter: "all",
                serviceFilter: "all",
                personTypeFilter: "all",
                districtFilter: "all",
                missingDataFilter: "all",
              },
            },
          },
        ]);
      }

      expect(mockFrom).toHaveBeenCalledWith("cliente_vistas_guardadas");
      expect(chain.eqEmpresa).toHaveBeenCalledWith("empresa_id", "emp-1");
      expect(chain.eqUser).toHaveBeenCalledWith("usuario_id", "user-1");
      expect(chain.order).toHaveBeenCalledWith("creado_en", {
        ascending: false,
      });
    });

    it("devuelve [] sin crashear si la tabla aún no existe (42P01 o PGRST205)", async () => {
      const chain42 = makeListQueryChain({
        data: null,
        error: { code: "42P01", message: "relation does not exist" },
      });
      mockFrom.mockReturnValueOnce({ select: chain42.select });
      expect(await listClientSavedViewsAction()).toEqual({
        ok: true,
        data: [],
      });

      const chainPgrst = makeListQueryChain({
        data: null,
        error: {
          code: "PGRST205",
          message:
            "Could not find the table 'public.cliente_vistas_guardadas' in the schema cache",
        },
      });
      mockFrom.mockReturnValueOnce({ select: chainPgrst.select });
      expect(await listClientSavedViewsAction()).toEqual({
        ok: true,
        data: [],
      });
    });
  });

  describe("createClientSavedViewAction", () => {
    it("rechaza nombre vacío o mayor a 40 caracteres", async () => {
      const empty = await createClientSavedViewAction({
        nombre: "   ",
        filtros: SAMPLE_FILTERS,
      });
      expect(empty.ok).toBe(false);
      expect(mockFrom).not.toHaveBeenCalled();

      const tooLong = await createClientSavedViewAction({
        nombre: "a".repeat(41),
        filtros: SAMPLE_FILTERS,
      });
      expect(tooLong.ok).toBe(false);
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("inserta vista con nombre recortado, empresa_id y usuario_id", async () => {
      const chain = makeInsertQueryChain({
        data: {
          id: VALID_VIEW_ID,
          nombre: "VIP Miraflores",
          filtros: SAMPLE_FILTERS,
          creado_en: "2026-12-29T11:00:00.000Z",
        },
        error: null,
      });
      mockFrom.mockReturnValueOnce({ insert: chain.insert });

      const res = await createClientSavedViewAction({
        nombre: "  VIP Miraflores  ",
        filtros: SAMPLE_FILTERS,
      });

      expect(res.ok).toBe(true);
      expect(chain.insert).toHaveBeenCalledWith({
        empresa_id: "emp-1",
        usuario_id: "user-1",
        nombre: "VIP Miraflores",
        filtros: SAMPLE_FILTERS,
      });
    });

    it("retorna error claro en español cuando falta la migración", async () => {
      const chain = makeInsertQueryChain({
        data: null,
        error: { code: "PGRST205", message: "schema cache" },
      });
      mockFrom.mockReturnValueOnce({ insert: chain.insert });

      const res = await createClientSavedViewAction({
        nombre: "Clientes sin teléfono",
        filtros: SAMPLE_FILTERS,
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain("migración");
        expect(res.error).toContain("cliente_vistas_guardadas");
      }
    });
  });

  describe("deleteClientSavedViewAction", () => {
    it("rechaza viewId inválido", async () => {
      const res = await deleteClientSavedViewAction("not-a-uuid");
      expect(res.ok).toBe(false);
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it("elimina aislando por id, empresa_id y usuario_id", async () => {
      const chain = makeDeleteQueryChain({ error: null });
      mockFrom.mockReturnValueOnce({ delete: chain.del });

      const res = await deleteClientSavedViewAction(VALID_VIEW_ID);
      expect(res).toEqual({ ok: true, data: { id: VALID_VIEW_ID } });
      expect(mockFrom).toHaveBeenCalledWith("cliente_vistas_guardadas");
      expect(chain.eqId).toHaveBeenCalledWith("id", VALID_VIEW_ID);
      expect(chain.eqEmpresa).toHaveBeenCalledWith("empresa_id", "emp-1");
      expect(chain.eqUser).toHaveBeenCalledWith("usuario_id", "user-1");
    });

    it("retorna error claro si falta la tabla al eliminar", async () => {
      const chain = makeDeleteQueryChain({
        error: { code: "42P01", message: "relation does not exist" },
      });
      mockFrom.mockReturnValueOnce({ delete: chain.del });

      const res = await deleteClientSavedViewAction(VALID_VIEW_ID);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error).toContain("cliente_vistas_guardadas");
      }
    });
  });
});
