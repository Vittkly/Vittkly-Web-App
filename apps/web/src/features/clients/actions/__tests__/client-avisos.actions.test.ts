import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRevalidatePath = vi.fn();
const mockResolveActiveOrganization = vi.fn();
const mockCanUserEditClients = vi.fn();
const mockGetBundle = vi.fn();
const mockFixPhone = vi.fn();
const mockFixOrigin = vi.fn();
const mockFixObsolete = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: (...args: unknown[]) =>
    mockResolveActiveOrganization(...args),
}));

vi.mock("../../services/clients.repository", () => ({
  canUserEditClients: (...args: unknown[]) => mockCanUserEditClients(...args),
}));

vi.mock("../../services/client-avisos.repository", () => ({
  getCrmAvisoQuickFixBundle: (...args: unknown[]) => mockGetBundle(...args),
  quickFixClientPhoneInDb: (...args: unknown[]) => mockFixPhone(...args),
  quickFixClientOriginInDb: (...args: unknown[]) => mockFixOrigin(...args),
  quickFixObsoleteCatalogValueInDb: (...args: unknown[]) =>
    mockFixObsolete(...args),
}));

import {
  loadCrmAvisoQuickFixAction,
  quickFixClientOriginAction,
  quickFixClientPhoneAction,
  quickFixObsoleteCatalogValueAction,
} from "../client-avisos.actions";

const VALID_CLIENT_ID = "11111111-1111-4111-8111-111111111111";

describe("client-avisos.actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1" },
    });
    mockCanUserEditClients.mockResolvedValue(true);
  });

  it("loadCrmAvisoQuickFixAction valida sesión y retorna bundle", async () => {
    mockResolveActiveOrganization.mockResolvedValueOnce({
      userId: null,
      active: null,
    });
    expect(await loadCrmAvisoQuickFixAction("crm_missing_phone")).toEqual({
      ok: false,
      error: expect.stringContaining("empresa activa"),
    });

    mockGetBundle.mockResolvedValueOnce({
      kind: "crm_missing_phone",
      title: "1 cliente activo sin celular válido",
      subtitle: "Completa...",
      canEdit: true,
      options: [],
      clients: [],
    });

    const res = await loadCrmAvisoQuickFixAction("crm_missing_phone");
    expect(res.ok).toBe(true);
    expect(mockGetBundle).toHaveBeenCalledWith(
      "emp-1",
      "crm_missing_phone",
      undefined,
    );
  });

  it("quickFixClientPhoneAction verifica permisos, valida celular y revalida rutas", async () => {
    mockCanUserEditClients.mockResolvedValueOnce(false);
    const denied = await quickFixClientPhoneAction({
      clienteId: VALID_CLIENT_ID,
      prefijo: "+51",
      numeroLocal: "987654321",
    });
    expect(denied.ok).toBe(false);
    expect(mockFixPhone).not.toHaveBeenCalled();

    const invalid = await quickFixClientPhoneAction({
      clienteId: VALID_CLIENT_ID,
      prefijo: "+51",
      numeroLocal: "014445555",
    });
    expect(invalid.ok).toBe(false);
    expect(mockFixPhone).not.toHaveBeenCalled();

    mockFixPhone.mockResolvedValueOnce({ ok: true, numero: "+51 987654321" });
    const ok = await quickFixClientPhoneAction({
      clienteId: VALID_CLIENT_ID,
      prefijo: "+51",
      numeroLocal: "987654321",
    });
    expect(ok).toEqual({ ok: true, numero: "+51 987654321" });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      `/dashboard/clientes/${VALID_CLIENT_ID}`,
    );
  });

  it("quickFixClientOriginAction verifica permisos, actualiza origen y revalida", async () => {
    mockFixOrigin.mockResolvedValueOnce({ ok: true, origen: "referido" });
    const res = await quickFixClientOriginAction({
      clienteId: VALID_CLIENT_ID,
      origenCodigo: "referido",
    });
    expect(res).toEqual({ ok: true, origen: "referido" });
    expect(mockFixOrigin).toHaveBeenCalledWith("emp-1", "user-1", {
      clienteId: VALID_CLIENT_ID,
      origenCodigo: "referido",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
  });

  it("quickFixObsoleteCatalogValueAction soporta lote y revalida", async () => {
    mockFixObsolete.mockResolvedValueOnce({ ok: true, updatedCount: 1 });
    const res = await quickFixObsoleteCatalogValueAction({
      catalogSection: "telefono",
      oldValue: "fax_antiguo",
      newValue: "celular",
      clienteIds: [VALID_CLIENT_ID],
    });
    expect(res).toEqual({ ok: true, updatedCount: 1 });
    expect(mockFixObsolete).toHaveBeenCalledWith("emp-1", "user-1", {
      catalogSection: "telefono",
      oldValue: "fax_antiguo",
      newValue: "celular",
      clienteIds: [VALID_CLIENT_ID],
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
  });
});
