import type {
  ClientCommunicationUse,
  ClientCustomFieldValue,
  ClientPersonType,
} from "@vittkly/shared";

export interface ClientAuditActor {
  id: string;
  nombre: string;
}

export interface ClientPhoneRecord {
  id: string;
  tipo: string;
  numero: string;
  numero_digitos: string | null;
  etiqueta_contacto: string | null;
  es_principal: boolean;
  usos: ClientCommunicationUse[];
}

export interface ClientEmailRecord {
  id: string;
  tipo: string;
  correo: string;
  etiqueta_contacto: string | null;
  es_principal: boolean;
  usos: ClientCommunicationUse[];
}

export interface ClientAddressRecord {
  id: string;
  tipo: string;
  direccion: string;
  departamento: string | null;
  provincia: string | null;
  distrito: string | null;
  anillo_cobertura: string | null;
  referencia: string | null;
  latitud: number | null;
  longitud: number | null;
  es_principal: boolean;
}

export interface ClientListItem {
  id: string;
  tipo_persona: ClientPersonType;
  nombre_completo: string;
  nombres: string | null;
  apellidos: string | null;
  razon_social: string | null;
  nombre_comercial: string | null;
  documento_tipo: string | null;
  documento_numero: string | null;
  origen: string | null;
  notas: string | null;
  campos_personalizados: Record<string, ClientCustomFieldValue>;
  telefono_principal: {
    numero: string;
    tipo: string;
  } | null;
  telefonos_extra_count: number;
  correo_principal: string | null;
  direccion_principal: {
    direccion: string;
    distrito: string | null;
    provincia: string | null;
    departamento: string | null;
    latitud: number | null;
    longitud: number | null;
  } | null;
  direcciones_extra_count: number;
  creado_en: string;
  actualizado_en: string;
  registrado_fecha_corta: string;
  telefonos: ClientPhoneRecord[];
  correos: ClientEmailRecord[];
  direcciones: ClientAddressRecord[];
  creado_por_nombre: string | null;
  actualizado_por_nombre: string | null;
  creado_en_formatted: string;
  actualizado_en_formatted: string;
  fue_editado: boolean;
}

export interface ClientDetail {
  id: string;
  empresa_id: string;
  tipo_persona: ClientPersonType;
  nombre_completo: string;
  nombres: string | null;
  apellidos: string | null;
  razon_social: string | null;
  nombre_comercial: string | null;
  documento_tipo: string | null;
  documento_numero: string | null;
  origen: string | null;
  notas: string | null;
  campos_personalizados: Record<string, ClientCustomFieldValue>;
  telefonos: ClientPhoneRecord[];
  correos: ClientEmailRecord[];
  direcciones: ClientAddressRecord[];
  creado_por: ClientAuditActor | null;
  actualizado_por: ClientAuditActor | null;
  creado_en: string;
  actualizado_en: string;
  creado_en_formatted: string;
  actualizado_en_formatted: string;
  registrado_fecha_corta: string;
  fue_editado: boolean;
}

export interface ClientDuplicateMatch {
  id: string;
  nombre_completo: string;
  documento_tipo: string | null;
  documento_numero: string | null;
}

export interface ClientPhoneWarning {
  clientKey?: string;
  numero: string;
  numero_digitos: string;
  existingClientId: string;
  existingClientName: string;
}

export interface ClientSaveResult {
  success: boolean;
  clienteId?: string;
  error?: string;
  isNetworkError?: boolean;
  fieldErrors?: Record<string, string>;
  duplicateDocument?: ClientDuplicateMatch;
  phoneWarnings?: ClientPhoneWarning[];
}
