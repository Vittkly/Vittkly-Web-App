import { beforeEach, describe, expect, it, vi } from "vitest";

const mockResolveActiveOrganization = vi.fn();
const mockCanUserEditClients = vi.fn();
const mockMergeDuplicateClientsInDb = vi.fn();
const mockRevalidatePath = vi.fn();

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

vi.mock("../../services/client-duplicates.repository", () => ({
  mergeDuplicateClientsInDb: (...args: unknown[]) =>
    mockMergeDuplicateClientsInDb(...args),
}));

import { mergeDuplicateClientsAction } from "../client-duplicates.actions";

const KEEP_ID = "11111111-1111-4111-8111-111111111111";
const DUP_ID_1 = "22222222-2222-4222-8222-222222222222";
const DUP_ID_2 = "33333333-3333-4333-8333-333333333333";

describe("client-duplicates.actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: null,
      active: null,
    });

    const result = await mergeDuplicateClientsAction({
      keepClientId: KEEP_ID,
      duplicateClientIds: [DUP_ID_1],
    });

    expect(result.ok).toBe(false);
    expect(mockCanUserEditClients).not.toHaveBeenCalled();
    expect(mockMergeDuplicateClientsInDb).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("rejects users without canUserEditClients permission", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Vittkly" },
    });
    mockCanUserEditClients.mockResolvedValue(false);

    const result = await mergeDuplicateClientsAction({
      keepClientId: KEEP_ID,
      duplicateClientIds: [DUP_ID_1],
    });

    expect(result.ok).toBe(false);
    expect(mockCanUserEditClients).toHaveBeenCalledWith("emp-1");
    expect(mockMergeDuplicateClientsInDb).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("rejects invalid UUID inputs", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Vittkly" },
    });
    mockCanUserEditClients.mockResolvedValue(true);

    const badKeep = await mergeDuplicateClientsAction({
      keepClientId: "not-a-uuid",
      duplicateClientIds: [DUP_ID_1],
    });
    expect(badKeep.ok).toBe(false);

    const emptyDups = await mergeDuplicateClientsAction({
      keepClientId: KEEP_ID,
      duplicateClientIds: [],
    });
    expect(emptyDups.ok).toBe(false);

    const badDup = await mergeDuplicateClientsAction({
      keepClientId: KEEP_ID,
      duplicateClientIds: [DUP_ID_1, "invalid"],
    });
    expect(badDup.ok).toBe(false);

    expect(mockMergeDuplicateClientsInDb).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it("merges duplicate clients and revalidates /dashboard/clientes and /dashboard", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Vittkly" },
    });
    mockCanUserEditClients.mockResolvedValue(true);
    mockMergeDuplicateClientsInDb.mockResolvedValue({
      ok: true,
      mergedCount: 2,
    });

    const result = await mergeDuplicateClientsAction({
      keepClientId: KEEP_ID,
      duplicateClientIds: [DUP_ID_1, DUP_ID_2],
    });

    expect(result).toEqual({ ok: true, mergedCount: 2 });
    expect(mockMergeDuplicateClientsInDb).toHaveBeenCalledWith(
      "emp-1",
      "user-1",
      KEEP_ID,
      [DUP_ID_1, DUP_ID_2],
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("returns repository error without revalidating", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Vittkly" },
    });
    mockCanUserEditClients.mockResolvedValue(true);
    mockMergeDuplicateClientsInDb.mockResolvedValue({
      ok: false,
      error: "El cliente principal no existe o ya fue eliminado.",
    });

    const result = await mergeDuplicateClientsAction({
      keepClientId: KEEP_ID,
      duplicateClientIds: [DUP_ID_1],
    });

    expect(result).toEqual({
      ok: false,
      error: "El cliente principal no existe o ya fue eliminado.",
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
