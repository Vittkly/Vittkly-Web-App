# Diagrama de Tablas y Seguridad RLS — Etapa 1 (VIT-104)

**Plataforma Vittkly SaaS · Esquema Canónico PostgreSQL (Supabase Cloud)**  
**Migración oficial:** [`supabase/migrations/20261226000100_VIT-104_tablas_base_etapa1.sql`](../../supabase/migrations/20261226000100_VIT-104_tablas_base_etapa1.sql)

---

## 1. Diagrama Entidad-Relación (ERD) — Etapa 0 + Etapa 1

```mermaid
erDiagram
    empresas ||--|| clientes_configuracion : "configura listas, campos y segmentos"
    empresas ||--o{ clientes : "gestiona"
    empresas ||--o{ servicios_tarifario : "define tarifario"
    empresas ||--o{ contratos : "administra B2B"
    empresas ||--o{ cotizaciones : "emite"
    empresas ||--o{ ordenes_trabajo : "programa trabajos"
    empresas ||--o{ plantillas_formulario : "configura actas"

    clientes ||--o{ cliente_telefonos : "tiene telefonos"
    clientes ||--o{ cliente_correos : "tiene correos"
    clientes ||--o{ cliente_direcciones : "tiene direcciones"
    clientes ||--o{ cliente_sedes : "tiene sedes B2B"
    clientes ||--o{ contratos : "suscribe"
    clientes ||--o{ cotizaciones : "recibe"
    clientes ||--o{ ordenes_trabajo : "solicita"

    cliente_direcciones |o--o{ cliente_sedes : "ubica sede"
    cliente_direcciones |o--o{ cotizaciones : "direccion servicio"
    cliente_direcciones |o--o{ ordenes_trabajo : "direccion trabajo"

    cliente_sedes |o--o{ contratos : "aplica a sede"
    cliente_sedes |o--o{ cotizaciones : "para sede"
    cliente_sedes |o--o{ ordenes_trabajo : "ejecuta en sede"

    contratos |o--o{ cotizaciones : "origina"
    contratos |o--o{ ordenes_trabajo : "respalda trabajo B2B"

    cotizaciones ||--o{ cotizacion_items : "contiene lineas"
    cotizaciones |o--o{ ordenes_trabajo : "genera trabajo"
    servicios_tarifario |o--o{ cotizacion_items : "referencia servicio"

    ordenes_trabajo ||--o| respuestas_formulario : "acta cierre"
    ordenes_trabajo ||--o{ evidencias_orden : "fotos y firmas"
    ordenes_trabajo |o--o{ registros_tiempo : "tiempo ejecutado"
    plantillas_formulario |o--o{ respuestas_formulario : "esquema"

    usuarios |o--o{ cotizaciones : "vendedor_id"
    usuarios |o--o{ ordenes_trabajo : "tecnico_id / validado_por"
    usuarios ||--o{ respuestas_formulario : "usuario_id"
    usuarios ||--o{ evidencias_orden : "usuario_id"
    usuarios ||--o{ registros_tiempo : "usuario_id"
```

---

## 2. Catálogo de Tablas Base de la Etapa 1

Todas las tablas operativas incluyen aislamiento obligatorio por `empresa_id` (`REFERENCES public.empresas(id) ON DELETE CASCADE`), auditoría (`creado_en`, `creado_por`, `actualizado_en`, `actualizado_por`, trigger `public.auditar()`) y borrado lógico (`eliminado_en`, `eliminado_por`).

