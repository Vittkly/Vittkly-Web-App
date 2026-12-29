export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      auditoria: {
        Row: {
          accion: string;
          actor_correo: string | null;
          actor_nombre: string | null;
          antes: Json | null;
          campos_modificados: string[];
          creado_en: string;
          delta: Json | null;
          despues: Json | null;
          detalle: string | null;
          empresa_id: string | null;
          entidad_nombre: string | null;
          id: number;
          ip_address: unknown;
          metadatos: NonNullable<Json>;
          origen: string | null;
          registro_id: string | null;
          tabla: string;
          tipo_evento: string | null;
          usuario_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          accion: string;
          actor_correo?: string | null;
          actor_nombre?: string | null;
          antes?: Json | null;
          campos_modificados?: string[];
          creado_en?: string;
          delta?: Json | null;
          despues?: Json | null;
          detalle?: string | null;
          empresa_id?: string | null;
          entidad_nombre?: string | null;
          id?: never;
          ip_address?: unknown;
          metadatos?: NonNullable<Json>;
          origen?: string | null;
          registro_id?: string | null;
          tabla: string;
          tipo_evento?: string | null;
          usuario_id?: string | null;
        };
        Update: {
          accion?: string;
          actor_correo?: string | null;
          actor_nombre?: string | null;
          antes?: Json | null;
          campos_modificados?: string[];
          creado_en?: string;
          delta?: Json | null;
          despues?: Json | null;
          detalle?: string | null;
          empresa_id?: string | null;
          entidad_nombre?: string | null;
          id?: never;
          ip_address?: unknown;
          metadatos?: NonNullable<Json>;
          origen?: string | null;
          registro_id?: string | null;
          tabla?: string;
          tipo_evento?: string | null;
          usuario_id?: string | null;
        };
        Relationships: [];
      };
      bloqueos_modulo: {
        Row: {
          creado_en: string;
          empresa_id: string;
          id: string;
          modulo_codigo: string;
          perfil_id: string | null;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          creado_en?: string;
          empresa_id: string;
          id?: string;
          modulo_codigo: string;
          perfil_id?: string | null;
          usuario_id: string;
        };
        Update: {
          creado_en?: string;
          empresa_id?: string;
          id?: string;
          modulo_codigo?: string;
          perfil_id?: string | null;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bloqueos_modulo_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bloqueos_modulo_modulo_codigo_fkey';
            columns: ['modulo_codigo'];
            isOneToOne: false;
            referencedRelation: 'modulos';
            referencedColumns: ['codigo'];
          },
          {
            foreignKeyName: 'bloqueos_modulo_perfil_id_fkey';
            columns: ['perfil_id'];
            isOneToOne: false;
            referencedRelation: 'perfiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bloqueos_modulo_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      casos_soporte: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          celular_contacto: string | null;
          correo_contacto: string | null;
          creado_en: string;
          empresa_id: string | null;
          estado: string;
          id: string;
          motivo: string;
          numero_documento: string | null;
          resolucion: string | null;
          tipo_documento: string | null;
          usuario_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          celular_contacto?: string | null;
          correo_contacto?: string | null;
          creado_en?: string;
          empresa_id?: string | null;
          estado?: string;
          id?: string;
          motivo: string;
          numero_documento?: string | null;
          resolucion?: string | null;
          tipo_documento?: string | null;
          usuario_id?: string | null;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          celular_contacto?: string | null;
          correo_contacto?: string | null;
          creado_en?: string;
          empresa_id?: string | null;
          estado?: string;
          id?: string;
          motivo?: string;
          numero_documento?: string | null;
          resolucion?: string | null;
          tipo_documento?: string | null;
          usuario_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'casos_soporte_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'casos_soporte_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      cliente_correos: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          cliente_id: string;
          correo: string;
          correo_normalizado: string | null;
          creado_en: string;
          creado_por: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          es_principal: boolean;
          etiqueta_contacto: string | null;
          id: string;
          tipo: string;
          usos: string[];
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cliente_id: string;
          correo: string;
          correo_normalizado?: never;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          es_principal?: boolean;
          etiqueta_contacto?: string | null;
          id?: string;
          tipo?: string;
          usos?: string[];
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cliente_id?: string;
          correo?: string;
          correo_normalizado?: never;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          es_principal?: boolean;
          etiqueta_contacto?: string | null;
          id?: string;
          tipo?: string;
          usos?: string[];
        };
        Relationships: [
          {
            foreignKeyName: 'cliente_correos_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_correos_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_correos_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      cliente_direcciones: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          anillo_cobertura: string | null;
          cliente_id: string;
          creado_en: string;
          creado_por: string | null;
          departamento: string | null;
          direccion: string;
          distrito: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          es_principal: boolean;
          id: string;
          latitud: number | null;
          longitud: number | null;
          provincia: string | null;
          referencia: string | null;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          anillo_cobertura?: string | null;
          cliente_id: string;
          creado_en?: string;
          creado_por?: string | null;
          departamento?: string | null;
          direccion: string;
          distrito?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          es_principal?: boolean;
          id?: string;
          latitud?: number | null;
          longitud?: number | null;
          provincia?: string | null;
          referencia?: string | null;
          tipo?: string;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          anillo_cobertura?: string | null;
          cliente_id?: string;
          creado_en?: string;
          creado_por?: string | null;
          departamento?: string | null;
          direccion?: string;
          distrito?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          es_principal?: boolean;
          id?: string;
          latitud?: number | null;
          longitud?: number | null;
          provincia?: string | null;
          referencia?: string | null;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cliente_direcciones_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_direcciones_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_direcciones_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      cliente_sedes: {
        Row: {
          activa: boolean;
          actualizado_en: string;
          actualizado_por: string | null;
          anillo_cobertura: string | null;
          cliente_id: string;
          codigo: string | null;
          contacto_correo: string | null;
          contacto_nombre: string | null;
          contacto_telefono: string | null;
          creado_en: string;
          creado_por: string | null;
          direccion: string | null;
          direccion_id: string | null;
          distrito: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          id: string;
          latitud: number | null;
          longitud: number | null;
          nombre: string;
          notas: string | null;
          referencia: string | null;
        };
        ComputedFields: never;
        Insert: {
          activa?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          anillo_cobertura?: string | null;
          cliente_id: string;
          codigo?: string | null;
          contacto_correo?: string | null;
          contacto_nombre?: string | null;
          contacto_telefono?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          direccion?: string | null;
          direccion_id?: string | null;
          distrito?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          id?: string;
          latitud?: number | null;
          longitud?: number | null;
          nombre: string;
          notas?: string | null;
          referencia?: string | null;
        };
        Update: {
          activa?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          anillo_cobertura?: string | null;
          cliente_id?: string;
          codigo?: string | null;
          contacto_correo?: string | null;
          contacto_nombre?: string | null;
          contacto_telefono?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          direccion?: string | null;
          direccion_id?: string | null;
          distrito?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          id?: string;
          latitud?: number | null;
          longitud?: number | null;
          nombre?: string;
          notas?: string | null;
          referencia?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'cliente_sedes_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_sedes_direccion_id_fkey';
            columns: ['direccion_id'];
            isOneToOne: false;
            referencedRelation: 'cliente_direcciones';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_sedes_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_sedes_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      cliente_telefonos: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          cliente_id: string;
          creado_en: string;
          creado_por: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          es_principal: boolean;
          etiqueta_contacto: string | null;
          id: string;
          numero: string;
          numero_digitos: string | null;
          tipo: string;
          usos: string[];
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cliente_id: string;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          es_principal?: boolean;
          etiqueta_contacto?: string | null;
          id?: string;
          numero: string;
          numero_digitos?: never;
          tipo?: string;
          usos?: string[];
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cliente_id?: string;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          es_principal?: boolean;
          etiqueta_contacto?: string | null;
          id?: string;
          numero?: string;
          numero_digitos?: never;
          tipo?: string;
          usos?: string[];
        };
        Relationships: [
          {
            foreignKeyName: 'cliente_telefonos_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_telefonos_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_telefonos_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      cliente_vistas_guardadas: {
        Row: {
          actualizado_en: string;
          creado_en: string;
          empresa_id: string;
          filtros: Json;
          id: string;
          nombre: string;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          creado_en?: string;
          empresa_id: string;
          filtros?: Json;
          id?: string;
          nombre: string;
          usuario_id: string;
        };
        Update: {
          actualizado_en?: string;
          creado_en?: string;
          empresa_id?: string;
          filtros?: Json;
          id?: string;
          nombre?: string;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cliente_vistas_guardadas_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cliente_vistas_guardadas_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      clientes: {
        Row: {
          activo: boolean;
          actualizado_en: string;
          actualizado_por: string | null;
          apellidos: string | null;
          campos_personalizados: NonNullable<Json>;
          correo: string | null;
          creado_en: string;
          creado_por: string | null;
          direccion: string | null;
          distrito: string | null;
          documento_numero: string | null;
          documento_numero_normalizado: string | null;
          documento_tipo: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          id: string;
          latitud: number | null;
          longitud: number | null;
          nombre_comercial: string | null;
          nombre_completo: string;
          nombres: string | null;
          notas: string | null;
          origen: string | null;
          razon_social: string | null;
          referencia: string | null;
          segmento_calculado: string;
          segmento_manual: string | null;
          telefono: string | null;
          texto_busqueda: string | null;
          tipo_persona: string;
        };
        ComputedFields: never;
        Insert: {
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          apellidos?: string | null;
          campos_personalizados?: NonNullable<Json>;
          correo?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          direccion?: string | null;
          distrito?: string | null;
          documento_numero?: string | null;
          documento_numero_normalizado?: never;
          documento_tipo?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          id?: string;
          latitud?: number | null;
          longitud?: number | null;
          nombre_comercial?: string | null;
          nombre_completo: string;
          nombres?: string | null;
          notas?: string | null;
          origen?: string | null;
          razon_social?: string | null;
          referencia?: string | null;
          segmento_calculado?: string;
          segmento_manual?: string | null;
          telefono?: string | null;
          texto_busqueda?: never;
          tipo_persona?: string;
        };
        Update: {
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          apellidos?: string | null;
          campos_personalizados?: NonNullable<Json>;
          correo?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          direccion?: string | null;
          distrito?: string | null;
          documento_numero?: string | null;
          documento_numero_normalizado?: never;
          documento_tipo?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          id?: string;
          latitud?: number | null;
          longitud?: number | null;
          nombre_comercial?: string | null;
          nombre_completo?: string;
          nombres?: string | null;
          notas?: string | null;
          origen?: string | null;
          razon_social?: string | null;
          referencia?: string | null;
          segmento_calculado?: string;
          segmento_manual?: string | null;
          telefono?: string | null;
          texto_busqueda?: never;
          tipo_persona?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'clientes_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'clientes_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      clientes_configuracion: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          anillos_cobertura: NonNullable<Json>;
          campos_personalizados: NonNullable<Json>;
          creado_en: string;
          creado_por: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          id: string;
          origenes_cliente: NonNullable<Json>;
          tipos_correo: NonNullable<Json>;
          tipos_direccion: NonNullable<Json>;
          tipos_documento: NonNullable<Json>;
          tipos_telefono: NonNullable<Json>;
          umbrales_segmentos: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          anillos_cobertura?: NonNullable<Json>;
          campos_personalizados?: NonNullable<Json>;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          id?: string;
          origenes_cliente?: NonNullable<Json>;
          tipos_correo?: NonNullable<Json>;
          tipos_direccion?: NonNullable<Json>;
          tipos_documento?: NonNullable<Json>;
          tipos_telefono?: NonNullable<Json>;
          umbrales_segmentos?: NonNullable<Json>;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          anillos_cobertura?: NonNullable<Json>;
          campos_personalizados?: NonNullable<Json>;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          id?: string;
          origenes_cliente?: NonNullable<Json>;
          tipos_correo?: NonNullable<Json>;
          tipos_direccion?: NonNullable<Json>;
          tipos_documento?: NonNullable<Json>;
          tipos_telefono?: NonNullable<Json>;
          umbrales_segmentos?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: 'clientes_configuracion_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'clientes_configuracion_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      contratos: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          cliente_id: string;
          codigo: string;
          condiciones: string | null;
          creado_en: string;
          creado_por: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          estado: string;
          fecha_fin: string | null;
          fecha_inicio: string | null;
          frecuencia: string | null;
          id: string;
          modelo_operacion: string;
          moneda: string;
          monto_mensual: number;
          nombre: string;
          notas: string | null;
          sede_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cliente_id: string;
          codigo: string;
          condiciones?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          estado?: string;
          fecha_fin?: string | null;
          fecha_inicio?: string | null;
          frecuencia?: string | null;
          id?: string;
          modelo_operacion?: string;
          moneda?: string;
          monto_mensual?: number;
          nombre: string;
          notas?: string | null;
          sede_id?: string | null;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cliente_id?: string;
          codigo?: string;
          condiciones?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          estado?: string;
          fecha_fin?: string | null;
          fecha_inicio?: string | null;
          frecuencia?: string | null;
          id?: string;
          modelo_operacion?: string;
          moneda?: string;
          monto_mensual?: number;
          nombre?: string;
          notas?: string | null;
          sede_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'contratos_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contratos_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contratos_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contratos_sede_id_fkey';
            columns: ['sede_id'];
            isOneToOne: false;
            referencedRelation: 'cliente_sedes';
            referencedColumns: ['id'];
          },
        ];
      };
      cotizacion_items: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          cantidad: number;
          cotizacion_id: string;
          creado_en: string;
          creado_por: string | null;
          descripcion: string;
          descuento: number;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          id: string;
          notas: string | null;
          orden: number;
          precio_unitario: number;
          servicio_id: string | null;
          subtotal: number;
          unidad_medida: string;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cantidad?: number;
          cotizacion_id: string;
          creado_en?: string;
          creado_por?: string | null;
          descripcion: string;
          descuento?: number;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          id?: string;
          notas?: string | null;
          orden?: number;
          precio_unitario?: number;
          servicio_id?: string | null;
          subtotal?: number;
          unidad_medida?: string;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cantidad?: number;
          cotizacion_id?: string;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string;
          descuento?: number;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          id?: string;
          notas?: string | null;
          orden?: number;
          precio_unitario?: number;
          servicio_id?: string | null;
          subtotal?: number;
          unidad_medida?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cotizacion_items_cotizacion_id_fkey';
            columns: ['cotizacion_id'];
            isOneToOne: false;
            referencedRelation: 'cotizaciones';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cotizacion_items_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cotizacion_items_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cotizacion_items_servicio_id_fkey';
            columns: ['servicio_id'];
            isOneToOne: false;
            referencedRelation: 'servicios_tarifario';
            referencedColumns: ['id'];
          },
        ];
      };
      cotizaciones: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          aprobada_en: string | null;
          cliente_id: string;
          codigo: string;
          condiciones_comerciales: string | null;
          contrato_id: string | null;
          creado_en: string;
          creado_por: string | null;
          descuento: number;
          direccion_id: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          estado: string;
          fecha_emision: string;
          id: string;
          igv: number;
          incluye_igv: boolean;
          modelo_operacion: string;
          moneda: string;
          notas_cliente: string | null;
          notas_internas: string | null;
          sede_id: string | null;
          subtotal: number;
          titulo: string | null;
          total: number;
          valido_hasta: string | null;
          vendedor_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          aprobada_en?: string | null;
          cliente_id: string;
          codigo: string;
          condiciones_comerciales?: string | null;
          contrato_id?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          descuento?: number;
          direccion_id?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          estado?: string;
          fecha_emision?: string;
          id?: string;
          igv?: number;
          incluye_igv?: boolean;
          modelo_operacion?: string;
          moneda?: string;
          notas_cliente?: string | null;
          notas_internas?: string | null;
          sede_id?: string | null;
          subtotal?: number;
          titulo?: string | null;
          total?: number;
          valido_hasta?: string | null;
          vendedor_id?: string | null;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          aprobada_en?: string | null;
          cliente_id?: string;
          codigo?: string;
          condiciones_comerciales?: string | null;
          contrato_id?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          descuento?: number;
          direccion_id?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          estado?: string;
          fecha_emision?: string;
          id?: string;
          igv?: number;
          incluye_igv?: boolean;
          modelo_operacion?: string;
          moneda?: string;
          notas_cliente?: string | null;
          notas_internas?: string | null;
          sede_id?: string | null;
          subtotal?: number;
          titulo?: string | null;
          total?: number;
          valido_hasta?: string | null;
          vendedor_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'cotizaciones_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cotizaciones_contrato_id_fkey';
            columns: ['contrato_id'];
            isOneToOne: false;
            referencedRelation: 'contratos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cotizaciones_direccion_id_fkey';
            columns: ['direccion_id'];
            isOneToOne: false;
            referencedRelation: 'cliente_direcciones';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cotizaciones_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cotizaciones_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cotizaciones_sede_id_fkey';
            columns: ['sede_id'];
            isOneToOne: false;
            referencedRelation: 'cliente_sedes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cotizaciones_vendedor_id_fkey';
            columns: ['vendedor_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      cuentas: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          correo_facturacion: string | null;
          creado_en: string;
          creado_por: string | null;
          eliminado_en: string | null;
          id: string;
          nombre: string;
          propietario_id: string;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          correo_facturacion?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          id?: string;
          nombre: string;
          propietario_id: string;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          correo_facturacion?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          id?: string;
          nombre?: string;
          propietario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cuentas_propietario_id_fkey';
            columns: ['propietario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      empresa_configuracion: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          ajustes: NonNullable<Json>;
          creado_en: string;
          creado_por: string | null;
          empresa_id: string;
          menu_acordeon: boolean;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          ajustes?: NonNullable<Json>;
          creado_en?: string;
          creado_por?: string | null;
          empresa_id: string;
          menu_acordeon?: boolean;
          version?: number;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          ajustes?: NonNullable<Json>;
          creado_en?: string;
          creado_por?: string | null;
          empresa_id?: string;
          menu_acordeon?: boolean;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'empresa_configuracion_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: true;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      empresas: {
        Row: {
          activa: boolean;
          actualizado_en: string;
          actualizado_por: string | null;
          ciudad: string | null;
          color_marca: string | null;
          creado_en: string;
          creado_por: string | null;
          cuenta_id: string;
          departamento: string | null;
          direccion: string | null;
          distrito: string | null;
          eliminado_en: string | null;
          icono_menu_ruta: string | null;
          id: string;
          logo_ruta: string | null;
          modelo_operacion: string;
          moneda: string;
          nombre_comercial: string | null;
          pais: string;
          provincia: string | null;
          razon_social: string;
          rubro: string | null;
          ruc: string | null;
          zona_horaria: string;
        };
        ComputedFields: never;
        Insert: {
          activa?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          ciudad?: string | null;
          color_marca?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          cuenta_id: string;
          departamento?: string | null;
          direccion?: string | null;
          distrito?: string | null;
          eliminado_en?: string | null;
          icono_menu_ruta?: string | null;
          id?: string;
          logo_ruta?: string | null;
          modelo_operacion?: string;
          moneda?: string;
          nombre_comercial?: string | null;
          pais?: string;
          provincia?: string | null;
          razon_social: string;
          rubro?: string | null;
          ruc?: string | null;
          zona_horaria?: string;
        };
        Update: {
          activa?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          ciudad?: string | null;
          color_marca?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          cuenta_id?: string;
          departamento?: string | null;
          direccion?: string | null;
          distrito?: string | null;
          eliminado_en?: string | null;
          icono_menu_ruta?: string | null;
          id?: string;
          logo_ruta?: string | null;
          modelo_operacion?: string;
          moneda?: string;
          nombre_comercial?: string | null;
          pais?: string;
          provincia?: string | null;
          razon_social?: string;
          rubro?: string | null;
          ruc?: string | null;
          zona_horaria?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'empresas_cuenta_id_fkey';
            columns: ['cuenta_id'];
            isOneToOne: false;
            referencedRelation: 'cuentas';
            referencedColumns: ['id'];
          },
        ];
      };
      evidencias_orden: {
        Row: {
          creado_en: string;
          creado_por: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          id: string;
          item_codigo: string | null;
          nota: string | null;
          orden_trabajo_id: string;
          storage_path: string;
          tipo: string;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          id?: string;
          item_codigo?: string | null;
          nota?: string | null;
          orden_trabajo_id: string;
          storage_path: string;
          tipo: string;
          usuario_id: string;
        };
        Update: {
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          id?: string;
          item_codigo?: string | null;
          nota?: string | null;
          orden_trabajo_id?: string;
          storage_path?: string;
          tipo?: string;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'evidencias_orden_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'evidencias_orden_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'evidencias_orden_orden_trabajo_id_fkey';
            columns: ['orden_trabajo_id'];
            isOneToOne: false;
            referencedRelation: 'ordenes_trabajo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'evidencias_orden_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      intentos_ingreso: {
        Row: {
          bloqueado_hasta: string | null;
          fallidos: number;
          identificador: string;
          ultimo_fallo_en: string | null;
        };
        ComputedFields: never;
        Insert: {
          bloqueado_hasta?: string | null;
          fallidos?: number;
          identificador: string;
          ultimo_fallo_en?: string | null;
        };
        Update: {
          bloqueado_hasta?: string | null;
          fallidos?: number;
          identificador?: string;
          ultimo_fallo_en?: string | null;
        };
        Relationships: [];
      };
      invitaciones: {
        Row: {
          acceso_app: boolean;
          acceso_web: boolean;
          actualizado_en: string;
          actualizado_por: string | null;
          apellidos: string | null;
          cargo: string | null;
          celular: string | null;
          codigo_hash: string;
          correo: string | null;
          creado_en: string;
          creado_por: string | null;
          datos_enmascarados: Json | null;
          empresa_id: string;
          estado: string;
          id: string;
          motivo_rechazo: string | null;
          nombres: string | null;
          numero_documento: string | null;
          perfil_id: string;
          respondida_en: string | null;
          tipo: string;
          tipo_documento: string | null;
          token_hash: string | null;
          usada_en: string | null;
          usada_por: string | null;
          usuario_id: string | null;
          vence_en: string;
        };
        ComputedFields: never;
        Insert: {
          acceso_app?: boolean;
          acceso_web?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          apellidos?: string | null;
          cargo?: string | null;
          celular?: string | null;
          codigo_hash: string;
          correo?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          datos_enmascarados?: Json | null;
          empresa_id: string;
          estado?: string;
          id?: string;
          motivo_rechazo?: string | null;
          nombres?: string | null;
          numero_documento?: string | null;
          perfil_id: string;
          respondida_en?: string | null;
          tipo?: string;
          tipo_documento?: string | null;
          token_hash?: string | null;
          usada_en?: string | null;
          usada_por?: string | null;
          usuario_id?: string | null;
          vence_en?: string;
        };
        Update: {
          acceso_app?: boolean;
          acceso_web?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          apellidos?: string | null;
          cargo?: string | null;
          celular?: string | null;
          codigo_hash?: string;
          correo?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          datos_enmascarados?: Json | null;
          empresa_id?: string;
          estado?: string;
          id?: string;
          motivo_rechazo?: string | null;
          nombres?: string | null;
          numero_documento?: string | null;
          perfil_id?: string;
          respondida_en?: string | null;
          tipo?: string;
          tipo_documento?: string | null;
          token_hash?: string | null;
          usada_en?: string | null;
          usada_por?: string | null;
          usuario_id?: string | null;
          vence_en?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'invitaciones_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invitaciones_perfil_id_fkey';
            columns: ['perfil_id'];
            isOneToOne: false;
            referencedRelation: 'perfiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invitaciones_usada_por_fkey';
            columns: ['usada_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'invitaciones_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      membresias: {
        Row: {
          acceso_app: boolean;
          acceso_web: boolean;
          activo: boolean;
          actualizado_en: string;
          actualizado_por: string | null;
          cargo: string | null;
          correo_corporativo: string | null;
          creado_en: string;
          creado_por: string | null;
          desde: string | null;
          desvinculada_en: string | null;
          empresa_id: string;
          es_propietario: boolean;
          estado: string;
          id: string;
          invitacion_id: string | null;
          invitado_por: string | null;
          perfil_id: string;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          acceso_app?: boolean;
          acceso_web?: boolean;
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          cargo?: string | null;
          correo_corporativo?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          desde?: string | null;
          desvinculada_en?: string | null;
          empresa_id: string;
          es_propietario?: boolean;
          estado?: string;
          id?: string;
          invitacion_id?: string | null;
          invitado_por?: string | null;
          perfil_id: string;
          usuario_id: string;
        };
        Update: {
          acceso_app?: boolean;
          acceso_web?: boolean;
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          cargo?: string | null;
          correo_corporativo?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          desde?: string | null;
          desvinculada_en?: string | null;
          empresa_id?: string;
          es_propietario?: boolean;
          estado?: string;
          id?: string;
          invitacion_id?: string | null;
          invitado_por?: string | null;
          perfil_id?: string;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'membresias_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'membresias_invitacion_id_fkey';
            columns: ['invitacion_id'];
            isOneToOne: false;
            referencedRelation: 'invitaciones';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'membresias_invitado_por_fkey';
            columns: ['invitado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'membresias_perfil_id_fkey';
            columns: ['perfil_id'];
            isOneToOne: false;
            referencedRelation: 'perfiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'membresias_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      modulos: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          codigo: string;
          creado_en: string;
          creado_por: string | null;
          disponible: boolean;
          etapa: number;
          grupo: string;
          modelo: string;
          nombre: string;
          orden: number;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo: string;
          creado_en?: string;
          creado_por?: string | null;
          disponible?: boolean;
          etapa: number;
          grupo: string;
          modelo: string;
          nombre: string;
          orden?: number;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo?: string;
          creado_en?: string;
          creado_por?: string | null;
          disponible?: boolean;
          etapa?: number;
          grupo?: string;
          modelo?: string;
          nombre?: string;
          orden?: number;
        };
        Relationships: [];
      };
      ordenes_trabajo: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          cliente_id: string;
          codigo: string;
          completado_en: string | null;
          contrato_id: string | null;
          cotizacion_id: string | null;
          creado_en: string;
          creado_por: string | null;
          descripcion: string | null;
          direccion_id: string | null;
          direccion_servicio: string | null;
          distrito: string | null;
          duracion_estimada_min: number;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          en_ruta_eta_min: number | null;
          estado: string;
          estado_validacion: string;
          fecha_programada: string;
          frecuencia_recurrencia: string | null;
          hora_inicio_estimada: string | null;
          id: string;
          iniciado_en: string | null;
          instrucciones: string | null;
          latitud: number | null;
          longitud: number | null;
          metodo_pago: string;
          modelo_operacion: string;
          moneda: string;
          monto_total: number;
          observacion_validacion: string | null;
          pagado_en: string | null;
          sede_id: string | null;
          tecnico_id: string | null;
          tipo: string;
          titulo: string;
          validado_en: string | null;
          validado_por: string | null;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cliente_id: string;
          codigo: string;
          completado_en?: string | null;
          contrato_id?: string | null;
          cotizacion_id?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string | null;
          direccion_id?: string | null;
          direccion_servicio?: string | null;
          distrito?: string | null;
          duracion_estimada_min?: number;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          en_ruta_eta_min?: number | null;
          estado?: string;
          estado_validacion?: string;
          fecha_programada: string;
          frecuencia_recurrencia?: string | null;
          hora_inicio_estimada?: string | null;
          id?: string;
          iniciado_en?: string | null;
          instrucciones?: string | null;
          latitud?: number | null;
          longitud?: number | null;
          metodo_pago?: string;
          modelo_operacion?: string;
          moneda?: string;
          monto_total?: number;
          observacion_validacion?: string | null;
          pagado_en?: string | null;
          sede_id?: string | null;
          tecnico_id?: string | null;
          tipo?: string;
          titulo: string;
          validado_en?: string | null;
          validado_por?: string | null;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cliente_id?: string;
          codigo?: string;
          completado_en?: string | null;
          contrato_id?: string | null;
          cotizacion_id?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string | null;
          direccion_id?: string | null;
          direccion_servicio?: string | null;
          distrito?: string | null;
          duracion_estimada_min?: number;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          en_ruta_eta_min?: number | null;
          estado?: string;
          estado_validacion?: string;
          fecha_programada?: string;
          frecuencia_recurrencia?: string | null;
          hora_inicio_estimada?: string | null;
          id?: string;
          iniciado_en?: string | null;
          instrucciones?: string | null;
          latitud?: number | null;
          longitud?: number | null;
          metodo_pago?: string;
          modelo_operacion?: string;
          moneda?: string;
          monto_total?: number;
          observacion_validacion?: string | null;
          pagado_en?: string | null;
          sede_id?: string | null;
          tecnico_id?: string | null;
          tipo?: string;
          titulo?: string;
          validado_en?: string | null;
          validado_por?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ordenes_trabajo_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'clientes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ordenes_trabajo_contrato_id_fkey';
            columns: ['contrato_id'];
            isOneToOne: false;
            referencedRelation: 'contratos';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ordenes_trabajo_cotizacion_id_fkey';
            columns: ['cotizacion_id'];
            isOneToOne: false;
            referencedRelation: 'cotizaciones';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ordenes_trabajo_direccion_id_fkey';
            columns: ['direccion_id'];
            isOneToOne: false;
            referencedRelation: 'cliente_direcciones';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ordenes_trabajo_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ordenes_trabajo_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ordenes_trabajo_sede_id_fkey';
            columns: ['sede_id'];
            isOneToOne: false;
            referencedRelation: 'cliente_sedes';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ordenes_trabajo_tecnico_id_fkey';
            columns: ['tecnico_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ordenes_trabajo_validado_por_fkey';
            columns: ['validado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      perfil_permisos: {
        Row: {
          alcance: string | null;
          creado_en: string;
          creado_por: string | null;
          perfil_id: string;
          permiso_codigo: string;
        };
        ComputedFields: never;
        Insert: {
          alcance?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          perfil_id: string;
          permiso_codigo: string;
        };
        Update: {
          alcance?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          perfil_id?: string;
          permiso_codigo?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'perfil_permisos_perfil_id_fkey';
            columns: ['perfil_id'];
            isOneToOne: false;
            referencedRelation: 'perfiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'perfil_permisos_permiso_codigo_fkey';
            columns: ['permiso_codigo'];
            isOneToOne: false;
            referencedRelation: 'permisos';
            referencedColumns: ['codigo'];
          },
        ];
      };
      perfiles: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          codigo: string | null;
          configuracion: NonNullable<Json>;
          creado_en: string;
          creado_por: string | null;
          descripcion: string | null;
          empresa_id: string | null;
          es_base: boolean;
          id: string;
          nombre: string;
          recomendado_para: string | null;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo?: string | null;
          configuracion?: NonNullable<Json>;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string | null;
          empresa_id?: string | null;
          es_base?: boolean;
          id?: string;
          nombre: string;
          recomendado_para?: string | null;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo?: string | null;
          configuracion?: NonNullable<Json>;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string | null;
          empresa_id?: string | null;
          es_base?: boolean;
          id?: string;
          nombre?: string;
          recomendado_para?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'perfiles_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      permisos: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          codigo: string;
          con_alcance: boolean;
          creado_en: string;
          creado_por: string | null;
          descripcion: string;
          modulo_codigo: string;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo: string;
          con_alcance?: boolean;
          creado_en?: string;
          creado_por?: string | null;
          descripcion: string;
          modulo_codigo: string;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo?: string;
          con_alcance?: boolean;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string;
          modulo_codigo?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'permisos_modulo_codigo_fkey';
            columns: ['modulo_codigo'];
            isOneToOne: false;
            referencedRelation: 'modulos';
            referencedColumns: ['codigo'];
          },
        ];
      };
      plan_modulos: {
        Row: {
          creado_en: string;
          creado_por: string | null;
          modulo_codigo: string;
          plan_id: string;
        };
        ComputedFields: never;
        Insert: {
          creado_en?: string;
          creado_por?: string | null;
          modulo_codigo: string;
          plan_id: string;
        };
        Update: {
          creado_en?: string;
          creado_por?: string | null;
          modulo_codigo?: string;
          plan_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'plan_modulos_modulo_codigo_fkey';
            columns: ['modulo_codigo'];
            isOneToOne: false;
            referencedRelation: 'modulos';
            referencedColumns: ['codigo'];
          },
          {
            foreignKeyName: 'plan_modulos_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'planes';
            referencedColumns: ['id'];
          },
        ];
      };
      planes: {
        Row: {
          activo: boolean;
          actualizado_en: string;
          actualizado_por: string | null;
          codigo: string;
          creado_en: string;
          creado_por: string | null;
          id: string;
          moneda: string;
          nombre: string;
          orden: number;
          precio_anual_centimos: number | null;
          precio_mensual_centimos: number | null;
          usuarios_incluidos: number;
        };
        ComputedFields: never;
        Insert: {
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo: string;
          creado_en?: string;
          creado_por?: string | null;
          id?: string;
          moneda?: string;
          nombre: string;
          orden?: number;
          precio_anual_centimos?: number | null;
          precio_mensual_centimos?: number | null;
          usuarios_incluidos?: number;
        };
        Update: {
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo?: string;
          creado_en?: string;
          creado_por?: string | null;
          id?: string;
          moneda?: string;
          nombre?: string;
          orden?: number;
          precio_anual_centimos?: number | null;
          precio_mensual_centimos?: number | null;
          usuarios_incluidos?: number;
        };
        Relationships: [];
      };
      plantillas_formulario: {
        Row: {
          activa: boolean;
          actualizado_en: string;
          actualizado_por: string | null;
          codigo: string;
          creado_en: string;
          creado_por: string | null;
          descripcion: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          es_predeterminada: boolean;
          esquema_campos: NonNullable<Json>;
          id: string;
          nombre: string;
          tipo: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          activa?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo?: string;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          es_predeterminada?: boolean;
          esquema_campos?: NonNullable<Json>;
          id?: string;
          nombre?: string;
          tipo?: string;
          version?: number;
        };
        Update: {
          activa?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          codigo?: string;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          es_predeterminada?: boolean;
          esquema_campos?: NonNullable<Json>;
          id?: string;
          nombre?: string;
          tipo?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'plantillas_formulario_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'plantillas_formulario_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      preferencias_usuario: {
        Row: {
          actualizado_en: string;
          grupos_abiertos: NonNullable<Json>;
          menu_contraido: boolean;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          grupos_abiertos?: NonNullable<Json>;
          menu_contraido?: boolean;
          usuario_id: string;
        };
        Update: {
          actualizado_en?: string;
          grupos_abiertos?: NonNullable<Json>;
          menu_contraido?: boolean;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'preferencias_usuario_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: true;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      registros_tiempo: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          creado_en: string;
          creado_por: string | null;
          duracion_segundos: number | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          finalizado_en: string | null;
          id: string;
          iniciado_en: string;
          nota: string | null;
          orden_trabajo_id: string | null;
          tipo: string;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          duracion_segundos?: number | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          finalizado_en?: string | null;
          id?: string;
          iniciado_en: string;
          nota?: string | null;
          orden_trabajo_id?: string | null;
          tipo: string;
          usuario_id: string;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          duracion_segundos?: number | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          finalizado_en?: string | null;
          id?: string;
          iniciado_en?: string;
          nota?: string | null;
          orden_trabajo_id?: string | null;
          tipo?: string;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'registros_tiempo_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'registros_tiempo_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'registros_tiempo_orden_trabajo_id_fkey';
            columns: ['orden_trabajo_id'];
            isOneToOne: false;
            referencedRelation: 'ordenes_trabajo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'registros_tiempo_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      respuestas_formulario: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          calificacion_csat: number | null;
          completado_en: string | null;
          creado_en: string;
          creado_por: string | null;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          encuesta_omitida: boolean;
          estado: string;
          firma_conformidad_en: string | null;
          firma_conformidad_path: string | null;
          firma_inicio_en: string | null;
          firma_inicio_path: string | null;
          id: string;
          nombre_firmante: string | null;
          nps_score: number | null;
          orden_trabajo_id: string;
          paso_actual: number;
          plantilla_id: string | null;
          respuestas: NonNullable<Json>;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          calificacion_csat?: number | null;
          completado_en?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          encuesta_omitida?: boolean;
          estado?: string;
          firma_conformidad_en?: string | null;
          firma_conformidad_path?: string | null;
          firma_inicio_en?: string | null;
          firma_inicio_path?: string | null;
          id?: string;
          nombre_firmante?: string | null;
          nps_score?: number | null;
          orden_trabajo_id: string;
          paso_actual?: number;
          plantilla_id?: string | null;
          respuestas?: NonNullable<Json>;
          usuario_id: string;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          calificacion_csat?: number | null;
          completado_en?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          encuesta_omitida?: boolean;
          estado?: string;
          firma_conformidad_en?: string | null;
          firma_conformidad_path?: string | null;
          firma_inicio_en?: string | null;
          firma_inicio_path?: string | null;
          id?: string;
          nombre_firmante?: string | null;
          nps_score?: number | null;
          orden_trabajo_id?: string;
          paso_actual?: number;
          plantilla_id?: string | null;
          respuestas?: NonNullable<Json>;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'respuestas_formulario_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'respuestas_formulario_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'respuestas_formulario_orden_trabajo_id_fkey';
            columns: ['orden_trabajo_id'];
            isOneToOne: true;
            referencedRelation: 'ordenes_trabajo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'respuestas_formulario_plantilla_id_fkey';
            columns: ['plantilla_id'];
            isOneToOne: false;
            referencedRelation: 'plantillas_formulario';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'respuestas_formulario_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      servicios_tarifario: {
        Row: {
          activo: boolean;
          actualizado_en: string;
          actualizado_por: string | null;
          categoria: string | null;
          codigo: string | null;
          creado_en: string;
          creado_por: string | null;
          descripcion: string | null;
          duracion_estimada_min: number;
          eliminado_en: string | null;
          eliminado_por: string | null;
          empresa_id: string;
          id: string;
          incluye_igv: boolean;
          metadatos: NonNullable<Json>;
          modelo_operacion: string;
          moneda: string;
          nombre: string;
          orden: number;
          precio_base: number;
          unidad_medida: string;
        };
        ComputedFields: never;
        Insert: {
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          categoria?: string | null;
          codigo?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string | null;
          duracion_estimada_min?: number;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id: string;
          id?: string;
          incluye_igv?: boolean;
          metadatos?: NonNullable<Json>;
          modelo_operacion?: string;
          moneda?: string;
          nombre: string;
          orden?: number;
          precio_base?: number;
          unidad_medida?: string;
        };
        Update: {
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          categoria?: string | null;
          codigo?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          descripcion?: string | null;
          duracion_estimada_min?: number;
          eliminado_en?: string | null;
          eliminado_por?: string | null;
          empresa_id?: string;
          id?: string;
          incluye_igv?: boolean;
          metadatos?: NonNullable<Json>;
          modelo_operacion?: string;
          moneda?: string;
          nombre?: string;
          orden?: number;
          precio_base?: number;
          unidad_medida?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'servicios_tarifario_eliminado_por_fkey';
            columns: ['eliminado_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'servicios_tarifario_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      solicitudes_salida: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          comentario_resolucion: string | null;
          creado_en: string;
          empresa_id: string;
          estado: string;
          id: string;
          membresia_id: string;
          motivo: string | null;
          resuelto_en: string | null;
          resuelto_por: string | null;
          servicios_futuros: number;
          soporte_desde: string;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          comentario_resolucion?: string | null;
          creado_en?: string;
          empresa_id: string;
          estado?: string;
          id?: string;
          membresia_id: string;
          motivo?: string | null;
          resuelto_en?: string | null;
          resuelto_por?: string | null;
          servicios_futuros?: number;
          soporte_desde?: string;
          usuario_id: string;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          comentario_resolucion?: string | null;
          creado_en?: string;
          empresa_id?: string;
          estado?: string;
          id?: string;
          membresia_id?: string;
          motivo?: string | null;
          resuelto_en?: string | null;
          resuelto_por?: string | null;
          servicios_futuros?: number;
          soporte_desde?: string;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'solicitudes_salida_empresa_id_fkey';
            columns: ['empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'solicitudes_salida_membresia_id_fkey';
            columns: ['membresia_id'];
            isOneToOne: false;
            referencedRelation: 'membresias';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'solicitudes_salida_resuelto_por_fkey';
            columns: ['resuelto_por'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'solicitudes_salida_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      staff_plataforma: {
        Row: {
          activo: boolean;
          actualizado_en: string;
          actualizado_por: string | null;
          creado_en: string;
          creado_por: string | null;
          rol: string;
          usuario_id: string;
        };
        ComputedFields: never;
        Insert: {
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          rol: string;
          usuario_id: string;
        };
        Update: {
          activo?: boolean;
          actualizado_en?: string;
          actualizado_por?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          rol?: string;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'staff_plataforma_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: true;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
      suscripciones: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          cancelada_en: string | null;
          creado_en: string;
          creado_por: string | null;
          cuenta_id: string;
          estado: string;
          id: string;
          inicio_en: string;
          periodo: string;
          plan_id: string;
          prueba_hasta: string | null;
          renueva_en: string | null;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cancelada_en?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          cuenta_id: string;
          estado?: string;
          id?: string;
          inicio_en?: string;
          periodo?: string;
          plan_id: string;
          prueba_hasta?: string | null;
          renueva_en?: string | null;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          cancelada_en?: string | null;
          creado_en?: string;
          creado_por?: string | null;
          cuenta_id?: string;
          estado?: string;
          id?: string;
          inicio_en?: string;
          periodo?: string;
          plan_id?: string;
          prueba_hasta?: string | null;
          renueva_en?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'suscripciones_cuenta_id_fkey';
            columns: ['cuenta_id'];
            isOneToOne: true;
            referencedRelation: 'cuentas';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'suscripciones_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'planes';
            referencedColumns: ['id'];
          },
        ];
      };
      usuarios: {
        Row: {
          actualizado_en: string;
          actualizado_por: string | null;
          apellidos: string | null;
          avatar_ruta: string | null;
          celular: string | null;
          celular_verificado_en: string | null;
          correo: string | null;
          correo_verificado_en: string | null;
          creado_en: string;
          id: string;
          nombre: string;
          nombres: string | null;
          numero_documento: string | null;
          prueba_usada_en: string | null;
          tipo_documento: string | null;
          ultima_empresa_id: string | null;
          ultimo_ingreso_en: string | null;
        };
        ComputedFields: never;
        Insert: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          apellidos?: string | null;
          avatar_ruta?: string | null;
          celular?: string | null;
          celular_verificado_en?: string | null;
          correo?: string | null;
          correo_verificado_en?: string | null;
          creado_en?: string;
          id: string;
          nombre?: string;
          nombres?: string | null;
          numero_documento?: string | null;
          prueba_usada_en?: string | null;
          tipo_documento?: string | null;
          ultima_empresa_id?: string | null;
          ultimo_ingreso_en?: string | null;
        };
        Update: {
          actualizado_en?: string;
          actualizado_por?: string | null;
          apellidos?: string | null;
          avatar_ruta?: string | null;
          celular?: string | null;
          celular_verificado_en?: string | null;
          correo?: string | null;
          correo_verificado_en?: string | null;
          creado_en?: string;
          id?: string;
          nombre?: string;
          nombres?: string | null;
          numero_documento?: string | null;
          prueba_usada_en?: string | null;
          tipo_documento?: string | null;
          ultima_empresa_id?: string | null;
          ultimo_ingreso_en?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'usuarios_ultima_empresa_fk';
            columns: ['ultima_empresa_id'];
            isOneToOne: false;
            referencedRelation: 'empresas';
            referencedColumns: ['id'];
          },
        ];
      };
      verificaciones: {
        Row: {
          canal: string;
          codigo_hash: string;
          creado_en: string;
          destino: string;
          id: string;
          intentos: number;
          usuario_id: string | null;
          vence_en: string;
          verificado_en: string | null;
        };
        ComputedFields: never;
        Insert: {
          canal: string;
          codigo_hash: string;
          creado_en?: string;
          destino: string;
          id?: string;
          intentos?: number;
          usuario_id?: string | null;
          vence_en?: string;
          verificado_en?: string | null;
        };
        Update: {
          canal?: string;
          codigo_hash?: string;
          creado_en?: string;
          destino?: string;
          id?: string;
          intentos?: number;
          usuario_id?: string | null;
          vence_en?: string;
          verificado_en?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'verificaciones_usuario_id_fkey';
            columns: ['usuario_id'];
            isOneToOne: false;
            referencedRelation: 'usuarios';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      actualizar_configuracion_empresa: {
        Args: {
          p_ciudad?: string;
          p_color_marca?: string;
          p_departamento?: string;
          p_direccion?: string;
          p_distrito?: string;
          p_empresa_id: string;
          p_encabezado_documento?: string;
          p_icono_menu_ruta?: string;
          p_logo_ruta?: string;
          p_menu_acordeon?: boolean;
          p_modelo_operacion?: string;
          p_nombre_comercial: string;
          p_pie_pagina_documento?: string;
          p_provincia?: string;
          p_razon_social: string;
          p_rubro?: string;
          p_ruc?: string;
          p_whatsapp_telefono?: string;
        };
        Returns: Json;
      };
      alcance_permiso: {
        Args: { p_empresa_id: string; p_permiso: string };
        Returns: string;
      };
      aplicar_invitacion: {
        Args: {
          p_inv: Omit<
            Database['public']['Tables']['invitaciones']['Row'],
            Database['public']['Tables']['invitaciones']['ComputedFields']
          >;
          p_usuario: string;
        };
        Returns: string;
      };
      auditoria_sanitizar_fila: {
        Args: { p_row: Json; p_table: string };
        Returns: Json;
      };
      buscar_persona_por_documento: {
        Args: {
          p_empresa_id: string;
          p_numero_documento: string;
          p_tipo_documento: string;
        };
        Returns: Json;
      };
      cambiar_plan_empresa: {
        Args: {
          p_cupon?: string;
          p_empresa_id: string;
          p_periodo?: string;
          p_plan_codigo: string;
        };
        Returns: Json;
      };
      canjear_invitacion: { Args: { p_codigo: string }; Returns: string };
      cerrar_sesion_especifica: {
        Args: { p_session_id: string };
        Returns: undefined;
      };
      cliente_pertenece_empresa: {
        Args: { p_cliente_id: string; p_empresa_id: string };
        Returns: boolean;
      };
      configurar_exigencia_2fa_empresa: {
        Args: { p_empresa_id: string; p_exigir: boolean };
        Returns: boolean;
      };
      contrato_pertenece_empresa: {
        Args: { p_contrato_id: string; p_empresa_id: string };
        Returns: boolean;
      };
      copiar_perfiles_base: {
        Args: { p_empresa_id: string };
        Returns: undefined;
      };
      cotizacion_pertenece_empresa: {
        Args: { p_cotizacion_id: string; p_empresa_id: string };
        Returns: boolean;
      };
      crear_cuenta_y_empresa:
        | {
            Args: {
              p_ciudad?: string;
              p_departamento?: string;
              p_distrito?: string;
              p_modo?: string;
              p_nombre_empresa: string;
              p_periodo?: string;
              p_plan_codigo?: string;
              p_provincia?: string;
              p_rubro?: string;
              p_ruc?: string;
            };
            Returns: string;
          }
        | {
            Args: {
              p_nombre_empresa: string;
              p_numero_documento?: string;
              p_plan_codigo?: string;
              p_rubro?: string;
              p_ruc?: string;
              p_tipo_documento?: string;
            };
            Returns: string;
          };
      crear_invitacion: {
        Args: {
          p_acceso_web?: boolean;
          p_celular?: string;
          p_correo?: string;
          p_empresa_id: string;
          p_perfil_id: string;
        };
        Returns: {
          codigo: string;
          invitacion_id: string;
          vence_en: string;
        }[];
      };
      crear_invitacion_empresa: {
        Args: {
          p_acceso_app: boolean;
          p_acceso_web: boolean;
          p_apellidos?: string;
          p_cargo?: string;
          p_celular?: string;
          p_correo?: string;
          p_empresa_id: string;
          p_nombres?: string;
          p_numero_documento: string;
          p_perfil_id: string;
          p_tipo_documento: string;
          p_token_hash?: string;
        };
        Returns: Json;
      };
      default_origenes_cliente: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      default_tipos_correo_cliente: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      default_tipos_direccion_cliente: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      default_tipos_documento_cliente: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      default_tipos_telefono_cliente: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      default_umbrales_segmentos_cliente: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      direccion_pertenece_empresa: {
        Args: { p_direccion_id: string; p_empresa_id: string };
        Returns: boolean;
      };
      directorio_empresa: {
        Args: { p_empresa_id: string };
        Returns: {
          activo: boolean;
          avatar_ruta: string;
          nombre: string;
          perfil: string;
          usuario_id: string;
        }[];
      };
      enmascarar_celular_identidad: {
        Args: { p_celular: string };
        Returns: string;
      };
      enmascarar_correo: { Args: { p_correo: string }; Returns: string };
      enmascarar_correo_identidad: {
        Args: { p_correo: string };
        Returns: string;
      };
      enmascarar_documento_identidad: {
        Args: { p_numero: string };
        Returns: string;
      };
      enmascarar_nombre_identidad: {
        Args: {
          p_apellidos?: string;
          p_nombre_completo: string;
          p_nombres?: string;
        };
        Returns: string;
      };
      enmascarar_palabra: { Args: { p_texto: string }; Returns: string };
      es_miembro: { Args: { p_empresa_id: string }; Returns: boolean };
      es_propietario_empresa: {
        Args: { p_empresa_id: string };
        Returns: boolean;
      };
      es_staff: { Args: { p_rol?: string }; Returns: boolean };
      generar_codigo_invitacion: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      guardar_perfil_empresa: {
        Args: {
          p_configuracion?: Json;
          p_descripcion?: string;
          p_empresa_id: string;
          p_nombre?: string;
          p_profile_id?: string;
          p_recomendado_para?: string;
        };
        Returns: string;
      };
      has_staff_permission: {
        Args: { p_action: string; p_modulo: string };
        Returns: boolean;
      };
      hash_codigo: { Args: { p_codigo: string }; Returns: string };
      ingreso_bloqueado_hasta: {
        Args: { p_identificador: string };
        Returns: string;
      };
      mis_accesos: { Args: Record<PropertyKey, never>; Returns: Json };
      mis_sesiones_abiertas: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          es_actual: boolean;
          id: string;
          ip: string;
          updated_at: string;
          user_agent: string;
        }[];
      };
      normalizar_digitos_telefono: {
        Args: { p_numero: string };
        Returns: string;
      };
      normalizar_documento_cliente: {
        Args: { p_numero: string };
        Returns: string;
      };
      normalizar_numero_documento: {
        Args: { p_raw: string; p_tipo_canonico: string };
        Returns: string;
      };
      normalizar_texto_busqueda: { Args: { p_texto: string }; Returns: string };
      normalizar_tipo_documento: { Args: { p_raw: string }; Returns: string };
      obtener_exigencia_2fa_empresa: {
        Args: { p_empresa_id: string };
        Returns: {
          exigir_2fa: boolean;
          session_id: string;
          usuario_tiene_2fa: boolean;
        }[];
      };
      orden_pertenece_empresa: {
        Args: { p_empresa_id: string; p_orden_id: string };
        Returns: boolean;
      };
      pedir_soporte_salida: {
        Args: { p_solicitud_id: string };
        Returns: string;
      };
      plantilla_pertenece_empresa: {
        Args: { p_empresa_id: string; p_plantilla_id: string };
        Returns: boolean;
      };
      puede_editar_configuracion_empresa: {
        Args: { p_empresa_id: string };
        Returns: boolean;
      };
      puede_gestionar_personas_empresa: {
        Args: { p_empresa_id: string };
        Returns: boolean;
      };
      puede_gestionar_plan_empresa: {
        Args: { p_empresa_id: string };
        Returns: boolean;
      };
      puede_operar_orden: {
        Args: { p_empresa_id: string; p_orden_id: string };
        Returns: boolean;
      };
      reenviar_invitacion_empresa: {
        Args: { p_invitacion_id: string; p_token_hash: string };
        Returns: Json;
      };
      registrar_bloqueo_modulo: {
        Args: { p_empresa_id: string; p_modulo_codigo: string };
        Returns: string;
      };
      registrar_intento: {
        Args: { p_exito: boolean; p_identificador: string };
        Returns: string;
      };
      registrar_user_agent_sesion: {
        Args: { p_user_agent: string };
        Returns: undefined;
      };
      responder_invitacion: {
        Args: { p_acepta: boolean; p_invitacion_id: string; p_motivo?: string };
        Returns: Json;
      };
      sede_pertenece_empresa: {
        Args: { p_empresa_id: string; p_sede_id: string };
        Returns: boolean;
      };
      servicio_pertenece_empresa: {
        Args: { p_empresa_id: string; p_servicio_id: string };
        Returns: boolean;
      };
      solicitar_salida: {
        Args: { p_membresia_id: string; p_motivo?: string };
        Returns: string;
      };
      tecnico_asignado_a_cliente: {
        Args: { p_cliente_id: string; p_empresa_id: string };
        Returns: boolean;
      };
      tiene_modulo: {
        Args: { p_empresa_id: string; p_modulo: string };
        Returns: boolean;
      };
      tiene_permiso: {
        Args: { p_empresa_id: string; p_permiso: string };
        Returns: boolean;
      };
      unir_invitaciones_pendientes: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      usuarios_con_2fa: {
        Args: { p_user_ids: string[] };
        Returns: {
          tiene_2fa: boolean;
          user_id: string;
        }[];
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  storage: {
    Tables: {
      bucket_lifecycle_states: {
        Row: {
          bucket_id: string;
          claim_id: string | null;
          claim_until: string | null;
          continuation: Json | null;
          failure_count: number;
          generation: string | null;
          last_completed_at: string | null;
          last_error: Json | null;
          last_result: Json | null;
          last_started_at: string | null;
          last_success_at: string | null;
          next_run_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_id: string;
          claim_id?: string | null;
          claim_until?: string | null;
          continuation?: Json | null;
          failure_count?: number;
          generation?: string | null;
          last_completed_at?: string | null;
          last_error?: Json | null;
          last_result?: Json | null;
          last_started_at?: string | null;
          last_success_at?: string | null;
          next_run_at?: string | null;
          updated_at?: string;
        };
        Update: {
          bucket_id?: string;
          claim_id?: string | null;
          claim_until?: string | null;
          continuation?: Json | null;
          failure_count?: number;
          generation?: string | null;
          last_completed_at?: string | null;
          last_error?: Json | null;
          last_result?: Json | null;
          last_started_at?: string | null;
          last_success_at?: string | null;
          next_run_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bucket_lifecycle_states_bucket_id_fkey';
            columns: ['bucket_id'];
            isOneToOne: true;
            referencedRelation: 'buckets';
            referencedColumns: ['id'];
          },
        ];
      };
      buckets: {
        Row: {
          allowed_mime_types: string[] | null;
          avif_autodetection: boolean | null;
          created_at: string | null;
          file_size_limit: number | null;
          id: string;
          lifecycle_configuration: Json | null;
          lifecycle_configuration_generation: string | null;
          name: string;
          owner: string | null;
          owner_id: string | null;
          public: boolean | null;
          type: Database['storage']['Enums']['buckettype'];
          updated_at: string | null;
          versioning_status: string;
        };
        ComputedFields: never;
        Insert: {
          allowed_mime_types?: string[] | null;
          avif_autodetection?: boolean | null;
          created_at?: string | null;
          file_size_limit?: number | null;
          id: string;
          lifecycle_configuration?: Json | null;
          lifecycle_configuration_generation?: string | null;
          name: string;
          owner?: string | null;
          owner_id?: string | null;
          public?: boolean | null;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string | null;
          versioning_status?: string;
        };
        Update: {
          allowed_mime_types?: string[] | null;
          avif_autodetection?: boolean | null;
          created_at?: string | null;
          file_size_limit?: number | null;
          id?: string;
          lifecycle_configuration?: Json | null;
          lifecycle_configuration_generation?: string | null;
          name?: string;
          owner?: string | null;
          owner_id?: string | null;
          public?: boolean | null;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string | null;
          versioning_status?: string;
        };
        Relationships: [];
      };
      buckets_analytics: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          format: string;
          id: string;
          name: string;
          type: Database['storage']['Enums']['buckettype'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          format?: string;
          id?: string;
          name: string;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          format?: string;
          id?: string;
          name?: string;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string;
        };
        Relationships: [];
      };
      buckets_vectors: {
        Row: {
          created_at: string;
          id: string;
          type: Database['storage']['Enums']['buckettype'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id: string;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          type?: Database['storage']['Enums']['buckettype'];
          updated_at?: string;
        };
        Relationships: [];
      };
      lifecycle_abandoned_artifacts: {
        Row: {
          attempted_at: string;
          bucket_id: string;
          key: string;
          name: string;
          version: string | null;
        };
        ComputedFields: never;
        Insert: {
          attempted_at?: string;
          bucket_id: string;
          key: string;
          name: string;
          version?: string | null;
        };
        Update: {
          attempted_at?: string;
          bucket_id?: string;
          key?: string;
          name?: string;
          version?: string | null;
        };
        Relationships: [];
      };
      migrations: {
        Row: {
          executed_at: string | null;
          hash: string;
          id: number;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          executed_at?: string | null;
          hash: string;
          id: number;
          name: string;
        };
        Update: {
          executed_at?: string | null;
          hash?: string;
          id?: number;
          name?: string;
        };
        Relationships: [];
      };
      objects: {
        Row: {
          archived_at: string | null;
          bucket_id: string | null;
          created_at: string | null;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          last_accessed_at: string | null;
          metadata: Json | null;
          name: string | null;
          owner: string | null;
          owner_id: string | null;
          path_tokens: string[] | null;
          updated_at: string | null;
          user_metadata: Json | null;
          version: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          bucket_id?: string | null;
          created_at?: string | null;
          id?: string;
          is_delete_marker?: boolean;
          is_versioned?: boolean;
          last_accessed_at?: string | null;
          metadata?: Json | null;
          name?: string | null;
          owner?: string | null;
          owner_id?: string | null;
          path_tokens?: never;
          updated_at?: string | null;
          user_metadata?: Json | null;
          version?: string | null;
        };
        Update: {
          archived_at?: string | null;
          bucket_id?: string | null;
          created_at?: string | null;
          id?: string;
          is_delete_marker?: boolean;
          is_versioned?: boolean;
          last_accessed_at?: string | null;
          metadata?: Json | null;
          name?: string | null;
          owner?: string | null;
          owner_id?: string | null;
          path_tokens?: never;
          updated_at?: string | null;
          user_metadata?: Json | null;
          version?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'objects_bucketId_fkey';
            columns: ['bucket_id'];
            isOneToOne: false;
            referencedRelation: 'buckets';
            referencedColumns: ['id'];
          },
        ];
      };
      s3_multipart_uploads: {
        Row: {
          bucket_id: string;
          created_at: string;
          id: string;
          in_progress_size: number;
          key: string;
          metadata: Json | null;
          owner_id: string | null;
          upload_signature: string;
          user_metadata: Json | null;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_id: string;
          created_at?: string;
          id: string;
          in_progress_size?: number;
          key: string;
          metadata?: Json | null;
          owner_id?: string | null;
          upload_signature: string;
          user_metadata?: Json | null;
          version: string;
        };
        Update: {
          bucket_id?: string;
          created_at?: string;
          id?: string;
          in_progress_size?: number;
          key?: string;
          metadata?: Json | null;
          owner_id?: string | null;
          upload_signature?: string;
          user_metadata?: Json | null;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: 's3_multipart_uploads_bucket_id_fkey';
            columns: ['bucket_id'];
            isOneToOne: false;
            referencedRelation: 'buckets';
            referencedColumns: ['id'];
          },
        ];
      };
      s3_multipart_uploads_parts: {
        Row: {
          bucket_id: string;
          created_at: string;
          etag: string;
          id: string;
          key: string;
          owner_id: string | null;
          part_number: number;
          size: number;
          upload_id: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_id: string;
          created_at?: string;
          etag: string;
          id?: string;
          key: string;
          owner_id?: string | null;
          part_number: number;
          size?: number;
          upload_id: string;
          version: string;
        };
        Update: {
          bucket_id?: string;
          created_at?: string;
          etag?: string;
          id?: string;
          key?: string;
          owner_id?: string | null;
          part_number?: number;
          size?: number;
          upload_id?: string;
          version?: string;
        };
        Relationships: [
          {
            foreignKeyName: 's3_multipart_uploads_parts_bucket_id_fkey';
            columns: ['bucket_id'];
            isOneToOne: false;
            referencedRelation: 'buckets';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 's3_multipart_uploads_parts_upload_id_fkey';
            columns: ['upload_id'];
            isOneToOne: false;
            referencedRelation: 's3_multipart_uploads';
            referencedColumns: ['id'];
          },
        ];
      };
      vector_indexes: {
        Row: {
          bucket_id: string;
          created_at: string;
          data_type: string;
          dimension: number;
          distance_metric: string;
          id: string;
          metadata_configuration: Json | null;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          bucket_id: string;
          created_at?: string;
          data_type: string;
          dimension: number;
          distance_metric: string;
          id?: string;
          metadata_configuration?: Json | null;
          name: string;
          updated_at?: string;
        };
        Update: {
          bucket_id?: string;
          created_at?: string;
          data_type?: string;
          dimension?: number;
          distance_metric?: string;
          id?: string;
          metadata_configuration?: Json | null;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'vector_indexes_bucket_id_fkey';
            columns: ['bucket_id'];
            isOneToOne: false;
            referencedRelation: 'buckets_vectors';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      allow_any_operation: {
        Args: { expected_operations: string[] };
        Returns: boolean;
      };
      allow_only_operation: {
        Args: { expected_operation: string };
        Returns: boolean;
      };
      can_insert_object: {
        Args: { bucketid: string; metadata: Json; name: string; owner: string };
        Returns: undefined;
      };
      delete_lifecycle_objects: {
        Args: { object_ids: string[] };
        Returns: {
          id: string;
          is_delete_marker: boolean;
          metadata: Json;
        }[];
      };
      extension: { Args: { name: string }; Returns: string };
      filename: { Args: { name: string }; Returns: string };
      foldername: { Args: { name: string }; Returns: string[] };
      get_common_prefix: {
        Args: { p_delimiter: string; p_key: string; p_prefix: string };
        Returns: string;
      };
      get_size_by_bucket: {
        Args: { delete_markers?: string; noncurrent_versions?: string };
        Returns: {
          bucket_id: string;
          size: number;
        }[];
      };
      list_multipart_uploads_with_delimiter: {
        Args: {
          bucket_id: string;
          delimiter_param: string;
          max_keys?: number;
          next_key_token?: string;
          next_upload_token?: string;
          prefix_param: string;
          raw_prefix_param?: string;
        };
        Returns: {
          created_at: string;
          id: string;
          key: string;
        }[];
      };
      list_objects_with_delimiter: {
        Args: {
          _bucket_id: string;
          delete_markers?: string;
          delimiter_param: string;
          max_keys?: number;
          next_token?: string;
          next_token_archived_at?: string;
          next_token_version?: string;
          noncurrent_versions?: string;
          prefix_param: string;
          sort_order?: string;
          start_after?: string;
        };
        Returns: {
          archived_at: string;
          created_at: string;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          last_accessed_at: string;
          metadata: Json;
          name: string;
          updated_at: string;
          version: string;
        }[];
      };
      operation: { Args: Record<PropertyKey, never>; Returns: string };
      reconcile_lifecycle_state: {
        Args: { policy_changed: boolean; target_bucket_id: string };
        Returns: undefined;
      };
      search: {
        Args: {
          bucketname: string;
          delete_markers?: string;
          levels?: number;
          limits?: number;
          noncurrent_versions?: string;
          offsets?: number;
          prefix: string;
          search?: string;
          sortcolumn?: string;
          sortorder?: string;
        };
        Returns: {
          archived_at: string;
          created_at: string;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          last_accessed_at: string;
          metadata: Json;
          name: string;
          updated_at: string;
          version: string;
        }[];
      };
      search_by_timestamp: {
        Args: {
          delete_markers?: string;
          noncurrent_versions?: string;
          p_bucket_id: string;
          p_level: number;
          p_limit: number;
          p_prefix: string;
          p_sort_column: string;
          p_sort_column_after: string;
          p_sort_order: string;
          p_start_after: string;
          p_start_after_version?: string;
        };
        Returns: {
          archived_at: string;
          created_at: string;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          key: string;
          last_accessed_at: string;
          metadata: Json;
          name: string;
          updated_at: string;
          version: string;
        }[];
      };
      search_v2: {
        Args: {
          bucket_name: string;
          delete_markers?: string;
          levels?: number;
          limits?: number;
          noncurrent_versions?: string;
          prefix: string;
          sort_column?: string;
          sort_column_after?: string;
          sort_order?: string;
          start_after?: string;
          start_after_archived_at?: string;
          start_after_is_continuation?: boolean;
          start_after_version?: string;
        };
        Returns: {
          archived_at: string;
          created_at: string;
          id: string;
          is_delete_marker: boolean;
          is_versioned: boolean;
          key: string;
          last_accessed_at: string;
          metadata: Json;
          name: string;
          updated_at: string;
          version: string;
        }[];
      };
    };
    Enums: {
      buckettype: 'STANDARD' | 'ANALYTICS' | 'VECTOR';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
  storage: {
    Enums: {
      buckettype: ['STANDARD', 'ANALYTICS', 'VECTOR'],
    },
  },
} as const;
