-- =====================================================================
-- Migración: 20261226000100_VIT-104_tablas_base_etapa1.sql
-- Historia:  VIT-104 · E1-01 Tablas base de la Etapa 1 con seguridad por empresa
--
-- Alcance (sin pantallas y sin datos de prueba):
--   1. Evolución aditiva de public.clientes (persona/empresa, razón social,
--      nombre comercial, documento normalizado único por empresa, origen,
--      segmento manual/calculado, campos personalizados JSONB, búsqueda rápida
--      sin tildes/mayúsculas, borrado lógico).
--   2. public.cliente_telefonos y public.cliente_correos (tipo, principal único
--      por cliente, usos para cotizaciones/cobros/facturas_vencidas/recordatorios/
--      seguimiento, búsqueda por dígitos sin espacios ni prefijo).
--   3. public.cliente_direcciones (tipo, dirección, ubigeo, anillo de cobertura,
--      referencia, lat/lng, principal única por cliente).
--   4. public.clientes_configuracion (listas de tipos y orígenes, tipos de
--      documento por país, campos personalizados y umbrales de segmentos;
--      alta automática con opciones de fábrica para cada empresa).
--   5. B2B sin pantallas: public.cliente_sedes, public.contratos y campo
--      modelo_operacion en entidades operativas/comerciales.
--   6. Tablas y relaciones para Sprints 5 a 8: public.servicios_tarifario,
--      public.cotizaciones, public.cotizacion_items y evolución aditiva de
--      public.ordenes_trabajo (trabajos vinculados a cotización, sede,
--      dirección, contrato y modelo de operación + borrado lógico).
--   7. Auditoría (creado_por, creado_en, actualizado_en, actualizado_por,
--      borrado lógico eliminado_en/eliminado_por) y trigger public.auditar().
--   8. Seguridad estricta por empresa: ENABLE + FORCE ROW LEVEL SECURITY,
--      grants mínimos y políticas atómicas por comando y perfil.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Extensiones y helpers inmutables de normalización para búsqueda
-- ---------------------------------------------------------------------
do $$
begin
  create extension if not exists pg_trgm with schema extensions;
exception
  when insufficient_privilege or undefined_file or undefined_object then
    null;
end $$;

create or replace function public.normalizar_texto_busqueda(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    btrim(
      regexp_replace(
        translate(
          lower(coalesce(p_texto, '')),
          'áéíóúüñàèìòùâêîôûäëïöç',
          'aeiouunaeiouaeiouaeioc'
        ),
        '\s+',
        ' ',
        'g'
      )
    ),
    ''
  );
$$;

create or replace function public.normalizar_documento_cliente(p_numero text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(upper(regexp_replace(coalesce(p_numero, ''), '[^A-Za-z0-9]+', '', 'g')), '');
$$;

create or replace function public.normalizar_digitos_telefono(p_numero text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(coalesce(p_numero, ''), '\D+', '', 'g'), '');
$$;

grant execute on function public.normalizar_texto_busqueda(text) to authenticated, service_role;
grant execute on function public.normalizar_documento_cliente(text) to authenticated, service_role;
grant execute on function public.normalizar_digitos_telefono(text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 1. Evolución aditiva de public.clientes (conservando compatibilidad VIT-62)
-- ---------------------------------------------------------------------
alter table public.clientes
  add column if not exists nombres text,
  add column if not exists apellidos text,
  add column if not exists razon_social text,
  add column if not exists nombre_comercial text,
  add column if not exists origen text,
  add column if not exists segmento_manual text,
  add column if not exists segmento_calculado text not null default 'prospecto',
  add column if not exists campos_personalizados jsonb not null default '{}'::jsonb,
  add column if not exists documento_numero_normalizado text
    generated always as (public.normalizar_documento_cliente(documento_numero)) stored,
  add column if not exists texto_busqueda text
    generated always as (
      public.normalizar_texto_busqueda(
        coalesce(nombre_completo, '') || ' ' ||
        coalesce(nombres, '') || ' ' ||
        coalesce(apellidos, '') || ' ' ||
        coalesce(razon_social, '') || ' ' ||
        coalesce(nombre_comercial, '') || ' ' ||
        coalesce(documento_numero, '') || ' ' ||
        coalesce(telefono, '') || ' ' ||
        coalesce(correo, '')
      )
    ) stored,
  add column if not exists eliminado_en timestamptz,
  add column if not exists eliminado_por uuid references public.usuarios(id) on delete set null;

-- Flexibilizar checks heredados de VIT-62 para soportar 'persona' y tipos de documento por país
alter table public.clientes drop constraint if exists clientes_tipo_persona_check;
alter table public.clientes
  add constraint clientes_tipo_persona_check
  check (tipo_persona in ('persona', 'particular', 'empresa'));

alter table public.clientes drop constraint if exists clientes_documento_tipo_check;
alter table public.clientes
  add constraint clientes_documento_tipo_check
  check (documento_tipo is null or char_length(btrim(documento_tipo)) between 1 and 40);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'clientes_campos_personalizados_obj_check'
      and conrelid = 'public.clientes'::regclass
  ) then
    alter table public.clientes
      add constraint clientes_campos_personalizados_obj_check
      check (jsonb_typeof(campos_personalizados) = 'object');
  end if;
end $$;

comment on table public.clientes is 'Directorio de clientes (persona o empresa) por empresa con aislamiento RLS y borrado lógico.';
comment on column public.clientes.documento_numero_normalizado is 'Número de documento normalizado (mayúsculas, sin espacios/guiones) para garantizar unicidad dentro de la misma empresa.';
comment on column public.clientes.campos_personalizados is 'Valores flexibles (JSONB) para los campos personalizados configurados en public.clientes_configuracion.';

-- Unicidad estricta de documento por empresa (solo clientes activos / no eliminados)
-- Permite el mismo documento en otra empresa; bloquea duplicados dentro de la misma empresa.
create unique index if not exists clientes_empresa_doc_unico_uq
  on public.clientes (empresa_id, documento_numero_normalizado)
  where documento_numero_normalizado is not null
    and eliminado_en is null;

create index if not exists clientes_empresa_activos_creado_idx
  on public.clientes (empresa_id, creado_en desc)
  where eliminado_en is null;

create index if not exists clientes_empresa_filtros_idx
  on public.clientes (empresa_id, tipo_persona, origen, distrito)
  where eliminado_en is null;

create index if not exists clientes_empresa_segmento_idx
  on public.clientes (empresa_id, coalesce(segmento_manual, segmento_calculado))
  where eliminado_en is null;

create index if not exists clientes_eliminado_por_idx
  on public.clientes (eliminado_por)
  where eliminado_por is not null;

-- Índice trigram para búsqueda sub-segundo (< 1s con 2,000+ clientes) sin tildes ni mayúsculas
do $$
declare
  v_schema text;
begin
  select n.nspname
    into v_schema
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_trgm'
   limit 1;

  if v_schema is not null then
    execute format(
      'create index if not exists clientes_texto_busqueda_trgm_idx on public.clientes using gin (texto_busqueda %I.gin_trgm_ops) where eliminado_en is null',
      v_schema
    );
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Tabla public.clientes_configuracion (listas, campos personalizados y segmentos)
-- ---------------------------------------------------------------------
create or replace function public.default_tipos_telefono_cliente()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '[
    {"codigo":"movil","nombre":"Móvil","orden":1,"activo":true},
    {"codigo":"casa","nombre":"Casa","orden":2,"activo":true},
    {"codigo":"oficina","nombre":"Oficina","orden":3,"activo":true},
    {"codigo":"otro","nombre":"Otro","orden":4,"activo":true}
  ]'::jsonb;
