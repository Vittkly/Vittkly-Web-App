import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CLIENT_CONFIG, type ClientFormValues } from "@vittkly/shared";

const mockRevalidatePath = vi.fn();
const mockResolveActiveOrganization = vi.fn();
const mockGetDashboardContext = vi.fn();
const mockCanUserEditClients = vi.fn();
const mockGetClientsConfig = vi.fn();
const mockFindClientByNormalizedDocument = vi.fn();
const mockFindClientsByPhoneDigits = vi.fn();
const mockCreateClientInDb = vi.fn();
const mockUpdateClientInDb = vi.fn();
const mockGetClientDetail = vi.fn();
const mockGetClientEffectiveSegment = vi.fn();
const mockGetClientHistoryById = vi.fn();
const mockGetClientAuditHistoryById = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

vi.mock("@/features/tenants/services/tenants.service", () => ({
  resolveActiveOrganization: () => mockResolveActiveOrganization(),
}));

vi.mock("@/features/dashboard/services/modules.service", () => ({
  getDashboardContext: (empresaId: string) =>
    mockGetDashboardContext(empresaId),
}));

vi.mock("../../services/clients.repository", () => ({
  canUserEditClients: (...args: unknown[]) => mockCanUserEditClients(...args),
  getClientsConfig: (...args: unknown[]) => mockGetClientsConfig(...args),
  findClientByNormalizedDocument: (...args: unknown[]) =>
    mockFindClientByNormalizedDocument(...args),
  findClientsByPhoneDigits: (...args: unknown[]) =>
    mockFindClientsByPhoneDigits(...args),
  createClientInDb: (...args: unknown[]) => mockCreateClientInDb(...args),
  updateClientInDb: (...args: unknown[]) => mockUpdateClientInDb(...args),
  getClientDetail: (...args: unknown[]) => mockGetClientDetail(...args),
  getClientEffectiveSegment: (...args: unknown[]) =>
    mockGetClientEffectiveSegment(...args),
  getClientHistoryById: (...args: unknown[]) =>
    mockGetClientHistoryById(...args),
  getClientAuditHistoryById: (...args: unknown[]) =>
    mockGetClientAuditHistoryById(...args),
}));

import {
  checkClientDuplicatesAction,
  getClientFichaDataAction,
  saveClientAction,
} from "../clients.actions";

const VALID_CLIENT_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_CLIENT_ID = "22222222-2222-4222-8222-222222222222";

function makePersonaPayload(
  overrides: Partial<ClientFormValues> = {},
): ClientFormValues {
  return {
    tipo_persona: "persona",
    nombres: "Ana María",
    apellidos: "Pérez Quispe",
    razon_social: "",
    nombre_comercial: "",
    documento_tipo: "DNI",
    documento_numero: "44556677",
    origen: "whatsapp",
    notas: "Cliente frecuente",
    telefonos: [
      {
        clientKey: "tel-1",
        prefijo: "+51",
        numeroLocal: "987654321",
        tipo: "Móvil",
        etiqueta_contacto: "",
        es_principal: true,
        usos: ["cotizaciones"],
      },
    ],
    correos: [
      {
        clientKey: "mail-1",
        correo: "ana@ejemplo.pe",
        tipo: "Personal",
        etiqueta_contacto: "",
        es_principal: true,
        usos: [],
      },
    ],
    direcciones: [],
    campos_personalizados: {},
    ...overrides,
  };
}

function makeEmpresaPayload(
  overrides: Partial<ClientFormValues> = {},
): ClientFormValues {
  return {
    tipo_persona: "empresa",
    nombres: "",
    apellidos: "",
    razon_social: "Servicios Andinos S.A.C.",
    nombre_comercial: "Andinos Clean",
    documento_tipo: "RUC",
    documento_numero: "20555666777",
    origen: "referido",
    notas: "",
    telefonos: [],
    correos: [],
    direcciones: [],
    campos_personalizados: {},
    ...overrides,
  };
}

