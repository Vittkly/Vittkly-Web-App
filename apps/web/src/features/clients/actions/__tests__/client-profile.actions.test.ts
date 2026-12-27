import { beforeEach, describe, expect, it, vi } from "vitest";

const mockResolveActiveOrganization = vi.fn();
const mockGetDashboardContext = vi.fn();
const mockUpdateClientManualSegment = vi.fn();
const mockRecalculateCompanyClientSegments = vi.fn();
const mockRevalidatePath = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: (...args: unknown[]) =>
    mockResolveActiveOrganization(...args),
}));

vi.mock("@/features/dashboard/services/modules.service", () => ({
  getDashboardContext: (...args: unknown[]) => mockGetDashboardContext(...args),
}));

vi.mock("../../services/clients.repository", () => ({
  updateClientManualSegment: (...args: unknown[]) =>
    mockUpdateClientManualSegment(...args),
  recalculateCompanyClientSegments: (...args: unknown[]) =>
    mockRecalculateCompanyClientSegments(...args),
}));

import {
  recalculateClientSegmentsAction,
  updateClientManualSegmentAction,
} from "../client-profile.actions";

const VALID_CLIENT_ID = "11111111-1111-4111-8111-111111111111";

describe("client-profile.actions (VIT-108)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with UNAUTHORIZED", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: null,
      active: null,
    });

    const result = await updateClientManualSegmentAction({
      clientId: VALID_CLIENT_ID,
      segmentoManual: "vip",
    });

    expect(result).toMatchObject({ ok: false, code: "UNAUTHORIZED" });
    expect(mockUpdateClientManualSegment).not.toHaveBeenCalled();
  });

  it("rejects users without clientes module access with FORBIDDEN", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Empresa" },
    });
    mockGetDashboardContext.mockResolvedValue({
      canAccessConfig: false,
      allowedModules: ["dashboard"],
    });

    const result = await updateClientManualSegmentAction({
      clientId: VALID_CLIENT_ID,
      segmentoManual: "vip",
    });

    expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(mockUpdateClientManualSegment).not.toHaveBeenCalled();
  });

  it("validates UUID and returns VALIDATION_ERROR on invalid clientId", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Empresa" },
    });
    mockGetDashboardContext.mockResolvedValue({
      canAccessConfig: false,
      allowedModules: ["clientes"],
    });

    const result = await updateClientManualSegmentAction({
      clientId: "not-a-uuid",
      segmentoManual: "vip",
    });

    expect(result).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
    expect(mockUpdateClientManualSegment).not.toHaveBeenCalled();
  });

  it("updates manual segment and revalidates directory + profile paths", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Empresa" },
    });
    mockGetDashboardContext.mockResolvedValue({
      canAccessConfig: false,
      allowedModules: ["clientes"],
    });
    mockUpdateClientManualSegment.mockResolvedValue({
      key: "vip",
      label: "VIP",
      color: "#F2A93B",
      isManual: true,
      automaticKey: "nuevo",
      automaticLabel: "Nuevo",
      automaticColor: "#3EC49B",
    });

    const result = await updateClientManualSegmentAction({
      clientId: VALID_CLIENT_ID,
      segmentoManual: "vip",
    });

    expect(result.ok).toBe(true);
    expect(mockUpdateClientManualSegment).toHaveBeenCalledWith(
      "emp-1",
      VALID_CLIENT_ID,
      "user-1",
      "vip",
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      `/dashboard/clientes/${VALID_CLIENT_ID}`,
    );
  });

  it("recalculates company client segments and revalidates /dashboard/clientes", async () => {
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Empresa" },
    });
    mockGetDashboardContext.mockResolvedValue({
      canAccessConfig: true,
      allowedModules: ["clientes"],
    });
    mockRecalculateCompanyClientSegments.mockResolvedValue({
      evaluatedCount: 12,
      updatedCount: 3,
    });

    const result = await recalculateClientSegmentsAction();
    expect(result).toEqual({
      ok: true,
      evaluatedCount: 12,
      updatedCount: 3,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
  });
});
