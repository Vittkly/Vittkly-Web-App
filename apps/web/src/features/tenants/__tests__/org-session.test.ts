import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockCookieSet = vi.fn();
const mockCookieDelete = vi.fn();
const mockGetOrganizationOptions = vi.fn();
const mockPersistLastOrganization = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (...args: unknown[]) => mockCookieSet(...args),
    delete: (...args: unknown[]) => mockCookieDelete(...args),
  }),
}));

vi.mock("../services/tenants.service", () => ({
  getOrganizationOptions: () => mockGetOrganizationOptions(),
  persistLastOrganization: (...args: unknown[]) =>
    mockPersistLastOrganization(...args),
}));

import { initializeOrganizationContext } from "../services/org-session";
import { ACTIVE_ORG_COOKIE, LAST_ORG_COOKIE } from "../types/tenants.types";

describe("initializeOrganizationContext — auto-ingreso a última empresa usada", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPersistLastOrganization.mockResolvedValue(undefined);
  });

  it("entra directo cuando el usuario tiene exactamente 1 empresa activa", async () => {
    mockGetOrganizationOptions.mockResolvedValue({
      userId: "user-1",
      organizations: [{ id: "emp-1", name: "Empresa A" }],
      totalActiveCount: 1,
      lastOrganizationId: null,
    });

    const result = await initializeOrganizationContext();

    expect(result).toBe("ready");
    expect(mockCookieSet).toHaveBeenCalledWith(
      ACTIVE_ORG_COOKIE,
      "emp-1",
      expect.any(Object),
    );
    expect(mockCookieSet).toHaveBeenCalledWith(
      LAST_ORG_COOKIE,
      "emp-1",
      expect.any(Object),
    );
    expect(mockPersistLastOrganization).toHaveBeenCalledWith("user-1", "emp-1");
    expect(mockCookieDelete).not.toHaveBeenCalled();
  });

  it("auto-entra a lastOrganizationId cuando tiene >1 empresas y lastOrganizationId es válida", async () => {
    mockGetOrganizationOptions.mockResolvedValue({
      userId: "user-1",
      organizations: [
        { id: "emp-1", name: "Empresa A" },
        { id: "emp-2", name: "Empresa B" },
      ],
      totalActiveCount: 2,
      lastOrganizationId: "emp-2",
    });

    const result = await initializeOrganizationContext();

    expect(result).toBe("ready");
    expect(mockCookieSet).toHaveBeenCalledWith(
      ACTIVE_ORG_COOKIE,
      "emp-2",
      expect.any(Object),
    );
    expect(mockCookieSet).toHaveBeenCalledWith(
      LAST_ORG_COOKIE,
      "emp-2",
      expect.any(Object),
    );
    expect(mockPersistLastOrganization).toHaveBeenCalledWith("user-1", "emp-2");
    expect(mockCookieDelete).not.toHaveBeenCalled();
  });

  it("limpia cookie activa y devuelve 'select' cuando tiene >1 empresas pero lastOrganizationId es null o fue revocada", async () => {
    mockGetOrganizationOptions.mockResolvedValue({
      userId: "user-1",
      organizations: [
        { id: "emp-1", name: "Empresa A" },
        { id: "emp-2", name: "Empresa B" },
      ],
      totalActiveCount: 2,
      lastOrganizationId: "emp-revoked",
    });

    const result = await initializeOrganizationContext();

    expect(result).toBe("select");
    expect(mockCookieDelete).toHaveBeenCalledWith(ACTIVE_ORG_COOKIE);
    expect(mockCookieSet).not.toHaveBeenCalled();
    expect(mockPersistLastOrganization).not.toHaveBeenCalled();
  });

  it("limpia cookie activa y devuelve 'select' cuando tiene 0 empresas", async () => {
    mockGetOrganizationOptions.mockResolvedValue({
      userId: "user-1",
      organizations: [],
      totalActiveCount: 0,
      lastOrganizationId: null,
    });

    const result = await initializeOrganizationContext();

    expect(result).toBe("select");
    expect(mockCookieDelete).toHaveBeenCalledWith(ACTIVE_ORG_COOKIE);
    expect(mockCookieSet).not.toHaveBeenCalled();
  });

  it("limpia cookie activa y devuelve 'select' cuando userId es null", async () => {
    mockGetOrganizationOptions.mockResolvedValue({
      userId: null,
      organizations: [{ id: "emp-1", name: "Empresa A" }],
      totalActiveCount: 1,
      lastOrganizationId: "emp-1",
    });

    const result = await initializeOrganizationContext();

    expect(result).toBe("select");
    expect(mockCookieDelete).toHaveBeenCalledWith(ACTIVE_ORG_COOKIE);
    expect(mockCookieSet).not.toHaveBeenCalled();
    expect(mockPersistLastOrganization).not.toHaveBeenCalled();
  });
});