$$;

create or replace function public.default_tipos_correo_cliente()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '[
    {"codigo":"personal","nombre":"Personal","orden":1,"activo":true},
    {"codigo":"oficina","nombre":"Oficina","orden":2,"activo":true},
    {"codigo":"facturacion","nombre":"Facturación","orden":3,"activo":true},
    {"codigo":"otro","nombre":"Otro","orden":4,"activo":true}
  ]'::jsonb;
$$;

create or replace function public.default_tipos_direccion_cliente()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '[
    {"codigo":"casa","nombre":"Casa","orden":1,"activo":true},
    {"codigo":"oficina","nombre":"Oficina","orden":2,"activo":true},
    {"codigo":"otra","nombre":"Otra","orden":3,"activo":true}
  ]'::jsonb;
$$;

create or replace function public.default_origenes_cliente()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '[
    {"codigo":"whatsapp","nombre":"WhatsApp","orden":1,"activo":true},
    {"codigo":"web","nombre":"Web","orden":2,"activo":true},
    {"codigo":"redes_sociales","nombre":"Redes sociales","orden":3,"activo":true},
    {"codigo":"referido","nombre":"Referido","orden":4,"activo":true},
    {"codigo":"llamada","nombre":"Llamada","orden":5,"activo":true},
    {"codigo":"otro","nombre":"Otro","orden":6,"activo":true}
  ]'::jsonb;
$$;

create or replace function public.default_tipos_documento_cliente()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '[
    {"codigo":"DNI","nombre":"DNI","pais":"PE","patron_regex":"^[0-9]{8}$","longitud_min":8,"longitud_max":8,"solo_digitos":true,"orden":1,"activo":true},
    {"codigo":"RUC","nombre":"RUC","pais":"PE","patron_regex":"^(10|15|17|20)[0-9]{9}$","longitud_min":11,"longitud_max":11,"solo_digitos":true,"orden":2,"activo":true},
    {"codigo":"CE","nombre":"Carné de extranjería","pais":"PE","patron_regex":"^[A-Za-z0-9]{9,12}$","longitud_min":9,"longitud_max":12,"solo_digitos":false,"orden":3,"activo":true},
    {"codigo":"PASAPORTE","nombre":"Pasaporte","pais":"PE","patron_regex":"^[A-Za-z0-9]{6,15}$","longitud_min":6,"longitud_max":15,"solo_digitos":false,"orden":4,"activo":true}
  ]'::jsonb;
$$;

create or replace function public.default_umbrales_segmentos_cliente()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select '{
    "vip":{"nombre":"VIP","color":"#F2A93B","min_compras":3,"min_monto_total":1500},
    "recurrente":{"nombre":"Recurrente","color":"#2AA8DE","min_compras":2},
    "nuevo":{"nombre":"Nuevo","color":"#3EC49B","max_dias_primera_compra":90},
    "en_riesgo":{"nombre":"En riesgo","color":"#E05A47","dias_sin_servicio":150},
    "prospecto":{"nombre":"Prospecto","color":"#778B97"}
  }'::jsonb;
$$;

create table if not exists public.clientes_configuracion (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null references public.empresas(id) on delete cascade,
  tipos_telefono         jsonb not null default public.default_tipos_telefono_cliente()
                           check (jsonb_typeof(tipos_telefono) = 'array'),
  tipos_correo           jsonb not null default public.default_tipos_correo_cliente()
                           check (jsonb_typeof(tipos_correo) = 'array'),
  tipos_direccion        jsonb not null default public.default_tipos_direccion_cliente()
                           check (jsonb_typeof(tipos_direccion) = 'array'),
  origenes_cliente       jsonb not null default public.default_origenes_cliente()
                           check (jsonb_typeof(origenes_cliente) = 'array'),
  tipos_documento        jsonb not null default public.default_tipos_documento_cliente()
                           check (jsonb_typeof(tipos_documento) = 'array'),
  campos_personalizados  jsonb not null default '[]'::jsonb
                           check (jsonb_typeof(campos_personalizados) = 'array'),
  umbrales_segmentos     jsonb not null default public.default_umbrales_segmentos_cliente()
                           check (jsonb_typeof(umbrales_segmentos) = 'object'),
  anillos_cobertura      jsonb not null default '[]'::jsonb
                           check (jsonb_typeof(anillos_cobertura) = 'array'),
  creado_en              timestamptz not null default now(),
  creado_por             uuid default auth.uid(),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        uuid,
  eliminado_en           timestamptz,
  eliminado_por          uuid references public.usuarios(id) on delete set null
);

comment on table public.clientes_configuracion is 'Configuración de clientes por empresa: listas de tipos y orígenes, documentos por país, campos personalizados y umbrales de segmentos.';

create unique index if not exists clientes_configuracion_empresa_uq
  on public.clientes_configuracion (empresa_id)
  where eliminado_en is null;

create index if not exists clientes_configuracion_empresa_idx
  on public.clientes_configuracion (empresa_id);

create index if not exists clientes_configuracion_eliminado_por_idx
  on public.clientes_configuracion (eliminado_por)
  where eliminado_por is not null;

drop trigger if exists tocar_clientes_configuracion on public.clientes_configuracion;
create trigger tocar_clientes_configuracion
  before update on public.clientes_configuracion
  for each row execute function public.tocar_actualizado();

drop trigger if exists auditar on public.clientes_configuracion;
create trigger auditar
  after insert or update or delete on public.clientes_configuracion
  for each row execute function public.auditar();

