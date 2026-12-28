import { beforeEach, describe, expect, it, vi } from "vitest";

const mockRevalidatePath = vi.fn();
const mockResolveActiveOrganization = vi.fn();
const mockCreateServerClient = vi.fn();
const mockSaveCompanyProfileInDb = vi.fn();
const mockQueryAuditLogs = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: () => mockResolveActiveOrganization(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => mockCreateServerClient(),
}));

vi.mock("../../services/users-profiles.repository", () => ({
  saveCompanyProfileInDb: (...args: unknown[]) =>
    mockSaveCompanyProfileInDb(...args),
  queryAuditLogs: (...args: unknown[]) => mockQueryAuditLogs(...args),
  lookupPersonByDocumentInDb: vi.fn(),
  createCompanyInvitationInDb: vi.fn(),
  resendCompanyInvitationInDb: vi.fn(),
  getExistingAccountEmailTargetInDb: vi.fn(),
}));

vi.mock("../../services/invitation-mailer", () => ({
  sendInvitationEmail: vi.fn(),
}));

import {
  cancelInvitationAction,
  deleteProfileAction,
  queryAuditLogsAction,
  resolveExitRequestAction,
  saveProfileAction,
  toggleMemberStatusAction,
  unlinkMemberAction,
  updateMemberDetailsAction,
  updateMemberInlineAction,
} from "../users-profiles.actions";

const EMP_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const PROFILE_ID = "33333333-3333-4333-8333-333333333333";
const INV_ID = "44444444-4444-4444-8444-444444444444";
const MEM_ID = "55555555-5555-4555-8555-555555555555";
const REQ_ID = "66666666-6666-4666-8666-666666666666";

interface RecordedMutation {
  table: string;
  op: "update" | "delete";
  payload?: unknown;
  filters: Array<{ method: string; args: unknown[] }>;
}

function makeSupabaseMock(opts: {
  membership?: { es_propietario: boolean; perfil_id: string | null } | null;
  auditPerm?: { alcance: string } | null;
  membresiasCount?: number;
  invitationRow?: {
    id: string;
    tipo: string;
    correo: string | null;
    tipo_documento: string | null;
    numero_documento: string | null;
  } | null;
  errorForTable?: Record<string, { message: string } | null>;
}) {
  const mutations: RecordedMutation[] = [];

  const from = (table: string) => {
    const buildFilterChain = (mut: RecordedMutation) => {
      const chain: Record<string, unknown> = {
        eq: (...args: unknown[]) => {
          mut.filters.push({ method: "eq", args });
          return chain;
        },
        neq: (...args: unknown[]) => {
          mut.filters.push({ method: "neq", args });
          return chain;
        },
        then: (
          resolve: (val: { error: { message: string } | null }) => void,
        ) => {
          mutations.push(mut);
          return Promise.resolve({
            error: opts.errorForTable?.[table] ?? null,
          }).then(resolve);
        },
      };
      return chain;
    };

    return {
      select: (
        _cols?: string,
        selectOpts?: { count?: string; head?: boolean },
      ) => {
        if (table === "membresias" && selectOpts?.head) {
          const countChain: Record<string, unknown> = {
            eq: () => countChain,
            neq: () => countChain,
            then: (resolve: (val: { count: number }) => void) =>
              Promise.resolve({ count: opts.membresiasCount ?? 0 }).then(
                resolve,
              ),
          };
          return countChain;
        }

        const queryChain: Record<string, unknown> = {
          eq: () => queryChain,
          maybeSingle: async () => {
            if (table === "invitaciones") {
              return { data: opts.invitationRow ?? null, error: null };
            }
            if (table === "membresias") {
              return { data: opts.membership ?? null, error: null };
            }
            if (table === "perfil_permisos") {
              return { data: opts.auditPerm ?? null, error: null };
            }
            return { data: null, error: null };
          },
        };
        return queryChain;
      },
      update: (payload: unknown) =>
        buildFilterChain({ table, op: "update", payload, filters: [] }),
      delete: () => buildFilterChain({ table, op: "delete", filters: [] }),
    };
  };

  return { mutations, client: { from } };
}

