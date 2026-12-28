import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientFormValues } from "@vittkly/shared";

vi.mock("server-only", () => ({}));

const mockCreateServerClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => mockCreateServerClient(),
}));

import {
  canUserEditClients,
  createClientInDb,
  findClientByNormalizedDocument,
  findClientsByPhoneDigits,
  getClientDetail,
  updateClientInDb,
} from "../services/clients.repository";

interface RecordedCall {
  table: string;
  op: "select" | "insert" | "update";
  payload?: unknown;
  filters: Array<{ method: string; args: unknown[] }>;
}

function makeQueryMock(config: {
  userId?: string | null;
  responder?: (call: RecordedCall) => {
    data?: unknown;
    error?: { code?: string; message: string } | null;
  };
}) {
  const calls: RecordedCall[] = [];

  const from = (table: string) => {
    const call: RecordedCall = { table, op: "select", filters: [] };

    const builder: Record<string, unknown> = {
      select: (...args: unknown[]) => {
        if (call.op === "select") call.filters.push({ method: "select", args });
        return builder;
      },
      insert: (payload: unknown) => {
        call.op = "insert";
        call.payload = payload;
        return builder;
      },
      update: (payload: unknown) => {
        call.op = "update";
        call.payload = payload;
        return builder;
      },
      eq: (...args: unknown[]) => {
        call.filters.push({ method: "eq", args });
        return builder;
      },
      neq: (...args: unknown[]) => {
        call.filters.push({ method: "neq", args });
        return builder;
      },
      in: (...args: unknown[]) => {
        call.filters.push({ method: "in", args });
        return builder;
      },
      is: (...args: unknown[]) => {
        call.filters.push({ method: "is", args });
        return builder;
      },
      order: (...args: unknown[]) => {
        call.filters.push({ method: "order", args });
        return builder;
      },
      limit: (...args: unknown[]) => {
        call.filters.push({ method: "limit", args });
        return builder;
      },
      maybeSingle: async () => {
        calls.push(call);
        return config.responder?.(call) ?? { data: null, error: null };
      },
      single: async () => {
        calls.push(call);
        return config.responder?.(call) ?? { data: null, error: null };
      },
      then: (
        resolve: (value: {
          data: unknown;
          error: { code?: string; message: string } | null;
        }) => void,
      ) => {
        calls.push(call);
        const res = config.responder?.(call) ?? { data: [], error: null };
        return Promise.resolve({
          data: res.data ?? null,
          error: res.error ?? null,
        }).then(resolve);
      },
    };

    return builder;
  };

  return {
    calls,
    client: {
      auth: {
        getUser: async () => ({
          data: {
            user:
              config.userId === null ? null : { id: config.userId ?? "user-1" },
          },
        }),
      },
      from,
    },
  };
}

function makePersonaPayload(
  overrides: Partial<ClientFormValues> = {},
): ClientFormValues {
  return {
    tipo_persona: "persona",
    nombres: "Ana María",
    apellidos: "Pérez",
    razon_social: "Ignorar en persona",
    nombre_comercial: "Ignorar en persona",
    documento_tipo: "DNI",
    documento_numero: "44556677",
    origen: "whatsapp",
    notas: "Nota limpia",
    telefonos: [
      {
        clientKey: "t1",
        prefijo: "+51",
        numeroLocal: "987654321",
        tipo: "Móvil",
        etiqueta_contacto: "",
        es_principal: false,
        usos: ["cotizaciones"],
      },
    ],
    correos: [
      {
        clientKey: "e1",
        correo: "ana@ejemplo.pe",
        tipo: "Personal",
        etiqueta_contacto: "",
        es_principal: true,
        usos: [],
      },
    ],
    direcciones: [
      {
        clientKey: "d1",
        tipo: "Casa",
        direccion: "Av. Larco 100",
        departamento: "Lima",
        provincia: "Lima",
        distrito: "Miraflores",
        anillo_cobertura: "Anillo 1",
        referencia: "Frente al parque",
        latitud: "-12.12191234",
        longitud: "-77.02971234",
        es_principal: true,
      },
    ],
    campos_personalizados: {
      area: { valor: "120,5", unidad: "m²" },
      vacio: "   ",
    },
    ...overrides,
  };
}

