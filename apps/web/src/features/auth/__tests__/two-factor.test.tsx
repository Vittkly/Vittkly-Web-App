import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockUsePathname = vi.fn(() => "/dashboard");
const mockRpc = vi.fn();
const mockGetAal = vi.fn();
const mockListFactors = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockUsePathname(),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
    auth: {
      mfa: {
        getAuthenticatorAssuranceLevel: () => mockGetAal(),
        listFactors: () => mockListFactors(),
      },
    },
  }),
}));

import { TwoFactorRequiredModal } from "../components/TwoFactorRequiredModal";
import {
  getCompanyRequire2FA,
  getPendingTotpFactorId,
} from "../services/mfa.client";

describe("2FA obligatorio (VIT-37) — TwoFactorRequiredModal y mfa.client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mockUsePathname.mockReturnValue("/dashboard");
  });

  it("getPendingTotpFactorId devuelve alreadyAal2 cuando la sesión es aal2 y filtra solo factores TOTP verificados", async () => {
    mockGetAal.mockResolvedValueOnce({ data: { currentLevel: "aal2" } });
    expect(await getPendingTotpFactorId()).toEqual({
      alreadyAal2: true,
      factorId: null,
    });
    expect(mockListFactors).not.toHaveBeenCalled();

    mockGetAal.mockResolvedValueOnce({ data: { currentLevel: "aal1" } });
    mockListFactors.mockResolvedValueOnce({
      data: {
        totp: [
          { id: "unverified-1", status: "unverified" },
          { id: "verified-1", status: "verified" },
        ],
      },
    });
    expect(await getPendingTotpFactorId()).toEqual({
      alreadyAal2: false,
      factorId: "verified-1",
    });

    mockGetAal.mockResolvedValueOnce({ data: { currentLevel: "aal1" } });
    mockListFactors.mockResolvedValueOnce({
      data: { totp: [{ id: "unverified-only", status: "unverified" }] },
    });
    expect(await getPendingTotpFactorId()).toEqual({
      alreadyAal2: false,
      factorId: null,
    });
  });

  it("getCompanyRequire2FA retorna la primera fila o null ante error RPC", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        { exigir_2fa: true, usuario_tiene_2fa: false, session_id: "sess-1" },
      ],
      error: null,
    });
    expect(await getCompanyRequire2FA("emp-1")).toEqual({
      exigir_2fa: true,
      usuario_tiene_2fa: false,
      session_id: "sess-1",
    });
    expect(mockRpc).toHaveBeenCalledWith("obtener_exigencia_2fa_empresa", {
      p_empresa_id: "emp-1",
    });

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "RPC error" },
    });
    expect(await getCompanyRequire2FA("emp-1")).toBeNull();
  });

  it("muestra el modal cuando exigir_2fa=true y el usuario aún no tiene 2FA, y persiste el cierre en sessionStorage", async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        { exigir_2fa: true, usuario_tiene_2fa: false, session_id: "sess-abc" },
      ],
      error: null,
    });

    render(<TwoFactorRequiredModal empresaId="emp-1" />);

    const dialog = await screen.findByRole("dialog", {
      name: "Verificación en 2 pasos requerida",
    });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    const ctaLink = screen.getByRole("link", {
      name: /Activar verificación en 2 pasos/i,
    });
    expect(ctaLink).toHaveAttribute(
      "href",
      "/dashboard/configuraciones/seguridad",
    );

    fireEvent.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      window.sessionStorage.getItem(
        "vittkly_2fa_required_dismissed_emp-1_sess-abc",
      ),
    ).toBe("1");
  });

  it("no muestra el modal cuando no se exige 2FA, el usuario ya lo tiene, fue descartado en la sesión, o ya está en /seguridad", async () => {
    // 1. Ya descartado en sessionStorage
    window.sessionStorage.setItem(
      "vittkly_2fa_required_dismissed_emp-1_sess-1",
      "1",
    );
    mockRpc.mockResolvedValueOnce({
      data: [
        { exigir_2fa: true, usuario_tiene_2fa: false, session_id: "sess-1" },
      ],
      error: null,
    });
    const first = render(<TwoFactorRequiredModal empresaId="emp-1" />);
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    first.unmount();

    // 2. exigir_2fa = false
    window.sessionStorage.clear();
    mockRpc.mockResolvedValueOnce({
      data: [
        { exigir_2fa: false, usuario_tiene_2fa: false, session_id: "sess-2" },
      ],
      error: null,
    });
    const second = render(<TwoFactorRequiredModal empresaId="emp-2" />);
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    second.unmount();

    // 3. usuario_tiene_2fa = true
    mockRpc.mockResolvedValueOnce({
      data: [
        { exigir_2fa: true, usuario_tiene_2fa: true, session_id: "sess-3" },
      ],
      error: null,
    });
    const third = render(<TwoFactorRequiredModal empresaId="emp-3" />);
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(3));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    third.unmount();

    // 4. Ya se encuentra en la pantalla de seguridad
    mockUsePathname.mockReturnValue("/dashboard/configuraciones/seguridad");
    mockRpc.mockResolvedValueOnce({
      data: [
        { exigir_2fa: true, usuario_tiene_2fa: false, session_id: "sess-4" },
      ],
      error: null,
    });
    const fourth = render(<TwoFactorRequiredModal empresaId="emp-4" />);
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(4));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fourth.unmount();

    // 5. Error en RPC no lanza excepción
    mockUsePathname.mockReturnValue("/dashboard");
    mockRpc.mockRejectedValueOnce(new Error("Network down"));
    const fifth = render(<TwoFactorRequiredModal empresaId="emp-5" />);
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(5));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fifth.unmount();
  });

  it("oculta de inmediato el modal, no contamina sessionStorage e ignora respuestas tardías al cambiar empresaId", async () => {
    // Caso 1: Empresa A exige 2FA -> cambia a Empresa B (exigir_2fa: false)
    mockRpc.mockResolvedValueOnce({
      data: [
        { exigir_2fa: true, usuario_tiene_2fa: false, session_id: "sess-a" },
      ],
      error: null,
    });

    const { rerender, unmount } = render(
      <TwoFactorRequiredModal empresaId="emp-a" />,
    );
    expect(
      await screen.findByRole("dialog", {
        name: "Verificación en 2 pasos requerida",
      }),
    ).toBeInTheDocument();

    let resolveEmpB!: (val: unknown) => void;
    mockRpc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveEmpB = resolve;
        }),
    );

    rerender(<TwoFactorRequiredModal empresaId="emp-b" />);

    // Desaparece síncronamente antes de que resuelva el RPC de la empresa B
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    resolveEmpB({
      data: [
        { exigir_2fa: false, usuario_tiene_2fa: false, session_id: "sess-b" },
      ],
      error: null,
    });
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      window.sessionStorage.getItem(
        "vittkly_2fa_required_dismissed_emp-b_sess-a",
      ),
    ).toBeNull();
    expect(
      window.sessionStorage.getItem(
        "vittkly_2fa_required_dismissed_emp-b_sess-b",
      ),
    ).toBeNull();

    // Caso 2: Respuesta tardía de Empresa C no debe pisar a Empresa D
    let resolveEmpC!: (val: unknown) => void;
    mockRpc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveEmpC = resolve;
        }),
    );
    rerender(<TwoFactorRequiredModal empresaId="emp-c" />);

    mockRpc.mockResolvedValueOnce({
      data: [
        { exigir_2fa: false, usuario_tiene_2fa: false, session_id: "sess-d" },
      ],
      error: null,
    });
    rerender(<TwoFactorRequiredModal empresaId="emp-d" />);
    await waitFor(() => expect(mockRpc).toHaveBeenCalledTimes(4));

    resolveEmpC({
      data: [
        { exigir_2fa: true, usuario_tiene_2fa: false, session_id: "sess-c" },
      ],
      error: null,
    });
    await Promise.resolve();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    unmount();
  });
});