| Tabla                           | Propósito                                                                                                                                                                              | Claves y Reglas Clave                                                                                                                                                                                                        |
| :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public.clientes`               | Directorio de clientes (persona o empresa) con datos comerciales, origen, segmento manual/calculado y `campos_personalizados` JSONB.                                                   | **Unicidad por empresa:** `UNIQUE (empresa_id, documento_numero_normalizado) WHERE documento_numero_normalizado IS NOT NULL AND eliminado_en IS NULL`. Índice GIN `pg_trgm` sobre `texto_busqueda` sin tildes ni mayúsculas. |
| `public.clientes_configuracion` | Configuración de clientes por empresa: tipos de teléfono/correo/dirección, orígenes, tipos de documento por país, campos personalizados, anillos de cobertura y umbrales de segmentos. | 1 fila activa por `empresa_id`. Se crea automáticamente con opciones de fábrica al crear cada empresa mediante el trigger `inicializar_config_clientes_empresa_trg`.                                                         |
| `public.cliente_telefonos`      | Múltiples teléfonos por cliente con `tipo`, `es_principal`, `usos` (`cotizaciones`, `cobros`, `facturas_vencidas`, `recordatorios`, `seguimiento`) y `numero_digitos` generado.        | Máximo 1 teléfono principal activo por cliente (`UNIQUE (cliente_id) WHERE es_principal AND eliminado_en IS NULL`). Índice GIN `pg_trgm` en `numero_digitos`.                                                                |
| `public.cliente_correos`        | Múltiples correos por cliente con `tipo`, `es_principal`, `usos` y `correo_normalizado`.                                                                                               | Máximo 1 correo principal activo por cliente.                                                                                                                                                                                |
| `public.cliente_direcciones`    | Múltiples direcciones por cliente con `tipo`, `direccion`, `departamento`, `provincia`, `distrito`, `anillo_cobertura`, `referencia`, `latitud`, `longitud` y `es_principal`.          | Máximo 1 dirección principal activa por cliente. Validación de rango geográfico (`latitud ∈ [-90, 90]`, `longitud ∈ [-180, 180]`).                                                                                           |
| `public.cliente_sedes`          | Sedes operativas B2B vinculadas a un cliente y opcionalmente a una dirección.                                                                                                          | Base multi-sede lista sin pantallas para contratos, cotizaciones y trabajos.                                                                                                                                                 |
| `public.contratos`              | Contratos recurrentes B2B con `modelo_operacion` (`visita`, `contrato`, `ambos`), vigencia, frecuencia y monto mensual.                                                                | `UNIQUE (empresa_id, upper(btrim(codigo))) WHERE eliminado_en IS NULL`.                                                                                                                                                      |
| `public.servicios_tarifario`    | Catálogo de servicios por empresa con `unidad_medida`, `modelo_operacion`, `precio_base`, `incluye_igv` y `duracion_estimada_min`.                                                     | `UNIQUE (empresa_id, upper(btrim(codigo)))` para códigos no vacíos activos.                                                                                                                                                  |
| `public.cotizaciones`           | Cotizaciones y órdenes comerciales vinculadas a cliente, sede, dirección, contrato, `modelo_operacion` y vendedor.                                                                     | `UNIQUE (empresa_id, upper(btrim(codigo))) WHERE eliminado_en IS NULL`. Estados: `borrador`, `enviada`, `aprobada`, `rechazada`, `vencida`, `anulada`, `convertida`.                                                         |
| `public.cotizacion_items`       | Líneas de detalle de cada cotización vinculadas a `servicios_tarifario`.                                                                                                               | `ON DELETE CASCADE` desde `cotizaciones`; `ON DELETE SET NULL` desde `servicios_tarifario`.                                                                                                                                  |
| `public.ordenes_trabajo`        | Trabajos y visitas operativas (evolucionada desde VIT-62) con `cotizacion_id`, `sede_id`, `direccion_id`, `contrato_id`, `modelo_operacion` y borrado lógico.                          | Mantiene compatibilidad total con la app móvil y suma integridad cross-tenant para todas sus relaciones.                                                                                                                     |

---

## 3. Matriz de Seguridad por Filas (RLS) y Aislamiento Multi-Tenant

Todas las tablas tienen **`ENABLE ROW LEVEL SECURITY`** y **`FORCE ROW LEVEL SECURITY`**, con `REVOKE ALL` para `public` y `anon` y políticas atómicas independientes (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) para `authenticated`.

| Tabla                                                         | `SELECT`                                                                                                                                                               | `INSERT` / `UPDATE` (con `WITH CHECK`)                                                                                 | `DELETE`                                                                              | Validación Cross-Tenant en FKs                                                                                                                      |
| :------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clientes`                                                    | Miembro con `clientes.ver`, `clientes.editar`, `cotizaciones.ver`, `ordenes.ver_todas`, `programacion.editar`, `configuracion.editar`, propietario o técnico asignado. | Miembro con `clientes.editar`, `cotizaciones.editar`, `programacion.editar`, `configuracion.editar` o propietario.     | Miembro con `clientes.editar`, `configuracion.editar` o propietario.                  | `empresa_id` validado en `USING` y `WITH CHECK`.                                                                                                    |
| `clientes_configuracion`                                      | Cualquier miembro activo (`es_miembro`).                                                                                                                               | Solo admin/propietario (`puede_editar_configuracion_empresa`).                                                         | Solo admin/propietario (`puede_editar_configuracion_empresa`).                        | `empresa_id` validado en `USING` y `WITH CHECK`.                                                                                                    |
| `cliente_telefonos`, `cliente_correos`, `cliente_direcciones` | Igual que `clientes` (incluyendo técnico asignado al cliente).                                                                                                         | Igual que `clientes`.                                                                                                  | Igual que `clientes`.                                                                 | `cliente_pertenece_empresa(cliente_id, empresa_id)`.                                                                                                |
| `cliente_sedes`                                               | Igual que `clientes` + `contratos.ver`.                                                                                                                                | Igual que `clientes`.                                                                                                  | Igual que `clientes`.                                                                 | `cliente_pertenece_empresa` + `direccion_pertenece_empresa`.                                                                                        |
| `contratos`                                                   | Miembro con `contratos.ver`, `clientes.ver`, `cotizaciones.ver`, `ordenes.ver_todas`, `configuracion.editar` o propietario.                                            | Miembro con `clientes.editar`, `cotizaciones.editar`, `configuracion.editar` o propietario.                            | `configuracion.editar` o propietario.                                                 | `cliente_pertenece_empresa` + `sede_pertenece_empresa`.                                                                                             |
| `servicios_tarifario`                                         | Miembro con `cotizaciones.ver`, `cotizaciones.editar`, `precios.ver`, `configuracion.editar` o propietario.                                                            | Miembro con `cotizaciones.editar`, `configuracion.editar` o propietario.                                               | Igual que `INSERT`/`UPDATE`.                                                          | `empresa_id` validado en `USING` y `WITH CHECK`.                                                                                                    |
| `cotizaciones`                                                | Vendedor asignado (`vendedor_id = (select auth.uid())`) o miembro con permisos de cotizaciones/órdenes/config/propietario.                                             | Miembro con `cotizaciones.editar`, `configuracion.editar` o propietario.                                               | `cotizaciones.eliminar`, `configuracion.editar` o propietario.                        | `cliente_pertenece_empresa`, `sede_pertenece_empresa`, `direccion_pertenece_empresa`, `contrato_pertenece_empresa`.                                 |
| `cotizacion_items`                                            | Miembro con `cotizaciones.ver`, `cotizaciones.editar`, `ordenes.ver_todas`, `configuracion.editar` o propietario.                                                      | Miembro con `cotizaciones.editar`, `configuracion.editar` o propietario.                                               | `cotizaciones.editar`, `cotizaciones.eliminar`, `configuracion.editar` o propietario. | `cotizacion_pertenece_empresa` + `servicio_pertenece_empresa`.                                                                                      |
| `ordenes_trabajo`                                             | Técnico asignado o miembro con permisos de órdenes/programación/validación/pagos/config/propietario.                                                                   | Programación/config/propietario (en `UPDATE`, también técnico/validación/pagos con trigger de protección de columnas). | `programacion.editar` o `configuracion.editar`.                                       | `cliente_pertenece_empresa`, `cotizacion_pertenece_empresa`, `sede_pertenece_empresa`, `direccion_pertenece_empresa`, `contrato_pertenece_empresa`. |
