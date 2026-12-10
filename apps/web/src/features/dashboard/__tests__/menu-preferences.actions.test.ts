import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    from: mockFrom,
  })),
}));

import { saveMenuPreferencesAction } from "../actions/menu-preferences.actions";

describe("saveMenuPreferencesAction — VIT-46", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rechaza entrada vacía, claves raíz extra o claves de grupo inválidas mediante Zod .strict()", async () => {
    const emptyRes = await saveMenuPreferencesAction({});
    expect(emptyRes.ok).toBe(false);
    expect(mockGetUser).not.toHaveBeenCalled();

    const invalidGroupRes = await saveMenuPreferencesAction({
      gruposAbiertos: { invalido: true } as unknown as Record<string, boolean>,
    });
    expect(invalidGroupRes.ok).toBe(false);
    expect(mockGetUser).not.toHaveBeenCalled();

    const extraRootKeyRes = await saveMenuPreferencesAction({
      menuContraido: true,
      usuario_id: "forged-user",
    } as unknown as { menuContraido: boolean });
    expect(extraRootKeyRes.ok).toBe(false);
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it("retorna error si el usuario no está autenticado", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: null,
    });

    const res = await saveMenuPreferencesAction({ menuContraido: true });
    expect(res).toEqual({ ok: false, error: "Sesión no válida." });
  });

  it("retorna ok:false sin lanzar excepción si falla la lectura previa", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-123" } },
      error: null,
    });

    mockFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: null,
            error: { message: "Read failure" },
          }),
        }),
      }),
    }));

    const res = await saveMenuPreferencesAction({ menuContraido: true });
    expect(res).toEqual({
      ok: false,
      error: "No se pudieron leer las preferencias actuales.",
    });
  });

  it("retorna ok:false sin lanzar excepción si falla el upsert", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-123" } },
      error: null,
    });

    mockFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { menu_contraido: false, grupos_abiertos: {} },
            error: null,
          }),
        }),
      }),
      upsert: async () => ({ error: { message: "RLS denied" } }),
    }));

    const res = await saveMenuPreferencesAction({ menuContraido: true });
    expect(res).toEqual({
      ok: false,
      error: "No se pudieron guardar las preferencias del menú.",
    });
  });

  it("combina preferencias existentes y ejecuta upsert usando usuario_id de auth.getUser", async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: "user-123" } },
      error: null,
    });

    const mockUpsert = vi.fn(async () => ({ error: null }));
    mockFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              menu_contraido: false,
              grupos_abiertos: { ventas: true },
            },
            error: null,
          }),
        }),
      }),
      upsert: mockUpsert,
    }));

    const res = await saveMenuPreferencesAction({
      menuContraido: true,
      gruposAbiertos: { finanzas: true },
    });

    expect(res).toEqual({ ok: true });
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(mockUpsert).toHaveBeenCalledWith(
      {
        usuario_id: "user-123",
        menu_contraido: true,
        grupos_abiertos: { ventas: true, finanzas: true },
        actualizado_en: expect.any(String),
      },
      { onConflict: "usuario_id" },
    );
  });
});