-- Sembrar configuración de fábrica para empresas existentes (solo esquema/catálogo, sin datos de prueba)
insert into public.clientes_configuracion (empresa_id)
select e.id
  from public.empresas e
 where not exists (
   select 1
     from public.clientes_configuracion cc
    where cc.empresa_id = e.id
      and cc.eliminado_en is null
 );

-- Auto-crear configuración de fábrica al crearse cualquier empresa nueva
create or replace function public.inicializar_configuracion_clientes_empresa()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.clientes_configuracion (empresa_id, creado_por)
  values (new.id, coalesce(new.creado_por, auth.uid()))
  on conflict do nothing;
  return new;
end;
$$;

revoke all on function public.inicializar_configuracion_clientes_empresa() from public, anon, authenticated;

drop trigger if exists inicializar_config_clientes_empresa_trg on public.empresas;
create trigger inicializar_config_clientes_empresa_trg
  after insert on public.empresas
  for each row execute function public.inicializar_configuracion_clientes_empresa();

-- ---------------------------------------------------------------------
-- 3. Tabla public.cliente_telefonos
-- ---------------------------------------------------------------------
create table if not exists public.cliente_telefonos (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  cliente_id          uuid not null references public.clientes(id) on delete cascade,
  tipo                text not null default 'Móvil'
                        check (char_length(btrim(tipo)) between 1 and 60),
  numero              text not null
                        check (char_length(btrim(numero)) between 3 and 40),
  numero_digitos      text generated always as (public.normalizar_digitos_telefono(numero)) stored,
  etiqueta_contacto   text,
  es_principal        boolean not null default false,
  usos                text[] not null default '{}'::text[]
                        check (
                          usos <@ array[
                            'cotizaciones',
                            'cobros',
                            'facturas_vencidas',
                            'recordatorios',
                            'seguimiento'
                          ]::text[]
                        ),
  creado_en           timestamptz not null default now(),
  creado_por          uuid default auth.uid(),
  actualizado_en      timestamptz not null default now(),
  actualizado_por     uuid,
  eliminado_en        timestamptz,
  eliminado_por       uuid references public.usuarios(id) on delete set null
);

comment on table public.cliente_telefonos is 'Teléfonos de cada cliente con tipo, indicador de principal y usos operativos/comerciales.';

create index if not exists cliente_telefonos_empresa_idx
  on public.cliente_telefonos (empresa_id);
create index if not exists cliente_telefonos_cliente_idx
  on public.cliente_telefonos (cliente_id)
  where eliminado_en is null;
create index if not exists cliente_telefonos_empresa_digitos_idx
  on public.cliente_telefonos (empresa_id, numero_digitos)
  where eliminado_en is null and numero_digitos is not null;
create unique index if not exists cliente_telefonos_principal_uq
  on public.cliente_telefonos (cliente_id)
  where es_principal = true and eliminado_en is null;
create index if not exists cliente_telefonos_eliminado_por_idx
  on public.cliente_telefonos (eliminado_por)
  where eliminado_por is not null;

do $$
declare
  v_schema text;
begin
  select n.nspname
    into v_schema
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_trgm'
   limit 1;

  if v_schema is not null then
    execute format(
      'create index if not exists cliente_telefonos_digitos_trgm_idx on public.cliente_telefonos using gin (numero_digitos %I.gin_trgm_ops) where eliminado_en is null',
      v_schema
    );
  end if;
end $$;

drop trigger if exists tocar_cliente_telefonos on public.cliente_telefonos;
create trigger tocar_cliente_telefonos
  before update on public.cliente_telefonos
  for each row execute function public.tocar_actualizado();

drop trigger if exists auditar on public.cliente_telefonos;
create trigger auditar
  after insert or update or delete on public.cliente_telefonos
  for each row execute function public.auditar();

-- ---------------------------------------------------------------------
-- 4. Tabla public.cliente_correos
-- ---------------------------------------------------------------------
create table if not exists public.cliente_correos (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  cliente_id          uuid not null references public.clientes(id) on delete cascade,
  tipo                text not null default 'Personal'
                        check (char_length(btrim(tipo)) between 1 and 60),
  correo              text not null
                        check (char_length(btrim(correo)) between 3 and 254 and position('@' in correo) > 1),
  correo_normalizado  text generated always as (lower(btrim(correo))) stored,
  etiqueta_contacto   text,
  es_principal        boolean not null default false,
  usos                text[] not null default '{}'::text[]
                        check (
                          usos <@ array[
                            'cotizaciones',
                            'cobros',
                            'facturas_vencidas',
                            'recordatorios',
                            'seguimiento'
                          ]::text[]
                        ),
  creado_en           timestamptz not null default now(),
  creado_por          uuid default auth.uid(),
  actualizado_en      timestamptz not null default now(),
  actualizado_por     uuid,
  eliminado_en        timestamptz,
  eliminado_por       uuid references public.usuarios(id) on delete set null
);

comment on table public.cliente_correos is 'Correos electrónicos de cada cliente con tipo, indicador de principal y usos.';

create index if not exists cliente_correos_empresa_idx
  on public.cliente_correos (empresa_id);
create index if not exists cliente_correos_cliente_idx
  on public.cliente_correos (cliente_id)
  where eliminado_en is null;
create index if not exists cliente_correos_empresa_correo_idx
  on public.cliente_correos (empresa_id, correo_normalizado)
  where eliminado_en is null;
create unique index if not exists cliente_correos_principal_uq
  on public.cliente_correos (cliente_id)
  where es_principal = true and eliminado_en is null;
create index if not exists cliente_correos_eliminado_por_idx
  on public.cliente_correos (eliminado_por)
  where eliminado_por is not null;

drop trigger if exists tocar_cliente_correos on public.cliente_correos;
create trigger tocar_cliente_correos
  before update on public.cliente_correos
  for each row execute function public.tocar_actualizado();

drop trigger if exists auditar on public.cliente_correos;
create trigger auditar
  after insert or update or delete on public.cliente_correos
  for each row execute function public.auditar();

-- ---------------------------------------------------------------------
-- 5. Tabla public.cliente_direcciones
-- ---------------------------------------------------------------------
create table if not exists public.cliente_direcciones (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  cliente_id        uuid not null references public.clientes(id) on delete cascade,
  tipo              text not null default 'Casa'
                      check (char_length(btrim(tipo)) between 1 and 60),
  direccion         text not null
                      check (char_length(btrim(direccion)) >= 2),
  departamento      text,
  provincia         text,
  distrito          text,
  anillo_cobertura  text,
  referencia        text,
  latitud           numeric(10, 7)
                      check (latitud is null or (latitud >= -90 and latitud <= 90)),
  longitud          numeric(10, 7)
                      check (longitud is null or (longitud >= -180 and longitud <= 180)),
  es_principal      boolean not null default false,
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid(),
  actualizado_en    timestamptz not null default now(),
  actualizado_por   uuid,
  eliminado_en      timestamptz,
  eliminado_por     uuid references public.usuarios(id) on delete set null
);