function makeProfileInput(
  overrides: Partial<Parameters<typeof saveProfileAction>[0]> = {},
): Parameters<typeof saveProfileAction>[0] {
  return {
    nombre: "Supervisor de Campo",
    descripcion: "Supervisa rutas",
    recomendadoPara: "Líderes",
    configuracion: {
      modulos: ["clientes", "trabajos"],
      opciones: {
        ve_precios_montos: true,
        valida_servicios: true,
        es_personal_campo: false,
      },
      restricciones: {
        ver_montos_cotizaciones: "todas",
        editar_cotizaciones: "equipo",
        eliminar_cotizaciones: "ninguna",
        programar_reprogramar: "todas",
        pagos_clientes: "ninguna",
        costeo_margenes: "ninguna",
        cancelar_servicios: "equipo",
      },
      descargar_archivos: true,
      aprueba_solicitudes: true,
      ocultar_datos_cliente: {
        telefonos: false,
        correos: false,
        documento: false,
        direccion: false,
      },
      horario_acceso: {
        restringido: false,
        inicio: "08:00",
        fin: "18:00",
      },
      dispositivo_acceso: "cualquiera",
    },
    ...overrides,
  };
}

describe("users-profiles.actions — aislamiento multi-tenant, Zod, auditoría y ciclo de vida", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveActiveOrganization.mockResolvedValue({
      userId: USER_ID,
      active: { id: EMP_ID, name: "Vitta Kleanly", isOwner: false },
    });
  });

  it("cancelInvitationAction exige sesión y anula filtrando por empresa_id", async () => {
    mockResolveActiveOrganization.mockResolvedValueOnce({
      userId: null,
      active: null,
    });
    expect((await cancelInvitationAction(INV_ID)).success).toBe(false);

    const supa = makeSupabaseMock({});
    mockCreateServerClient.mockResolvedValueOnce(supa.client);
    const res = await cancelInvitationAction(INV_ID);

    expect(res).toEqual({ success: true });
    expect(supa.mutations[0]).toEqual({
      table: "invitaciones",
      op: "update",
      payload: { estado: "anulada" },
      filters: [
        { method: "eq", args: ["id", INV_ID] },
        { method: "eq", args: ["empresa_id", EMP_ID] },
      ],
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith(
      "/dashboard/configuraciones/usuarios-perfiles",
    );
  });

  it("updateMemberInlineAction valida con Zod y enruta membresia vs invitacion scoped a empresa_id", async () => {
    const bad = await updateMemberInlineAction({
      id: MEM_ID,
      sourceType: "membresia",
      perfilId: "no-uuid",
      accessLabel: "Web y app",
    });
    expect(bad.success).toBe(false);

    const supa = makeSupabaseMock({});
    mockCreateServerClient.mockResolvedValue(supa.client);

    const okMem = await updateMemberInlineAction({
      id: MEM_ID,
      sourceType: "membresia",
      perfilId: PROFILE_ID,
      accessLabel: "Solo app",
    });
    expect(okMem).toEqual({ success: true });
    expect(supa.mutations[0]).toEqual({
      table: "membresias",
      op: "update",
      payload: { perfil_id: PROFILE_ID, acceso_web: false, acceso_app: true },
      filters: [
        { method: "eq", args: ["id", MEM_ID] },
        { method: "eq", args: ["empresa_id", EMP_ID] },
      ],
    });

    const okInv = await updateMemberInlineAction({
      id: `inv-${INV_ID}`,
      sourceType: "invitacion",
      perfilId: PROFILE_ID,
      accessLabel: "Solo web",
    });
    expect(okInv).toEqual({ success: true });
    expect(supa.mutations[1]).toEqual({
      table: "invitaciones",
      op: "update",
      payload: { perfil_id: PROFILE_ID, acceso_web: true, acceso_app: false },
      filters: [
        { method: "eq", args: ["id", INV_ID] },
        { method: "eq", args: ["empresa_id", EMP_ID] },
      ],
    });
  });

  it("updateMemberDetailsAction respeta identidad global en membresia y valida PII en nueva_cuenta", async () => {
    const supa = makeSupabaseMock({
      invitationRow: {
        id: INV_ID,
        tipo: "nueva_cuenta",
        correo: "lucia@vittkly.pe",
        tipo_documento: "DNI",
        numero_documento: "70809010",
      },
    });
    mockCreateServerClient.mockResolvedValue(supa.client);

    // En membresia NO toca tabla usuarios
    const memRes = await updateMemberDetailsAction({
      id: MEM_ID,
      sourceType: "membresia",
      userId: USER_ID,
      firstName: "Intento Ignorado",
      lastName: "Apellido",
      perfilId: PROFILE_ID,
      jobTitle: "Supervisor",
      accessLabel: "Web y app",
    });
    expect(memRes).toEqual({ success: true });
    expect(supa.mutations).toHaveLength(1);
    expect(supa.mutations[0].table).toBe("membresias");
    expect(supa.mutations[0].payload).toEqual({
      perfil_id: PROFILE_ID,
      cargo: "Supervisor",
      acceso_web: true,
      acceso_app: true,
    });

    // En invitacion nueva_cuenta rechaza nombres muy cortos o celular inválido
    const shortName = await updateMemberDetailsAction({
      id: `inv-${INV_ID}`,
      sourceType: "invitacion",
      userId: USER_ID,
      invitationId: INV_ID,
      firstName: "A",
      lastName: "Torres",
      perfilId: PROFILE_ID,
      accessLabel: "Solo web",
    });
    expect(shortName.success).toBe(false);

    const badPhone = await updateMemberDetailsAction({
      id: `inv-${INV_ID}`,
      sourceType: "invitacion",
      userId: USER_ID,
      invitationId: INV_ID,
      firstName: "Lucía",
      lastName: "Torres",
      phone: "123",
      perfilId: PROFILE_ID,
      accessLabel: "Solo web",
    });
    expect(badPhone.success).toBe(false);

    const okInv = await updateMemberDetailsAction({
      id: `inv-${INV_ID}`,
      sourceType: "invitacion",
      userId: USER_ID,
      invitationId: INV_ID,
      firstName: "Lucía",
      lastName: "Torres",
      phone: "987654321",
      perfilId: PROFILE_ID,
      jobTitle: "Operadora",
      accessLabel: "Web y app",
    });
    expect(okInv).toEqual({ success: true });
    const invMut = supa.mutations[1];
    expect(invMut.table).toBe("invitaciones");
    expect(invMut.payload).toMatchObject({
      nombres: "Lucía",
      apellidos: "Torres",
      celular: "+51987654321",
      cargo: "Operadora",
    });
  });

  it("toggleMemberStatusAction suspende/reactiva y unlinkMemberAction aplica baja lógica (nunca DELETE)", async () => {
    const supa = makeSupabaseMock({});
    mockCreateServerClient.mockResolvedValue(supa.client);

    expect(
      await toggleMemberStatusAction({ membershipId: MEM_ID, suspend: true }),
    ).toEqual({ success: true });
    expect(supa.mutations[0].payload).toEqual({
      estado: "desactivada",
      activo: false,
    });

    expect(
      await toggleMemberStatusAction({ membershipId: MEM_ID, suspend: false }),
    ).toEqual({ success: true });
    expect(supa.mutations[1].payload).toEqual({
      estado: "activa",
      activo: true,
    });

    expect(
      await unlinkMemberAction({ id: MEM_ID, sourceType: "membresia" }),
    ).toEqual({ success: true });
    expect(supa.mutations[2].op).toBe("update");
    expect(supa.mutations[2].payload).toMatchObject({
      estado: "desvinculada",
      activo: false,
    });
    expect(supa.mutations[2].filters).toEqual([
      { method: "eq", args: ["id", MEM_ID] },
      { method: "eq", args: ["empresa_id", EMP_ID] },
    ]);
  });

  it("resolveExitRequestAction solo actualiza solicitud al rechazar y desvincula membresía al aprobar", async () => {
    const supa = makeSupabaseMock({});
    mockCreateServerClient.mockResolvedValue(supa.client);

    const rej = await resolveExitRequestAction({
      requestId: REQ_ID,
      membresiaId: MEM_ID,
      decision: "rechazada",
      comment: "En revisión",
    });
    expect(rej).toEqual({ success: true });
    expect(supa.mutations).toHaveLength(1);
    expect(supa.mutations[0].table).toBe("solicitudes_salida");
    expect(supa.mutations[0].payload).toMatchObject({
      estado: "rechazada",
      comentario_resolucion: "En revisión",
      resuelto_por: USER_ID,
    });

    const app = await resolveExitRequestAction({
      requestId: REQ_ID,
      membresiaId: MEM_ID,
      decision: "aprobada",
    });
    expect(app).toEqual({ success: true });
    expect(supa.mutations).toHaveLength(3);
    expect(supa.mutations[2].table).toBe("membresias");
    expect(supa.mutations[2].payload).toMatchObject({
      estado: "desvinculada",
      activo: false,
    });
  });

  it("saveProfileAction rechaza módulos fuera del catálogo oficial y deleteProfileAction bloquea perfiles en uso o base", async () => {
    const invalidModule = await saveProfileAction(
      makeProfileInput({
        configuracion: {
          ...makeProfileInput().configuracion,
          modulos: ["clientes", "modulo_inventado"],
        },
      }),
    );
    expect(invalidModule.success).toBe(false);
    expect(invalidModule.error).toContain("modulo_inventado");
    expect(mockSaveCompanyProfileInDb).not.toHaveBeenCalled();

    mockSaveCompanyProfileInDb.mockResolvedValueOnce(PROFILE_ID);
    const saved = await saveProfileAction(makeProfileInput());
    expect(saved).toEqual({ success: true, profileId: PROFILE_ID });
    expect(mockSaveCompanyProfileInDb).toHaveBeenCalledWith(
      expect.objectContaining({
        empresaId: EMP_ID,
        nombre: "Supervisor de Campo",
      }),
    );

    const inUseSupa = makeSupabaseMock({ membresiasCount: 2 });
    mockCreateServerClient.mockResolvedValueOnce(inUseSupa.client);
    const delInUse = await deleteProfileAction(PROFILE_ID);
    expect(delInUse.success).toBe(false);
    expect(delInUse.error).toContain("personas asignadas");
    expect(inUseSupa.mutations).toHaveLength(0);

    const freeSupa = makeSupabaseMock({ membresiasCount: 0 });
    mockCreateServerClient.mockResolvedValueOnce(freeSupa.client);
    const delOk = await deleteProfileAction(PROFILE_ID);
    expect(delOk).toEqual({ success: true });
    expect(freeSupa.mutations[0]).toEqual({
      table: "perfiles",
      op: "delete",
      filters: [
        { method: "eq", args: ["id", PROFILE_ID] },
        { method: "eq", args: ["empresa_id", EMP_ID] },
        { method: "eq", args: ["es_base", false] },
      ],
    });
  });

  it("queryAuditLogsAction valida filtros Zod, exige permiso auditoria.ver o propietario y consulta scoped a empresa_id", async () => {
    const badFilter = await queryAuditLogsAction({ actorId: "not-a-uuid" });
    expect(badFilter.success).toBe(false);
    expect(mockQueryAuditLogs).not.toHaveBeenCalled();

    const badLimit = await queryAuditLogsAction({ limit: 500 });
    expect(badLimit.success).toBe(false);

    const deniedSupa = makeSupabaseMock({
      membership: { es_propietario: false, perfil_id: PROFILE_ID },
      auditPerm: { alcance: "ninguna" },
    });
    mockCreateServerClient.mockResolvedValueOnce(deniedSupa.client);
    const denied = await queryAuditLogsAction({ timeRange: "7d" });
    expect(denied).toEqual({
      success: false,
      error: "No tienes permisos para consultar el registro de actividad.",
    });
    expect(mockQueryAuditLogs).not.toHaveBeenCalled();

    mockQueryAuditLogs.mockResolvedValueOnce({
      entries: [],
      totalCount: 0,
      hasMore: false,
      actors: [],
      origins: [],
    });
    const allowedSupa = makeSupabaseMock({
      membership: { es_propietario: false, perfil_id: PROFILE_ID },
      auditPerm: { alcance: "todas" },
    });
    mockCreateServerClient.mockResolvedValueOnce(allowedSupa.client);
    const ok = await queryAuditLogsAction({
      timeRange: "7d",
      actorId: "todos",
      origen: "all",
      limit: 25,
      offset: 0,
    });
    expect(ok.success).toBe(true);
    expect(mockQueryAuditLogs).toHaveBeenCalledWith(EMP_ID, {
      actorId: undefined,
      origen: undefined,
      timeRange: "7d",
      search: undefined,
      limit: 25,
      offset: 0,
    });
  });
});