describe("clients.repository — aislamiento multi-tenant y persistencia", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateServerClient.mockReset();
  });

  it("canUserEditClients valida sesión, membresía activa en empresa, propietario y permisos", async () => {
    const unauth = makeQueryMock({ userId: null });
    mockCreateServerClient.mockResolvedValueOnce(unauth.client);
    expect(await canUserEditClients("emp-1")).toBe(false);

    const owner = makeQueryMock({
      responder: (call) =>
        call.table === "membresias"
          ? {
              data: { id: "mem-1", es_propietario: true, perfil_id: null },
              error: null,
            }
          : { data: [], error: null },
    });
    mockCreateServerClient.mockResolvedValueOnce(owner.client);
    expect(await canUserEditClients("emp-1")).toBe(true);
    expect(owner.calls[0].filters).toEqual(
      expect.arrayContaining([
        { method: "eq", args: ["empresa_id", "emp-1"] },
        { method: "eq", args: ["usuario_id", "user-1"] },
        { method: "eq", args: ["activo", true] },
      ]),
    );

    const denied = makeQueryMock({
      responder: (call) => {
        if (call.table === "membresias") {
          return {
            data: { id: "mem-2", es_propietario: false, perfil_id: "perf-1" },
            error: null,
          };
        }
        return {
          data: [{ permiso_codigo: "clientes.editar", alcance: "ninguna" }],
          error: null,
        };
      },
    });
    mockCreateServerClient.mockResolvedValueOnce(denied.client);
    expect(await canUserEditClients("emp-1")).toBe(false);
  });

  it("findClientByNormalizedDocument y findClientsByPhoneDigits filtran estrictamente por empresa_id y excludeClientId", async () => {
    const mock = makeQueryMock({
      responder: (call) => {
        if (call.table === "clientes") {
          return {
            data: {
              id: "cli-2",
              nombre_completo: "Carlos Ramos",
              documento_tipo: "DNI",
              documento_numero: "44556677",
            },
            error: null,
          };
        }
        return {
          data: [
            {
              cliente_id: "cli-2",
              numero: "+51 987654321",
              numero_digitos: "51987654321",
              clientes: { id: "cli-2", nombre_completo: "Carlos Ramos" },
            },
          ],
          error: null,
        };
      },
    });
    mockCreateServerClient.mockResolvedValue(mock.client);

    const dup = await findClientByNormalizedDocument(
      "emp-1",
      "44-556-677",
      "cli-1",
    );
    expect(dup?.id).toBe("cli-2");
    expect(mock.calls[0].filters).toEqual(
      expect.arrayContaining([
        { method: "eq", args: ["empresa_id", "emp-1"] },
        { method: "eq", args: ["documento_numero_normalizado", "44556677"] },
        { method: "neq", args: ["id", "cli-1"] },
      ]),
    );

    const phoneWarn = await findClientsByPhoneDigits(
      "emp-1",
      [{ clientKey: "tel-1", numero: "+51 987 654 321" }],
      "cli-1",
    );
    expect(phoneWarn).toHaveLength(1);
    expect(mock.calls[1].filters).toEqual(
      expect.arrayContaining([
        { method: "eq", args: ["empresa_id", "emp-1"] },
        { method: "neq", args: ["cliente_id", "cli-1"] },
      ]),
    );
  });

  it("getClientDetail filtra por empresa_id y eliminado_en null en cliente e hijos", async () => {
    const mock = makeQueryMock({
      responder: (call) => {
        if (call.table === "clientes") {
          return {
            data: {
              id: "cli-1",
              empresa_id: "emp-1",
              tipo_persona: "empresa",
              nombre_completo: "Andinos SAC",
              nombres: null,
              apellidos: null,
              razon_social: "Andinos SAC",
              nombre_comercial: "Andinos",
              documento_tipo: "RUC",
              documento_numero: "20555666777",
              origen: "referido",
              notas: null,
              campos_personalizados: {},
              creado_por: "user-1",
              actualizado_por: null,
              creado_en: "2026-12-01T12:00:00Z",
              actualizado_en: "2026-12-01T12:00:00Z",
            },
            error: null,
          };
        }
        if (call.table === "usuarios") {
          return {
            data: [{ id: "user-1", nombre: "Wilmer", correo: "w@v.pe" }],
            error: null,
          };
        }
        return { data: [], error: null };
      },
    });
    mockCreateServerClient.mockResolvedValueOnce(mock.client);

    const detail = await getClientDetail("emp-1", "cli-1");
    expect(detail?.creado_por).toEqual({ id: "user-1", nombre: "Wilmer" });
    for (const table of [
      "clientes",
      "cliente_telefonos",
      "cliente_correos",
      "cliente_direcciones",
    ]) {
      const c = mock.calls.find((x) => x.table === table);
      expect(c?.filters).toEqual(
        expect.arrayContaining([
          { method: "eq", args: ["empresa_id", "emp-1"] },
          { method: "is", args: ["eliminado_en", null] },
        ]),
      );
    }
  });

  it("createClientInDb normaliza espejo Persona, marca principal, redondea coords y limpia campos vacíos", async () => {
    const mock = makeQueryMock({
      responder: (call) => {
        if (call.table === "clientes" && call.op === "insert") {
          return { data: { id: "cli-new" }, error: null };
        }
        return { data: [], error: null };
      },
    });
    mockCreateServerClient.mockResolvedValue(mock.client);

    const res = await createClientInDb("emp-1", "user-1", makePersonaPayload());
    expect(res).toEqual({
      success: true,
      clienteId: "cli-new",
      phoneWarnings: [],
    });

    const insertCliente = mock.calls.find(
      (c) => c.table === "clientes" && c.op === "insert",
    );
    expect(insertCliente?.payload).toMatchObject({
      empresa_id: "emp-1",
      tipo_persona: "persona",
      nombre_completo: "Ana María Pérez",
      razon_social: null,
      nombre_comercial: null,
      telefono: "+51 987654321",
      correo: "ana@ejemplo.pe",
      direccion: "Av. Larco 100",
      distrito: "Miraflores",
      latitud: -12.1219123,
      longitud: -77.0297123,
      campos_personalizados: { area: { valor: 120.5, unidad: "m²" } },
      creado_por: "user-1",
    });

    const insertPhone = mock.calls.find(
      (c) => c.table === "cliente_telefonos" && c.op === "insert",
    );
    expect(insertPhone?.payload).toMatchObject({
      empresa_id: "emp-1",
      cliente_id: "cli-new",
      es_principal: true,
    });
  });

  it("createClientInDb mapea error 23505 de documento único a duplicateDocument y errores genéricos", async () => {
    const dupMock = makeQueryMock({
      responder: (call) => {
        if (call.table === "clientes" && call.op === "insert") {
          return {
            data: null,
            error: {
              code: "23505",
              message:
                'duplicate key value violates unique constraint "clientes_empresa_doc_unico_uq"',
            },
          };
        }
        if (call.table === "clientes" && call.op === "select") {
          return {
            data: {
              id: "cli-dup",
              nombre_completo: "Existente SAC",
              documento_tipo: "DNI",
              documento_numero: "44556677",
            },
            error: null,
          };
        }
        return { data: [], error: null };
      },
    });
    mockCreateServerClient.mockResolvedValue(dupMock.client);

    const dupRes = await createClientInDb(
      "emp-1",
      "user-1",
      makePersonaPayload(),
    );
    expect(dupRes.success).toBe(false);
    expect(dupRes.duplicateDocument?.id).toBe("cli-dup");
    expect(dupRes.error).toContain("Existente SAC");

    const errMock = makeQueryMock({
      responder: (call) => {
        if (call.table === "clientes" && call.op === "insert") {
          return {
            data: null,
            error: { code: "42501", message: "permission denied" },
          };
        }
        return { data: [], error: null };
      },
    });
    mockCreateServerClient.mockResolvedValue(errMock.client);

    const permRes = await createClientInDb(
      "emp-1",
      "user-1",
      makePersonaPayload(),
    );
    expect(permRes).toEqual({
      success: false,
      error: "Ocurrió un error al guardar.",
    });
  });

  it("updateClientInDb hace soft-delete de teléfonos removidos y actualiza cliente scoped por empresa_id", async () => {
    const mock = makeQueryMock({
      responder: (call) => {
        if (call.table === "cliente_telefonos" && call.op === "select") {
          return {
            data: [{ id: "tel-keep" }, { id: "tel-old" }],
            error: null,
          };
        }
        return { data: [], error: null };
      },
    });
    mockCreateServerClient.mockResolvedValue(mock.client);

    const res = await updateClientInDb(
      "emp-1",
      "user-1",
      "cli-1",
      makePersonaPayload({
        tipo_persona: "empresa",
        razon_social: "Servicios Andinos",
        nombre_comercial: "Andinos",
        telefonos: [
          {
            id: "tel-keep",
            clientKey: "t1",
            prefijo: "+51",
            numeroLocal: "999888777",
            tipo: "Oficina",
            etiqueta_contacto: "",
            es_principal: true,
            usos: [],
          },
        ],
        correos: [],
        direcciones: [],
      }),
    );

    expect(res.success).toBe(true);

    const clienteUpdate = mock.calls.find(
      (c) => c.table === "clientes" && c.op === "update",
    );
    expect(clienteUpdate?.payload).toMatchObject({
      tipo_persona: "empresa",
      nombre_completo: "Servicios Andinos",
      nombres: null,
      apellidos: null,
    });
    expect(clienteUpdate?.filters).toEqual(
      expect.arrayContaining([
        { method: "eq", args: ["empresa_id", "emp-1"] },
        { method: "eq", args: ["id", "cli-1"] },
        { method: "is", args: ["eliminado_en", null] },
      ]),
    );

    const softDelete = mock.calls.find(
      (c) =>
        c.table === "cliente_telefonos" &&
        c.op === "update" &&
        c.filters.some(
          (f) =>
            f.method === "in" &&
            JSON.stringify(f.args) === JSON.stringify(["id", ["tel-old"]]),
        ),
    );
    expect(softDelete?.payload).toMatchObject({
      eliminado_por: "user-1",
      es_principal: false,
      actualizado_por: "user-1",
    });
  });
});