comment on table public.cliente_direcciones is 'Direcciones físicas de cada cliente con tipo, distrito, anillo de cobertura, referencia y geolocalización.';

create index if not exists cliente_direcciones_empresa_idx
  on public.cliente_direcciones (empresa_id);
create index if not exists cliente_direcciones_cliente_idx
  on public.cliente_direcciones (cliente_id)
  where eliminado_en is null;
create index if not exists cliente_direcciones_empresa_distrito_idx
  on public.cliente_direcciones (empresa_id, distrito)
  where eliminado_en is null;
create unique index if not exists cliente_direcciones_principal_uq
  on public.cliente_direcciones (cliente_id)
  where es_principal = true and eliminado_en is null;
create index if not exists cliente_direcciones_eliminado_por_idx
  on public.cliente_direcciones (eliminado_por)
  where eliminado_por is not null;

drop trigger if exists tocar_cliente_direcciones on public.cliente_direcciones;
create trigger tocar_cliente_direcciones
  before update on public.cliente_direcciones
  for each row execute function public.tocar_actualizado();

drop trigger if exists auditar on public.cliente_direcciones;
create trigger auditar
  after insert or update or delete on public.cliente_direcciones
  for each row execute function public.auditar();

-- ---------------------------------------------------------------------
-- 6. Tabla public.cliente_sedes (B2B sin pantallas en Sprint 3)
-- ---------------------------------------------------------------------
create table if not exists public.cliente_sedes (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  cliente_id          uuid not null references public.clientes(id) on delete cascade,
  direccion_id        uuid references public.cliente_direcciones(id) on delete set null,
  codigo              text,
  nombre              text not null
                        check (char_length(btrim(nombre)) >= 2),
  contacto_nombre     text,
  contacto_telefono   text,
  contacto_correo     text,
  direccion           text,
  distrito            text,
  anillo_cobertura    text,
  referencia          text,
  latitud             numeric(10, 7)
                        check (latitud is null or (latitud >= -90 and latitud <= 90)),
  longitud            numeric(10, 7)
                        check (longitud is null or (longitud >= -180 and longitud <= 180)),
  notas               text,
  activa              boolean not null default true,
  creado_en           timestamptz not null default now(),
  creado_por          uuid default auth.uid(),
  actualizado_en      timestamptz not null default now(),
  actualizado_por     uuid,
  eliminado_en        timestamptz,
  eliminado_por       uuid references public.usuarios(id) on delete set null
);

comment on table public.cliente_sedes is 'Sedes operativas de clientes B2B (base para operación multi-sede y contratos).';

create index if not exists cliente_sedes_empresa_idx
  on public.cliente_sedes (empresa_id);
create index if not exists cliente_sedes_cliente_idx
  on public.cliente_sedes (cliente_id)
  where eliminado_en is null;
create index if not exists cliente_sedes_direccion_idx
  on public.cliente_sedes (direccion_id)
  where direccion_id is not null;
create index if not exists cliente_sedes_eliminado_por_idx
  on public.cliente_sedes (eliminado_por)
  where eliminado_por is not null;

drop trigger if exists tocar_cliente_sedes on public.cliente_sedes;
create trigger tocar_cliente_sedes
  before update on public.cliente_sedes
  for each row execute function public.tocar_actualizado();

drop trigger if exists auditar on public.cliente_sedes;
create trigger auditar
  after insert or update or delete on public.cliente_sedes
  for each row execute function public.auditar();

-- ---------------------------------------------------------------------
-- 7. Tabla public.contratos (B2B sin pantallas en Sprint 3)
-- ---------------------------------------------------------------------
create table if not exists public.contratos (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  cliente_id        uuid not null references public.clientes(id) on delete restrict,
  sede_id           uuid references public.cliente_sedes(id) on delete set null,
  codigo            text not null
                      check (char_length(btrim(codigo)) >= 1),
  nombre            text not null
                      check (char_length(btrim(nombre)) >= 2),
  modelo_operacion  text not null default 'contrato'
                      check (modelo_operacion in ('visita', 'contrato', 'ambos')),
  estado            text not null default 'borrador'
                      check (estado in ('borrador', 'activo', 'pausado', 'vencido', 'cancelado')),
  fecha_inicio      date,
  fecha_fin         date,
  frecuencia        text,
  moneda            text not null default 'PEN',
  monto_mensual     numeric(12, 2) not null default 0
                      check (monto_mensual >= 0),
  condiciones       text,
  notas             text,
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid(),
  actualizado_en    timestamptz not null default now(),
  actualizado_por   uuid,
  eliminado_en      timestamptz,
  eliminado_por     uuid references public.usuarios(id) on delete set null,
  constraint contratos_rango_fechas_check check (fecha_fin is null or fecha_inicio is null or fecha_fin >= fecha_inicio)
);

comment on table public.contratos is 'Contratos recurrentes B2B por cliente y sede (referenciados desde cotizaciones y órdenes de trabajo).';

create unique index if not exists contratos_empresa_codigo_uq
  on public.contratos (empresa_id, upper(btrim(codigo)))
  where eliminado_en is null;
create index if not exists contratos_empresa_idx
  on public.contratos (empresa_id);
create index if not exists contratos_cliente_idx
  on public.contratos (cliente_id)
  where eliminado_en is null;
create index if not exists contratos_sede_idx
  on public.contratos (sede_id)
  where sede_id is not null;
create index if not exists contratos_eliminado_por_idx
  on public.contratos (eliminado_por)
  where eliminado_por is not null;

drop trigger if exists tocar_contratos on public.contratos;
create trigger tocar_contratos
  before update on public.contratos
  for each row execute function public.tocar_actualizado();

drop trigger if exists auditar on public.contratos;
create trigger auditar
  after insert or update or delete on public.contratos
  for each row execute function public.auditar();