describe("clients.actions (VIT-106)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveActiveOrganization.mockResolvedValue({
      userId: "user-1",
      active: { id: "emp-1", name: "Vitta Kleanly" },
    });
    mockCanUserEditClients.mockResolvedValue(true);
    mockGetClientsConfig.mockResolvedValue(DEFAULT_CLIENT_CONFIG);
    mockFindClientByNormalizedDocument.mockResolvedValue(null);
    mockFindClientsByPhoneDigits.mockResolvedValue([]);
    mockCreateClientInDb.mockResolvedValue({
      success: true,
      clienteId: VALID_CLIENT_ID,
      phoneWarnings: [],
    });
    mockUpdateClientInDb.mockResolvedValue({
      success: true,
      clienteId: VALID_CLIENT_ID,
      phoneWarnings: [],
    });
  });

  describe("saveClientAction", () => {
    it("rechaza peticiones sin sesión o sin empresa activa", async () => {
      mockResolveActiveOrganization.mockResolvedValueOnce({
        userId: null,
        active: null,
      });

      const res = await saveClientAction(makePersonaPayload());

      expect(res).toEqual({
        success: false,
        error: "No hay una empresa activa seleccionada en la sesión actual.",
      });
      expect(mockCanUserEditClients).not.toHaveBeenCalled();
      expect(mockCreateClientInDb).not.toHaveBeenCalled();
    });

    it("rechaza usuarios sin permiso de edición en la empresa activa", async () => {
      mockCanUserEditClients.mockResolvedValueOnce(false);

      const res = await saveClientAction(makePersonaPayload());

      expect(res).toEqual({
        success: false,
        error:
          "No tienes permisos para crear o editar clientes en esta empresa.",
      });
      expect(mockCanUserEditClients).toHaveBeenCalledWith("emp-1");
      expect(mockCreateClientInDb).not.toHaveBeenCalled();
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });

    it("valida con Zod campos obligatorios de Persona y Empresa y formato de documento/teléfono", async () => {
      const badPersona = await saveClientAction(
        makePersonaPayload({
          nombres: "",
          apellidos: "",
          documento_numero: "123",
          telefonos: [
            {
              clientKey: "tel-1",
              prefijo: "+51",
              numeroLocal: "123",
              tipo: "Móvil",
              etiqueta_contacto: "",
              es_principal: true,
              usos: [],
            },
          ],
        }),
      );

      expect(badPersona.success).toBe(false);
      expect(badPersona.fieldErrors?.nombres).toBeDefined();
      expect(badPersona.fieldErrors?.apellidos).toBeDefined();
      expect(badPersona.fieldErrors?.documento_numero).toBeDefined();
      expect(badPersona.fieldErrors?.["telefonos.0.numeroLocal"]).toBeDefined();

      const badEmpresa = await saveClientAction(
        makeEmpresaPayload({ razon_social: "   " }),
      );
      expect(badEmpresa.success).toBe(false);
      expect(badEmpresa.fieldErrors?.razon_social).toBeDefined();

      expect(mockFindClientByNormalizedDocument).not.toHaveBeenCalled();
      expect(mockCreateClientInDb).not.toHaveBeenCalled();
    });

    it("bloquea documento duplicado dentro de la misma empresa y expone duplicateDocument", async () => {
      mockFindClientByNormalizedDocument.mockResolvedValueOnce({
        id: OTHER_CLIENT_ID,
        nombre_completo: "Carlos Ramos",
        documento_tipo: "DNI",
        documento_numero: "44556677",
      });

      const res = await saveClientAction(makePersonaPayload());

      expect(res.success).toBe(false);
      expect(res.duplicateDocument).toMatchObject({
        id: OTHER_CLIENT_ID,
        nombre_completo: "Carlos Ramos",
      });
      expect(res.fieldErrors?.documento_numero).toContain("Carlos Ramos");
      expect(mockFindClientByNormalizedDocument).toHaveBeenCalledWith(
        "emp-1",
        "44556677",
        undefined,
      );
      expect(mockCreateClientInDb).not.toHaveBeenCalled();
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });

    it("crea cliente Persona scoped por empresa_id y revalida directorio y ficha", async () => {
      const res = await saveClientAction(makePersonaPayload());

      expect(res).toEqual({
        success: true,
        clienteId: VALID_CLIENT_ID,
        phoneWarnings: [],
      });
      expect(mockCreateClientInDb).toHaveBeenCalledWith(
        "emp-1",
        "user-1",
        expect.objectContaining({
          tipo_persona: "persona",
          nombres: "Ana María",
          apellidos: "Pérez Quispe",
          documento_tipo: "DNI",
          documento_numero: "44556677",
        }),
      );
      expect(mockUpdateClientInDb).not.toHaveBeenCalled();
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
      expect(mockRevalidatePath).toHaveBeenCalledWith(
        `/dashboard/clientes/${VALID_CLIENT_ID}`,
      );
    });

    it("crea cliente Empresa (RUC) y actualiza cliente existente excluyendo su propio ID en duplicados", async () => {
      const createEmpresa = await saveClientAction(makeEmpresaPayload());
      expect(createEmpresa.success).toBe(true);
      expect(mockCreateClientInDb).toHaveBeenCalledWith(
        "emp-1",
        "user-1",
        expect.objectContaining({
          tipo_persona: "empresa",
          razon_social: "Servicios Andinos S.A.C.",
          documento_tipo: "RUC",
          documento_numero: "20555666777",
        }),
      );

      mockRevalidatePath.mockClear();
      const editRes = await saveClientAction(
        makeEmpresaPayload({
          clienteId: VALID_CLIENT_ID,
          nombre_comercial: "Andinos Renovado",
        }),
      );

      expect(editRes.success).toBe(true);
      expect(mockFindClientByNormalizedDocument).toHaveBeenLastCalledWith(
        "emp-1",
        "20555666777",
        VALID_CLIENT_ID,
      );
      expect(mockUpdateClientInDb).toHaveBeenCalledWith(
        "emp-1",
        "user-1",
        VALID_CLIENT_ID,
        expect.objectContaining({ nombre_comercial: "Andinos Renovado" }),
      );
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dashboard/clientes");
      expect(mockRevalidatePath).toHaveBeenCalledWith(
        `/dashboard/clientes/${VALID_CLIENT_ID}`,
      );
    });

    it("no revalida rutas cuando la persistencia falla", async () => {
      mockCreateClientInDb.mockResolvedValueOnce({
        success: false,
        error: "Ocurrió un error al guardar.",
      });

      const res = await saveClientAction(makePersonaPayload());
      expect(res.success).toBe(false);
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("checkClientDuplicatesAction", () => {
    it("devuelve vacío sin sesión activa", async () => {
      mockResolveActiveOrganization.mockResolvedValueOnce({
        userId: null,
        active: null,
      });

      const res = await checkClientDuplicatesAction({
        documentNumber: "44556677",
        phones: [{ numero: "987654321" }],
      });

      expect(res).toEqual({ duplicateDocument: null, phoneWarnings: [] });
      expect(mockFindClientByNormalizedDocument).not.toHaveBeenCalled();
      expect(mockFindClientsByPhoneDigits).not.toHaveBeenCalled();
    });

    it("consulta duplicados de documento y teléfonos filtrados por la empresa activa", async () => {
      mockFindClientByNormalizedDocument.mockResolvedValueOnce({
        id: OTHER_CLIENT_ID,
        nombre_completo: "Lucía Vega",
        documento_tipo: "DNI",
        documento_numero: "44556677",
      });
      mockFindClientsByPhoneDigits.mockResolvedValueOnce([
        {
          clientKey: "tel-1",
          numero: "+51 987654321",
          numero_digitos: "51987654321",
          existingClientId: OTHER_CLIENT_ID,
          existingClientName: "Lucía Vega",
        },
      ]);

      const res = await checkClientDuplicatesAction({
        documentNumber: "44556677",
        phones: [{ clientKey: "tel-1", numero: "+51 987654321" }],
        excludeClientId: VALID_CLIENT_ID,
      });

      expect(mockFindClientByNormalizedDocument).toHaveBeenCalledWith(
        "emp-1",
        "44556677",
        VALID_CLIENT_ID,
      );
      expect(mockFindClientsByPhoneDigits).toHaveBeenCalledWith(
        "emp-1",
        [{ clientKey: "tel-1", numero: "+51 987654321" }],
        VALID_CLIENT_ID,
      );
      expect(res.duplicateDocument?.id).toBe(OTHER_CLIENT_ID);
      expect(res.phoneWarnings).toHaveLength(1);
    });

    it("omite llamadas al repositorio cuando documento y teléfonos están vacíos", async () => {
      const res = await checkClientDuplicatesAction({
        documentNumber: "   ",
        phones: [],
      });

      expect(res).toEqual({ duplicateDocument: null, phoneWarnings: [] });
      expect(mockFindClientByNormalizedDocument).not.toHaveBeenCalled();
      expect(mockFindClientsByPhoneDigits).not.toHaveBeenCalled();
    });
  });

  describe("getClientFichaDataAction", () => {
    it("rechaza UUID inválido sin consultar sesión ni BD", async () => {
      const res = await getClientFichaDataAction("not-a-uuid");
      expect(res).toEqual({
        ok: false,
        error: "Identificador de cliente inválido.",
      });
      expect(mockResolveActiveOrganization).not.toHaveBeenCalled();
    });

    it("rechaza sesión expirada o usuario sin acceso a clientes ni configuración", async () => {
      mockResolveActiveOrganization.mockResolvedValueOnce({
        userId: null,
        active: null,
      });
      const unauth = await getClientFichaDataAction(VALID_CLIENT_ID);
      expect(unauth.ok).toBe(false);

      mockGetDashboardContext.mockResolvedValueOnce({
        allowedModules: ["trabajos"],
        canAccessConfig: false,
      });
      const forbidden = await getClientFichaDataAction(VALID_CLIENT_ID);
      expect(forbidden).toEqual({
        ok: false,
        error: "Sin permiso para gestionar clientes.",
      });
      expect(mockGetClientDetail).not.toHaveBeenCalled();
    });

    it("devuelve error cuando el cliente no existe en la empresa activa (aislamiento tenant)", async () => {
      mockGetDashboardContext.mockResolvedValueOnce({
        allowedModules: ["clientes"],
        canAccessConfig: false,
      });
      mockGetClientDetail.mockResolvedValueOnce(null);
      mockGetClientEffectiveSegment.mockResolvedValueOnce(null);
      mockGetClientHistoryById.mockResolvedValueOnce({
        orders: [],
        quotes: [],
      });
      mockGetClientAuditHistoryById.mockResolvedValueOnce([]);

      const res = await getClientFichaDataAction(VALID_CLIENT_ID);
      expect(res).toEqual({
        ok: false,
        error: "No se encontró la ficha del cliente.",
      });
      expect(mockGetClientDetail).toHaveBeenCalledWith(
        "emp-1",
        VALID_CLIENT_ID,
      );
      expect(mockGetClientEffectiveSegment).toHaveBeenCalledWith(
        "emp-1",
        VALID_CLIENT_ID,
      );
      expect(mockGetClientHistoryById).toHaveBeenCalledWith(
        "emp-1",
        VALID_CLIENT_ID,
      );
      expect(mockGetClientAuditHistoryById).toHaveBeenCalledWith(
        "emp-1",
        VALID_CLIENT_ID,
      );
    });

    it("devuelve detalle, segmento e historial cuando el usuario tiene acceso (módulo clientes o config)", async () => {
      mockGetDashboardContext.mockResolvedValueOnce({
        allowedModules: [],
        canAccessConfig: true,
      });
      const detail = { id: VALID_CLIENT_ID, empresa_id: "emp-1" };
      const segment = { key: "vip", label: "VIP", color: "#F2A93B" };
      const orders = [{ id: "ot-1", codigo: "OT-001" }];
      const quotes = [{ id: "cot-1", codigo: "COT-001" }];
      const auditEvents = [
        {
          id: "1",
          actorNombre: "Wilmer",
          accion: "Creado",
          resumen: "Cliente creado",
          camposModificados: [],
          creadoEnFormatted: "10/12/2026, 07:00 a. m.",
        },
      ];
      mockGetClientDetail.mockResolvedValueOnce(detail);
      mockGetClientEffectiveSegment.mockResolvedValueOnce(segment);
      mockGetClientHistoryById.mockResolvedValueOnce({ orders, quotes });
      mockGetClientAuditHistoryById.mockResolvedValueOnce(auditEvents);

      const res = await getClientFichaDataAction(VALID_CLIENT_ID);
      expect(res).toEqual({
        ok: true,
        data: { clientDetail: detail, segment, orders, quotes, auditEvents },
      });
    });
  });
});