-- ---------------------------------------------------------------------
-- 8. Tabla public.servicios_tarifario (catálogo de servicios por empresa)
-- ---------------------------------------------------------------------
create table if not exists public.servicios_tarifario (
  id                     uuid primary key default gen_random_uuid(),
  empresa_id             uuid not null references public.empresas(id) on delete cascade,
  codigo                 text,
  nombre                 text not null
                           check (char_length(btrim(nombre)) >= 2),
  categoria              text,
  descripcion            text,
  unidad_medida          text not null default 'servicio',
  modelo_operacion       text not null default 'ambos'
                           check (modelo_operacion in ('visita', 'contrato', 'ambos')),
  moneda                 text not null default 'PEN',
  precio_base            numeric(12, 2) not null default 0
                           check (precio_base >= 0),
  incluye_igv            boolean not null default true,
  duracion_estimada_min  integer not null default 60
                           check (duracion_estimada_min > 0),
  metadatos              jsonb not null default '{}'::jsonb
                           check (jsonb_typeof(metadatos) = 'object'),
  activo                 boolean not null default true,
  orden                  integer not null default 0,
  creado_en              timestamptz not null default now(),
  creado_por             uuid default auth.uid(),
  actualizado_en         timestamptz not null default now(),
  actualizado_por        uuid,
  eliminado_en           timestamptz,
  eliminado_por          uuid references public.usuarios(id) on delete set null
);

comment on table public.servicios_tarifario is 'Servicios del tarifario propio de cada empresa (Sprints 5-8).';

create unique index if not exists servicios_tarifario_empresa_codigo_uq
  on public.servicios_tarifario (empresa_id, upper(btrim(codigo)))
  where codigo is not null and btrim(codigo) <> '' and eliminado_en is null;
create index if not exists servicios_tarifario_empresa_idx
  on public.servicios_tarifario (empresa_id);
create index if not exists servicios_tarifario_empresa_activo_idx
  on public.servicios_tarifario (empresa_id, activo, orden, nombre)
  where eliminado_en is null;
create index if not exists servicios_tarifario_eliminado_por_idx
  on public.servicios_tarifario (eliminado_por)
  where eliminado_por is not null;

drop trigger if exists tocar_servicios_tarifario on public.servicios_tarifario;
create trigger tocar_servicios_tarifario
  before update on public.servicios_tarifario
  for each row execute function public.tocar_actualizado();

drop trigger if exists auditar on public.servicios_tarifario;
create trigger auditar
  after insert or update or delete on public.servicios_tarifario
  for each row execute function public.auditar();

-- ---------------------------------------------------------------------
-- 9. Tablas public.cotizaciones y public.cotizacion_items
-- ---------------------------------------------------------------------
create table if not exists public.cotizaciones (
  id                      uuid primary key default gen_random_uuid(),
  empresa_id              uuid not null references public.empresas(id) on delete cascade,
  codigo                  text not null
                            check (char_length(btrim(codigo)) >= 1),
  cliente_id              uuid not null references public.clientes(id) on delete restrict,
  sede_id                 uuid references public.cliente_sedes(id) on delete set null,
  direccion_id            uuid references public.cliente_direcciones(id) on delete set null,
  contrato_id             uuid references public.contratos(id) on delete set null,
  modelo_operacion        text not null default 'visita'
                            check (modelo_operacion in ('visita', 'contrato')),
  vendedor_id             uuid references public.usuarios(id) on delete set null,
  titulo                  text,
  estado                  text not null default 'borrador'
                            check (estado in ('borrador', 'enviada', 'aprobada', 'rechazada', 'vencida', 'anulada', 'convertida')),
  fecha_emision           date not null default current_date,
  valido_hasta            date,
  moneda                  text not null default 'PEN',
  subtotal                numeric(12, 2) not null default 0 check (subtotal >= 0),
  descuento               numeric(12, 2) not null default 0 check (descuento >= 0),
  igv                     numeric(12, 2) not null default 0 check (igv >= 0),
  total                   numeric(12, 2) not null default 0 check (total >= 0),
  incluye_igv             boolean not null default true,
  notas_cliente           text,
  notas_internas          text,
  condiciones_comerciales text,
  aprobada_en             timestamptz,
  creado_en               timestamptz not null default now(),
  creado_por              uuid default auth.uid(),
  actualizado_en          timestamptz not null default now(),
  actualizado_por         uuid,
  eliminado_en            timestamptz,
  eliminado_por           uuid references public.usuarios(id) on delete set null
);

comment on table public.cotizaciones is 'Cotizaciones y órdenes comerciales por empresa (Sprints 5-8).';

create unique index if not exists cotizaciones_empresa_codigo_uq
  on public.cotizaciones (empresa_id, upper(btrim(codigo)))
  where eliminado_en is null;
create index if not exists cotizaciones_empresa_idx
  on public.cotizaciones (empresa_id);
create index if not exists cotizaciones_cliente_idx
  on public.cotizaciones (cliente_id)
  where eliminado_en is null;
create index if not exists cotizaciones_sede_idx
  on public.cotizaciones (sede_id)
  where sede_id is not null;
create index if not exists cotizaciones_direccion_idx
  on public.cotizaciones (direccion_id)
  where direccion_id is not null;
create index if not exists cotizaciones_contrato_idx
  on public.cotizaciones (contrato_id)
  where contrato_id is not null;
create index if not exists cotizaciones_vendedor_idx
  on public.cotizaciones (vendedor_id)
  where vendedor_id is not null;
create index if not exists cotizaciones_empresa_estado_fecha_idx
  on public.cotizaciones (empresa_id, estado, fecha_emision desc)
  where eliminado_en is null;
create index if not exists cotizaciones_eliminado_por_idx
  on public.cotizaciones (eliminado_por)
  where eliminado_por is not null;

drop trigger if exists tocar_cotizaciones on public.cotizaciones;
create trigger tocar_cotizaciones
  before update on public.cotizaciones
  for each row execute function public.tocar_actualizado();

drop trigger if exists auditar on public.cotizaciones;
create trigger auditar
  after insert or update or delete on public.cotizaciones
  for each row execute function public.auditar();

create table if not exists public.cotizacion_items (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  cotizacion_id     uuid not null references public.cotizaciones(id) on delete cascade,
  servicio_id       uuid references public.servicios_tarifario(id) on delete set null,
  descripcion       text not null
                      check (char_length(btrim(descripcion)) >= 1),
  unidad_medida     text not null default 'servicio',
  cantidad          numeric(12, 3) not null default 1 check (cantidad > 0),
  precio_unitario   numeric(12, 2) not null default 0 check (precio_unitario >= 0),
  descuento         numeric(12, 2) not null default 0 check (descuento >= 0),
  subtotal          numeric(12, 2) not null default 0 check (subtotal >= 0),
  orden             integer not null default 0,
  notas             text,
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid(),
  actualizado_en    timestamptz not null default now(),
  actualizado_por   uuid,
  eliminado_en      timestamptz,
  eliminado_por     uuid references public.usuarios(id) on delete set null
);

comment on table public.cotizacion_items is 'Detalle de líneas de servicio en cada cotización.';

create index if not exists cotizacion_items_empresa_idx
  on public.cotizacion_items (empresa_id);
create index if not exists cotizacion_items_cotizacion_idx
  on public.cotizacion_items (cotizacion_id, orden)
  where eliminado_en is null;
create index if not exists cotizacion_items_servicio_idx
  on public.cotizacion_items (servicio_id)
  where servicio_id is not null;
create index if not exists cotizacion_items_eliminado_por_idx
  on public.cotizacion_items (eliminado_por)
  where eliminado_por is not null;

drop trigger if exists tocar_cotizacion_items on public.cotizacion_items;
create trigger tocar_cotizacion_items
  before update on public.cotizacion_items
  for each row execute function public.tocar_actualizado();

drop trigger if exists auditar on public.cotizacion_items;
create trigger auditar
  after insert or update or delete on public.cotizacion_items
  for each row execute function public.auditar();

-- ---------------------------------------------------------------------
-- 10. Evolución aditiva de public.ordenes_trabajo (Trabajos + vínculos B2B y borrado lógico)
-- ---------------------------------------------------------------------
alter table public.ordenes_trabajo
  add column if not exists cotizacion_id uuid references public.cotizaciones(id) on delete set null,
  add column if not exists sede_id uuid references public.cliente_sedes(id) on delete set null,
  add column if not exists direccion_id uuid references public.cliente_direcciones(id) on delete set null,
  add column if not exists contrato_id uuid references public.contratos(id) on delete set null,
  add column if not exists modelo_operacion text not null default 'visita',
  add column if not exists eliminado_en timestamptz,
  add column if not exists eliminado_por uuid references public.usuarios(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ordenes_trabajo_modelo_operacion_check'
      and conrelid = 'public.ordenes_trabajo'::regclass
  ) then
    alter table public.ordenes_trabajo
      add constraint ordenes_trabajo_modelo_operacion_check
      check (modelo_operacion in ('visita', 'contrato'));
  end if;
end $$;

create index if not exists ordenes_trabajo_cotizacion_idx
  on public.ordenes_trabajo (cotizacion_id)
  where cotizacion_id is not null;
create index if not exists ordenes_trabajo_sede_idx
  on public.ordenes_trabajo (sede_id)
  where sede_id is not null;
create index if not exists ordenes_trabajo_direccion_idx
  on public.ordenes_trabajo (direccion_id)
  where direccion_id is not null;
create index if not exists ordenes_trabajo_contrato_idx
  on public.ordenes_trabajo (contrato_id)
  where contrato_id is not null;
create index if not exists ordenes_trabajo_empresa_activas_fecha_idx
  on public.ordenes_trabajo (empresa_id, fecha_programada desc)
  where eliminado_en is null;
create index if not exists ordenes_trabajo_eliminado_por_idx
  on public.ordenes_trabajo (eliminado_por)
  where eliminado_por is not null;

-- Completar borrado lógico en las demás tablas operativas de Etapa 1 (VIT-62)
alter table public.plantillas_formulario
  add column if not exists eliminado_en timestamptz,
  add column if not exists eliminado_por uuid references public.usuarios(id) on delete set null;

alter table public.respuestas_formulario
  add column if not exists eliminado_en timestamptz,
  add column if not exists eliminado_por uuid references public.usuarios(id) on delete set null;

alter table public.evidencias_orden
  add column if not exists eliminado_en timestamptz,
  add column if not exists eliminado_por uuid references public.usuarios(id) on delete set null;

alter table public.registros_tiempo
  add column if not exists eliminado_en timestamptz,
  add column if not exists eliminado_por uuid references public.usuarios(id) on delete set null;

create index if not exists plantillas_formulario_eliminado_por_idx
  on public.plantillas_formulario (eliminado_por)
  where eliminado_por is not null;
create index if not exists respuestas_formulario_eliminado_por_idx
  on public.respuestas_formulario (eliminado_por)
  where eliminado_por is not null;
create index if not exists evidencias_orden_eliminado_por_idx
  on public.evidencias_orden (eliminado_por)
  where eliminado_por is not null;
create index if not exists registros_tiempo_eliminado_por_idx
  on public.registros_tiempo (eliminado_por)
  where eliminado_por is not null;

-- ---------------------------------------------------------------------
-- 11. Helpers SECURITY DEFINER para integridad referencial cross-tenant
--     Todos validan membresía activa de auth.uid() y fijan search_path.
-- ---------------------------------------------------------------------
create or replace function public.cliente_pertenece_empresa(p_cliente_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.es_miembro(p_empresa_id)
     and exists (
       select 1 from public.clientes c
        where c.id = p_cliente_id
          and c.empresa_id = p_empresa_id
     );
$$;

create or replace function public.direccion_pertenece_empresa(p_direccion_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.es_miembro(p_empresa_id)
     and exists (
       select 1 from public.cliente_direcciones d
        where d.id = p_direccion_id
          and d.empresa_id = p_empresa_id
     );
$$;

create or replace function public.sede_pertenece_empresa(p_sede_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.es_miembro(p_empresa_id)
     and exists (
       select 1 from public.cliente_sedes s
        where s.id = p_sede_id
          and s.empresa_id = p_empresa_id
     );
$$;

create or replace function public.contrato_pertenece_empresa(p_contrato_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.es_miembro(p_empresa_id)
     and exists (
       select 1 from public.contratos ct
        where ct.id = p_contrato_id
          and ct.empresa_id = p_empresa_id
     );
$$;

create or replace function public.servicio_pertenece_empresa(p_servicio_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.es_miembro(p_empresa_id)
     and exists (
       select 1 from public.servicios_tarifario st
        where st.id = p_servicio_id
          and st.empresa_id = p_empresa_id
     );
$$;

create or replace function public.cotizacion_pertenece_empresa(p_cotizacion_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.es_miembro(p_empresa_id)
     and exists (
       select 1 from public.cotizaciones q
        where q.id = p_cotizacion_id
          and q.empresa_id = p_empresa_id
     );
$$;

revoke all on function public.cliente_pertenece_empresa(uuid, uuid) from public, anon;
revoke all on function public.direccion_pertenece_empresa(uuid, uuid) from public, anon;
revoke all on function public.sede_pertenece_empresa(uuid, uuid) from public, anon;
revoke all on function public.contrato_pertenece_empresa(uuid, uuid) from public, anon;
revoke all on function public.servicio_pertenece_empresa(uuid, uuid) from public, anon;
revoke all on function public.cotizacion_pertenece_empresa(uuid, uuid) from public, anon;

grant execute on function public.cliente_pertenece_empresa(uuid, uuid) to authenticated, service_role;
grant execute on function public.direccion_pertenece_empresa(uuid, uuid) to authenticated, service_role;
grant execute on function public.sede_pertenece_empresa(uuid, uuid) to authenticated, service_role;
grant execute on function public.contrato_pertenece_empresa(uuid, uuid) to authenticated, service_role;
grant execute on function public.servicio_pertenece_empresa(uuid, uuid) to authenticated, service_role;
grant execute on function public.cotizacion_pertenece_empresa(uuid, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 12. Row Level Security (ENABLE + FORCE), Grants y Políticas Atómicas
-- ---------------------------------------------------------------------
alter table public.clientes_configuracion enable row level security;
alter table public.clientes_configuracion force row level security;
alter table public.cliente_telefonos      enable row level security;
alter table public.cliente_telefonos      force row level security;
alter table public.cliente_correos        enable row level security;
alter table public.cliente_correos        force row level security;
alter table public.cliente_direcciones    enable row level security;
alter table public.cliente_direcciones    force row level security;
alter table public.cliente_sedes          enable row level security;
alter table public.cliente_sedes          force row level security;
alter table public.contratos              enable row level security;
alter table public.contratos              force row level security;
alter table public.servicios_tarifario    enable row level security;
alter table public.servicios_tarifario    force row level security;
alter table public.cotizaciones           enable row level security;
alter table public.cotizaciones           force row level security;
alter table public.cotizacion_items       enable row level security;
alter table public.cotizacion_items       force row level security;

revoke all on table
  public.clientes_configuracion,
  public.cliente_telefonos,
  public.cliente_correos,
  public.cliente_direcciones,
  public.cliente_sedes,
  public.contratos,
  public.servicios_tarifario,
  public.cotizaciones,
  public.cotizacion_items
from public, anon;

grant select, insert, update, delete on table
  public.clientes_configuracion,
  public.cliente_telefonos,
  public.cliente_correos,
  public.cliente_direcciones,
  public.cliente_sedes,
  public.contratos,
  public.servicios_tarifario,
  public.cotizaciones,
  public.cotizacion_items
to authenticated, service_role;

-- 12.1 Políticas: public.clientes (actualizadas para incluir propietario y cotizaciones.ver)
drop policy if exists "clientes_select" on public.clientes;
create policy "clientes_select"
  on public.clientes for select to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.ver')
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.ver')
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
      or public.tecnico_asignado_a_cliente(id, empresa_id)
    )
  );

drop policy if exists "clientes_insert" on public.clientes;
create policy "clientes_insert"
  on public.clientes for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "clientes_update" on public.clientes;
create policy "clientes_update"
  on public.clientes for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "clientes_delete" on public.clientes;
create policy "clientes_delete"
  on public.clientes for delete to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

-- 12.2 Políticas: public.clientes_configuracion
-- Lectura: cualquier miembro de la empresa (para renderizar selects del formulario).
-- Escritura: solo administrador/propietario/configuracion.editar.
drop policy if exists "clientes_configuracion_select" on public.clientes_configuracion;
create policy "clientes_configuracion_select"
  on public.clientes_configuracion for select to authenticated
  using (public.es_miembro(empresa_id));

drop policy if exists "clientes_configuracion_insert" on public.clientes_configuracion;
create policy "clientes_configuracion_insert"
  on public.clientes_configuracion for insert to authenticated
  with check (public.puede_editar_configuracion_empresa(empresa_id));

drop policy if exists "clientes_configuracion_update" on public.clientes_configuracion;
create policy "clientes_configuracion_update"
  on public.clientes_configuracion for update to authenticated
  using (public.puede_editar_configuracion_empresa(empresa_id))
  with check (public.puede_editar_configuracion_empresa(empresa_id));

drop policy if exists "clientes_configuracion_delete" on public.clientes_configuracion;
create policy "clientes_configuracion_delete"
  on public.clientes_configuracion for delete to authenticated
  using (public.puede_editar_configuracion_empresa(empresa_id));

-- 12.3 Políticas: public.cliente_telefonos
drop policy if exists "cliente_telefonos_select" on public.cliente_telefonos;
create policy "cliente_telefonos_select"
  on public.cliente_telefonos for select to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.ver')
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.ver')
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
      or public.tecnico_asignado_a_cliente(cliente_id, empresa_id)
    )
  );

drop policy if exists "cliente_telefonos_insert" on public.cliente_telefonos;
create policy "cliente_telefonos_insert"
  on public.cliente_telefonos for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cliente_telefonos_update" on public.cliente_telefonos;
create policy "cliente_telefonos_update"
  on public.cliente_telefonos for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cliente_telefonos_delete" on public.cliente_telefonos;
create policy "cliente_telefonos_delete"
  on public.cliente_telefonos for delete to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

-- 12.4 Políticas: public.cliente_correos
drop policy if exists "cliente_correos_select" on public.cliente_correos;
create policy "cliente_correos_select"
  on public.cliente_correos for select to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.ver')
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.ver')
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
      or public.tecnico_asignado_a_cliente(cliente_id, empresa_id)
    )
  );

drop policy if exists "cliente_correos_insert" on public.cliente_correos;
create policy "cliente_correos_insert"
  on public.cliente_correos for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cliente_correos_update" on public.cliente_correos;
create policy "cliente_correos_update"
  on public.cliente_correos for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cliente_correos_delete" on public.cliente_correos;
create policy "cliente_correos_delete"
  on public.cliente_correos for delete to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

-- 12.5 Políticas: public.cliente_direcciones
drop policy if exists "cliente_direcciones_select" on public.cliente_direcciones;
create policy "cliente_direcciones_select"
  on public.cliente_direcciones for select to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.ver')
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.ver')
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
      or public.tecnico_asignado_a_cliente(cliente_id, empresa_id)
    )
  );

drop policy if exists "cliente_direcciones_insert" on public.cliente_direcciones;
create policy "cliente_direcciones_insert"
  on public.cliente_direcciones for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cliente_direcciones_update" on public.cliente_direcciones;
create policy "cliente_direcciones_update"
  on public.cliente_direcciones for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cliente_direcciones_delete" on public.cliente_direcciones;
create policy "cliente_direcciones_delete"
  on public.cliente_direcciones for delete to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

-- 12.6 Políticas: public.cliente_sedes
drop policy if exists "cliente_sedes_select" on public.cliente_sedes;
create policy "cliente_sedes_select"
  on public.cliente_sedes for select to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.ver')
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'contratos.ver')
      or public.tiene_permiso(empresa_id, 'cotizaciones.ver')
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
      or public.tecnico_asignado_a_cliente(cliente_id, empresa_id)
    )
  );

drop policy if exists "cliente_sedes_insert" on public.cliente_sedes;
create policy "cliente_sedes_insert"
  on public.cliente_sedes for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (direccion_id is null or public.direccion_pertenece_empresa(direccion_id, empresa_id))
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cliente_sedes_update" on public.cliente_sedes;
create policy "cliente_sedes_update"
  on public.cliente_sedes for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (direccion_id is null or public.direccion_pertenece_empresa(direccion_id, empresa_id))
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cliente_sedes_delete" on public.cliente_sedes;
create policy "cliente_sedes_delete"
  on public.cliente_sedes for delete to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

-- 12.7 Políticas: public.contratos
drop policy if exists "contratos_select" on public.contratos;
create policy "contratos_select"
  on public.contratos for select to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'contratos.ver')
      or public.tiene_permiso(empresa_id, 'clientes.ver')
      or public.tiene_permiso(empresa_id, 'cotizaciones.ver')
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "contratos_insert" on public.contratos;
create policy "contratos_insert"
  on public.contratos for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (sede_id is null or public.sede_pertenece_empresa(sede_id, empresa_id))
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "contratos_update" on public.contratos;
create policy "contratos_update"
  on public.contratos for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (sede_id is null or public.sede_pertenece_empresa(sede_id, empresa_id))
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "contratos_delete" on public.contratos;
create policy "contratos_delete"
  on public.contratos for delete to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

-- 12.8 Políticas: public.servicios_tarifario
drop policy if exists "servicios_tarifario_select" on public.servicios_tarifario;
create policy "servicios_tarifario_select"
  on public.servicios_tarifario for select to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.ver')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'precios.ver')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "servicios_tarifario_insert" on public.servicios_tarifario;
create policy "servicios_tarifario_insert"
  on public.servicios_tarifario for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "servicios_tarifario_update" on public.servicios_tarifario;
create policy "servicios_tarifario_update"
  on public.servicios_tarifario for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "servicios_tarifario_delete" on public.servicios_tarifario;
create policy "servicios_tarifario_delete"
  on public.servicios_tarifario for delete to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

-- 12.9 Políticas: public.cotizaciones
drop policy if exists "cotizaciones_select" on public.cotizaciones;
create policy "cotizaciones_select"
  on public.cotizaciones for select to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      vendedor_id = (select auth.uid())
      or public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.ver')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cotizaciones_insert" on public.cotizaciones;
create policy "cotizaciones_insert"
  on public.cotizaciones for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (sede_id is null or public.sede_pertenece_empresa(sede_id, empresa_id))
    and (direccion_id is null or public.direccion_pertenece_empresa(direccion_id, empresa_id))
    and (contrato_id is null or public.contrato_pertenece_empresa(contrato_id, empresa_id))
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cotizaciones_update" on public.cotizaciones;
create policy "cotizaciones_update"
  on public.cotizaciones for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (sede_id is null or public.sede_pertenece_empresa(sede_id, empresa_id))
    and (direccion_id is null or public.direccion_pertenece_empresa(direccion_id, empresa_id))
    and (contrato_id is null or public.contrato_pertenece_empresa(contrato_id, empresa_id))
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cotizaciones_delete" on public.cotizaciones;
create policy "cotizaciones_delete"
  on public.cotizaciones for delete to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.eliminar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

-- 12.10 Políticas: public.cotizacion_items
drop policy if exists "cotizacion_items_select" on public.cotizacion_items;
create policy "cotizacion_items_select"
  on public.cotizacion_items for select to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.ver')
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cotizacion_items_insert" on public.cotizacion_items;
create policy "cotizacion_items_insert"
  on public.cotizacion_items for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and public.cotizacion_pertenece_empresa(cotizacion_id, empresa_id)
    and (servicio_id is null or public.servicio_pertenece_empresa(servicio_id, empresa_id))
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cotizacion_items_update" on public.cotizacion_items;
create policy "cotizacion_items_update"
  on public.cotizacion_items for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and public.cotizacion_pertenece_empresa(cotizacion_id, empresa_id)
    and (servicio_id is null or public.servicio_pertenece_empresa(servicio_id, empresa_id))
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "cotizacion_items_delete" on public.cotizacion_items;
create policy "cotizacion_items_delete"
  on public.cotizacion_items for delete to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'cotizaciones.editar')
      or public.tiene_permiso(empresa_id, 'cotizaciones.eliminar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

-- 12.11 Reforzar validación cross-tenant en public.ordenes_trabajo para las nuevas FKs
drop policy if exists "ordenes_trabajo_insert" on public.ordenes_trabajo;
create policy "ordenes_trabajo_insert"
  on public.ordenes_trabajo for insert to authenticated
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (cotizacion_id is null or public.cotizacion_pertenece_empresa(cotizacion_id, empresa_id))
    and (sede_id is null or public.sede_pertenece_empresa(sede_id, empresa_id))
    and (direccion_id is null or public.direccion_pertenece_empresa(direccion_id, empresa_id))
    and (contrato_id is null or public.contrato_pertenece_empresa(contrato_id, empresa_id))
    and (
      public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

drop policy if exists "ordenes_trabajo_update" on public.ordenes_trabajo;
create policy "ordenes_trabajo_update"
  on public.ordenes_trabajo for update to authenticated
  using (
    public.es_miembro(empresa_id)
    and (
      tecnico_id = (select auth.uid())
      or public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'servicios.validar')
      or public.tiene_permiso(empresa_id, 'pagos.registrar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  )
  with check (
    public.es_miembro(empresa_id)
    and public.cliente_pertenece_empresa(cliente_id, empresa_id)
    and (cotizacion_id is null or public.cotizacion_pertenece_empresa(cotizacion_id, empresa_id))
    and (sede_id is null or public.sede_pertenece_empresa(sede_id, empresa_id))
    and (direccion_id is null or public.direccion_pertenece_empresa(direccion_id, empresa_id))
    and (contrato_id is null or public.contrato_pertenece_empresa(contrato_id, empresa_id))
    and (
      tecnico_id = (select auth.uid())
      or public.es_propietario_empresa(empresa_id)
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'servicios.validar')
      or public.tiene_permiso(empresa_id, 'pagos.registrar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
  );

commit;
