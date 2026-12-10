-- =====================================================================
-- VITTKLY SAAS · ESQUEMA CANÓNICO COMPLETO DE PRODUCCIÓN (ETAPA 0 + ETAPA 1)
-- =====================================================================
-- Consolidado limpio de las migraciones oficiales VIT-23 .. VIT-66.
-- Diseñado para ejecutarse UNA sola vez en el SQL Editor de un proyecto
-- nuevo de Supabase Cloud (recomendado: sa-east-1) destinado a PRODUCCIÓN.
--
-- NO contiene usuarios de prueba (.test), empresas ficticias ni seeds demo.
-- Incluye:
--   1. Extensiones (pgcrypto, pg_trgm con fallback seguro).
--   2. Las 25 tablas oficiales de public (con sus columnas, constraints e índices).
--   3. Triggers utilitarios, trigger de alta automática desde auth.users y protecciones.
--   4. Funciones de seguridad y RPCs finales (SECURITY DEFINER + search_path fijado).
--   5. ENABLE + FORCE ROW LEVEL SECURITY en las 25 tablas, grants mínimos e inmutabilidad
--      total sobre public.auditoria (incluyendo service_role).
--   6. Catálogos oficiales de Producción: 3 planes, 19 módulos + configuraciones,
--      34 permisos, matriz plan_modulos (10/16/19) y 9 perfiles base globales.
--   7. Storage buckets ('brand-assets' público y 'evidencias-campo' privado) + RLS.
--   8. Cobertura de triggers public.auditar() sobre las 23 tablas auditables.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Extensiones y privilegios base de service_role
-- ---------------------------------------------------------------------
create extension if not exists pgcrypto with schema extensions;

do $$
begin
  create extension if not exists pg_trgm with schema extensions;
exception
  when insufficient_privilege or undefined_file or undefined_object then
    null;
end $$;

grant usage on schema public to service_role;
grant usage on schema public to authenticated;

-- ---------------------------------------------------------------------
-- 2. Funciones utilitarias de trigger e inmutables (sin dependencias de tabla)
-- ---------------------------------------------------------------------
create or replace function public.tocar_actualizado()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.actualizado_en := now();
  new.actualizado_por := auth.uid();
  return new;
end;
$$;

create or replace function public.subir_version_config()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;

create or replace function public.hash_codigo(p_codigo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(upper(btrim(p_codigo)), 'UTF8')), 'hex');
$$;

create or replace function public.generar_codigo_invitacion()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  abc  constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b    bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  idx  int[] := array[0, 1, 2, 3, 10, 11, 12, 13];
  sal  text := '';
  i    int;
begin
  foreach i in array idx loop
    sal := sal || substr(abc, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return 'VK-' || substr(sal, 1, 4) || '-' || substr(sal, 5, 4);
end;
$$;

create or replace function public.normalizar_tipo_documento(p_raw text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_clean text;
begin
  v_clean := lower(btrim(coalesce(p_raw, '')));
  v_clean := translate(v_clean, 'áéíóúÁÉÍÓÚäëïöüÄËÏÖÜ', 'aeiouAEIOUaeiouAEIOU');
  v_clean := regexp_replace(v_clean, '\s+', ' ', 'g');

  if v_clean = 'dni' then
    return 'DNI';
  elsif v_clean in ('ce', 'carne_extranjeria', 'carne de extranjeria', 'carne extranjeria') then
    return 'carné de extranjería';
  elsif v_clean in ('pasaporte', 'passport') then
    return 'pasaporte';
  end if;

  raise exception 'Tipo de documento inválido. Usa DNI, carné de extranjería o pasaporte.';
end;
$$;

create or replace function public.normalizar_numero_documento(
  p_tipo_canonico text,
  p_raw text
)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_clean text;
begin
  v_clean := upper(btrim(coalesce(p_raw, '')));

  if p_tipo_canonico <> 'DNI' then
    v_clean := regexp_replace(v_clean, '\s+', '', 'g');
  end if;

  if p_tipo_canonico = 'DNI' then
    if v_clean !~ '^[0-9]{8}$' then
      raise exception 'El DNI debe tener exactamente 8 dígitos numéricos.';
    end if;
  elsif p_tipo_canonico = 'carné de extranjería' then
    if v_clean !~ '^[A-Z0-9]{9,12}$' then
      raise exception 'El carné de extranjería debe tener entre 9 y 12 caracteres alfanuméricos.';
    end if;
  elsif p_tipo_canonico = 'pasaporte' then
    if v_clean !~ '^[A-Z0-9]{6,16}$' then
      raise exception 'El pasaporte debe tener entre 6 y 16 caracteres alfanuméricos.';
    end if;
  else
    raise exception 'Tipo de documento inválido.';
  end if;

  return v_clean;
end;
$$;

create or replace function public.enmascarar_palabra(p_texto text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_texto is null or btrim(p_texto) = '' then ''
    when char_length(btrim(p_texto)) <= 1 then btrim(p_texto) || '***'
    else substr(btrim(p_texto), 1, 1) || '***'
  end;
$$;

create or replace function public.enmascarar_correo(p_correo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_correo is null or position('@' in p_correo) = 0 then '***'
    else substr(split_part(p_correo, '@', 1), 1, least(3, char_length(split_part(p_correo, '@', 1))))
         || '***@' || split_part(p_correo, '@', 2)
  end;
$$;

create or replace function public.enmascarar_nombre_identidad(
  p_nombre_completo text,
  p_nombres text default null,
  p_apellidos text default null
)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_joined text;
  v_source text;
  v_result text;
begin
  v_joined := nullif(
    btrim(
      concat_ws(
        ' ',
        nullif(btrim(coalesce(p_nombres, '')), ''),
        nullif(btrim(coalesce(p_apellidos, '')), '')
      )
    ),
    ''
  );
  v_source := coalesce(v_joined, nullif(btrim(coalesce(p_nombre_completo, '')), ''));

  if v_source is null then
    return 'U****';
  end if;

  select string_agg(
           case
             when char_length(w) <= 2 then left(w, 1) || '****'
             else left(w, 2) || '****'
           end,
           ' ' order by idx
         )
    into v_result
    from unnest(regexp_split_to_array(v_source, '\s+')) with ordinality as t(w, idx)
   where w <> '';

  return coalesce(v_result, 'U****');
end;
$$;

create or replace function public.enmascarar_correo_identidad(p_correo text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_clean text := lower(btrim(coalesce(p_correo, '')));
  v_at integer;
  v_local text;
  v_domain text;
begin
  v_at := strpos(v_clean, '@');
  if v_at <= 1 or v_at = char_length(v_clean) then
    return '****';
  end if;

  v_local := left(v_clean, v_at - 1);
  v_domain := substr(v_clean, v_at + 1);

  return (case when char_length(v_local) <= 2 then left(v_local, 1) else left(v_local, 2) end)
    || '****@' || v_domain;
end;
$$;

create or replace function public.enmascarar_documento_identidad(p_numero text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_clean text := upper(btrim(coalesce(p_numero, '')));
  v_len integer := char_length(v_clean);
begin
  if v_len >= 9 then
    return left(v_clean, 3) || '****' || right(v_clean, 2);
  elsif v_len = 8 then
    return left(v_clean, 4) || '**' || right(v_clean, 2);
  elsif v_len >= 6 then
    return left(v_clean, 2) || '**' || right(v_clean, 2);
  elsif v_len >= 3 then
    return left(v_clean, 1) || '****' || right(v_clean, 1);
  end if;
  return '****';
end;
$$;

create or replace function public.enmascarar_celular_identidad(p_celular text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_raw text := btrim(coalesce(p_celular, ''));
  v_digits text := regexp_replace(v_raw, '[^0-9]', '', 'g');
  v_local text := v_digits;
  v_prefix text;
  v_prefixes text[] := array['593', '51', '56', '57', '52', '58', '54', '34', '1'];
begin
  if v_digits = '' then
    return '****';
  end if;

  if v_raw like '+%' then
    foreach v_prefix in array v_prefixes loop
      if v_digits like v_prefix || '%' and char_length(v_digits) - char_length(v_prefix) >= 6 then
        v_local := substr(v_digits, char_length(v_prefix) + 1);
        exit;
      end if;
    end loop;

    if v_local = v_digits and char_length(v_digits) > 9 then
      v_local := right(v_digits, 9);
    end if;
  elsif char_length(v_digits) = 11 and left(v_digits, 2) = '51' then
    v_local := substr(v_digits, 3);
  end if;

  if char_length(v_local) >= 6 then
    return left(v_local, 3) || '****' || right(v_local, 2);
  elsif char_length(v_local) >= 2 then
    return left(v_local, 1) || '****' || right(v_local, 1);
  end if;
  return '****';
end;
$$;

create or replace function public.auditoria_sanitizar_fila(
  p_table text,
  p_row jsonb
)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_clean jsonb;
  v_doc text;
  v_destino text;
begin
  if p_row is null then
    return null;
  end if;

  v_clean := p_row - 'codigo_hash' - 'token_hash' - 'password_hash';

  if v_clean ? 'numero_documento' then
    v_doc := nullif(btrim(coalesce(v_clean ->> 'numero_documento', '')), '');
    if v_doc is not null then
      v_clean := jsonb_set(
        v_clean,
        '{numero_documento}',
        to_jsonb(public.enmascarar_documento_identidad(v_doc)),
        false
      );
    end if;
  end if;

  if p_table = 'clientes' and v_clean ? 'documento_numero' then
    v_doc := nullif(btrim(coalesce(v_clean ->> 'documento_numero', '')), '');
    if v_doc is not null then
      v_clean := jsonb_set(
        v_clean,
        '{documento_numero}',
        to_jsonb(public.enmascarar_documento_identidad(v_doc)),
        false
      );
    end if;
  end if;

  if p_table = 'verificaciones' and v_clean ? 'destino' then
    v_destino := nullif(btrim(coalesce(v_clean ->> 'destino', '')), '');
    if v_destino is not null then
      if position('@' in v_destino) > 0 then
        v_clean := jsonb_set(
          v_clean,
          '{destino}',
          to_jsonb(public.enmascarar_correo_identidad(v_destino)),
          false
        );
      else
        v_clean := jsonb_set(
          v_clean,
          '{destino}',
          to_jsonb(public.enmascarar_celular_identidad(v_destino)),
          false
        );
      end if;
    end if;
  end if;

  return v_clean;
end;
$$;

revoke all on function public.auditoria_sanitizar_fila(text, jsonb) from public, anon, authenticated;
grant execute on function public.auditoria_sanitizar_fila(text, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- 3. Tablas oficiales (25/25) con restricciones e índices
-- ---------------------------------------------------------------------

-- 3.1 planes
create table public.planes (
  id                       uuid primary key default gen_random_uuid(),
  codigo                   text not null unique,
  nombre                   text not null,
  precio_mensual_centimos  bigint check (precio_mensual_centimos >= 0),
  precio_anual_centimos    bigint check (precio_anual_centimos >= 0),
  moneda                   text not null default 'PEN',
  usuarios_incluidos       integer not null default 1 check (usuarios_incluidos >= 0),
  orden                    integer not null default 0,
  activo                   boolean not null default true,
  creado_en                timestamptz not null default now(),
  creado_por               uuid default auth.uid(),
  actualizado_en           timestamptz not null default now(),
  actualizado_por          uuid
);
comment on table public.planes is 'Planes comerciales de Vittkly (Inicia, Crece, Empresa).';

-- 3.2 modulos
create table public.modulos (
  codigo           text primary key,
  nombre           text not null,
  grupo            text not null check (grupo in ('sin_grupo','ventas','operacion','finanzas','equipo','crecimiento','reportes','configuracion','plataforma')),
  modelo           text not null check (modelo in ('comun','visita','contrato','publico','crecimiento')),
  etapa            integer not null check (etapa between 0 and 7),
  disponible       boolean not null default false,
  orden            integer not null default 0,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

-- 3.3 plan_modulos
create table public.plan_modulos (
  plan_id        uuid not null references public.planes(id) on delete cascade,
  modulo_codigo  text not null references public.modulos(codigo) on update cascade,
  creado_en      timestamptz not null default now(),
  creado_por     uuid default auth.uid(),
  primary key (plan_id, modulo_codigo)
);

-- 3.4 permisos
create table public.permisos (
  codigo           text primary key,
  modulo_codigo    text not null references public.modulos(codigo) on update cascade,
  descripcion      text not null,
  con_alcance      boolean not null default false,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

-- 3.5 usuarios (FK ultima_empresa_id se añade luego de crear empresas)
create table public.usuarios (
  id                    uuid primary key references auth.users(id) on delete cascade,
  nombre                text not null default '',
  correo                text,
  celular               text check (celular is null or celular ~ '^\+[1-9][0-9]{7,14}$'),
  avatar_ruta           text,
  ultima_empresa_id     uuid,
  ultimo_ingreso_en     timestamptz,
  tipo_documento        text check (tipo_documento is null or tipo_documento in ('DNI', 'carné de extranjería', 'pasaporte')),
  numero_documento      text,
  nombres               text,
  apellidos             text,
  correo_verificado_en  timestamptz,
  celular_verificado_en timestamptz,
  prueba_usada_en       timestamptz,
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now(),
  actualizado_por       uuid
);
comment on table public.usuarios is 'Identidad global única vinculada a auth.users.';
create unique index usuarios_documento_uq
  on public.usuarios (tipo_documento, numero_documento)
  where tipo_documento is not null and numero_documento is not null;

-- 3.6 staff_plataforma
create table public.staff_plataforma (
  usuario_id       uuid primary key references public.usuarios(id) on delete cascade,
  rol              text not null check (rol in ('admin','soporte')),
  activo           boolean not null default true,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

-- 3.7 cuentas
create table public.cuentas (
  id                  uuid primary key default gen_random_uuid(),
  nombre              text not null,
  propietario_id      uuid not null references public.usuarios(id),
  correo_facturacion  text,
  creado_en           timestamptz not null default now(),
  creado_por          uuid default auth.uid(),
  actualizado_en      timestamptz not null default now(),
  actualizado_por     uuid,
  eliminado_en        timestamptz
);
create index cuentas_propietario_idx on public.cuentas (propietario_id);

-- 3.8 suscripciones
create table public.suscripciones (
  id              uuid primary key default gen_random_uuid(),
  cuenta_id       uuid not null unique references public.cuentas(id) on delete cascade,
  plan_id         uuid not null references public.planes(id),
  estado          text not null default 'prueba'
                  check (estado in ('prueba','activa','pago_fallido','solo_lectura','suspendida','cancelada')),
  periodo         text not null default 'mensual' check (periodo in ('mensual','anual')),
  prueba_hasta    timestamptz,
  inicio_en       timestamptz not null default now(),
  renueva_en      timestamptz,
  cancelada_en    timestamptz,
  creado_en       timestamptz not null default now(),
  creado_por      uuid default auth.uid(),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid
);
create index suscripciones_plan_idx on public.suscripciones (plan_id);

-- 3.9 empresas
create table public.empresas (
  id                uuid primary key default gen_random_uuid(),
  cuenta_id         uuid not null references public.cuentas(id),
  razon_social      text not null,
  nombre_comercial  text,
  ruc               text check (ruc is null or ruc ~ '^[0-9]{11}$'),
  direccion         text,
  rubro             text,
  ciudad            text,
  logo_ruta         text,
  icono_menu_ruta   text,
  color_marca       text check (color_marca is null or color_marca ~ '^#[0-9A-Fa-f]{6}$'),
  modelo_operacion  text not null default 'visita' check (modelo_operacion in ('visita','contrato','ambos')),
  zona_horaria      text not null default 'America/Lima',
  pais              text not null default 'PE',
  moneda            text not null default 'PEN',
  activa            boolean not null default true,
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid(),
  actualizado_en    timestamptz not null default now(),
  actualizado_por   uuid,
  eliminado_en      timestamptz
);
create index empresas_cuenta_idx on public.empresas (cuenta_id);

alter table public.usuarios
  add constraint usuarios_ultima_empresa_fk
  foreign key (ultima_empresa_id) references public.empresas(id) on delete set null;

-- 3.10 empresa_configuracion
create table public.empresa_configuracion (
  empresa_id       uuid primary key references public.empresas(id) on delete cascade,
  menu_acordeon    boolean not null default false,
  ajustes          jsonb not null default '{}'::jsonb check (jsonb_typeof(ajustes) = 'object'),
  version          integer not null default 1,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);

-- 3.11 perfiles
create table public.perfiles (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid references public.empresas(id) on delete cascade,
  codigo           text,
  nombre           text not null,
  descripcion      text,
  recomendado_para text,
  configuracion    jsonb not null default '{}'::jsonb,
  es_base          boolean not null default false,
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint plantilla_es_base check (empresa_id is not null or es_base)
);
create unique index perfiles_nombre_empresa_uq on public.perfiles (empresa_id, nombre) where empresa_id is not null;
create unique index perfiles_nombre_plantilla_uq on public.perfiles (nombre) where empresa_id is null;
create unique index perfiles_codigo_empresa_uq on public.perfiles (empresa_id, codigo) where empresa_id is not null and codigo is not null;
create unique index perfiles_codigo_plantilla_uq on public.perfiles (codigo) where empresa_id is null and codigo is not null;

-- 3.12 perfil_permisos
create table public.perfil_permisos (
  perfil_id       uuid not null references public.perfiles(id) on delete cascade,
  permiso_codigo  text not null references public.permisos(codigo) on update cascade,
  alcance         text check (alcance in ('todas','equipo','propias','ninguna')),
  creado_en       timestamptz not null default now(),
  creado_por      uuid default auth.uid(),
  primary key (perfil_id, permiso_codigo)
);

-- 3.13 invitaciones (debe existir antes de membresias por invitacion_id FK)
create table public.invitaciones (
  id                 uuid primary key default gen_random_uuid(),
  empresa_id         uuid not null references public.empresas(id) on delete cascade,
  tipo               text not null default 'nueva_cuenta' check (tipo in ('nueva_cuenta', 'cuenta_existente')),
  usuario_id         uuid references public.usuarios(id) on delete set null,
  correo             text,
  celular            text check (celular is null or celular ~ '^\+[1-9][0-9]{7,14}$'),
  nombres            text,
  apellidos          text,
  tipo_documento     text check (tipo_documento is null or tipo_documento in ('DNI', 'carné de extranjería', 'pasaporte')),
  numero_documento   text,
  cargo              text,
  datos_enmascarados jsonb,
  perfil_id          uuid not null references public.perfiles(id),
  acceso_web         boolean not null default true,
  acceso_app         boolean not null default true,
  codigo_hash        text not null unique,
  token_hash         text,
  vence_en           timestamptz not null default now() + interval '7 days',
  estado             text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'rechazada', 'vencida', 'anulada', 'usada')),
  motivo_rechazo     text,
  respondida_en      timestamptz,
  usada_en           timestamptz,
  usada_por          uuid references public.usuarios(id),
  creado_en          timestamptz not null default now(),
  creado_por         uuid default auth.uid(),
  actualizado_en     timestamptz not null default now(),
  actualizado_por    uuid,
  constraint invitacion_con_contacto check (usuario_id is not null or correo is not null or celular is not null)
);
create index invitaciones_empresa_idx on public.invitaciones (empresa_id, estado);
create index invitaciones_correo_idx on public.invitaciones (lower(correo)) where estado = 'pendiente';
create index invitaciones_celular_idx on public.invitaciones (celular) where estado = 'pendiente';
create index invitaciones_usuario_idx on public.invitaciones (usuario_id) where usuario_id is not null;
create index invitaciones_perfil_idx on public.invitaciones (perfil_id);
create unique index invitaciones_pendiente_usuario_uq
  on public.invitaciones (empresa_id, usuario_id)
  where estado = 'pendiente' and usuario_id is not null;
create unique index invitaciones_pendiente_doc_uq
  on public.invitaciones (empresa_id, tipo_documento, upper(btrim(numero_documento)))
  where estado = 'pendiente' and usuario_id is null and tipo_documento is not null and numero_documento is not null;

-- 3.14 membresias
create table public.membresias (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  usuario_id       uuid not null references public.usuarios(id) on delete cascade,
  perfil_id        uuid not null references public.perfiles(id),
  es_propietario   boolean not null default false,
  acceso_web       boolean not null default true,
  acceso_app       boolean not null default true,
  cargo            text,
  activo           boolean not null default true,
  estado           text not null default 'activa' check (estado in ('activa', 'desactivada', 'desvinculada')),
  desde            timestamptz,
  desvinculada_en  timestamptz,
  invitacion_id    uuid references public.invitaciones(id) on delete set null,
  invitado_por     uuid references public.usuarios(id),
  creado_en        timestamptz not null default now(),
  creado_por       uuid default auth.uid(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid,
  constraint membresia_unica unique (empresa_id, usuario_id)
);
create index membresias_usuario_idx on public.membresias (usuario_id) where activo;
create index membresias_perfil_idx on public.membresias (perfil_id);
comment on column public.membresias.desde is 'Fecha efectiva de inicio de la membresía (o de reincorporación si fue desvinculada previamente).';

-- 3.15 verificaciones
create table public.verificaciones (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid references public.usuarios(id) on delete cascade,
  canal         text not null check (canal in ('correo', 'celular', 'whatsapp')),
  destino       text not null,
  codigo_hash   text not null,
  intentos      integer not null default 0,
  vence_en      timestamptz not null default now() + interval '10 minutes',
  verificado_en timestamptz,
  creado_en     timestamptz not null default now()
);
create index verificaciones_usuario_idx on public.verificaciones (usuario_id) where usuario_id is not null;

-- 3.16 solicitudes_salida
create table public.solicitudes_salida (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id) on delete cascade,
  membresia_id          uuid not null references public.membresias(id) on delete cascade,
  usuario_id            uuid not null references public.usuarios(id) on delete cascade,
  motivo                text,
  estado                text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  comentario_resolucion text,
  servicios_futuros     integer not null default 0,
  resuelto_por          uuid references public.usuarios(id),
  resuelto_en           timestamptz,
  soporte_desde         timestamptz not null default (now() + interval '7 days'),
  creado_en             timestamptz not null default now(),
  actualizado_en        timestamptz not null default now(),
  actualizado_por       uuid
);
create index solicitudes_salida_empresa_idx on public.solicitudes_salida (empresa_id, estado);
create index solicitudes_salida_membresia_idx on public.solicitudes_salida (membresia_id);
create index solicitudes_salida_usuario_idx on public.solicitudes_salida (usuario_id);

-- 3.17 casos_soporte
create table public.casos_soporte (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid references public.empresas(id) on delete set null,
  usuario_id       uuid references public.usuarios(id) on delete set null,
  tipo_documento   text,
  numero_documento text,
  correo_contacto  text,
  celular_contacto text,
  motivo           text not null,
  estado           text not null default 'abierto' check (estado in ('abierto', 'en_revision', 'resuelto', 'cerrado')),
  resolucion       text,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  actualizado_por  uuid
);
create index casos_soporte_empresa_idx on public.casos_soporte (empresa_id) where empresa_id is not null;
create index casos_soporte_usuario_idx on public.casos_soporte (usuario_id) where usuario_id is not null;

-- 3.18 intentos_ingreso
create table public.intentos_ingreso (
  identificador    text primary key,
  fallidos         integer not null default 0,
  ultimo_fallo_en  timestamptz,
  bloqueado_hasta  timestamptz
);

-- 3.19 auditoria (17 columnas oficiales canónicas)
create table public.auditoria (
  id                 bigint generated always as identity primary key,
  empresa_id         uuid,
  usuario_id         uuid,
  accion             text not null check (accion in ('crear','editar','borrar')),
  tabla              text not null,
  registro_id        text,
  antes              jsonb,
  despues            jsonb,
  creado_en          timestamptz not null default now(),
  tipo_evento        text constraint auditoria_tipo_evento_check check (
                       tipo_evento is null or tipo_evento in (
                         'crear', 'editar', 'borrar',
                         'invitar', 'reenviar', 'aceptar', 'aprobar', 'rechazar',
                         'suspender', 'reactivar', 'anular', 'desvincular',
                         'vencer', 'solicitar', 'acceso'
                       )
                     ),
  origen             text constraint auditoria_origen_check check (
                       origen is null or origen in (
                         'equipo_accesos', 'perfiles_permisos', 'invitaciones',
                         'solicitudes_salida', 'empresa_configuracion',
                         'operaciones_clientes', 'operaciones_ordenes',
                         'operaciones_formularios', 'operaciones_tiempo',
                         'soporte', 'cuenta_suscripcion', 'plataforma'
                       )
                     ),
  actor_nombre       text,
  actor_correo       text,
  entidad_nombre     text,
  campos_modificados text[] not null default '{}'::text[],
  detalle            text,
  metadatos          jsonb not null default '{}'::jsonb constraint auditoria_metadatos_obj_check check (jsonb_typeof(metadatos) = 'object')
);
create index auditoria_empresa_idx on public.auditoria (empresa_id, creado_en desc);
create index auditoria_registro_idx on public.auditoria (tabla, registro_id);
create index auditoria_empresa_usuario_creado_idx on public.auditoria (empresa_id, usuario_id, creado_en desc);
create index auditoria_empresa_origen_creado_idx on public.auditoria (empresa_id, origen, creado_en desc);
create index auditoria_empresa_tipo_evento_creado_idx on public.auditoria (empresa_id, tipo_evento, creado_en desc);
create index auditoria_empresa_accion_creado_idx on public.auditoria (empresa_id, accion, creado_en desc);
create index auditoria_busqueda_fts_idx
  on public.auditoria
  using gin (
    to_tsvector(
      'spanish',
      coalesce(detalle, '') || ' ' ||
      coalesce(actor_nombre, '') || ' ' ||
      coalesce(actor_correo, '') || ' ' ||
      coalesce(entidad_nombre, '') || ' ' ||
      coalesce(origen, '') || ' ' ||
      coalesce(tabla, '')
    )
  );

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
      'create index if not exists auditoria_busqueda_trgm_idx on public.auditoria using gin ((' ||
      'coalesce(detalle, '''') || '' '' || coalesce(actor_nombre, '''') || '' '' || ' ||
      'coalesce(actor_correo, '''') || '' '' || coalesce(entidad_nombre, '''') || '' '' || ' ||
      'coalesce(origen, '''') || '' '' || coalesce(tabla, '''')' ||
      ') %I.gin_trgm_ops)',
      v_schema
    );
  end if;
end $$;

-- 3.20 clientes (Etapa 1)
create table public.clientes (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  nombre_completo   text not null,
  tipo_persona      text not null default 'particular' check (tipo_persona in ('particular', 'empresa')),
  documento_tipo    text check (documento_tipo is null or documento_tipo in ('DNI', 'RUC', 'CE', 'PASAPORTE', 'OTRO')),
  documento_numero  text,
  telefono          text,
  correo            text,
  direccion         text,
  distrito          text,
  referencia        text,
  latitud           numeric(10, 7) check (latitud is null or (latitud >= -90 and latitud <= 90)),
  longitud          numeric(10, 7) check (longitud is null or (longitud >= -180 and longitud <= 180)),
  notas             text,
  activo            boolean not null default true,
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid(),
  actualizado_en    timestamptz not null default now(),
  actualizado_por   uuid
);
create index clientes_empresa_idx on public.clientes (empresa_id);
create index clientes_empresa_activo_idx on public.clientes (empresa_id, activo, nombre_completo);
create index clientes_empresa_doc_idx on public.clientes (empresa_id, documento_numero) where documento_numero is not null;

-- 3.21 ordenes_trabajo (Etapa 1)
create table public.ordenes_trabajo (
  id                      uuid primary key default gen_random_uuid(),
  empresa_id              uuid not null references public.empresas(id) on delete cascade,
  codigo                  text not null,
  cliente_id              uuid not null references public.clientes(id) on delete restrict,
  tecnico_id              uuid references public.usuarios(id) on delete set null,
  tipo                    text not null default 'servicio' check (tipo in ('servicio', 'visita')),
  titulo                  text not null,
  descripcion             text,
  instrucciones           text,
  estado                  text not null default 'programada' check (estado in ('programada', 'en_ruta', 'en_curso', 'completada', 'pagada', 'cancelada')),
  fecha_programada        date not null,
  hora_inicio_estimada    time,
  duracion_estimada_min   integer not null default 60 check (duracion_estimada_min > 0),
  direccion_servicio      text,
  distrito                text,
  latitud                 numeric(10, 7) check (latitud is null or (latitud >= -90 and latitud <= 90)),
  longitud                numeric(10, 7) check (longitud is null or (longitud >= -180 and longitud <= 180)),
  en_ruta_eta_min         integer check (en_ruta_eta_min is null or en_ruta_eta_min > 0),
  frecuencia_recurrencia  text,
  monto_total             numeric(12, 2) not null default 0 check (monto_total >= 0),
  moneda                  text not null default 'PEN',
  metodo_pago             text not null default 'pendiente' check (metodo_pago in ('efectivo', 'yape_plin', 'transferencia', 'tarjeta', 'pendiente')),
  pagado_en               timestamptz,
  iniciado_en             timestamptz,
  completado_en           timestamptz,
  estado_validacion       text not null default 'pendiente' check (estado_validacion in ('pendiente', 'aprobado', 'observado')),
  validado_por            uuid references public.usuarios(id) on delete set null,
  validado_en             timestamptz,
  observacion_validacion  text,
  creado_en               timestamptz not null default now(),
  creado_por              uuid default auth.uid(),
  actualizado_en          timestamptz not null default now(),
  actualizado_por         uuid,
  constraint ordenes_trabajo_empresa_codigo_uq unique (empresa_id, codigo)
);
create index ordenes_trabajo_empresa_idx on public.ordenes_trabajo (empresa_id);
create index ordenes_trabajo_cliente_idx on public.ordenes_trabajo (cliente_id);
create index ordenes_trabajo_tecnico_idx on public.ordenes_trabajo (tecnico_id);
create index ordenes_trabajo_fecha_idx on public.ordenes_trabajo (fecha_programada);
create index ordenes_trabajo_estado_idx on public.ordenes_trabajo (estado);
create index ordenes_trabajo_empresa_fecha_estado_idx on public.ordenes_trabajo (empresa_id, fecha_programada, estado);
create index ordenes_trabajo_empresa_tecnico_fecha_idx on public.ordenes_trabajo (empresa_id, tecnico_id, fecha_programada);

-- 3.22 plantillas_formulario (Etapa 1)
create table public.plantillas_formulario (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  codigo            text not null default 'orden_conformidad',
  nombre            text not null default 'Orden y conformidad',
  descripcion       text,
  tipo              text not null default 'cierre_orden' check (tipo in ('cierre_orden', 'pre_check', 'procedimiento')),
  version           integer not null default 1 check (version >= 1),
  esquema_campos    jsonb not null default '[]'::jsonb check (jsonb_typeof(esquema_campos) = 'array'),
  activa            boolean not null default true,
  es_predeterminada boolean not null default false,
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid(),
  actualizado_en    timestamptz not null default now(),
  actualizado_por   uuid,
  constraint plantillas_formulario_empresa_codigo_ver_uq unique (empresa_id, codigo, version)
);
create index plantillas_formulario_empresa_idx on public.plantillas_formulario (empresa_id);
create index plantillas_formulario_activa_idx on public.plantillas_formulario (empresa_id, activa, tipo);

-- 3.23 respuestas_formulario (Etapa 1)
create table public.respuestas_formulario (
  id                       uuid primary key default gen_random_uuid(),
  empresa_id               uuid not null references public.empresas(id) on delete cascade,
  orden_trabajo_id         uuid not null references public.ordenes_trabajo(id) on delete cascade,
  plantilla_id             uuid references public.plantillas_formulario(id) on delete set null,
  usuario_id               uuid not null references public.usuarios(id) on delete restrict,
  estado                   text not null default 'borrador' check (estado in ('borrador', 'completado')),
  paso_actual              integer not null default 0 check (paso_actual >= 0),
  respuestas               jsonb not null default '{}'::jsonb check (jsonb_typeof(respuestas) = 'object'),
  firma_inicio_path        text,
  firma_inicio_en          timestamptz,
  firma_conformidad_path   text,
  firma_conformidad_en     timestamptz,
  nombre_firmante          text,
  calificacion_csat        numeric(3, 2) check (calificacion_csat is null or (calificacion_csat >= 1 and calificacion_csat <= 5)),
  nps_score                smallint check (nps_score is null or (nps_score >= 0 and nps_score <= 10)),
  encuesta_omitida         boolean not null default false,
  completado_en            timestamptz,
  creado_en                timestamptz not null default now(),
  creado_por               uuid default auth.uid(),
  actualizado_en           timestamptz not null default now(),
  actualizado_por          uuid,
  constraint respuestas_formulario_orden_uq unique (orden_trabajo_id)
);
create index respuestas_formulario_empresa_idx on public.respuestas_formulario (empresa_id);
create index respuestas_formulario_orden_idx on public.respuestas_formulario (orden_trabajo_id);
create index respuestas_formulario_plantilla_idx on public.respuestas_formulario (plantilla_id);
create index respuestas_formulario_usuario_idx on public.respuestas_formulario (usuario_id);

-- 3.24 evidencias_orden (Etapa 1)
create table public.evidencias_orden (
  id                uuid primary key default gen_random_uuid(),
  empresa_id        uuid not null references public.empresas(id) on delete cascade,
  orden_trabajo_id  uuid not null references public.ordenes_trabajo(id) on delete cascade,
  usuario_id        uuid not null references public.usuarios(id) on delete restrict,
  tipo              text not null check (tipo in ('antes', 'despues', 'firma_inicio', 'firma_cliente', 'comprobante_pago', 'general')),
  item_codigo       text,
  storage_path      text not null,
  nota              text,
  creado_en         timestamptz not null default now(),
  creado_por        uuid default auth.uid()
);
create index evidencias_orden_empresa_idx on public.evidencias_orden (empresa_id);
create index evidencias_orden_orden_idx on public.evidencias_orden (orden_trabajo_id, tipo);
create index evidencias_orden_usuario_idx on public.evidencias_orden (usuario_id);

-- 3.25 registros_tiempo (Etapa 1)
create table public.registros_tiempo (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  usuario_id          uuid not null references public.usuarios(id) on delete restrict,
  orden_trabajo_id    uuid references public.ordenes_trabajo(id) on delete set null,
  tipo                text not null check (tipo in ('jornada', 'visita', 'traslado', 'oficina', 'compra', 'descanso', 'general')),
  iniciado_en         timestamptz not null,
  finalizado_en       timestamptz,
  duracion_segundos   integer check (duracion_segundos is null or duracion_segundos >= 0),
  nota                text,
  creado_en           timestamptz not null default now(),
  creado_por          uuid default auth.uid(),
  actualizado_en      timestamptz not null default now(),
  actualizado_por     uuid,
  constraint registros_tiempo_rango_valido check (finalizado_en is null or finalizado_en >= iniciado_en)
);
create index registros_tiempo_empresa_idx on public.registros_tiempo (empresa_id);
create index registros_tiempo_usuario_fecha_idx on public.registros_tiempo (empresa_id, usuario_id, iniciado_en desc);
create index registros_tiempo_orden_idx on public.registros_tiempo (orden_trabajo_id) where orden_trabajo_id is not null;
create unique index registros_tiempo_jornada_abierta_uq on public.registros_tiempo (empresa_id, usuario_id) where tipo = 'jornada' and finalizado_en is null;
create unique index registros_tiempo_actividad_abierta_uq on public.registros_tiempo (empresa_id, usuario_id) where tipo <> 'jornada' and finalizado_en is null;

-- 3.26 bloqueos_modulo (VIT-43)
create table public.bloqueos_modulo (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  usuario_id     uuid not null references public.usuarios(id) on delete cascade,
  perfil_id      uuid references public.perfiles(id) on delete set null,
  modulo_codigo  text not null references public.modulos(codigo) on delete cascade,
  creado_en      timestamptz not null default now()
);
create index bloqueos_modulo_empresa_creado_idx on public.bloqueos_modulo (empresa_id, creado_en desc);
create index bloqueos_modulo_usuario_idx on public.bloqueos_modulo (usuario_id);
create index bloqueos_modulo_dedupe_idx on public.bloqueos_modulo (empresa_id, usuario_id, modulo_codigo, creado_en desc);

-- 3.27 preferencias_usuario (VIT-46)
create table public.preferencias_usuario (
  usuario_id      uuid primary key references public.usuarios(id) on delete cascade,
  menu_contraido  boolean not null default false,
  grupos_abiertos jsonb not null default '{}'::jsonb,
  actualizado_en  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. Funciones de autorización, negocio y triggers
-- ---------------------------------------------------------------------
create or replace function public.es_staff(p_rol text default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_plataforma s
    where s.usuario_id = (select auth.uid())
      and s.activo
      and (p_rol is null or s.rol = p_rol)
  );
$$;

create or replace function public.es_miembro(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.membresias m
    where m.empresa_id = p_empresa_id
      and m.usuario_id = (select auth.uid())
      and m.activo
      and m.estado = 'activa'
  );
$$;

create or replace function public.es_propietario_empresa(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.membresias m
     where m.empresa_id = p_empresa_id
       and m.usuario_id = (select auth.uid())
       and m.activo = true
       and m.estado = 'activa'
       and m.es_propietario = true
  );
$$;

create or replace function public.puede_gestionar_plan_empresa(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    p_empresa_id is not null
    and (
      public.es_propietario_empresa(p_empresa_id)
      or exists (
        select 1
        from public.empresas e
        join public.cuentas c on c.id = e.cuenta_id
        where e.id = p_empresa_id
          and c.propietario_id = (select auth.uid())
      )
    );
$$;

create or replace function public.tiene_permiso(p_empresa_id uuid, p_permiso text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.membresias m
    join public.perfil_permisos pp on pp.perfil_id = m.perfil_id
    where m.empresa_id = p_empresa_id
      and m.usuario_id = (select auth.uid())
      and m.activo
      and m.estado = 'activa'
      and pp.permiso_codigo = p_permiso
      and coalesce(pp.alcance, 'todas') <> 'ninguna'
  );
$$;

create or replace function public.alcance_permiso(p_empresa_id uuid, p_permiso text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pp.alcance, 'todas')
  from public.membresias m
  join public.perfil_permisos pp on pp.perfil_id = m.perfil_id
  where m.empresa_id = p_empresa_id
    and m.usuario_id = (select auth.uid())
    and m.activo
    and m.estado = 'activa'
    and pp.permiso_codigo = p_permiso
  limit 1;
$$;

create or replace function public.tiene_modulo(p_empresa_id uuid, p_modulo text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.empresas e
    join public.suscripciones s on s.cuenta_id = e.cuenta_id
    where e.id = p_empresa_id
      and s.estado not in ('suspendida', 'cancelada')
      and (
        (
          s.estado = 'prueba'
          and s.prueba_hasta is not null
          and s.prueba_hasta > now()
          and exists (
            select 1
            from public.modulos m
            where m.codigo = p_modulo
          )
        )
        or exists (
          select 1
          from public.plan_modulos pm
          where pm.plan_id = s.plan_id
            and pm.modulo_codigo = p_modulo
        )
      )
  );
$$;

create or replace function public.directorio_empresa(p_empresa_id uuid)
returns table (usuario_id uuid, nombre text, avatar_ruta text, perfil text, activo boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.nombre, u.avatar_ruta, p.nombre, m.activo
  from public.membresias m
  join public.usuarios u on u.id = m.usuario_id
  join public.perfiles p on p.id = m.perfil_id
  where m.empresa_id = p_empresa_id
    and public.es_miembro(p_empresa_id);
$$;

create or replace function public.puede_gestionar_personas_empresa(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.membresias m
      join public.perfiles p on p.id = m.perfil_id
     where m.empresa_id = p_empresa_id
       and m.usuario_id = (select auth.uid())
       and m.activo = true
       and m.estado = 'activa'
       and (
         m.es_propietario = true
         or lower(coalesce(p.codigo, '')) in ('admin', 'administrador')
         or public.tiene_permiso(p_empresa_id, 'usuarios.editar')
       )
  );
$$;

create or replace function public.puede_editar_configuracion_empresa(p_empresa_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_ok boolean := false;
begin
  if v_uid is null or p_empresa_id is null then
    return false;
  end if;

  select exists (
    select 1
    from public.membresias m
    left join public.perfiles p on p.id = m.perfil_id
    where m.empresa_id = p_empresa_id
      and m.usuario_id = v_uid
      and m.activo = true
      and m.estado = 'activa'
      and m.desvinculada_en is null
      and (
        m.es_propietario = true
        or lower(coalesce(p.codigo, '')) in ('admin', 'administrador')
        or exists (
          select 1
          from public.perfil_permisos pp
          where pp.perfil_id = m.perfil_id
            and pp.permiso_codigo = 'configuracion.editar'
            and coalesce(pp.alcance, 'todas') <> 'ninguna'
        )
      )
  )
  into v_ok;

  return coalesce(v_ok, false);
end;
$$;

create or replace function public.cliente_pertenece_empresa(p_cliente_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.clientes c
    where c.id = p_cliente_id
      and c.empresa_id = p_empresa_id
  );
$$;

create or replace function public.orden_pertenece_empresa(p_orden_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.ordenes_trabajo ot
    where ot.id = p_orden_id
      and ot.empresa_id = p_empresa_id
  );
$$;

create or replace function public.plantilla_pertenece_empresa(p_plantilla_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.plantillas_formulario pf
    where pf.id = p_plantilla_id
      and pf.empresa_id = p_empresa_id
  );
$$;

create or replace function public.tecnico_asignado_a_cliente(p_cliente_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.ordenes_trabajo ot
    where ot.empresa_id = p_empresa_id
      and ot.cliente_id = p_cliente_id
      and ot.tecnico_id = (select auth.uid())
  );
$$;

create or replace function public.puede_operar_orden(p_orden_id uuid, p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.ordenes_trabajo ot
    where ot.id = p_orden_id
      and ot.empresa_id = p_empresa_id
      and (
        ot.tecnico_id = (select auth.uid())
        or public.tiene_permiso(p_empresa_id, 'programacion.editar')
        or public.tiene_permiso(p_empresa_id, 'servicios.validar')
        or public.tiene_permiso(p_empresa_id, 'configuracion.editar')
      )
  );
$$;

-- Trigger: alta automática desde auth.users
create or replace function public.crear_usuario_desde_auth()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.usuarios (id, nombre, correo, celular)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    new.email,
    case when new.phone is null or new.phone = '' then null
         when left(new.phone, 1) = '+' then new.phone
         else '+' || new.phone end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Trigger: sincronización de nombre completo en usuarios
create or replace function public.sincronizar_nombre_usuario()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.nombres is not null or new.apellidos is not null) then
    new.nombre := btrim(concat_ws(' ', nullif(btrim(new.nombres), ''), nullif(btrim(new.apellidos), '')));
  elsif coalesce(btrim(new.nombre), '') <> '' and new.nombres is null then
    new.nombres := new.nombre;
  end if;
  return new;
end;
$$;

-- Trigger: validar pertenencia del perfil de una membresía
create or replace function public.validar_perfil_membresia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.perfiles p where p.id = new.perfil_id and p.empresa_id = new.empresa_id) then
    raise exception 'El perfil no pertenece a esta empresa';
  end if;
  return new;
end;
$$;

-- Trigger: sincronizar estado <-> activo en membresias
create or replace function public.sincronizar_estado_membresia()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.estado is distinct from old.estado then
      new.activo := (new.estado = 'activa');
      if new.estado = 'desvinculada' and new.desvinculada_en is null then
        new.desvinculada_en := now();
      elsif new.estado <> 'desvinculada' then
        new.desvinculada_en := null;
      end if;
    elsif new.activo is distinct from old.activo then
      new.estado := case when new.activo then 'activa' else 'desactivada' end;
    end if;
  else
    new.activo := (new.estado = 'activa');
    if new.estado = 'desvinculada' and new.desvinculada_en is null then
      new.desvinculada_en := now();
    end if;
  end if;
  return new;
end;
$$;

-- Trigger: proteger último admin / propietario
create or replace function public.proteger_ultimo_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  quedan integer;
begin
  if old.es_propietario and (new.estado <> 'activa' or not new.activo) then
    raise exception 'No se puede suspender ni desvincular al propietario de la cuenta';
  end if;

  select count(*) into quedan
  from public.membresias m
  join public.perfil_permisos pp on pp.perfil_id = m.perfil_id and pp.permiso_codigo = 'usuarios.editar'
  where m.empresa_id = old.empresa_id
    and m.activo
    and m.estado = 'activa'
    and m.id <> old.id;

  if quedan = 0 and (
       not new.activo
       or new.estado <> 'activa'
       or not exists (select 1 from public.perfil_permisos pp
                      where pp.perfil_id = new.perfil_id and pp.permiso_codigo = 'usuarios.editar')
     ) then
    raise exception 'La empresa no puede quedarse sin un administrador';
  end if;
  return new;
end;
$$;

-- Trigger: protección de columnas sensibles en ordenes_trabajo
create or replace function public.proteger_campos_orden_trabajo()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_puede_programar boolean;
  v_puede_pagos boolean;
  v_puede_validar boolean;
begin
  if current_setting('role', true) <> 'authenticated' then
    return new;
  end if;

  if new.empresa_id is distinct from old.empresa_id then
    raise exception 'No está permitido transferir una orden de trabajo entre empresas';
  end if;

  v_puede_programar := public.tiene_permiso(old.empresa_id, 'programacion.editar')
                    or public.tiene_permiso(old.empresa_id, 'configuracion.editar');
  v_puede_pagos     := public.tiene_permiso(old.empresa_id, 'pagos.registrar')
                    or public.tiene_permiso(old.empresa_id, 'configuracion.editar');
  v_puede_validar   := public.tiene_permiso(old.empresa_id, 'servicios.validar')
                    or v_puede_programar;

  if not v_puede_programar then
    if new.codigo is distinct from old.codigo
      or new.cliente_id is distinct from old.cliente_id
      or new.tecnico_id is distinct from old.tecnico_id
      or new.tipo is distinct from old.tipo
      or new.titulo is distinct from old.titulo
      or new.descripcion is distinct from old.descripcion
      or new.instrucciones is distinct from old.instrucciones
      or new.fecha_programada is distinct from old.fecha_programada
      or new.hora_inicio_estimada is distinct from old.hora_inicio_estimada
      or new.duracion_estimada_min is distinct from old.duracion_estimada_min
      or new.direccion_servicio is distinct from old.direccion_servicio
      or new.distrito is distinct from old.distrito
      or new.latitud is distinct from old.latitud
      or new.longitud is distinct from old.longitud
      or new.frecuencia_recurrencia is distinct from old.frecuencia_recurrencia
      or new.monto_total is distinct from old.monto_total
      or new.moneda is distinct from old.moneda
    then
      raise exception 'Solo usuarios con permiso de programación pueden modificar datos comerciales o de asignación';
    end if;

    if new.estado = 'cancelada' and new.estado is distinct from old.estado then
      raise exception 'Solo usuarios con permiso de programación pueden cancelar una orden';
    end if;
  end if;

  if not v_puede_pagos then
    if new.metodo_pago is distinct from old.metodo_pago
      or new.pagado_en is distinct from old.pagado_en
      or (new.estado = 'pagada' and new.estado is distinct from old.estado)
    then
      raise exception 'Solo usuarios con permiso de pagos pueden registrar o modificar cobros';
    end if;
  end if;

  if not v_puede_validar then
    if new.estado_validacion is distinct from old.estado_validacion
      or new.validado_por is distinct from old.validado_por
      or new.validado_en is distinct from old.validado_en
      or new.observacion_validacion is distinct from old.observacion_validacion
    then
      raise exception 'Solo supervisores con permiso de validación pueden aprobar o devolver servicios';
    end if;
  end if;

  return new;
end;
$$;

-- Helper interno: copiar plantillas base a empresa nueva (sin ruido en perfil_permisos)
create or replace function public.copiar_perfiles_base(p_empresa_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pl record;
  nuevo uuid;
begin
  perform set_config('app.omitir_auditoria_perfil_permisos', 'true', true);

  for pl in select * from public.perfiles where empresa_id is null order by nombre loop
    if not exists (
      select 1 from public.perfiles p
      where p.empresa_id = p_empresa_id
        and (p.codigo = pl.codigo or p.nombre = pl.nombre)
    ) then
      insert into public.perfiles (empresa_id, codigo, nombre, descripcion, recomendado_para, configuracion, es_base)
      values (p_empresa_id, pl.codigo, pl.nombre, pl.descripcion, pl.recomendado_para, coalesce(pl.configuracion, '{}'::jsonb), true)
      returning id into nuevo;

      insert into public.perfil_permisos (perfil_id, permiso_codigo, alcance)
      select nuevo, pp.permiso_codigo, pp.alcance
      from public.perfil_permisos pp where pp.perfil_id = pl.id
      on conflict do nothing;
    end if;
  end loop;

  perform set_config('app.omitir_auditoria_perfil_permisos', 'false', true);
end;
$$;

-- RPC: crear_cuenta_y_empresa (7 args con defaults)
create or replace function public.crear_cuenta_y_empresa(
  p_nombre_empresa text,
  p_ruc text default null,
  p_plan_codigo text default 'inicia',
  p_rubro text default null,
  p_ciudad text default null,
  p_modo text default 'plan_propio',
  p_periodo text default 'mensual'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid           uuid := auth.uid();
  v_prueba_usada  timestamptz;
  v_plan_id       uuid;
  v_cuenta_id     uuid;
  v_empresa_id    uuid;
  v_perfil_id     uuid;
  v_estado_sub    text;
  v_prueba_hasta  timestamptz;
  v_periodo_norm  text := case when p_periodo = 'anual' then 'anual' else 'mensual' end;
begin
  if v_uid is null then
    raise exception 'Hay que iniciar sesión para crear una empresa';
  end if;

  if coalesce(btrim(p_nombre_empresa), '') = '' then
    raise exception 'Falta el nombre de la empresa';
  end if;

  select u.prueba_usada_en
    into v_prueba_usada
    from public.usuarios u
   where u.id = v_uid
   for update;

  select id into v_plan_id
    from public.planes
   where codigo = coalesce(nullif(btrim(p_plan_codigo), ''), 'inicia')
     and activo = true
   limit 1;

  if v_plan_id is null then
    raise exception 'El plan % no existe o no está activo', p_plan_codigo;
  end if;

  if p_modo = 'sumar_cuenta' then
    select c.id
      into v_cuenta_id
      from public.cuentas c
     where c.propietario_id = v_uid
       and c.eliminado_en is null
     order by c.creado_en asc
     limit 1;

    if v_cuenta_id is null then
      raise exception 'No tienes una cuenta activa a la cual sumar esta empresa';
    end if;

    update public.suscripciones
       set plan_id = v_plan_id,
           actualizado_por = v_uid
     where cuenta_id = v_cuenta_id
       and estado not in ('cancelada');
  else
    insert into public.cuentas (nombre, propietario_id, correo_facturacion, creado_por)
    values (
      btrim(p_nombre_empresa),
      v_uid,
      (select correo from public.usuarios where id = v_uid),
      v_uid
    )
    returning id into v_cuenta_id;

    if v_prueba_usada is null then
      v_estado_sub := 'prueba';
      v_prueba_hasta := now() + interval '30 days';
      update public.usuarios
         set prueba_usada_en = now()
       where id = v_uid
         and prueba_usada_en is null;
    else
      v_estado_sub := 'activa';
      v_prueba_hasta := null;
    end if;

    insert into public.suscripciones (
      cuenta_id,
      plan_id,
      estado,
      periodo,
      prueba_hasta,
      creado_por
    )
    values (
      v_cuenta_id,
      v_plan_id,
      v_estado_sub,
      v_periodo_norm,
      v_prueba_hasta,
      v_uid
    );
  end if;

  insert into public.empresas (
    cuenta_id,
    razon_social,
    ruc,
    rubro,
    ciudad,
    creado_por
  )
  values (
    v_cuenta_id,
    btrim(p_nombre_empresa),
    nullif(btrim(p_ruc), ''),
    nullif(btrim(p_rubro), ''),
    nullif(btrim(p_ciudad), ''),
    v_uid
  )
  returning id into v_empresa_id;

  insert into public.empresa_configuracion (empresa_id, creado_por)
  values (v_empresa_id, v_uid);

  perform public.copiar_perfiles_base(v_empresa_id);

  select id into v_perfil_id
    from public.perfiles
   where empresa_id = v_empresa_id
     and codigo = 'admin'
   limit 1;

  if v_perfil_id is null then
    raise exception 'Falta el perfil base «admin» en las plantillas';
  end if;

  insert into public.membresias (
    empresa_id,
    usuario_id,
    perfil_id,
    es_propietario,
    acceso_web,
    acceso_app,
    estado,
    activo,
    desde,
    creado_por
  )
  values (
    v_empresa_id,
    v_uid,
    v_perfil_id,
    true,
    true,
    true,
    'activa',
    true,
    now(),
    v_uid
  );

  update public.usuarios
     set ultima_empresa_id = v_empresa_id
   where id = v_uid;

  return v_empresa_id;
end;
$$;

-- Invitaciones legadas / canje / unión automática
create or replace function public.crear_invitacion(
  p_empresa_id uuid,
  p_perfil_id uuid,
  p_correo text default null,
  p_celular text default null,
  p_acceso_web boolean default true
)
returns table (invitacion_id uuid, codigo text, vence_en timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_codigo text;
  v_id     uuid;
  v_vence  timestamptz;
begin
  if not public.tiene_permiso(p_empresa_id, 'usuarios.editar') then
    raise exception 'No tienes permiso para invitar en esta empresa';
  end if;
  if not exists (select 1 from public.perfiles p where p.id = p_perfil_id and p.empresa_id = p_empresa_id) then
    raise exception 'El perfil no pertenece a esta empresa';
  end if;
  if p_correo is null and p_celular is null then
    raise exception 'La invitación necesita un correo o un celular';
  end if;

  loop
    v_codigo := public.generar_codigo_invitacion();
    exit when not exists (select 1 from public.invitaciones i where i.codigo_hash = public.hash_codigo(v_codigo));
  end loop;

  insert into public.invitaciones (empresa_id, correo, celular, perfil_id, acceso_web, codigo_hash, creado_por)
  values (p_empresa_id, nullif(lower(btrim(p_correo)), ''), nullif(btrim(p_celular), ''), p_perfil_id,
          p_acceso_web, public.hash_codigo(v_codigo), auth.uid())
  returning id, invitaciones.vence_en into v_id, v_vence;

  return query select v_id, v_codigo, v_vence;
end;
$$;

create or replace function public.aplicar_invitacion(p_inv public.invitaciones, p_usuario uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.membresias (empresa_id, usuario_id, perfil_id, acceso_web, acceso_app, estado, activo, desde, invitado_por, creado_por)
  values (p_inv.empresa_id, p_usuario, p_inv.perfil_id, p_inv.acceso_web, p_inv.acceso_app, 'activa', true, now(), p_inv.creado_por, p_usuario)
  on conflict (empresa_id, usuario_id)
  do update set
    perfil_id = excluded.perfil_id,
    acceso_web = excluded.acceso_web,
    acceso_app = excluded.acceso_app,
    estado = 'activa',
    activo = true,
    desvinculada_en = null,
    invitacion_id = p_inv.id;

  update public.invitaciones
     set estado = 'usada', usada_en = now(), usada_por = p_usuario
   where id = p_inv.id;

  update public.usuarios set ultima_empresa_id = coalesce(ultima_empresa_id, p_inv.empresa_id)
   where id = p_usuario;

  return p_inv.empresa_id;
end;
$$;

create or replace function public.canjear_invitacion(p_codigo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invitaciones;
begin
  if auth.uid() is null then
    raise exception 'Hay que iniciar sesión para usar la invitación';
  end if;

  select * into inv from public.invitaciones
   where codigo_hash = public.hash_codigo(p_codigo)
   for update;

  if inv.id is null then
    raise exception 'El código no existe';
  elsif inv.estado = 'usada' then
    raise exception 'Este código ya se usó';
  elsif inv.estado = 'anulada' then
    raise exception 'Esta invitación fue anulada';
  elsif inv.estado = 'vencida' or inv.vence_en < now() then
    update public.invitaciones set estado = 'vencida' where id = inv.id;
    raise exception 'La invitación venció; pide una nueva';
  end if;

  return public.aplicar_invitacion(inv, auth.uid());
end;
$$;

create or replace function public.unir_invitaciones_pendientes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  yo      uuid := auth.uid();
  v_corr  text;
  v_cel   text;
  inv     public.invitaciones;
  n       integer := 0;
begin
  if yo is null then return 0; end if;

  select case when u.email_confirmed_at is not null then lower(u.email) end,
         case when u.phone_confirmed_at is not null then '+' || ltrim(u.phone, '+') end
    into v_corr, v_cel
    from auth.users u where u.id = yo;

  for inv in
    select * from public.invitaciones i
     where i.estado = 'pendiente' and i.vence_en >= now()
       and ((v_corr is not null and lower(i.correo) = v_corr) or (v_cel is not null and i.celular = v_cel))
     for update
  loop
    perform public.aplicar_invitacion(inv, yo);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Bloqueo contra fuerza bruta (solo service_role)
create or replace function public.ingreso_bloqueado_hasta(p_identificador text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select case when bloqueado_hasta > now() then bloqueado_hasta end
  from public.intentos_ingreso where identificador = lower(btrim(p_identificador));
$$;

create or replace function public.registrar_intento(p_identificador text, p_exito boolean)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  ident text := lower(btrim(p_identificador));
  f     integer;
  hasta timestamptz;
begin
  if p_exito then
    delete from public.intentos_ingreso where identificador = ident;
    return null;
  end if;

  insert into public.intentos_ingreso as t (identificador, fallidos, ultimo_fallo_en)
  values (ident, 1, now())
  on conflict (identificador) do update
     set fallidos = t.fallidos + 1, ultimo_fallo_en = now()
  returning t.fallidos into f;

  hasta := case when f >= 5 then now() + interval '15 minutes'
                when f >= 3 then now() + interval '30 seconds'
                else null end;
  update public.intentos_ingreso set bloqueado_hasta = hasta where identificador = ident;
  return hasta;
end;
$$;

-- RPCs Accesos / Invitaciones / Salida / Empresa / Perfiles
create or replace function public.mis_accesos()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid              uuid := auth.uid();
  v_correo           text;
  v_celular          text;
  v_nombre           text;
  v_ultima_empresa   uuid;
  v_prueba_usada_en  timestamptz;
  v_cuenta_actual    jsonb;
  v_empresas_propias jsonb;
  v_empresas_miembro jsonb;
  v_invitaciones     jsonb;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select u.nombre,
         lower(u.correo),
         u.celular,
         u.ultima_empresa_id,
         u.prueba_usada_en
    into v_nombre, v_correo, v_celular, v_ultima_empresa, v_prueba_usada_en
    from public.usuarios u
   where u.id = v_uid;

  select jsonb_build_object(
           'cuenta_id', c.id,
           'cuenta_nombre', c.nombre,
           'plan_codigo', pl.codigo,
           'plan_nombre', pl.nombre,
           'precio_mensual_centimos', pl.precio_mensual_centimos,
           'empresa_actual_nombre', coalesce(e.nombre_comercial, e.razon_social)
         )
    into v_cuenta_actual
    from public.cuentas c
    join public.suscripciones s on s.cuenta_id = c.id
    join public.planes pl on pl.id = s.plan_id
    left join public.empresas e on e.cuenta_id = c.id and e.eliminado_en is null
   where c.propietario_id = v_uid
     and c.eliminado_en is null
     and s.estado not in ('cancelada')
   order by c.creado_en asc, e.creado_en asc
   limit 1;

  select coalesce(jsonb_agg(item order by item->>'nombre' asc), '[]'::jsonb)
    into v_empresas_propias
    from (
      select jsonb_build_object(
        'membresia_id', m.id,
        'empresa_id', e.id,
        'nombre', coalesce(e.nombre_comercial, e.razon_social),
        'rubro', coalesce(nullif(btrim(e.rubro), ''), e.modelo_operacion, 'Servicios'),
        'ciudad', coalesce(nullif(btrim(e.ciudad), ''), e.pais, 'Perú'),
        'logo_ruta', e.logo_ruta,
        'icono_menu_ruta', e.icono_menu_ruta,
        'color_marca', e.color_marca,
        'perfil_id', p.id,
        'perfil_nombre', p.nombre,
        'perfil_codigo', p.codigo,
        'es_propietario', true,
        'acceso_web', m.acceso_web,
        'acceso_app', m.acceso_app
      ) as item
      from public.membresias m
      join public.empresas e on e.id = m.empresa_id
      join public.perfiles p on p.id = m.perfil_id
      where m.usuario_id = v_uid
        and m.estado = 'activa'
        and m.activo = true
        and m.es_propietario = true
        and e.activa = true
        and e.eliminado_en is null
    ) sub;

  select coalesce(jsonb_agg(item order by item->>'nombre' asc), '[]'::jsonb)
    into v_empresas_miembro
    from (
      select jsonb_build_object(
        'membresia_id', m.id,
        'empresa_id', e.id,
        'nombre', coalesce(e.nombre_comercial, e.razon_social),
        'rubro', coalesce(nullif(btrim(e.rubro), ''), e.modelo_operacion, 'Servicios'),
        'ciudad', coalesce(nullif(btrim(e.ciudad), ''), e.pais, 'Perú'),
        'logo_ruta', e.logo_ruta,
        'icono_menu_ruta', e.icono_menu_ruta,
        'color_marca', e.color_marca,
        'perfil_id', p.id,
        'perfil_nombre', p.nombre,
        'perfil_codigo', p.codigo,
        'es_propietario', false,
        'acceso_web', m.acceso_web,
        'acceso_app', m.acceso_app,
        'solicitud_salida', (
          select jsonb_build_object(
            'id', ss.id,
            'estado', ss.estado,
            'motivo', ss.motivo,
            'soporte_desde', ss.soporte_desde,
            'puede_pedir_soporte', (now() >= ss.soporte_desde),
            'creado_en', ss.creado_en
          )
          from public.solicitudes_salida ss
          where ss.membresia_id = m.id
            and ss.estado = 'pendiente'
          order by ss.creado_en desc
          limit 1
        )
      ) as item
      from public.membresias m
      join public.empresas e on e.id = m.empresa_id
      join public.perfiles p on p.id = m.perfil_id
      where m.usuario_id = v_uid
        and m.estado = 'activa'
        and m.activo = true
        and m.es_propietario = false
        and e.activa = true
        and e.eliminado_en is null
    ) sub;

  select coalesce(jsonb_agg(item order by item->>'creado_en' desc), '[]'::jsonb)
    into v_invitaciones
    from (
      select jsonb_build_object(
        'id', i.id,
        'empresa_id', e.id,
        'empresa_nombre', coalesce(e.nombre_comercial, e.razon_social),
        'empresa_logo_ruta', e.logo_ruta,
        'empresa_icono_menu_ruta', e.icono_menu_ruta,
        'empresa_color_marca', e.color_marca,
        'perfil_id', p.id,
        'perfil_nombre', p.nombre,
        'invitador_nombre', coalesce(nullif(btrim(inv_u.nombre), ''), 'Administrador'),
        'acceso_web', i.acceso_web,
        'acceso_app', i.acceso_app,
        'vence_en', i.vence_en,
        'creado_en', i.creado_en
      ) as item
      from public.invitaciones i
      join public.empresas e on e.id = i.empresa_id
      join public.perfiles p on p.id = i.perfil_id
      left join public.usuarios inv_u on inv_u.id = i.creado_por
      where i.estado = 'pendiente'
        and i.vence_en >= now()
        and e.activa = true
        and e.eliminado_en is null
        and (
          i.usuario_id = v_uid
          or (
            i.usuario_id is null
            and (
              (v_correo is not null and lower(i.correo) = v_correo)
              or (v_celular is not null and i.celular = v_celular)
            )
          )
        )
    ) sub;

  return jsonb_build_object(
    'usuario', jsonb_build_object(
      'id', v_uid,
      'nombre', coalesce(nullif(btrim(v_nombre), ''), v_correo, 'Usuario'),
      'correo', v_correo,
      'ultima_empresa_id', v_ultima_empresa,
      'prueba_usada_en', v_prueba_usada_en
    ),
    'cuenta_actual', v_cuenta_actual,
    'empresas_propias', v_empresas_propias,
    'empresas_miembro', v_empresas_miembro,
    'invitaciones', v_invitaciones
  );
end;
$$;

create or replace function public.responder_invitacion(
  p_invitacion_id uuid,
  p_acepta boolean,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid := auth.uid();
  v_correo  text;
  v_celular text;
  v_inv     public.invitaciones;
begin
  if v_uid is null then
    raise exception 'Hay que iniciar sesión para responder una invitación';
  end if;

  select lower(u.correo), u.celular
    into v_correo, v_celular
    from public.usuarios u
   where u.id = v_uid;

  select *
    into v_inv
    from public.invitaciones i
   where i.id = p_invitacion_id
     and (
       i.usuario_id = v_uid
       or (
         i.usuario_id is null
         and (
           (v_correo is not null and lower(i.correo) = v_correo)
           or (v_celular is not null and i.celular = v_celular)
         )
       )
     )
   for update;

  if v_inv.id is null then
    raise exception 'No se encontró la invitación para tu cuenta';
  end if;

  if v_inv.estado <> 'pendiente' then
    raise exception 'Esta invitación ya fue procesada o anulada';
  end if;

  if v_inv.vence_en < now() then
    update public.invitaciones set estado = 'vencida' where id = v_inv.id;
    raise exception 'La invitación ha vencido; solicita una nueva al administrador';
  end if;

  if p_acepta then
    insert into public.membresias (
      empresa_id, usuario_id, perfil_id, acceso_web, acceso_app, cargo,
      estado, activo, desde, invitacion_id, invitado_por, creado_por
    )
    values (
      v_inv.empresa_id, v_uid, v_inv.perfil_id, v_inv.acceso_web, v_inv.acceso_app, v_inv.cargo,
      'activa', true, now(), v_inv.id, v_inv.creado_por, v_uid
    )
    on conflict (empresa_id, usuario_id)
    do update set
      perfil_id = excluded.perfil_id,
      acceso_web = excluded.acceso_web,
      acceso_app = excluded.acceso_app,
      cargo = coalesce(excluded.cargo, public.membresias.cargo),
      estado = 'activa',
      activo = true,
      desde = case
        when public.membresias.estado = 'desvinculada' then now()
        else coalesce(public.membresias.desde, public.membresias.creado_en, now())
      end,
      desvinculada_en = null,
      invitacion_id = excluded.invitacion_id;

    if v_inv.tipo = 'nueva_cuenta' and v_inv.tipo_documento is not null and v_inv.numero_documento is not null then
      update public.usuarios u
         set tipo_documento = v_inv.tipo_documento,
             numero_documento = upper(btrim(v_inv.numero_documento))
       where u.id = v_uid
         and (u.tipo_documento is null or u.numero_documento is null)
         and not exists (
           select 1
             from public.usuarios u2
            where u2.id <> v_uid
              and u2.tipo_documento = v_inv.tipo_documento
              and upper(btrim(coalesce(u2.numero_documento, ''))) = upper(btrim(v_inv.numero_documento))
         );
    end if;

    update public.invitaciones
       set estado = 'aceptada', respondida_en = now(), usada_en = now(), usada_por = v_uid
     where id = v_inv.id;

    return jsonb_build_object(
      'empresa_id', v_inv.empresa_id,
      'acceso_web', v_inv.acceso_web,
      'aceptada', true
    );
  else
    update public.invitaciones
       set estado = 'rechazada', motivo_rechazo = nullif(btrim(p_motivo), ''), respondida_en = now()
     where id = v_inv.id;

    return jsonb_build_object(
      'empresa_id', v_inv.empresa_id,
      'aceptada', false
    );
  end if;
end;
$$;

create or replace function public.solicitar_salida(
  p_membresia_id uuid,
  p_motivo text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_mem public.membresias;
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select *
    into v_mem
    from public.membresias m
   where m.id = p_membresia_id
     and m.usuario_id = v_uid
     and m.estado = 'activa';

  if v_mem.id is null then
    raise exception 'No se encontró una membresía activa asociada a tu cuenta';
  end if;

  if v_mem.es_propietario then
    raise exception 'Como propietario debes transferir la propiedad antes de salir de la empresa';
  end if;

  if exists (
    select 1 from public.solicitudes_salida ss
    where ss.membresia_id = v_mem.id
      and ss.estado = 'pendiente'
  ) then
    raise exception 'Ya existe una solicitud de salida pendiente para esta empresa';
  end if;

  insert into public.solicitudes_salida (
    empresa_id, membresia_id, usuario_id, motivo, estado, soporte_desde
  )
  values (
    v_mem.empresa_id, v_mem.id, v_uid, nullif(btrim(p_motivo), ''), 'pendiente', now() + interval '7 days'
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.pedir_soporte_salida(p_solicitud_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_sol   public.solicitudes_salida;
  v_user  public.usuarios;
  v_caso  uuid;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select *
    into v_sol
    from public.solicitudes_salida ss
   where ss.id = p_solicitud_id
     and ss.usuario_id = v_uid
     and ss.estado = 'pendiente';

  if v_sol.id is null then
    raise exception 'No se encontró la solicitud de salida pendiente';
  end if;

  if now() < v_sol.soporte_desde then
    raise exception 'El soporte directo se habilita 7 días después de enviar tu solicitud';
  end if;

  select * into v_user from public.usuarios where id = v_uid;

  insert into public.casos_soporte (
    empresa_id, usuario_id, tipo_documento, numero_documento, correo_contacto, celular_contacto, motivo, estado
  )
  values (
    v_sol.empresa_id, v_uid, v_user.tipo_documento, v_user.numero_documento, v_user.correo, v_user.celular,
    coalesce('Solicitud de salida sin respuesta tras 7 días. ' || nullif(btrim(v_sol.motivo), ''), 'Solicitud de salida sin respuesta tras 7 días.'),
    'abierto'
  )
  returning id into v_caso;

  return v_caso;
end;
$$;

create or replace function public.buscar_persona_por_documento(
  p_empresa_id uuid,
  p_tipo_documento text,
  p_numero_documento text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tipo text;
  v_numero text;
  v_usuario record;
  v_membresia record;
  v_inv record;
  v_desde timestamptz;
begin
  if auth.role() <> 'service_role' and not public.puede_gestionar_personas_empresa(p_empresa_id) then
    raise exception 'No tienes permisos para buscar personas en esta empresa';
  end if;

  v_tipo := public.normalizar_tipo_documento(p_tipo_documento);
  v_numero := public.normalizar_numero_documento(v_tipo, p_numero_documento);

  select u.id, u.nombre, u.nombres, u.apellidos, u.correo, u.celular, u.tipo_documento, u.numero_documento
    into v_usuario
    from public.usuarios u
   where u.tipo_documento = v_tipo
     and upper(btrim(coalesce(u.numero_documento, ''))) = v_numero
   limit 1;

  if v_usuario.id is not null then
    select m.id, m.estado, coalesce(m.desde, m.creado_en) as registrado_en, p.nombre as perfil_nombre
      into v_membresia
      from public.membresias m
      join public.perfiles p on p.id = m.perfil_id
     where m.empresa_id = p_empresa_id
       and m.usuario_id = v_usuario.id
       and m.estado in ('activa', 'desactivada')
     limit 1;

    if v_membresia.id is not null then
      v_desde := coalesce(v_membresia.registrado_en, now());
      return jsonb_build_object(
        'estado', 'ya_es_miembro',
        'nombre_enmascarado', public.enmascarar_nombre_identidad(v_usuario.nombre, v_usuario.nombres, v_usuario.apellidos),
        'perfil_nombre', v_membresia.perfil_nombre,
        'estado_membresia', v_membresia.estado,
        'registrado_en', v_desde,
        'dias_desde_registro', greatest(0, floor(extract(epoch from (now() - v_desde)) / 86400)::int)
      );
    end if;

    select i.id, i.creado_en, i.vence_en, i.datos_enmascarados, p.nombre as perfil_nombre
      into v_inv
      from public.invitaciones i
      join public.perfiles p on p.id = i.perfil_id
     where i.empresa_id = p_empresa_id
       and i.estado = 'pendiente'
       and i.vence_en >= now()
       and (
         i.usuario_id = v_usuario.id
         or (i.tipo_documento = v_tipo and upper(btrim(coalesce(i.numero_documento, ''))) = v_numero)
       )
     order by i.creado_en desc
     limit 1;

    if v_inv.id is not null then
      return jsonb_build_object(
        'estado', 'invitacion_pendiente',
        'invitacion_id', v_inv.id,
        'nombre_enmascarado', coalesce(
          v_inv.datos_enmascarados ->> 'nombre',
          public.enmascarar_nombre_identidad(v_usuario.nombre, v_usuario.nombres, v_usuario.apellidos)
        ),
        'perfil_nombre', v_inv.perfil_nombre,
        'enviada_en', v_inv.creado_en,
        'vence_en', v_inv.vence_en,
        'horas_desde_envio', greatest(0, floor(extract(epoch from (now() - v_inv.creado_en)) / 3600)::int),
        'dias_desde_envio', greatest(0, floor(extract(epoch from (now() - v_inv.creado_en)) / 86400)::int)
      );
    end if;

    return jsonb_build_object(
      'estado', 'cuenta_existente',
      'tipo_documento', v_tipo,
      'nombre_enmascarado', public.enmascarar_nombre_identidad(v_usuario.nombre, v_usuario.nombres, v_usuario.apellidos),
      'correo_enmascarado', public.enmascarar_correo_identidad(v_usuario.correo),
      'documento_enmascarado', public.enmascarar_documento_identidad(v_numero),
      'celular_enmascarado', public.enmascarar_celular_identidad(v_usuario.celular)
    );
  end if;

  select i.id, i.creado_en, i.vence_en, i.nombres, i.apellidos, i.datos_enmascarados, p.nombre as perfil_nombre
    into v_inv
    from public.invitaciones i
    join public.perfiles p on p.id = i.perfil_id
   where i.empresa_id = p_empresa_id
     and i.estado = 'pendiente'
     and i.vence_en >= now()
     and i.tipo_documento = v_tipo
     and upper(btrim(coalesce(i.numero_documento, ''))) = v_numero
   order by i.creado_en desc
   limit 1;

  if v_inv.id is not null then
    return jsonb_build_object(
      'estado', 'invitacion_pendiente',
      'invitacion_id', v_inv.id,
      'nombre_enmascarado', coalesce(
        v_inv.datos_enmascarados ->> 'nombre',
        public.enmascarar_nombre_identidad(null, v_inv.nombres, v_inv.apellidos)
      ),
      'perfil_nombre', v_inv.perfil_nombre,
      'enviada_en', v_inv.creado_en,
      'vence_en', v_inv.vence_en,
      'horas_desde_envio', greatest(0, floor(extract(epoch from (now() - v_inv.creado_en)) / 3600)::int),
      'dias_desde_envio', greatest(0, floor(extract(epoch from (now() - v_inv.creado_en)) / 86400)::int)
    );
  end if;

  return jsonb_build_object(
    'estado', 'no_encontrado',
    'tipo_documento', v_tipo,
    'documento_normalizado', v_numero
  );
end;
$$;

create or replace function public.crear_invitacion_empresa(
  p_empresa_id uuid,
  p_tipo_documento text,
  p_numero_documento text,
  p_perfil_id uuid,
  p_acceso_web boolean,
  p_acceso_app boolean,
  p_cargo text default null,
  p_nombres text default null,
  p_apellidos text default null,
  p_correo text default null,
  p_celular text default null,
  p_token_hash text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor_id uuid := auth.uid();
  v_tipo text;
  v_numero text;
  v_token_hash text := nullif(btrim(coalesce(p_token_hash, '')), '');
  v_cargo text := nullif(btrim(coalesce(p_cargo, '')), '');
  v_perfil_id uuid;
  v_perfil_nombre text;
  v_usuario record;
  v_membresia record;
  v_colision_id uuid;
  v_inv_id uuid;
  v_creado_en timestamptz;
  v_vence_en timestamptz;
  v_mask_nombre text;
  v_mask_correo text;
  v_mask_doc text;
  v_mask_celular text;
  v_datos_enmascarados jsonb;
  v_nombres text;
  v_apellidos text;
  v_correo text;
  v_celular text;
begin
  if auth.role() <> 'service_role' and not public.puede_gestionar_personas_empresa(p_empresa_id) then
    raise exception 'No tienes permisos para invitar personas a esta empresa';
  end if;

  if v_token_hash is null or char_length(v_token_hash) < 32 then
    raise exception 'Token de invitación inválido.';
  end if;

  if not coalesce(p_acceso_web, false) and not coalesce(p_acceso_app, false) then
    raise exception 'Debes habilitar al menos un canal de acceso (web o app).';
  end if;

  select p.id, p.nombre
    into v_perfil_id, v_perfil_nombre
    from public.perfiles p
   where p.id = p_perfil_id
     and p.empresa_id = p_empresa_id
   limit 1;

  if v_perfil_id is null then
    raise exception 'El perfil seleccionado no pertenece a esta empresa.';
  end if;

  v_tipo := public.normalizar_tipo_documento(p_tipo_documento);
  v_numero := public.normalizar_numero_documento(v_tipo, p_numero_documento);

  update public.invitaciones
     set estado = 'vencida'
   where empresa_id = p_empresa_id
     and estado = 'pendiente'
     and vence_en < now();

  select u.id, u.nombre, u.nombres, u.apellidos, lower(btrim(u.correo)) as correo, u.celular
    into v_usuario
    from public.usuarios u
   where u.tipo_documento = v_tipo
     and upper(btrim(coalesce(u.numero_documento, ''))) = v_numero
   limit 1;

  if v_usuario.id is not null then
    select m.id, m.estado
      into v_membresia
      from public.membresias m
     where m.empresa_id = p_empresa_id
       and m.usuario_id = v_usuario.id
       and m.estado in ('activa', 'desactivada')
     limit 1;

    if v_membresia.id is not null then
      raise exception 'Esta persona ya pertenece a la empresa (%).', v_membresia.estado;
    end if;

    if exists (
      select 1
        from public.invitaciones i
       where i.empresa_id = p_empresa_id
         and i.estado = 'pendiente'
         and i.vence_en >= now()
         and (
           i.usuario_id = v_usuario.id
           or (i.tipo_documento = v_tipo and upper(btrim(coalesce(i.numero_documento, ''))) = v_numero)
         )
    ) then
      raise exception 'Ya existe una invitación pendiente para esta persona en la empresa.';
    end if;

    v_mask_nombre := public.enmascarar_nombre_identidad(v_usuario.nombre, v_usuario.nombres, v_usuario.apellidos);
    v_mask_correo := public.enmascarar_correo_identidad(v_usuario.correo);
    v_mask_doc := public.enmascarar_documento_identidad(v_numero);
    v_mask_celular := public.enmascarar_celular_identidad(v_usuario.celular);

    v_datos_enmascarados := jsonb_build_object(
      'nombre', v_mask_nombre,
      'correo', v_mask_correo,
      'documento', v_mask_doc,
      'celular', v_mask_celular,
      'tipo_documento', v_tipo
    );

    insert into public.invitaciones (
      empresa_id, tipo, usuario_id, tipo_documento, numero_documento,
      nombres, apellidos, correo, celular, datos_enmascarados,
      perfil_id, cargo, acceso_web, acceso_app, codigo_hash, token_hash, estado, creado_por
    )
    values (
      p_empresa_id, 'cuenta_existente', v_usuario.id, v_tipo, null,
      v_mask_nombre, null, null, null, v_datos_enmascarados,
      v_perfil_id, v_cargo, coalesce(p_acceso_web, false), coalesce(p_acceso_app, true),
      v_token_hash, v_token_hash, 'pendiente', v_actor_id
    )
    returning id, creado_en, vence_en
      into v_inv_id, v_creado_en, v_vence_en;

    return jsonb_build_object(
      'invitacion_id', v_inv_id,
      'tipo', 'cuenta_existente',
      'perfil_id', v_perfil_id,
      'perfil_nombre', v_perfil_nombre,
      'cargo', v_cargo,
      'acceso_web', coalesce(p_acceso_web, false),
      'acceso_app', coalesce(p_acceso_app, true),
      'creado_en', v_creado_en,
      'vence_en', v_vence_en,
      'nombre_enmascarado', v_mask_nombre,
      'correo_enmascarado', v_mask_correo,
      'documento_enmascarado', v_mask_doc,
      'celular_enmascarado', v_mask_celular
    );
  end if;

  v_nombres := nullif(btrim(coalesce(p_nombres, '')), '');
  v_apellidos := nullif(btrim(coalesce(p_apellidos, '')), '');
  v_correo := nullif(lower(btrim(coalesce(p_correo, ''))), '');
  v_celular := nullif(btrim(coalesce(p_celular, '')), '');

  if v_nombres is null or char_length(v_nombres) < 2 then
    raise exception 'Los nombres son obligatorios (mínimo 2 caracteres).';
  end if;

  if v_apellidos is null or char_length(v_apellidos) < 2 then
    raise exception 'Los apellidos son obligatorios (mínimo 2 caracteres).';
  end if;

  if v_correo is null or v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'El correo electrónico es obligatorio y debe tener un formato válido.';
  end if;

  if v_celular is null or v_celular !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'El número de celular es obligatorio en formato internacional E.164 (ej. +51999888777).';
  end if;

  if v_celular like '+51%' and v_celular !~ '^\+519[0-9]{8}$' then
    raise exception 'El celular en Perú (+51) debe iniciar en 9 y tener 9 dígitos.';
  end if;

  select u.id
    into v_colision_id
    from public.usuarios u
   where lower(btrim(coalesce(u.correo, ''))) = v_correo
      or (u.celular is not null and btrim(u.celular) = v_celular)
   limit 1;

  if v_colision_id is not null then
    raise exception 'El correo electrónico o número de celular ingresado ya está asociado a otra cuenta en Vittkly. Verifica el documento de identidad de la persona.'
      using errcode = '23505';
  end if;

  if exists (
    select 1
      from public.invitaciones i
     where i.empresa_id = p_empresa_id
       and i.estado = 'pendiente'
       and i.vence_en >= now()
       and (
         (i.tipo_documento = v_tipo and upper(btrim(coalesce(i.numero_documento, ''))) = v_numero)
         or (i.correo is not null and lower(btrim(i.correo)) = v_correo)
         or (i.celular is not null and btrim(i.celular) = v_celular)
       )
  ) then
    raise exception 'Ya existe una invitación pendiente en esta empresa con ese documento, correo o celular.';
  end if;

  v_mask_nombre := public.enmascarar_nombre_identidad(null, v_nombres, v_apellidos);
  v_mask_correo := public.enmascarar_correo_identidad(v_correo);
  v_mask_doc := public.enmascarar_documento_identidad(v_numero);
  v_mask_celular := public.enmascarar_celular_identidad(v_celular);

  v_datos_enmascarados := jsonb_build_object(
    'nombre', v_mask_nombre,
    'correo', v_mask_correo,
    'documento', v_mask_doc,
    'celular', v_mask_celular,
    'tipo_documento', v_tipo
  );

  insert into public.invitaciones (
    empresa_id, tipo, usuario_id, tipo_documento, numero_documento,
    nombres, apellidos, correo, celular, datos_enmascarados,
    perfil_id, cargo, acceso_web, acceso_app, codigo_hash, token_hash, estado, creado_por
  )
  values (
    p_empresa_id, 'nueva_cuenta', null, v_tipo, v_numero,
    v_nombres, v_apellidos, v_correo, v_celular, v_datos_enmascarados,
    v_perfil_id, v_cargo, coalesce(p_acceso_web, false), coalesce(p_acceso_app, true),
    v_token_hash, v_token_hash, 'pendiente', v_actor_id
  )
  returning id, creado_en, vence_en
    into v_inv_id, v_creado_en, v_vence_en;

  return jsonb_build_object(
    'invitacion_id', v_inv_id,
    'tipo', 'nueva_cuenta',
    'perfil_id', v_perfil_id,
    'perfil_nombre', v_perfil_nombre,
    'cargo', v_cargo,
    'acceso_web', coalesce(p_acceso_web, false),
    'acceso_app', coalesce(p_acceso_app, true),
    'creado_en', v_creado_en,
    'vence_en', v_vence_en,
    'nombre_completo', trim(v_nombres || ' ' || v_apellidos),
    'correo', v_correo,
    'celular', v_celular,
    'documento_enmascarado', v_mask_doc
  );
end;
$$;

create or replace function public.reenviar_invitacion_empresa(
  p_invitacion_id uuid,
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor_id uuid := auth.uid();
  v_token_hash text := nullif(btrim(coalesce(p_token_hash, '')), '');
  v_old public.invitaciones;
  v_perfil_nombre text;
  v_usuario record;
  v_new_id uuid;
  v_creado_en timestamptz;
  v_vence_en timestamptz;
  v_mask_nombre text;
  v_mask_correo text;
  v_mask_doc text;
  v_mask_celular text;
  v_datos_enmascarados jsonb;
  v_es_existente boolean;
begin
  if v_token_hash is null or char_length(v_token_hash) < 32 then
    raise exception 'Token de invitación inválido.';
  end if;

  select *
    into v_old
    from public.invitaciones i
   where i.id = p_invitacion_id
   for update;

  if v_old.id is null then
    raise exception 'No se encontró la invitación solicitada.';
  end if;

  if auth.role() <> 'service_role' and not public.puede_gestionar_personas_empresa(v_old.empresa_id) then
    raise exception 'No tienes permisos para reenviar invitaciones en esta empresa.';
  end if;

  if v_old.estado not in ('pendiente', 'vencida') then
    raise exception 'Solo se pueden reenviar invitaciones pendientes o vencidas.';
  end if;

  select p.nombre
    into v_perfil_nombre
    from public.perfiles p
   where p.id = v_old.perfil_id
     and p.empresa_id = v_old.empresa_id;

  if v_old.usuario_id is not null then
    select u.id, u.nombre, u.nombres, u.apellidos, lower(btrim(u.correo)) as correo, u.celular, u.tipo_documento, u.numero_documento
      into v_usuario
      from public.usuarios u
     where u.id = v_old.usuario_id;
  elsif v_old.tipo_documento is not null and v_old.numero_documento is not null then
    select u.id, u.nombre, u.nombres, u.apellidos, lower(btrim(u.correo)) as correo, u.celular, u.tipo_documento, u.numero_documento
      into v_usuario
      from public.usuarios u
     where u.tipo_documento = v_old.tipo_documento
       and upper(btrim(coalesce(u.numero_documento, ''))) = upper(btrim(v_old.numero_documento))
     limit 1;
  end if;

  v_es_existente := (v_old.tipo = 'cuenta_existente' or v_usuario.id is not null);

  if v_es_existente then
    if v_usuario.id is null then
      raise exception 'No se pudo localizar la cuenta de Vittkly vinculada a esta invitación.';
    end if;

    if exists (
      select 1
        from public.membresias m
       where m.empresa_id = v_old.empresa_id
         and m.usuario_id = v_usuario.id
         and m.estado in ('activa', 'desactivada')
    ) then
      raise exception 'Esta persona ya forma parte de la empresa.';
    end if;

    v_mask_nombre := public.enmascarar_nombre_identidad(v_usuario.nombre, v_usuario.nombres, v_usuario.apellidos);
    v_mask_correo := public.enmascarar_correo_identidad(v_usuario.correo);
    v_mask_doc := public.enmascarar_documento_identidad(v_usuario.numero_documento);
    v_mask_celular := public.enmascarar_celular_identidad(v_usuario.celular);

    v_datos_enmascarados := coalesce(
      v_old.datos_enmascarados,
      jsonb_build_object(
        'nombre', v_mask_nombre,
        'correo', v_mask_correo,
        'documento', v_mask_doc,
        'celular', v_mask_celular,
        'tipo_documento', coalesce(v_usuario.tipo_documento, v_old.tipo_documento)
      )
    );
  end if;

  update public.invitaciones
     set estado = 'anulada'
   where id = v_old.id;

  if v_es_existente then
    insert into public.invitaciones (
      empresa_id, tipo, usuario_id, tipo_documento, numero_documento,
      nombres, apellidos, correo, celular, datos_enmascarados,
      perfil_id, cargo, acceso_web, acceso_app, codigo_hash, token_hash, estado, creado_por
    )
    values (
      v_old.empresa_id, 'cuenta_existente', v_usuario.id, coalesce(v_usuario.tipo_documento, v_old.tipo_documento), null,
      v_mask_nombre, null, null, null, v_datos_enmascarados,
      v_old.perfil_id, v_old.cargo, v_old.acceso_web, v_old.acceso_app,
      v_token_hash, v_token_hash, 'pendiente', v_actor_id
    )
    returning id, creado_en, vence_en
      into v_new_id, v_creado_en, v_vence_en;

    return jsonb_build_object(
      'invitacion_id', v_new_id,
      'tipo', 'cuenta_existente',
      'perfil_id', v_old.perfil_id,
      'perfil_nombre', coalesce(v_perfil_nombre, 'Colaborador'),
      'cargo', v_old.cargo,
      'acceso_web', v_old.acceso_web,
      'acceso_app', v_old.acceso_app,
      'creado_en', v_creado_en,
      'vence_en', v_vence_en,
      'nombre_enmascarado', v_mask_nombre,
      'correo_enmascarado', v_mask_correo,
      'documento_enmascarado', v_mask_doc,
      'celular_enmascarado', v_mask_celular
    );
  else
    v_mask_nombre := public.enmascarar_nombre_identidad(null, v_old.nombres, v_old.apellidos);
    v_mask_correo := public.enmascarar_correo_identidad(v_old.correo);
    v_mask_doc := public.enmascarar_documento_identidad(v_old.numero_documento);
    v_mask_celular := public.enmascarar_celular_identidad(v_old.celular);

    v_datos_enmascarados := jsonb_build_object(
      'nombre', v_mask_nombre,
      'correo', v_mask_correo,
      'documento', v_mask_doc,
      'celular', v_mask_celular,
      'tipo_documento', v_old.tipo_documento
    );

    insert into public.invitaciones (
      empresa_id, tipo, usuario_id, tipo_documento, numero_documento,
      nombres, apellidos, correo, celular, datos_enmascarados,
      perfil_id, cargo, acceso_web, acceso_app, codigo_hash, token_hash, estado, creado_por
    )
    values (
      v_old.empresa_id, 'nueva_cuenta', null, v_old.tipo_documento, v_old.numero_documento,
      v_old.nombres, v_old.apellidos, v_old.correo, v_old.celular, v_datos_enmascarados,
      v_old.perfil_id, v_old.cargo, v_old.acceso_web, v_old.acceso_app,
      v_token_hash, v_token_hash, 'pendiente', v_actor_id
    )
    returning id, creado_en, vence_en
      into v_new_id, v_creado_en, v_vence_en;

    return jsonb_build_object(
      'invitacion_id', v_new_id,
      'tipo', 'nueva_cuenta',
      'perfil_id', v_old.perfil_id,
      'perfil_nombre', coalesce(v_perfil_nombre, 'Colaborador'),
      'cargo', v_old.cargo,
      'acceso_web', v_old.acceso_web,
      'acceso_app', v_old.acceso_app,
      'creado_en', v_creado_en,
      'vence_en', v_vence_en,
      'nombre_completo', trim(coalesce(v_old.nombres, '') || ' ' || coalesce(v_old.apellidos, '')),
      'correo', v_old.correo,
      'celular', v_old.celular,
      'documento_enmascarado', v_mask_doc
    );
  end if;
end;
$$;

create or replace function public.guardar_perfil_empresa(
  p_empresa_id uuid,
  p_profile_id uuid default null,
  p_nombre text default null,
  p_descripcion text default null,
  p_recomendado_para text default null,
  p_configuracion jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor_id uuid := auth.uid();
  v_nombre text := nullif(btrim(coalesce(p_nombre, '')), '');
  v_descripcion text := nullif(btrim(coalesce(p_descripcion, '')), '');
  v_recomendado text := nullif(btrim(coalesce(p_recomendado_para, '')), '');
  v_target_id uuid;
  v_es_base boolean;
  v_plan_nombre text := 'actual';
  v_modulos_raw text[];
  v_modulos_validados text[];
  v_bloqueados text[];
  v_slug text;
  v_config_limpia jsonb;
  v_opciones jsonb;
  v_restricciones jsonb;
  v_scope text;
  v_desired_perms jsonb := '{}'::jsonb;
begin
  if auth.role() <> 'service_role' and not public.puede_gestionar_personas_empresa(p_empresa_id) then
    raise exception 'No tienes permisos para administrar perfiles en esta empresa.';
  end if;

  if v_nombre is null or char_length(v_nombre) < 2 then
    raise exception 'El nombre del perfil es obligatorio (mínimo 2 caracteres).';
  end if;

  select pl.nombre
    into v_plan_nombre
    from public.empresas e
    join public.suscripciones s on s.cuenta_id = e.cuenta_id
    left join public.planes pl on pl.id = s.plan_id
   where e.id = p_empresa_id
   order by s.creado_en desc
   limit 1;

  select coalesce(array_agg(distinct m.codigo order by m.codigo), array[]::text[])
    into v_modulos_raw
    from jsonb_array_elements_text(coalesce(p_configuracion -> 'modulos', '[]'::jsonb)) as t(code)
    join public.modulos m on m.codigo = btrim(t.code)
   where m.codigo <> 'configuraciones';

  select coalesce(array_agg(m.nombre order by m.orden), array[]::text[])
    into v_bloqueados
    from unnest(v_modulos_raw) as req(code)
    join public.modulos m on m.codigo = req.code
   where not public.tiene_modulo(p_empresa_id, req.code);

  if array_length(v_bloqueados, 1) > 0 then
    raise exception 'Los siguientes módulos requieren un plan superior al plan %: %.',
      coalesce(v_plan_nombre, 'actual'),
      array_to_string(v_bloqueados, ', ');
  end if;

  select coalesce(array_agg(m.codigo order by m.orden), array[]::text[])
    into v_modulos_validados
    from public.modulos m
   where m.codigo = any(v_modulos_raw)
     and public.tiene_modulo(p_empresa_id, m.codigo);

  v_config_limpia := jsonb_set(
    coalesce(p_configuracion, '{}'::jsonb),
    '{modulos}',
    to_jsonb(v_modulos_validados),
    true
  );

  if p_profile_id is not null then
    select p.id, p.es_base
      into v_target_id, v_es_base
      from public.perfiles p
     where p.id = p_profile_id
       and p.empresa_id = p_empresa_id
     for update;

    if v_target_id is null then
      raise exception 'El perfil no existe o no pertenece a esta empresa.';
    end if;

    if v_es_base then
      raise exception 'Los perfiles estándar no se modifican directamente; duplícalo para personalizarlo.';
    end if;

    update public.perfiles
       set nombre           = v_nombre,
           descripcion      = v_descripcion,
           recomendado_para = v_recomendado,
           configuracion    = v_config_limpia
     where id = v_target_id;
  else
    v_slug := regexp_replace(
      lower(translate(v_nombre, 'áéíóúÁÉÍÓÚñÑ', 'aeiouAEIOUnN')),
      '[^a-z0-9]+',
      '_',
      'g'
    );
    v_slug := btrim(v_slug, '_');
    if v_slug = '' then
      v_slug := 'perfil';
    end if;
    v_slug := v_slug || '_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);

    insert into public.perfiles (
      empresa_id, codigo, nombre, descripcion, recomendado_para, configuracion, es_base, creado_por
    )
    values (
      p_empresa_id, v_slug, v_nombre, v_descripcion, v_recomendado, v_config_limpia, false, v_actor_id
    )
    returning id into v_target_id;
  end if;

  select coalesce(jsonb_object_agg(pm.codigo, null::text), '{}'::jsonb)
    into v_desired_perms
    from unnest(v_modulos_validados) as req(code)
    join public.permisos pm on pm.codigo = req.code || '.ver';

  v_opciones := coalesce(v_config_limpia -> 'opciones', '{}'::jsonb);
  v_restricciones := coalesce(v_config_limpia -> 'restricciones', '{}'::jsonb);

  if coalesce((v_opciones ->> 've_precios_montos')::boolean, false) then
    v_desired_perms := v_desired_perms || jsonb_build_object('precios.ver', null);
  end if;

  if coalesce((v_opciones ->> 'valida_servicios')::boolean, false) then
    v_desired_perms := v_desired_perms || jsonb_build_object('servicios.validar', null);
  end if;

  if coalesce((v_config_limpia ->> 'descargar_archivos')::boolean, false)
     and 'reportes' = any(v_modulos_validados) then
    v_desired_perms := v_desired_perms || jsonb_build_object('datos.exportar', null);
  end if;

  if 'cotizaciones' = any(v_modulos_validados) then
    v_scope := coalesce(v_restricciones ->> 'ver_montos_cotizaciones', 'ninguna');
    if v_scope in ('todas', 'equipo', 'propias') then
      v_desired_perms := v_desired_perms || jsonb_build_object('cotizaciones.ver_montos', v_scope);
    end if;

    v_scope := coalesce(v_restricciones ->> 'editar_cotizaciones', 'ninguna');
    if v_scope in ('todas', 'equipo', 'propias') then
      v_desired_perms := v_desired_perms || jsonb_build_object('cotizaciones.editar', v_scope);
    end if;

    v_scope := coalesce(v_restricciones ->> 'eliminar_cotizaciones', 'ninguna');
    if v_scope in ('todas', 'equipo', 'propias') then
      v_desired_perms := v_desired_perms || jsonb_build_object('cotizaciones.eliminar', v_scope);
    end if;
  end if;

  if 'calendario' = any(v_modulos_validados) or 'trabajos' = any(v_modulos_validados) then
    v_scope := coalesce(v_restricciones ->> 'programar_reprogramar', 'ninguna');
    if v_scope in ('todas', 'equipo', 'propias') then
      v_desired_perms := v_desired_perms || jsonb_build_object('programacion.editar', v_scope);
      if v_scope in ('todas', 'equipo') then
        v_desired_perms := v_desired_perms || jsonb_build_object('ordenes.ver_todas', null);
      end if;
    end if;
  end if;

  if 'cobranzas' = any(v_modulos_validados) then
    v_scope := coalesce(v_restricciones ->> 'pagos_clientes', 'ninguna');
    if v_scope in ('todas', 'equipo', 'propias') then
      v_desired_perms := v_desired_perms || jsonb_build_object('pagos.registrar', v_scope);
    end if;
  end if;

  if 'rentabilidad' = any(v_modulos_validados) then
    v_scope := coalesce(v_restricciones ->> 'costeo_margenes', 'ninguna');
    if v_scope in ('todas', 'equipo', 'propias') then
      v_desired_perms := v_desired_perms || jsonb_build_object('costeo.ver', v_scope);
    end if;
  end if;

  if 'clientes' = any(v_modulos_validados) and (
    coalesce(v_restricciones ->> 'editar_cotizaciones', 'ninguna') <> 'ninguna'
    or coalesce(v_restricciones ->> 'programar_reprogramar', 'ninguna') <> 'ninguna'
    or coalesce((v_opciones ->> 'valida_servicios')::boolean, false)
  ) then
    v_desired_perms := v_desired_perms || jsonb_build_object('clientes.editar', null);
  end if;

  if p_profile_id is null then
    perform set_config('app.omitir_auditoria_perfil_permisos', 'true', true);
  end if;

  delete from public.perfil_permisos pp
   where pp.perfil_id = v_target_id
     and (
       (pp.permiso_codigo like '%.ver' and pp.permiso_codigo not in ('usuarios.ver', 'auditoria.ver'))
       or pp.permiso_codigo in (
         'precios.ver', 'servicios.validar', 'programacion.editar', 'ordenes.ver_todas',
         'clientes.editar', 'pagos.registrar', 'cotizaciones.ver_montos',
         'cotizaciones.editar', 'cotizaciones.eliminar', 'costeo.ver', 'datos.exportar'
       )
     )
     and not (v_desired_perms ? pp.permiso_codigo);

  insert into public.perfil_permisos (perfil_id, permiso_codigo, alcance)
  select v_target_id, d.key, d.value
    from jsonb_each_text(v_desired_perms) as d(key, value)
    join public.permisos pm on pm.codigo = d.key
  on conflict (perfil_id, permiso_codigo) do update
     set alcance = excluded.alcance
   where public.perfil_permisos.alcance is distinct from excluded.alcance;

  if p_profile_id is null then
    perform set_config('app.omitir_auditoria_perfil_permisos', 'false', true);
  end if;

  return v_target_id;
end;
$$;

create or replace function public.actualizar_configuracion_empresa(
  p_empresa_id uuid,
  p_razon_social text,
  p_nombre_comercial text,
  p_ruc text default null,
  p_direccion text default null,
  p_rubro text default null,
  p_ciudad text default null,
  p_whatsapp_telefono text default null,
  p_encabezado_documento text default null,
  p_pie_pagina_documento text default null,
  p_logo_ruta text default null,
  p_icono_menu_ruta text default null,
  p_color_marca text default '#2AA8DE',
  p_modelo_operacion text default 'ambos',
  p_menu_acordeon boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ruc text := nullif(btrim(coalesce(p_ruc, '')), '');
  v_razon_social text := btrim(coalesce(p_razon_social, ''));
  v_nombre_comercial text := btrim(coalesce(p_nombre_comercial, ''));
  v_color_marca text := coalesce(nullif(btrim(p_color_marca), ''), '#2AA8DE');
  v_modelo text := coalesce(nullif(btrim(p_modelo_operacion), ''), 'ambos');
  v_ajustes_actuales jsonb := '{}'::jsonb;
  v_ajustes_nuevos jsonb;
begin
  if not public.puede_editar_configuracion_empresa(p_empresa_id) then
    raise exception 'No tienes permisos para editar la configuración de esta empresa.'
      using errcode = '42501';
  end if;

  if char_length(v_razon_social) < 3 then
    raise exception 'La razón social debe tener al menos 3 caracteres.'
      using errcode = '22023';
  end if;

  if char_length(v_nombre_comercial) < 2 then
    raise exception 'El nombre comercial de la empresa debe tener al menos 2 caracteres.'
      using errcode = '22023';
  end if;

  if v_ruc is not null and v_ruc !~ '^[0-9]{11}$' then
    raise exception 'El RUC debe contener exactamente 11 dígitos numéricos.'
      using errcode = '22023';
  end if;

  if v_color_marca !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'El color de marca debe estar en formato hexadecimal (#RRGGBB).'
      using errcode = '22023';
  end if;

  if v_modelo not in ('visita', 'contrato', 'ambos') then
    raise exception 'El modelo de operación debe ser visita, contrato o ambos.'
      using errcode = '22023';
  end if;

  update public.empresas
  set
    razon_social = v_razon_social,
    nombre_comercial = v_nombre_comercial,
    ruc = v_ruc,
    direccion = nullif(btrim(coalesce(p_direccion, '')), ''),
    rubro = nullif(btrim(coalesce(p_rubro, '')), ''),
    ciudad = nullif(btrim(coalesce(p_ciudad, '')), ''),
    logo_ruta = nullif(btrim(coalesce(p_logo_ruta, '')), ''),
    icono_menu_ruta = nullif(btrim(coalesce(p_icono_menu_ruta, '')), ''),
    color_marca = v_color_marca,
    modelo_operacion = v_modelo,
    actualizado_en = now(),
    actualizado_por = auth.uid()
  where id = p_empresa_id;

  select coalesce(ec.ajustes, '{}'::jsonb)
  into v_ajustes_actuales
  from public.empresa_configuracion ec
  where ec.empresa_id = p_empresa_id;

  v_ajustes_nuevos := (v_ajustes_actuales - 'menu_acordeon') || jsonb_build_object(
    'whatsapp_telefono', nullif(btrim(coalesce(p_whatsapp_telefono, '')), ''),
    'encabezado_documento', nullif(btrim(coalesce(p_encabezado_documento, '')), ''),
    'pie_pagina_documento', nullif(btrim(coalesce(p_pie_pagina_documento, '')), '')
  );

  insert into public.empresa_configuracion (
    empresa_id, menu_acordeon, ajustes, creado_por, actualizado_por
  )
  values (
    p_empresa_id, coalesce(p_menu_acordeon, false), v_ajustes_nuevos, auth.uid(), auth.uid()
  )
  on conflict (empresa_id) do update
  set
    menu_acordeon = excluded.menu_acordeon,
    ajustes = excluded.ajustes,
    actualizado_en = now(),
    actualizado_por = auth.uid();

  return jsonb_build_object('empresa_id', p_empresa_id, 'actualizado', true);
end;
$$;

-- Trigger central de auditoría detallada (public.auditar())
create or replace function public.auditar()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old_raw               jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new_raw               jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_old                   jsonb;
  v_new                   jsonb;
  v_fila                  jsonb;
  v_emp                   uuid;
  v_reg                   text;
  v_accion                text;
  v_tipo_evento           text;
  v_origen                text;
  v_actor_id              uuid;
  v_actor_nombre          text;
  v_actor_correo          text;
  v_entidad_nombre        text;
  v_detalle               text;
  v_perfil_nombre         text;
  v_perfil_prev_nombre    text;
  v_target_nombre         text;
  v_orden_codigo          text;
  v_plan_nombre           text;
  v_es_reenvio            boolean := false;
  v_es_propietario_row    boolean := false;
  v_ignored               text[];
  v_changed_keys          text[] := '{}'::text[];
  v_cambios               jsonb := '[]'::jsonb;
  v_metadatos             jsonb := '{}'::jsonb;
  v_old_estado            text;
  v_new_estado            text;
  v_old_validacion        text;
  v_new_validacion        text;
begin
  if tg_table_name = 'perfil_permisos'
     and nullif(current_setting('app.omitir_auditoria_perfil_permisos', true), '') = 'true' then
    return coalesce(new, old);
  end if;

  v_old := public.auditoria_sanitizar_fila(tg_table_name, v_old_raw);
  v_new := public.auditoria_sanitizar_fila(tg_table_name, v_new_raw);
  v_fila := coalesce(v_new, v_old);

  if tg_table_name = 'perfil_permisos' then
    select p.empresa_id, p.nombre
      into v_emp, v_perfil_nombre
      from public.perfiles p
     where p.id = nullif(v_fila ->> 'perfil_id', '')::uuid;

    if tg_op = 'DELETE' and not found then
      return old;
    end if;
  end if;

  if tg_op = 'UPDATE' then
    v_ignored := array[
      'actualizado_en', 'actualizado_por', 'codigo_hash', 'token_hash', 'password_hash'
    ]::text[];

    if tg_table_name = 'empresa_configuracion' then
      v_ignored := array_append(v_ignored, 'version');
    end if;

    select coalesce(array_agg(k order by k), '{}'::text[])
      into v_changed_keys
      from (
        select k from jsonb_object_keys(v_new) as t(k)
        union
        select k from jsonb_object_keys(v_old) as t(k)
      ) keys
     where not (k = any(v_ignored))
       and (v_old -> k) is distinct from (v_new -> k);

    if coalesce(array_length(v_changed_keys, 1), 0) = 0 then
      return new;
    end if;

    if tg_table_name = 'usuarios'
       and v_changed_keys <@ array['ultimo_ingreso_en', 'ultima_empresa_id', 'prueba_usada_en']::text[] then
      return new;
    end if;

    if tg_table_name = 'verificaciones'
       and v_changed_keys <@ array['intentos']::text[] then
      return new;
    end if;

    select coalesce(
      jsonb_agg(
        jsonb_build_object('campo', k, 'antes', v_old -> k, 'despues', v_new -> k)
        order by k
      ),
      '[]'::jsonb
    )
      into v_cambios
      from unnest(v_changed_keys) as k;
  end if;

  if tg_table_name <> 'perfil_permisos' then
    v_emp := case
      when tg_table_name = 'empresas' then nullif(v_fila ->> 'id', '')::uuid
      when tg_table_name = 'cuentas' then coalesce(
        nullif(current_setting('app.empresa_id', true), '')::uuid,
        (
          select case when count(*) = 1 then (array_agg(e.id))[1] else null end
            from public.empresas e
           where e.cuenta_id = nullif(v_fila ->> 'id', '')::uuid
             and e.eliminado_en is null
        )
      )
      when tg_table_name = 'suscripciones' then coalesce(
        nullif(current_setting('app.empresa_id', true), '')::uuid,
        (
          select case when count(*) = 1 then (array_agg(e.id))[1] else null end
            from public.empresas e
           where e.cuenta_id = nullif(v_fila ->> 'cuenta_id', '')::uuid
             and e.eliminado_en is null
        )
      )
      when tg_table_name = 'usuarios' then nullif(current_setting('app.empresa_id', true), '')::uuid
      when tg_table_name = 'verificaciones' then null::uuid
      when v_fila ? 'empresa_id' then nullif(v_fila ->> 'empresa_id', '')::uuid
      else null::uuid
    end;
  end if;

  v_reg := coalesce(
    nullif(v_fila ->> 'id', ''),
    case when tg_table_name = 'empresa_configuracion' then nullif(v_fila ->> 'empresa_id', '') end,
    nullif(v_fila ->> 'usuario_id', ''),
    nullif(
      concat_ws(
        '/',
        nullif(v_fila ->> 'plan_id', ''),
        nullif(v_fila ->> 'perfil_id', ''),
        nullif(v_fila ->> 'modulo_codigo', ''),
        nullif(v_fila ->> 'permiso_codigo', '')
      ),
      ''
    ),
    nullif(v_fila ->> 'codigo', '')
  );

  v_old_estado := coalesce(v_old ->> 'estado', '');
  v_new_estado := coalesce(v_new ->> 'estado', '');
  v_old_validacion := coalesce(v_old ->> 'estado_validacion', '');
  v_new_validacion := coalesce(v_new ->> 'estado_validacion', '');

  v_actor_id := coalesce(
    auth.uid(),
    nullif(current_setting('app.actor_id', true), '')::uuid,
    nullif(v_fila ->> 'actualizado_por', '')::uuid,
    case
      when tg_table_name = 'usuarios' then nullif(v_fila ->> 'id', '')::uuid
      when tg_table_name = 'verificaciones' then nullif(v_fila ->> 'usuario_id', '')::uuid
      when tg_table_name = 'invitaciones' and tg_op = 'UPDATE' and v_new_estado in ('aceptada', 'usada')
        then nullif(v_new ->> 'usada_por', '')::uuid
      when tg_table_name = 'invitaciones' and tg_op = 'UPDATE' and v_new_estado = 'rechazada'
        then nullif(v_new ->> 'usuario_id', '')::uuid
      when tg_table_name = 'membresias' and (tg_op = 'INSERT' or v_old_estado = 'desvinculada')
           and v_new_estado = 'activa' and nullif(v_new ->> 'invitacion_id', '') is not null
        then nullif(v_new ->> 'usuario_id', '')::uuid
      when tg_table_name = 'solicitudes_salida' and tg_op = 'UPDATE' and v_new_estado in ('aprobada', 'rechazada')
        then nullif(v_new ->> 'resuelto_por', '')::uuid
      when tg_table_name = 'ordenes_trabajo' and tg_op = 'UPDATE' and v_new_validacion in ('aprobado', 'observado')
        then nullif(v_new ->> 'validado_por', '')::uuid
      else null
    end,
    case when tg_op = 'INSERT' then nullif(v_fila ->> 'creado_por', '')::uuid end
  );

  if v_actor_id is not null then
    select coalesce(
             nullif(btrim(u.nombre), ''),
             nullif(btrim(concat_ws(' ', u.nombres, u.apellidos)), ''),
             nullif(btrim(u.correo), '')
           ),
           nullif(btrim(u.correo), '')
      into v_actor_nombre, v_actor_correo
      from public.usuarios u
     where u.id = v_actor_id;
  end if;

  if v_actor_nombre is null then
    v_actor_nombre := case when v_actor_id is null then 'Sistema' else 'Usuario' end;
  end if;

  v_accion := case tg_op
    when 'INSERT' then 'crear'
    when 'UPDATE' then 'editar'
    else 'borrar'
  end;

  v_origen := case tg_table_name
    when 'membresias' then 'equipo_accesos'
    when 'perfiles' then 'perfiles_permisos'
    when 'perfil_permisos' then 'perfiles_permisos'
    when 'invitaciones' then 'invitaciones'
    when 'solicitudes_salida' then 'solicitudes_salida'
    when 'empresas' then 'empresa_configuracion'
    when 'empresa_configuracion' then 'empresa_configuracion'
    when 'clientes' then 'operaciones_clientes'
    when 'ordenes_trabajo' then 'operaciones_ordenes'
    when 'evidencias_orden' then 'operaciones_ordenes'
    when 'plantillas_formulario' then 'operaciones_formularios'
    when 'respuestas_formulario' then 'operaciones_formularios'
    when 'registros_tiempo' then 'operaciones_tiempo'
    when 'casos_soporte' then 'soporte'
    when 'cuentas' then 'cuenta_suscripcion'
    when 'suscripciones' then 'cuenta_suscripcion'
    when 'usuarios' then case when v_emp is not null then 'equipo_accesos' else 'plataforma' end
    else 'plataforma'
  end;

  if nullif(v_fila ->> 'perfil_id', '') is not null and v_perfil_nombre is null then
    select p.nombre into v_perfil_nombre
      from public.perfiles p
     where p.id = nullif(v_fila ->> 'perfil_id', '')::uuid;
  end if;

  if tg_op = 'UPDATE'
     and nullif(v_old ->> 'perfil_id', '') is not null
     and (v_old ->> 'perfil_id') is distinct from (v_new ->> 'perfil_id') then
    select p.nombre into v_perfil_prev_nombre
      from public.perfiles p
     where p.id = nullif(v_old ->> 'perfil_id', '')::uuid;
  end if;

  if tg_table_name = 'membresias' then
    select coalesce(
             nullif(btrim(u.nombre), ''),
             nullif(btrim(concat_ws(' ', u.nombres, u.apellidos)), ''),
             nullif(btrim(u.correo), '')
           )
      into v_target_nombre
      from public.usuarios u
     where u.id = nullif(v_fila ->> 'usuario_id', '')::uuid;

    v_entidad_nombre := coalesce(v_target_nombre, v_reg);
    v_es_propietario_row := coalesce((v_fila ->> 'es_propietario')::boolean, false);

    if tg_op = 'INSERT' then
      v_tipo_evento := 'crear';
      if v_es_propietario_row then
        v_detalle := 'Registró al propietario «' || coalesce(v_entidad_nombre, 'usuario') || '»' ||
          case when v_perfil_nombre is not null then ' con perfil «' || v_perfil_nombre || '»' else '' end;
      else
        v_detalle := 'Incorporó a «' || coalesce(v_entidad_nombre, 'usuario') || '» al equipo' ||
          case when v_perfil_nombre is not null then ' con perfil «' || v_perfil_nombre || '»' else '' end;
      end if;
    elsif tg_op = 'DELETE' then
      v_tipo_evento := 'borrar';
      v_detalle := 'Eliminó la membresía de «' || coalesce(v_entidad_nombre, 'usuario') || '»';
    else
      if v_old_estado is distinct from v_new_estado and v_new_estado = 'desactivada' then
        v_tipo_evento := 'suspender';
        v_detalle := 'Suspendió el acceso de «' || coalesce(v_entidad_nombre, 'usuario') || '» en la empresa';
      elsif v_old_estado is distinct from v_new_estado and v_new_estado = 'activa' then
        v_tipo_evento := 'reactivar';
        v_detalle := 'Reactivó el acceso de «' || coalesce(v_entidad_nombre, 'usuario') || '» en la empresa';
      elsif v_old_estado is distinct from v_new_estado and v_new_estado = 'desvinculada' then
        v_tipo_evento := 'desvincular';
        v_detalle := 'Desvinculó a «' || coalesce(v_entidad_nombre, 'usuario') || '» de la empresa';
      else
        v_tipo_evento := 'editar';
        v_detalle := 'Actualizó perfil o accesos de «' || coalesce(v_entidad_nombre, 'usuario') || '»';
      end if;
    end if;

  elsif tg_table_name = 'invitaciones' then
    if coalesce(v_fila ->> 'tipo', '') = 'cuenta_existente' then
      v_target_nombre := coalesce(
        nullif(btrim(v_fila -> 'datos_enmascarados' ->> 'nombre'), ''),
        nullif(btrim(v_fila ->> 'nombres'), ''),
        'Cuenta existente'
      );
    else
      v_target_nombre := coalesce(
        nullif(btrim(concat_ws(' ', v_fila ->> 'nombres', v_fila ->> 'apellidos')), ''),
        nullif(btrim(v_fila ->> 'correo'), ''),
        nullif(btrim(v_fila ->> 'celular'), ''),
        'Persona invitada'
      );
    end if;

    v_entidad_nombre := coalesce(v_target_nombre, v_reg);

    if tg_op = 'INSERT' then
      select exists (
        select 1
          from public.invitaciones i
         where i.empresa_id = v_emp
           and i.estado = 'anulada'
           and i.actualizado_en = now()
           and i.id <> nullif(v_new ->> 'id', '')::uuid
           and (
             (i.usuario_id is not null and i.usuario_id = nullif(v_new ->> 'usuario_id', '')::uuid)
             or (i.correo is not null and lower(btrim(i.correo)) = lower(btrim(coalesce(v_new ->> 'correo', ''))))
             or (
               i.tipo_documento is not null
               and i.tipo_documento = (v_new ->> 'tipo_documento')
               and (
                 (nullif(v_new_raw ->> 'numero_documento', '') is not null
                  and upper(btrim(coalesce(i.numero_documento, ''))) = upper(btrim(v_new_raw ->> 'numero_documento')))
                 or (coalesce(i.datos_enmascarados ->> 'documento', '') <> ''
                  and i.datos_enmascarados ->> 'documento' = v_new -> 'datos_enmascarados' ->> 'documento')
               )
             )
           )
      ) into v_es_reenvio;

      if v_es_reenvio then
        v_tipo_evento := 'reenviar';
        v_detalle := 'Reenvió invitación a ' || v_entidad_nombre ||
          case when v_perfil_nombre is not null then ' con perfil «' || v_perfil_nombre || '»' else '' end;
      else
        v_tipo_evento := 'invitar';
        v_detalle := 'Envió invitación a ' || v_entidad_nombre ||
          case when v_perfil_nombre is not null then ' con perfil «' || v_perfil_nombre || '»' else '' end;
      end if;
    elsif tg_op = 'DELETE' then
      v_tipo_evento := 'borrar';
      v_detalle := 'Eliminó la invitación de ' || v_entidad_nombre;
    else
      if v_old_estado is distinct from v_new_estado and v_new_estado in ('aceptada', 'usada') then
        v_tipo_evento := 'aceptar';
        v_detalle := 'Aceptó la invitación (' || v_entidad_nombre || ')';
      elsif v_old_estado is distinct from v_new_estado and v_new_estado = 'rechazada' then
        v_tipo_evento := 'rechazar';
        v_detalle := 'Rechazó la invitación (' || v_entidad_nombre || ')';
      elsif v_old_estado is distinct from v_new_estado and v_new_estado = 'anulada' then
        v_tipo_evento := 'anular';
        v_detalle := 'Anuló la invitación de ' || v_entidad_nombre;
      elsif v_old_estado is distinct from v_new_estado and v_new_estado = 'vencida' then
        v_tipo_evento := 'vencer';
        v_detalle := 'Marcó como vencida la invitación de ' || v_entidad_nombre;
      else
        v_tipo_evento := 'editar';
        v_detalle := 'Actualizó los datos o permisos de la invitación de ' || v_entidad_nombre;
      end if;
    end if;

  elsif tg_table_name = 'solicitudes_salida' then
    select coalesce(
             nullif(btrim(u.nombre), ''),
             nullif(btrim(concat_ws(' ', u.nombres, u.apellidos)), ''),
             nullif(btrim(u.correo), '')
           )
      into v_target_nombre
      from public.usuarios u
     where u.id = nullif(v_fila ->> 'usuario_id', '')::uuid;

    v_entidad_nombre := coalesce(v_target_nombre, v_reg);

    if tg_op = 'INSERT' then
      v_tipo_evento := 'solicitar';
      v_detalle := '«' || coalesce(v_entidad_nombre, 'Usuario') || '» solicitó salir de la empresa';
    elsif tg_op = 'DELETE' then
      v_tipo_evento := 'borrar';
      v_detalle := 'Eliminó la solicitud de salida de «' || coalesce(v_entidad_nombre, 'Usuario') || '»';
    else
      if v_old_estado is distinct from v_new_estado and v_new_estado = 'aprobada' then
        v_tipo_evento := 'aprobar';
        v_detalle := 'Aprobó la solicitud de salida de «' || coalesce(v_entidad_nombre, 'Usuario') || '»';
      elsif v_old_estado is distinct from v_new_estado and v_new_estado = 'rechazada' then
        v_tipo_evento := 'rechazar';
        v_detalle := 'Rechazó la solicitud de salida de «' || coalesce(v_entidad_nombre, 'Usuario') || '»';
      else
        v_tipo_evento := 'editar';
        v_detalle := 'Actualizó la solicitud de salida de «' || coalesce(v_entidad_nombre, 'Usuario') || '»';
      end if;
    end if;

  elsif tg_table_name = 'perfiles' then
    v_entidad_nombre := coalesce(nullif(btrim(v_fila ->> 'nombre'), ''), nullif(btrim(v_fila ->> 'codigo'), ''), v_reg);
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Creó el perfil «' || v_entidad_nombre || '»'
      when 'UPDATE' then 'Actualizó el perfil «' || v_entidad_nombre || '»'
      else 'Eliminó el perfil «' || v_entidad_nombre || '»'
    end;

  elsif tg_table_name = 'perfil_permisos' then
    v_entidad_nombre := coalesce(
      nullif(concat_ws(' · ', nullif(v_perfil_nombre, ''), nullif(v_fila ->> 'permiso_codigo', '')), ''),
      v_reg
    );
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Asignó el permiso «' || coalesce(v_fila ->> 'permiso_codigo', '') || '»' ||
        case when v_perfil_nombre is not null then ' al perfil «' || v_perfil_nombre || '»' else '' end
      when 'UPDATE' then 'Modificó el permiso «' || coalesce(v_fila ->> 'permiso_codigo', '') || '»' ||
        case when v_perfil_nombre is not null then ' en el perfil «' || v_perfil_nombre || '»' else '' end
      else 'Quitó el permiso «' || coalesce(v_fila ->> 'permiso_codigo', '') || '»' ||
        case when v_perfil_nombre is not null then ' del perfil «' || v_perfil_nombre || '»' else '' end
    end;

  elsif tg_table_name = 'empresas' then
    v_entidad_nombre := coalesce(
      nullif(btrim(v_fila ->> 'nombre_comercial'), ''),
      nullif(btrim(v_fila ->> 'razon_social'), ''),
      v_reg
    );
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Registró la empresa «' || v_entidad_nombre || '»'
      when 'UPDATE' then 'Actualizó datos de la empresa «' || v_entidad_nombre || '»'
      else 'Eliminó la empresa «' || v_entidad_nombre || '»'
    end;

  elsif tg_table_name = 'empresa_configuracion' then
    select coalesce(nullif(btrim(e.nombre_comercial), ''), nullif(btrim(e.razon_social), ''))
      into v_target_nombre
      from public.empresas e
     where e.id = v_emp;

    v_entidad_nombre := coalesce(v_target_nombre, 'Configuración general');
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Inicializó la configuración general de la empresa'
      when 'UPDATE' then 'Actualizó la configuración general de la empresa'
      else 'Eliminó la configuración general de la empresa'
    end;

  elsif tg_table_name = 'cuentas' then
    v_entidad_nombre := coalesce(nullif(btrim(v_fila ->> 'nombre'), ''), v_reg);
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Registró la cuenta de facturación «' || v_entidad_nombre || '»'
      when 'UPDATE' then 'Actualizó la cuenta de facturación «' || v_entidad_nombre || '»'
      else 'Eliminó la cuenta de facturación «' || v_entidad_nombre || '»'
    end;

  elsif tg_table_name = 'suscripciones' then
    select p.nombre into v_plan_nombre
      from public.planes p
     where p.id = nullif(v_fila ->> 'plan_id', '')::uuid;

    v_entidad_nombre := coalesce(
      nullif(
        concat_ws(' ', coalesce(v_plan_nombre, 'Plan'), case when nullif(v_fila ->> 'periodo', '') is not null then '(' || (v_fila ->> 'periodo') || ')' end),
        ''
      ),
      v_reg
    );

    if tg_op = 'INSERT' then
      v_tipo_evento := 'crear';
      v_detalle := 'Activó la suscripción al plan «' || v_entidad_nombre || '»';
    elsif tg_op = 'DELETE' then
      v_tipo_evento := 'borrar';
      v_detalle := 'Eliminó la suscripción al plan «' || v_entidad_nombre || '»';
    else
      if v_old_estado is distinct from v_new_estado and v_new_estado = 'suspendida' then
        v_tipo_evento := 'suspender';
        v_detalle := 'Suspendió la suscripción al plan «' || v_entidad_nombre || '»';
      elsif v_old_estado = 'suspendida' and v_new_estado = 'activa' then
        v_tipo_evento := 'reactivar';
        v_detalle := 'Reactivó la suscripción al plan «' || v_entidad_nombre || '»';
      elsif v_old_estado is distinct from v_new_estado and v_new_estado = 'cancelada' then
        v_tipo_evento := 'anular';
        v_detalle := 'Canceló la suscripción al plan «' || v_entidad_nombre || '»';
      else
        v_tipo_evento := 'editar';
        v_detalle := 'Actualizó la suscripción al plan «' || v_entidad_nombre || '»';
      end if;
    end if;

  elsif tg_table_name = 'usuarios' then
    v_entidad_nombre := coalesce(
      nullif(btrim(v_fila ->> 'nombre'), ''),
      nullif(btrim(concat_ws(' ', v_fila ->> 'nombres', v_fila ->> 'apellidos')), ''),
      nullif(btrim(v_fila ->> 'correo'), ''),
      v_reg
    );
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Registró al usuario «' || v_entidad_nombre || '»'
      when 'UPDATE' then 'Actualizó los datos del usuario «' || v_entidad_nombre || '»'
      else 'Eliminó al usuario «' || v_entidad_nombre || '»'
    end;

  elsif tg_table_name = 'casos_soporte' then
    if nullif(v_fila ->> 'usuario_id', '') is not null then
      select coalesce(
               nullif(btrim(u.nombre), ''),
               nullif(btrim(concat_ws(' ', u.nombres, u.apellidos)), ''),
               nullif(btrim(u.correo), '')
             )
        into v_target_nombre
        from public.usuarios u
       where u.id = nullif(v_fila ->> 'usuario_id', '')::uuid;
    end if;
    v_entidad_nombre := coalesce(v_target_nombre, nullif(btrim(v_fila ->> 'correo_contacto'), ''), v_reg);
    if tg_op = 'INSERT' then
      v_tipo_evento := 'solicitar';
      v_detalle := 'Abrió caso de soporte para ' || v_entidad_nombre;
    elsif tg_op = 'DELETE' then
      v_tipo_evento := 'borrar';
      v_detalle := 'Eliminó caso de soporte de ' || v_entidad_nombre;
    else
      v_tipo_evento := 'editar';
      v_detalle := 'Actualizó caso de soporte de ' || v_entidad_nombre;
    end if;

  elsif tg_table_name = 'clientes' then
    v_entidad_nombre := coalesce(nullif(btrim(v_fila ->> 'nombre_completo'), ''), v_reg);
    if tg_op = 'INSERT' then
      v_tipo_evento := 'crear';
      v_detalle := 'Registró al cliente «' || v_entidad_nombre || '»';
    elsif tg_op = 'DELETE' then
      v_tipo_evento := 'borrar';
      v_detalle := 'Eliminó al cliente «' || v_entidad_nombre || '»';
    else
      if coalesce((v_old ->> 'activo')::boolean, true) = true
         and coalesce((v_new ->> 'activo')::boolean, true) = false then
        v_tipo_evento := 'suspender';
        v_detalle := 'Desactivó al cliente «' || v_entidad_nombre || '»';
      elsif coalesce((v_old ->> 'activo')::boolean, false) = false
         and coalesce((v_new ->> 'activo')::boolean, false) = true then
        v_tipo_evento := 'reactivar';
        v_detalle := 'Reactivó al cliente «' || v_entidad_nombre || '»';
      else
        v_tipo_evento := 'editar';
        v_detalle := 'Actualizó datos del cliente «' || v_entidad_nombre || '»';
      end if;
    end if;

  elsif tg_table_name = 'ordenes_trabajo' then
    v_entidad_nombre := coalesce(
      nullif(concat_ws(' · ', nullif(btrim(v_fila ->> 'codigo'), ''), nullif(btrim(v_fila ->> 'titulo'), '')), ''),
      v_reg
    );
    if tg_op = 'INSERT' then
      v_tipo_evento := 'crear';
      v_detalle := 'Creó la orden de trabajo «' || v_entidad_nombre || '»';
    elsif tg_op = 'DELETE' then
      v_tipo_evento := 'borrar';
      v_detalle := 'Eliminó la orden de trabajo «' || v_entidad_nombre || '»';
    else
      if v_old_estado is distinct from v_new_estado and v_new_estado = 'cancelada' then
        v_tipo_evento := 'anular';
        v_detalle := 'Canceló la orden de trabajo «' || v_entidad_nombre || '»';
      elsif v_old_validacion is distinct from v_new_validacion and v_new_validacion = 'aprobado' then
        v_tipo_evento := 'aprobar';
        v_detalle := 'Aprobó la validación de la orden «' || v_entidad_nombre || '»';
      elsif v_old_validacion is distinct from v_new_validacion and v_new_validacion = 'observado' then
        v_tipo_evento := 'rechazar';
        v_detalle := 'Observó la validación de la orden «' || v_entidad_nombre || '»';
      else
        v_tipo_evento := 'editar';
        v_detalle := 'Actualizó la orden de trabajo «' || v_entidad_nombre || '»';
      end if;
    end if;

  elsif tg_table_name = 'plantillas_formulario' then
    v_entidad_nombre := coalesce(nullif(btrim(v_fila ->> 'nombre'), ''), nullif(btrim(v_fila ->> 'codigo'), ''), v_reg);
    if tg_op = 'INSERT' then
      v_tipo_evento := 'crear';
      v_detalle := 'Creó la plantilla de formulario «' || v_entidad_nombre || '»';
    elsif tg_op = 'DELETE' then
      v_tipo_evento := 'borrar';
      v_detalle := 'Eliminó la plantilla de formulario «' || v_entidad_nombre || '»';
    else
      if coalesce((v_old ->> 'activa')::boolean, true) = true
         and coalesce((v_new ->> 'activa')::boolean, true) = false then
        v_tipo_evento := 'suspender';
        v_detalle := 'Desactivó la plantilla de formulario «' || v_entidad_nombre || '»';
      elsif coalesce((v_old ->> 'activa')::boolean, false) = false
         and coalesce((v_new ->> 'activa')::boolean, false) = true then
        v_tipo_evento := 'reactivar';
        v_detalle := 'Reactivó la plantilla de formulario «' || v_entidad_nombre || '»';
      else
        v_tipo_evento := 'editar';
        v_detalle := 'Actualizó la plantilla de formulario «' || v_entidad_nombre || '»';
      end if;
    end if;

  elsif tg_table_name = 'respuestas_formulario' then
    select ot.codigo into v_orden_codigo
      from public.ordenes_trabajo ot
     where ot.id = nullif(v_fila ->> 'orden_trabajo_id', '')::uuid;

    v_entidad_nombre := 'Formulario ' || coalesce(v_orden_codigo, v_fila ->> 'orden_trabajo_id', v_reg);
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Registró respuesta de formulario en orden ' || coalesce(v_orden_codigo, v_reg)
      when 'UPDATE' then 'Actualizó respuesta de formulario en orden ' || coalesce(v_orden_codigo, v_reg)
      else 'Eliminó respuesta de formulario en orden ' || coalesce(v_orden_codigo, v_reg)
    end;

  elsif tg_table_name = 'evidencias_orden' then
    select ot.codigo into v_orden_codigo
      from public.ordenes_trabajo ot
     where ot.id = nullif(v_fila ->> 'orden_trabajo_id', '')::uuid;

    v_entidad_nombre := coalesce(
      nullif(concat_ws(' · ', coalesce(v_orden_codigo, v_fila ->> 'orden_trabajo_id'), nullif(v_fila ->> 'tipo', '')), ''),
      v_reg
    );
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Adjuntó evidencia (' || coalesce(v_fila ->> 'tipo', 'archivo') || ') en orden ' || coalesce(v_orden_codigo, v_reg)
      when 'UPDATE' then 'Actualizó evidencia (' || coalesce(v_fila ->> 'tipo', 'archivo') || ') en orden ' || coalesce(v_orden_codigo, v_reg)
      else 'Eliminó evidencia (' || coalesce(v_fila ->> 'tipo', 'archivo') || ') en orden ' || coalesce(v_orden_codigo, v_reg)
    end;

  elsif tg_table_name = 'registros_tiempo' then
    select coalesce(
             nullif(btrim(u.nombre), ''),
             nullif(btrim(concat_ws(' ', u.nombres, u.apellidos)), ''),
             nullif(btrim(u.correo), '')
           )
      into v_target_nombre
      from public.usuarios u
     where u.id = nullif(v_fila ->> 'usuario_id', '')::uuid;

    v_entidad_nombre := coalesce(
      nullif(concat_ws(' · ', coalesce(v_target_nombre, 'Técnico'), nullif(v_fila ->> 'tipo', '')), ''),
      v_reg
    );
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Inició registro de tiempo (' || coalesce(v_fila ->> 'tipo', 'general') || ')'
      when 'UPDATE' then
        case when nullif(v_old ->> 'finalizado_en', '') is null and nullif(v_new ->> 'finalizado_en', '') is not null
             then 'Finalizó registro de tiempo (' || coalesce(v_fila ->> 'tipo', 'general') || ')'
             else 'Actualizó registro de tiempo (' || coalesce(v_fila ->> 'tipo', 'general') || ')'
        end
      else 'Eliminó registro de tiempo (' || coalesce(v_fila ->> 'tipo', 'general') || ')'
    end;

  elsif tg_table_name = 'verificaciones' then
    v_entidad_nombre := coalesce(
      nullif(concat_ws(' · ', nullif(v_fila ->> 'canal', ''), nullif(v_fila ->> 'destino', '')), ''),
      v_reg
    );
    if tg_op = 'INSERT' then
      v_tipo_evento := 'solicitar';
      v_detalle := 'Solicitó verificación por ' || coalesce(v_fila ->> 'canal', 'canal');
    elsif tg_op = 'DELETE' then
      v_tipo_evento := 'borrar';
      v_detalle := 'Eliminó registro de verificación (' || coalesce(v_fila ->> 'canal', 'canal') || ')';
    elsif nullif(v_old ->> 'verificado_en', '') is null and nullif(v_new ->> 'verificado_en', '') is not null then
      v_tipo_evento := 'acceso';
      v_detalle := 'Verificó identidad por ' || coalesce(v_fila ->> 'canal', 'canal');
    else
      v_tipo_evento := 'editar';
      v_detalle := 'Actualizó verificación por ' || coalesce(v_fila ->> 'canal', 'canal');
    end if;

  else
    v_entidad_nombre := coalesce(
      nullif(btrim(v_fila ->> 'nombre'), ''),
      nullif(btrim(v_fila ->> 'codigo'), ''),
      nullif(btrim(v_fila ->> 'modulo_codigo'), ''),
      v_reg
    );
    v_tipo_evento := v_accion;
    v_detalle := case tg_op
      when 'INSERT' then 'Creó registro en ' || tg_table_name
      when 'UPDATE' then 'Actualizó registro en ' || tg_table_name
      else 'Eliminó registro en ' || tg_table_name
    end;
  end if;

  v_metadatos := jsonb_build_object('cambios', v_cambios);
  if v_perfil_nombre is not null then
    v_metadatos := v_metadatos || jsonb_build_object('perfil_nombre', v_perfil_nombre);
  end if;
  if v_perfil_prev_nombre is not null then
    v_metadatos := v_metadatos || jsonb_build_object('perfil_anterior_nombre', v_perfil_prev_nombre);
  end if;
  if v_orden_codigo is not null then
    v_metadatos := v_metadatos || jsonb_build_object('orden_codigo', v_orden_codigo);
  end if;
  if v_plan_nombre is not null then
    v_metadatos := v_metadatos || jsonb_build_object('plan_nombre', v_plan_nombre);
  end if;

  insert into public.auditoria (
    empresa_id, usuario_id, accion, tabla, registro_id, antes, despues,
    tipo_evento, origen, actor_nombre, actor_correo, entidad_nombre,
    campos_modificados, detalle, metadatos
  )
  values (
    v_emp, v_actor_id, v_accion, tg_table_name, v_reg, v_old, v_new,
    v_tipo_evento, v_origen, v_actor_nombre, v_actor_correo, v_entidad_nombre,
    v_changed_keys, v_detalle, v_metadatos
  );

  return coalesce(new, old);
end;
$$;

create or replace function public.registrar_bloqueo_modulo(
  p_empresa_id uuid,
  p_modulo_codigo text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_modulo text := lower(btrim(coalesce(p_modulo_codigo, '')));
  v_perfil_id uuid;
  v_bloqueo_id uuid;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para registrar un bloqueo de módulo.'
      using errcode = '42501';
  end if;

  if p_empresa_id is null or not public.es_miembro(p_empresa_id) then
    raise exception 'No perteneces a esta empresa.'
      using errcode = '42501';
  end if;

  if v_modulo = '' or not exists (
    select 1 from public.modulos m where m.codigo = v_modulo
  ) then
    raise exception 'El código de módulo "%" no es válido.', p_modulo_codigo
      using errcode = '22023';
  end if;

  if public.tiene_modulo(p_empresa_id, v_modulo) then
    return null;
  end if;

  select b.id
    into v_bloqueo_id
  from public.bloqueos_modulo b
  where b.empresa_id = p_empresa_id
    and b.usuario_id = v_uid
    and b.modulo_codigo = v_modulo
    and b.creado_en > now() - interval '15 minutes'
  order by b.creado_en desc
  limit 1;

  if v_bloqueo_id is not null then
    return v_bloqueo_id;
  end if;

  select m.perfil_id
    into v_perfil_id
  from public.membresias m
  where m.empresa_id = p_empresa_id
    and m.usuario_id = v_uid
    and m.activo = true
  limit 1;

  insert into public.bloqueos_modulo (
    empresa_id,
    usuario_id,
    perfil_id,
    modulo_codigo
  )
  values (
    p_empresa_id,
    v_uid,
    v_perfil_id,
    v_modulo
  )
  returning id into v_bloqueo_id;

  return v_bloqueo_id;
end;
$$;

create or replace function public.cambiar_plan_empresa(
  p_empresa_id uuid,
  p_plan_codigo text,
  p_periodo text default 'mensual',
  p_cupon text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_plan_codigo text := lower(btrim(coalesce(p_plan_codigo, '')));
  v_periodo text := lower(btrim(coalesce(p_periodo, 'mensual')));
  v_cupon text := nullif(btrim(coalesce(p_cupon, '')), '');
  v_plan_id uuid;
  v_usuarios_incluidos integer;
  v_cuenta_id uuid;
  v_suscripcion_id uuid;
  v_estado_actual text;
  v_usuarios_activos integer;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para cambiar el plan.'
      using errcode = '42501';
  end if;

  if p_empresa_id is null or not public.puede_gestionar_plan_empresa(p_empresa_id) then
    raise exception 'Solo el propietario o administrador de la cuenta puede cambiar el plan.'
      using errcode = '42501';
  end if;

  if v_plan_codigo not in ('inicia', 'crece', 'empresa') then
    raise exception 'El plan "%" no es válido. Debe ser inicia, crece o empresa.', p_plan_codigo
      using errcode = '22023';
  end if;

  if v_periodo not in ('mensual', 'anual') then
    raise exception 'El período "%" no es válido. Debe ser mensual o anual.', p_periodo
      using errcode = '22023';
  end if;

  if v_cupon is not null then
    raise exception 'Código promocional no válido o no disponible.'
      using errcode = '22023';
  end if;

  select p.id, p.usuarios_incluidos
    into v_plan_id, v_usuarios_incluidos
  from public.planes p
  where p.codigo = v_plan_codigo
    and p.activo = true
  limit 1;

  if v_plan_id is null then
    raise exception 'No se encontró el plan activo "%".', v_plan_codigo
      using errcode = '22023';
  end if;

  select e.cuenta_id
    into v_cuenta_id
  from public.empresas e
  where e.id = p_empresa_id
  limit 1;

  if v_cuenta_id is null then
    raise exception 'No se encontró la cuenta asociada a la empresa.'
      using errcode = '22023';
  end if;

  select s.id, s.estado
    into v_suscripcion_id, v_estado_actual
  from public.suscripciones s
  where s.cuenta_id = v_cuenta_id
  order by s.creado_en desc
  limit 1
  for update;

  if v_suscripcion_id is null then
    raise exception 'No existe una suscripción para la cuenta de esta empresa.'
      using errcode = '22023';
  end if;

  if v_estado_actual not in ('prueba', 'activa') then
    raise exception 'Tu suscripción actual (%) no permite cambios de plan desde esta pantalla. Contacta a soporte para reactivarla.', v_estado_actual
      using errcode = '42501';
  end if;

  select count(distinct m.usuario_id)::integer
    into v_usuarios_activos
  from public.membresias m
  join public.empresas e on e.id = m.empresa_id
  where e.cuenta_id = v_cuenta_id
    and m.activo = true;

  if v_usuarios_activos > v_usuarios_incluidos then
    raise exception 'El plan % incluye hasta % usuarios y tu cuenta tiene % usuarios activos. Desactiva usuarios antes de bajar de plan.', v_plan_codigo, v_usuarios_incluidos, v_usuarios_activos
      using errcode = '22023';
  end if;

  update public.suscripciones
  set plan_id = v_plan_id,
      periodo = v_periodo,
      estado = 'activa',
      prueba_hasta = null,
      actualizado_en = now(),
      actualizado_por = v_uid
  where id = v_suscripcion_id;

  return jsonb_build_object(
    'ok', true,
    'cuenta_id', v_cuenta_id,
    'plan_codigo', v_plan_codigo,
    'periodo', v_periodo,
    'estado', 'activa'
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Triggers operativos y de auth.users
-- ---------------------------------------------------------------------
drop trigger if exists al_crear_usuario_auth on auth.users;
create trigger al_crear_usuario_auth
  after insert on auth.users
  for each row execute function public.crear_usuario_desde_auth();

create trigger tocar_planes before update on public.planes for each row execute function public.tocar_actualizado();
create trigger tocar_modulos before update on public.modulos for each row execute function public.tocar_actualizado();
create trigger tocar_permisos before update on public.permisos for each row execute function public.tocar_actualizado();
create trigger tocar_usuarios before update on public.usuarios for each row execute function public.tocar_actualizado();
create trigger sincronizar_nombre_usuario_trg before insert or update on public.usuarios for each row execute function public.sincronizar_nombre_usuario();
create trigger tocar_staff before update on public.staff_plataforma for each row execute function public.tocar_actualizado();
create trigger tocar_cuentas before update on public.cuentas for each row execute function public.tocar_actualizado();
create trigger tocar_suscripciones before update on public.suscripciones for each row execute function public.tocar_actualizado();
create trigger tocar_empresas before update on public.empresas for each row execute function public.tocar_actualizado();
create trigger tocar_config before update on public.empresa_configuracion for each row execute function public.tocar_actualizado();
create trigger version_config before update on public.empresa_configuracion for each row execute function public.subir_version_config();
create trigger tocar_perfiles before update on public.perfiles for each row execute function public.tocar_actualizado();
create trigger tocar_invitaciones before update on public.invitaciones for each row execute function public.tocar_actualizado();
create trigger tocar_membresias before update on public.membresias for each row execute function public.tocar_actualizado();
create trigger validar_perfil before insert or update of perfil_id, empresa_id on public.membresias for each row execute function public.validar_perfil_membresia();
create trigger sincronizar_estado_membresia_trg before insert or update on public.membresias for each row execute function public.sincronizar_estado_membresia();
create trigger proteger_ultimo_admin before update of activo, estado, perfil_id on public.membresias for each row execute function public.proteger_ultimo_admin();
create trigger tocar_solicitudes_salida before update on public.solicitudes_salida for each row execute function public.tocar_actualizado();
create trigger tocar_casos_soporte before update on public.casos_soporte for each row execute function public.tocar_actualizado();
create trigger tocar_clientes before update on public.clientes for each row execute function public.tocar_actualizado();
create trigger tocar_ordenes_trabajo before update on public.ordenes_trabajo for each row execute function public.tocar_actualizado();
create trigger proteger_campos_orden_trabajo_trg before update on public.ordenes_trabajo for each row execute function public.proteger_campos_orden_trabajo();
create trigger tocar_plantillas_formulario before update on public.plantillas_formulario for each row execute function public.tocar_actualizado();
create trigger tocar_respuestas_formulario before update on public.respuestas_formulario for each row execute function public.tocar_actualizado();
create trigger tocar_registros_tiempo before update on public.registros_tiempo for each row execute function public.tocar_actualizado();

-- ---------------------------------------------------------------------
-- 6. Grants mínimos por rol y privilegios de funciones
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from public, anon;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all routines in schema public to service_role;

alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant all on routines to service_role;

grant select, insert, update, delete on public.planes, public.modulos, public.plan_modulos, public.permisos to authenticated;
grant select, insert, update, delete on public.staff_plataforma to authenticated;
grant select, insert, update on public.usuarios to authenticated;
grant select, update on public.cuentas to authenticated;
grant select on public.suscripciones to authenticated;
grant select, update on public.empresas to authenticated;
grant select, insert, update on public.empresa_configuracion to authenticated;
grant select, insert, update, delete on public.perfiles, public.perfil_permisos to authenticated;
grant select, update on public.membresias to authenticated;
grant select, insert, update on public.invitaciones to authenticated;
grant select, insert, update on public.verificaciones to authenticated;
grant select, insert, update on public.solicitudes_salida to authenticated;
grant select, insert, update on public.casos_soporte to authenticated;
grant select on public.auditoria to authenticated;
grant select, insert, update, delete on
  public.clientes, public.ordenes_trabajo, public.plantillas_formulario,
  public.respuestas_formulario, public.evidencias_orden, public.registros_tiempo
to authenticated;
grant select on public.bloqueos_modulo to authenticated;
grant select, insert, update, delete on public.preferencias_usuario to authenticated;

-- Inmutabilidad total sobre public.auditoria (incluyendo service_role)
revoke insert, update, delete, truncate on table public.auditoria from public, anon, authenticated, service_role;

-- Privilegios explícitos de funciones
revoke execute on function public.crear_usuario_desde_auth() from public, anon, authenticated;
revoke execute on function public.auditar() from public, anon, authenticated;
revoke execute on function public.copiar_perfiles_base(uuid) from public, anon, authenticated;
revoke execute on function public.aplicar_invitacion(public.invitaciones, uuid) from public, anon, authenticated;
revoke execute on function public.generar_codigo_invitacion() from public, anon, authenticated;
revoke execute on function public.proteger_campos_orden_trabajo() from public, anon, authenticated;
revoke execute on function public.ingreso_bloqueado_hasta(text) from public, anon, authenticated;
revoke execute on function public.registrar_intento(text, boolean) from public, anon, authenticated;

grant execute on function public.ingreso_bloqueado_hasta(text) to service_role;
grant execute on function public.registrar_intento(text, boolean) to service_role;

revoke all on function public.es_staff(text) from public, anon;
revoke all on function public.es_miembro(uuid) from public, anon;
revoke all on function public.es_propietario_empresa(uuid) from public, anon;
revoke all on function public.puede_gestionar_plan_empresa(uuid) from public, anon;
revoke all on function public.tiene_permiso(uuid, text) from public, anon;
revoke all on function public.alcance_permiso(uuid, text) from public, anon;
revoke all on function public.tiene_modulo(uuid, text) from public, anon;
revoke all on function public.directorio_empresa(uuid) from public, anon;
revoke all on function public.puede_gestionar_personas_empresa(uuid) from public, anon;
revoke all on function public.puede_editar_configuracion_empresa(uuid) from public, anon;
revoke all on function public.cliente_pertenece_empresa(uuid, uuid) from public, anon;
revoke all on function public.orden_pertenece_empresa(uuid, uuid) from public, anon;
revoke all on function public.plantilla_pertenece_empresa(uuid, uuid) from public, anon;
revoke all on function public.tecnico_asignado_a_cliente(uuid, uuid) from public, anon;
revoke all on function public.puede_operar_orden(uuid, uuid) from public, anon;
revoke all on function public.crear_cuenta_y_empresa(text, text, text, text, text, text, text) from public, anon;
revoke all on function public.crear_invitacion(uuid, uuid, text, text, boolean) from public, anon;
revoke all on function public.canjear_invitacion(text) from public, anon;
revoke all on function public.unir_invitaciones_pendientes() from public, anon;
revoke all on function public.mis_accesos() from public, anon;
revoke all on function public.responder_invitacion(uuid, boolean, text) from public, anon;
revoke all on function public.solicitar_salida(uuid, text) from public, anon;
revoke all on function public.pedir_soporte_salida(uuid) from public, anon;
revoke all on function public.buscar_persona_por_documento(uuid, text, text) from public, anon;
revoke all on function public.crear_invitacion_empresa(uuid, text, text, uuid, boolean, boolean, text, text, text, text, text, text) from public, anon;
revoke all on function public.reenviar_invitacion_empresa(uuid, text) from public, anon;
revoke all on function public.guardar_perfil_empresa(uuid, uuid, text, text, text, jsonb) from public, anon;
revoke all on function public.actualizar_configuracion_empresa(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean) from public, anon;
revoke all on function public.registrar_bloqueo_modulo(uuid, text) from public, anon;
revoke all on function public.cambiar_plan_empresa(uuid, text, text, text) from public, anon;

grant execute on function public.es_staff(text) to authenticated;
grant execute on function public.es_miembro(uuid) to authenticated;
grant execute on function public.es_propietario_empresa(uuid) to authenticated, service_role;
grant execute on function public.puede_gestionar_plan_empresa(uuid) to authenticated, service_role;
grant execute on function public.tiene_permiso(uuid, text) to authenticated;
grant execute on function public.alcance_permiso(uuid, text) to authenticated;
grant execute on function public.tiene_modulo(uuid, text) to authenticated;
grant execute on function public.directorio_empresa(uuid) to authenticated;
grant execute on function public.puede_gestionar_personas_empresa(uuid) to authenticated, service_role;
grant execute on function public.puede_editar_configuracion_empresa(uuid) to authenticated, service_role;
grant execute on function public.cliente_pertenece_empresa(uuid, uuid) to authenticated, service_role;
grant execute on function public.orden_pertenece_empresa(uuid, uuid) to authenticated, service_role;
grant execute on function public.plantilla_pertenece_empresa(uuid, uuid) to authenticated, service_role;
grant execute on function public.tecnico_asignado_a_cliente(uuid, uuid) to authenticated, service_role;
grant execute on function public.puede_operar_orden(uuid, uuid) to authenticated, service_role;
grant execute on function public.crear_cuenta_y_empresa(text, text, text, text, text, text, text) to authenticated;
grant execute on function public.crear_invitacion(uuid, uuid, text, text, boolean) to authenticated;
grant execute on function public.canjear_invitacion(text) to authenticated;
grant execute on function public.unir_invitaciones_pendientes() to authenticated;
grant execute on function public.mis_accesos() to authenticated;
grant execute on function public.responder_invitacion(uuid, boolean, text) to authenticated;
grant execute on function public.solicitar_salida(uuid, text) to authenticated;
grant execute on function public.pedir_soporte_salida(uuid) to authenticated;
grant execute on function public.buscar_persona_por_documento(uuid, text, text) to authenticated, service_role;
grant execute on function public.crear_invitacion_empresa(uuid, text, text, uuid, boolean, boolean, text, text, text, text, text, text) to authenticated, service_role;
grant execute on function public.reenviar_invitacion_empresa(uuid, text) to authenticated, service_role;
grant execute on function public.guardar_perfil_empresa(uuid, uuid, text, text, text, jsonb) to authenticated, service_role;
grant execute on function public.actualizar_configuracion_empresa(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean) to authenticated;
grant execute on function public.registrar_bloqueo_modulo(uuid, text) to authenticated;
grant execute on function public.cambiar_plan_empresa(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. ENABLE + FORCE ROW LEVEL SECURITY (27/27) y Políticas atómicas
-- ---------------------------------------------------------------------
do $$
declare
  v_tabla text;
  v_tablas text[] := array[
    'planes', 'modulos', 'plan_modulos', 'permisos', 'staff_plataforma',
    'usuarios', 'cuentas', 'suscripciones', 'empresas', 'empresa_configuracion',
    'perfiles', 'perfil_permisos', 'membresias', 'invitaciones', 'verificaciones',
    'solicitudes_salida', 'casos_soporte', 'intentos_ingreso', 'auditoria',
    'clientes', 'ordenes_trabajo', 'plantillas_formulario',
    'respuestas_formulario', 'evidencias_orden', 'registros_tiempo', 'bloqueos_modulo',
    'preferencias_usuario'
  ];
begin
  foreach v_tabla in array v_tablas loop
    execute format('alter table public.%I enable row level security;', v_tabla);
    execute format('alter table public.%I force row level security;', v_tabla);
  end loop;
end $$;

-- Catálogos globales (lectura a autenticados, mutaciones exclusivas staff admin)
create policy "leer planes" on public.planes for select to authenticated using (true);
create policy "staff inserta planes" on public.planes for insert to authenticated with check (public.es_staff('admin'));
create policy "staff edita planes" on public.planes for update to authenticated using (public.es_staff('admin')) with check (public.es_staff('admin'));
create policy "staff borra planes" on public.planes for delete to authenticated using (public.es_staff('admin'));

create policy "leer modulos" on public.modulos for select to authenticated using (true);
create policy "staff inserta modulos" on public.modulos for insert to authenticated with check (public.es_staff('admin'));
create policy "staff edita modulos" on public.modulos for update to authenticated using (public.es_staff('admin')) with check (public.es_staff('admin'));
create policy "staff borra modulos" on public.modulos for delete to authenticated using (public.es_staff('admin'));

create policy "leer plan_modulos" on public.plan_modulos for select to authenticated using (true);
create policy "staff inserta plan_modulos" on public.plan_modulos for insert to authenticated with check (public.es_staff('admin'));
create policy "staff edita plan_modulos" on public.plan_modulos for update to authenticated using (public.es_staff('admin')) with check (public.es_staff('admin'));
create policy "staff borra plan_modulos" on public.plan_modulos for delete to authenticated using (public.es_staff('admin'));

create policy "leer permisos" on public.permisos for select to authenticated using (true);
create policy "staff inserta permisos" on public.permisos for insert to authenticated with check (public.es_staff('admin'));
create policy "staff edita permisos" on public.permisos for update to authenticated using (public.es_staff('admin')) with check (public.es_staff('admin'));
create policy "staff borra permisos" on public.permisos for delete to authenticated using (public.es_staff('admin'));

-- staff_plataforma
create policy "ver mi fila de staff" on public.staff_plataforma for select to authenticated using (usuario_id = (select auth.uid()) or public.es_staff('admin'));
create policy "staff inserta staff" on public.staff_plataforma for insert to authenticated with check (public.es_staff('admin'));
create policy "staff edita staff" on public.staff_plataforma for update to authenticated using (public.es_staff('admin')) with check (public.es_staff('admin'));
create policy "staff borra staff" on public.staff_plataforma for delete to authenticated using (public.es_staff('admin'));

-- usuarios (aislamiento de identidad global)
create policy "usuarios_select_propio" on public.usuarios for select to authenticated using (id = (select auth.uid()));
create policy "usuarios_select_companeros_empresa" on public.usuarios for select to authenticated
  using (
    exists (
      select 1
        from public.membresias m_target
        join public.membresias m_actor on m_actor.empresa_id = m_target.empresa_id
       where m_target.usuario_id = public.usuarios.id
         and m_target.estado in ('activa', 'desactivada')
         and m_actor.usuario_id = (select auth.uid())
         and m_actor.activo = true
         and m_actor.estado = 'activa'
         and (
           public.tiene_permiso(m_actor.empresa_id, 'usuarios.ver')
           or public.puede_gestionar_personas_empresa(m_actor.empresa_id)
         )
    )
  );
create policy "usuarios_insert_propio" on public.usuarios for insert to authenticated with check (id = (select auth.uid()));
create policy "usuarios_update_propio" on public.usuarios for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- cuentas y suscripciones
create policy "ver cuenta" on public.cuentas for select to authenticated
  using (
    propietario_id = (select auth.uid())
    or exists (select 1 from public.empresas e where e.cuenta_id = cuentas.id and public.tiene_permiso(e.id, 'configuracion.editar'))
    or public.es_staff()
  );
create policy "propietario edita cuenta" on public.cuentas for update to authenticated
  using (propietario_id = (select auth.uid())) with check (propietario_id = (select auth.uid()));

create policy "ver suscripcion" on public.suscripciones for select to authenticated
  using (
    exists (select 1 from public.empresas e where e.cuenta_id = suscripciones.cuenta_id and public.es_miembro(e.id))
    or public.es_staff()
  );

-- empresas y empresa_configuracion
create policy "ver empresa" on public.empresas for select to authenticated using (public.es_miembro(id) or public.es_staff());
create policy "editar empresa" on public.empresas for update to authenticated using (public.puede_editar_configuracion_empresa(id)) with check (public.puede_editar_configuracion_empresa(id));

create policy "ver configuracion" on public.empresa_configuracion for select to authenticated using (public.es_miembro(empresa_id));
create policy "insertar configuracion" on public.empresa_configuracion for insert to authenticated with check (public.puede_editar_configuracion_empresa(empresa_id));
create policy "editar configuracion" on public.empresa_configuracion for update to authenticated using (public.puede_editar_configuracion_empresa(empresa_id)) with check (public.puede_editar_configuracion_empresa(empresa_id));

-- perfiles y perfil_permisos
create policy "ver perfiles" on public.perfiles for select to authenticated using (empresa_id is null or public.es_miembro(empresa_id));
create policy "crear perfiles" on public.perfiles for insert to authenticated with check (empresa_id is not null and not es_base and public.tiene_permiso(empresa_id, 'usuarios.editar'));
create policy "editar perfiles" on public.perfiles for update to authenticated using (empresa_id is not null and public.tiene_permiso(empresa_id, 'usuarios.editar')) with check (empresa_id is not null and public.tiene_permiso(empresa_id, 'usuarios.editar'));
create policy "borrar perfiles" on public.perfiles for delete to authenticated using (empresa_id is not null and not es_base and public.tiene_permiso(empresa_id, 'usuarios.editar'));

create policy "ver permisos de perfil" on public.perfil_permisos for select to authenticated
  using (exists (select 1 from public.perfiles p where p.id = perfil_permisos.perfil_id and (p.empresa_id is null or public.es_miembro(p.empresa_id))));
create policy "insertar permisos de perfil" on public.perfil_permisos for insert to authenticated
  with check (exists (select 1 from public.perfiles p where p.id = perfil_permisos.perfil_id and p.empresa_id is not null and public.tiene_permiso(p.empresa_id, 'usuarios.editar')));
create policy "editar permisos de perfil" on public.perfil_permisos for update to authenticated
  using (exists (select 1 from public.perfiles p where p.id = perfil_permisos.perfil_id and p.empresa_id is not null and public.tiene_permiso(p.empresa_id, 'usuarios.editar')))
  with check (exists (select 1 from public.perfiles p where p.id = perfil_permisos.perfil_id and p.empresa_id is not null and public.tiene_permiso(p.empresa_id, 'usuarios.editar')));
create policy "borrar permisos de perfil" on public.perfil_permisos for delete to authenticated
  using (exists (select 1 from public.perfiles p where p.id = perfil_permisos.perfil_id and p.empresa_id is not null and public.tiene_permiso(p.empresa_id, 'usuarios.editar')));

-- membresias e invitaciones
create policy "ver membresias" on public.membresias for select to authenticated
  using (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'usuarios.ver'));
create policy "editar membresias" on public.membresias for update to authenticated
  using (public.tiene_permiso(empresa_id, 'usuarios.editar')) with check (public.tiene_permiso(empresa_id, 'usuarios.editar'));

create policy "ver invitaciones" on public.invitaciones for select to authenticated
  using (public.tiene_permiso(empresa_id, 'usuarios.ver') or public.puede_gestionar_personas_empresa(empresa_id));
create policy "crear invitaciones" on public.invitaciones for insert to authenticated
  with check (public.puede_gestionar_personas_empresa(empresa_id));
create policy "anular invitaciones" on public.invitaciones for update to authenticated
  using (public.puede_gestionar_personas_empresa(empresa_id)) with check (public.puede_gestionar_personas_empresa(empresa_id));

-- verificaciones, solicitudes_salida, casos_soporte, auditoria
create policy "ver mis verificaciones" on public.verificaciones for select to authenticated using (usuario_id = (select auth.uid()));
create policy "crear mis verificaciones" on public.verificaciones for insert to authenticated with check (usuario_id = (select auth.uid()));
create policy "actualizar mis verificaciones" on public.verificaciones for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

create policy "ver solicitudes de salida" on public.solicitudes_salida for select to authenticated
  using (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'usuarios.ver'));
create policy "crear solicitud de salida propia" on public.solicitudes_salida for insert to authenticated
  with check (usuario_id = (select auth.uid()) and public.es_miembro(empresa_id));
create policy "resolver solicitudes de salida" on public.solicitudes_salida for update to authenticated
  using (public.tiene_permiso(empresa_id, 'usuarios.editar')) with check (public.tiene_permiso(empresa_id, 'usuarios.editar'));

create policy "ver casos soporte" on public.casos_soporte for select to authenticated
  using (usuario_id = (select auth.uid()) or (empresa_id is not null and public.tiene_permiso(empresa_id, 'usuarios.ver')) or public.es_staff());
create policy "crear casos soporte" on public.casos_soporte for insert to authenticated
  with check (usuario_id = (select auth.uid()) or public.es_staff());
create policy "actualizar casos soporte" on public.casos_soporte for update to authenticated
  using (public.es_staff()) with check (public.es_staff());

create policy "ver auditoria de mi empresa" on public.auditoria for select to authenticated
  using (empresa_id is not null and (public.es_propietario_empresa(empresa_id) or public.tiene_permiso(empresa_id, 'auditoria.ver')));
create policy "staff ve auditoria" on public.auditoria for select to authenticated
  using (public.es_staff('admin'));

-- Políticas operativas Etapa 1
create policy "clientes_select" on public.clientes for select to authenticated
  using (
    public.es_miembro(empresa_id) and (
      public.tiene_permiso(empresa_id, 'clientes.ver')
      or public.tiene_permiso(empresa_id, 'clientes.editar')
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
      or public.tecnico_asignado_a_cliente(id, empresa_id)
    )
    and public.tiene_modulo(empresa_id, 'clientes')
  );
create policy "clientes_insert" on public.clientes for insert to authenticated
  with check (public.es_miembro(empresa_id) and (public.tiene_permiso(empresa_id, 'clientes.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'clientes'));
create policy "clientes_update" on public.clientes for update to authenticated
  using (public.es_miembro(empresa_id) and (public.tiene_permiso(empresa_id, 'clientes.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'clientes'))
  with check (public.es_miembro(empresa_id) and (public.tiene_permiso(empresa_id, 'clientes.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'clientes'));
create policy "clientes_delete" on public.clientes for delete to authenticated
  using (public.es_miembro(empresa_id) and (public.tiene_permiso(empresa_id, 'clientes.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'clientes'));

create policy "ordenes_trabajo_select" on public.ordenes_trabajo for select to authenticated
  using (
    public.es_miembro(empresa_id) and (
      tecnico_id = (select auth.uid())
      or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')
      or public.tiene_permiso(empresa_id, 'programacion.editar')
      or public.tiene_permiso(empresa_id, 'servicios.validar')
      or public.tiene_permiso(empresa_id, 'pagos.registrar')
      or public.tiene_permiso(empresa_id, 'configuracion.editar')
    )
    and public.tiene_modulo(empresa_id, 'trabajos')
  );
create policy "ordenes_trabajo_insert" on public.ordenes_trabajo for insert to authenticated
  with check (public.es_miembro(empresa_id) and public.cliente_pertenece_empresa(cliente_id, empresa_id) and (public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "ordenes_trabajo_update" on public.ordenes_trabajo for update to authenticated
  using (public.es_miembro(empresa_id) and (tecnico_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'pagos.registrar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'))
  with check (public.es_miembro(empresa_id) and public.cliente_pertenece_empresa(cliente_id, empresa_id) and (tecnico_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'pagos.registrar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "ordenes_trabajo_delete" on public.ordenes_trabajo for delete to authenticated
  using (public.es_miembro(empresa_id) and (public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'));

create policy "plantillas_formulario_select" on public.plantillas_formulario for select to authenticated using (public.es_miembro(empresa_id) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "plantillas_formulario_insert" on public.plantillas_formulario for insert to authenticated
  with check (public.es_miembro(empresa_id) and (public.tiene_permiso(empresa_id, 'configuracion.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar')) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "plantillas_formulario_update" on public.plantillas_formulario for update to authenticated
  using (public.es_miembro(empresa_id) and (public.tiene_permiso(empresa_id, 'configuracion.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar')) and public.tiene_modulo(empresa_id, 'trabajos'))
  with check (public.es_miembro(empresa_id) and (public.tiene_permiso(empresa_id, 'configuracion.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar')) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "plantillas_formulario_delete" on public.plantillas_formulario for delete to authenticated
  using (public.es_miembro(empresa_id) and (public.tiene_permiso(empresa_id, 'configuracion.editar') or public.tiene_permiso(empresa_id, 'programacion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'));

create policy "respuestas_formulario_select" on public.respuestas_formulario for select to authenticated
  using (public.es_miembro(empresa_id) and (usuario_id = (select auth.uid()) or public.puede_operar_orden(orden_trabajo_id, empresa_id) or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "respuestas_formulario_insert" on public.respuestas_formulario for insert to authenticated
  with check (public.es_miembro(empresa_id) and usuario_id = (select auth.uid()) and public.puede_operar_orden(orden_trabajo_id, empresa_id) and (plantilla_id is null or public.plantilla_pertenece_empresa(plantilla_id, empresa_id)) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "respuestas_formulario_update" on public.respuestas_formulario for update to authenticated
  using (public.es_miembro(empresa_id) and public.puede_operar_orden(orden_trabajo_id, empresa_id) and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'))
  with check (public.es_miembro(empresa_id) and public.puede_operar_orden(orden_trabajo_id, empresa_id) and (plantilla_id is null or public.plantilla_pertenece_empresa(plantilla_id, empresa_id)) and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "respuestas_formulario_delete" on public.respuestas_formulario for delete to authenticated
  using (public.es_miembro(empresa_id) and public.tiene_permiso(empresa_id, 'configuracion.editar') and public.tiene_modulo(empresa_id, 'trabajos'));

create policy "evidencias_orden_select" on public.evidencias_orden for select to authenticated
  using (public.es_miembro(empresa_id) and (usuario_id = (select auth.uid()) or public.puede_operar_orden(orden_trabajo_id, empresa_id) or public.tiene_permiso(empresa_id, 'ordenes.ver_todas')) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "evidencias_orden_insert" on public.evidencias_orden for insert to authenticated
  with check (public.es_miembro(empresa_id) and usuario_id = (select auth.uid()) and public.puede_operar_orden(orden_trabajo_id, empresa_id) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "evidencias_orden_update" on public.evidencias_orden for update to authenticated
  using (public.es_miembro(empresa_id) and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'))
  with check (public.es_miembro(empresa_id) and public.orden_pertenece_empresa(orden_trabajo_id, empresa_id) and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'));
create policy "evidencias_orden_delete" on public.evidencias_orden for delete to authenticated
  using (public.es_miembro(empresa_id) and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'trabajos'));

create policy "registros_tiempo_select" on public.registros_tiempo for select to authenticated
  using (public.es_miembro(empresa_id) and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'usuarios.ver') or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'tiempo'));
create policy "registros_tiempo_insert" on public.registros_tiempo for insert to authenticated
  with check (public.es_miembro(empresa_id) and usuario_id = (select auth.uid()) and (orden_trabajo_id is null or public.orden_pertenece_empresa(orden_trabajo_id, empresa_id)) and public.tiene_modulo(empresa_id, 'tiempo'));
create policy "registros_tiempo_update" on public.registros_tiempo for update to authenticated
  using (public.es_miembro(empresa_id) and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'tiempo'))
  with check (public.es_miembro(empresa_id) and (orden_trabajo_id is null or public.orden_pertenece_empresa(orden_trabajo_id, empresa_id)) and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'configuracion.editar')) and public.tiene_modulo(empresa_id, 'tiempo'));
create policy "registros_tiempo_delete" on public.registros_tiempo for delete to authenticated
  using (public.es_miembro(empresa_id) and public.tiene_permiso(empresa_id, 'configuracion.editar') and public.tiene_modulo(empresa_id, 'tiempo'));

create policy "bloqueos_modulo_select_admin_staff" on public.bloqueos_modulo for select to authenticated
  using (public.es_staff() or public.puede_editar_configuracion_empresa(empresa_id));

create policy "preferencias_usuario_select_own" on public.preferencias_usuario for select to authenticated
  using (usuario_id = (select auth.uid()));
create policy "preferencias_usuario_insert_own" on public.preferencias_usuario for insert to authenticated
  with check (usuario_id = (select auth.uid()));
create policy "preferencias_usuario_update_own" on public.preferencias_usuario for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));
create policy "preferencias_usuario_delete_own" on public.preferencias_usuario for delete to authenticated
  using (usuario_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 8. Catálogos oficiales de Producción (cero usuarios o tenants de prueba)
-- ---------------------------------------------------------------------
insert into public.planes (codigo, nombre, precio_mensual_centimos, precio_anual_centimos, moneda, usuarios_incluidos, orden, activo) values
  ('inicia',  'Inicia',  8900,  89000,  'PEN', 3,  1, true),
  ('crece',   'Crece',   18900, 189000, 'PEN', 8,  2, true),
  ('empresa', 'Empresa', 34900, 349000, 'PEN', 15, 3, true)
on conflict (codigo) do update
  set nombre = excluded.nombre,
      precio_mensual_centimos = excluded.precio_mensual_centimos,
      precio_anual_centimos = excluded.precio_anual_centimos,
      moneda = excluded.moneda,
      usuarios_incluidos = excluded.usuarios_incluidos,
      orden = excluded.orden,
      activo = excluded.activo;

insert into public.modulos (codigo, nombre, grupo, modelo, etapa, disponible, orden) values
  ('dashboard',           'Inicio',                'sin_grupo',     'comun',    1, true,  1),
  ('calendario',          'Calendario',            'sin_grupo',     'comun',    1, false, 2),
  ('clientes',            'Clientes',              'ventas',        'comun',    1, false, 3),
  ('cotizaciones',        'Cotizaciones',          'ventas',        'comun',    1, false, 4),
  ('contratos',           'Contratos',             'ventas',        'contrato', 3, false, 5),
  ('inventario',          'Inventario',            'operacion',     'comun',    2, false, 6),
  ('trabajos',            'Trabajos',              'operacion',     'comun',    1, false, 7),
  ('ocurrencias',         'Ocurrencias',           'operacion',     'comun',    3, false, 8),
  ('tiempo',              'Tiempo y asistencia',   'operacion',     'comun',    2, true,  9),
  ('calidad',             'Calidad',               'operacion',     'contrato', 3, false, 10),
  ('post_venta',          'Post venta',            'operacion',     'visita',   2, false, 11),
  ('cobranzas',           'Cobranzas',             'finanzas',      'comun',    1, false, 12),
  ('comprobantes',        'Comprobantes',          'finanzas',      'comun',    1, false, 13),
  ('liquidaciones',       'Liquidaciones',         'finanzas',      'comun',    1, false, 14),
  ('valorizaciones',      'Valorizaciones',        'finanzas',      'contrato', 3, false, 15),
  ('caja_bancos',         'Caja y bancos',         'finanzas',      'comun',    2, false, 16),
  ('rentabilidad',        'Rentabilidad',          'finanzas',      'comun',    2, false, 17),
  ('personal',            'Personal',              'equipo',        'comun',    1, false, 18),
  ('pagos_personal',      'Pagos al personal',     'equipo',        'comun',    2, false, 19),
  ('biblioteca_academia', 'Biblioteca y Academia', 'equipo',        'comun',    2, false, 20),
  ('marketing',           'Marketing',             'crecimiento',   'visita',   3, false, 21),
  ('sitio_web_reservas',  'Sitio web y reservas',  'crecimiento',   'visita',   3, false, 22),
  ('reportes',            'Reportes',              'reportes',      'comun',    2, false, 23),
  ('configuraciones',     'Configuraciones',       'configuracion', 'comun',    0, true,  99)
on conflict (codigo) do update
   set nombre = excluded.nombre, grupo = excluded.grupo, modelo = excluded.modelo,
       etapa = excluded.etapa, disponible = excluded.disponible, orden = excluded.orden;

insert into public.permisos (codigo, modulo_codigo, descripcion, con_alcance)
select m.codigo || '.ver', m.codigo, 'Entrar a ' || m.nombre, false
  from public.modulos m
 where m.codigo <> 'configuraciones'
on conflict (codigo) do update
   set modulo_codigo = excluded.modulo_codigo, descripcion = excluded.descripcion;

insert into public.permisos (codigo, modulo_codigo, descripcion, con_alcance) values
  ('configuracion.editar',    'configuraciones', 'Editar los datos y la configuración de la empresa', false),
  ('usuarios.ver',            'configuraciones', 'Ver a las personas de la empresa y sus perfiles', false),
  ('usuarios.editar',         'configuraciones', 'Invitar, cambiar perfiles y desactivar personas', false),
  ('auditoria.ver',           'configuraciones', 'Ver el historial de cambios', false),
  ('precios.ver',             'cotizaciones',    'Ver precios y cobros', false),
  ('cotizaciones.ver_montos', 'cotizaciones',    'Ver montos de cotizaciones', true),
  ('cotizaciones.editar',     'cotizaciones',    'Editar cotizaciones', true),
  ('cotizaciones.eliminar',   'cotizaciones',    'Enviar cotizaciones a la papelera', true),
  ('programacion.editar',     'calendario',      'Programar y reprogramar', true),
  ('servicios.validar',       'trabajos',        'Validar o devolver los servicios que cierran los técnicos', false),
  ('ordenes.ver_todas',       'trabajos',        'Ver todas las órdenes de trabajo de la empresa', false),
  ('clientes.editar',         'clientes',        'Crear y editar clientes', false),
  ('pagos.registrar',         'cobranzas',       'Ver y registrar pagos de clientes', true),
  ('datos.exportar',          'reportes',        'Descargar datos en Excel', false),
  ('costeo.ver',              'rentabilidad',    'Registrar costos y ver márgenes', true)
on conflict (codigo) do update
   set modulo_codigo = excluded.modulo_codigo, descripcion = excluded.descripcion, con_alcance = excluded.con_alcance;

with plan_matrix(plan_codigo, modulo_codigo) as (
  values
    ('inicia','dashboard'),('inicia','calendario'),('inicia','clientes'),('inicia','cotizaciones'),
    ('inicia','inventario'),('inicia','trabajos'),('inicia','ocurrencias'),('inicia','tiempo'),
    ('inicia','cobranzas'),('inicia','comprobantes'),('inicia','personal'),
    ('crece','dashboard'),('crece','calendario'),('crece','clientes'),('crece','cotizaciones'),('crece','contratos'),
    ('crece','inventario'),('crece','trabajos'),('crece','ocurrencias'),('crece','tiempo'),('crece','calidad'),('crece','post_venta'),
    ('crece','cobranzas'),('crece','comprobantes'),('crece','liquidaciones'),('crece','valorizaciones'),('crece','rentabilidad'),
    ('crece','personal'),('crece','pagos_personal'),('crece','biblioteca_academia'),('crece','reportes'),
    ('empresa','dashboard'),('empresa','calendario'),('empresa','clientes'),('empresa','cotizaciones'),('empresa','contratos'),
    ('empresa','inventario'),('empresa','trabajos'),('empresa','ocurrencias'),('empresa','tiempo'),('empresa','calidad'),('empresa','post_venta'),
    ('empresa','cobranzas'),('empresa','comprobantes'),('empresa','liquidaciones'),('empresa','valorizaciones'),('empresa','caja_bancos'),
    ('empresa','rentabilidad'),('empresa','personal'),('empresa','pagos_personal'),('empresa','biblioteca_academia'),
    ('empresa','marketing'),('empresa','sitio_web_reservas'),('empresa','reportes')
)
insert into public.plan_modulos (plan_id, modulo_codigo)
select p.id, m.modulo_codigo
  from plan_matrix m
  join public.planes p on p.codigo = m.plan_codigo
on conflict (plan_id, modulo_codigo) do nothing;

insert into public.perfiles (empresa_id, codigo, nombre, descripcion, recomendado_para, es_base)
select null, v.codigo, v.nombre, v.descripcion, v.recomendado_para, true
  from (values
    ('admin',             'Administrador',         'Ve y hace todo, incluida la configuración, las finanzas y los reportes.', null),
    ('supervisor',        'Supervisor',            'Como Ventas, y además valida los servicios que cierran los técnicos.', null),
    ('ventas',            'Ventas',                'Cotiza, atiende clientes, programa trabajos y hace seguimiento.', null),
    ('coordinador',       'Coordinador de agenda', 'Arma la agenda y las rutas. No cotiza ni ve finanzas.', null),
    ('contabilidad',      'Contabilidad',          'Cobranzas, comprobantes, rentabilidad y reportes, con el directorio de clientes.', null),
    ('postventa',         'Atención al cliente',   'Seguimiento, encuestas y reclamos, con clientes y calendario.', null),
    ('analista',          'Analista / Gerencia',   'Mira los resultados: reportes, finanzas y calendario. No cotiza ni configura.', null),
    ('tecnico',           'Técnico',               'Ve la agenda y los trabajos, sin precios ni cobros.', null),
    ('gerente_comercial', 'Gerente Comercial',     'Lidera el equipo de ventas, aprueba descuentos, revisa márgenes y gestiona el embudo comercial.', 'Jefes de ventas y gerentes comerciales')
  ) as v(codigo, nombre, descripcion, recomendado_para)
 where not exists (
   select 1 from public.perfiles p where p.empresa_id is null and lower(p.codigo) = v.codigo
 );

insert into public.perfil_permisos (perfil_id, permiso_codigo, alcance)
select p.id, x.codigo, case when x.con_alcance then 'todas' else null end
  from public.perfiles p
  cross join public.permisos x
 where p.empresa_id is null
   and p.codigo = 'admin'
on conflict (perfil_id, permiso_codigo) do nothing;

with presets(perfil, modulo) as (
  values
    ('supervisor','dashboard'),('supervisor','calendario'),('supervisor','clientes'),('supervisor','inventario'),
    ('supervisor','trabajos'),('supervisor','tiempo'),('supervisor','post_venta'),('supervisor','personal'),
    ('supervisor','biblioteca_academia'),
    ('ventas','calendario'),('ventas','clientes'),('ventas','cotizaciones'),('ventas','trabajos'),
    ('ventas','post_venta'),('ventas','biblioteca_academia'),
    ('coordinador','dashboard'),('coordinador','calendario'),('coordinador','clientes'),('coordinador','inventario'),
    ('coordinador','trabajos'),('coordinador','tiempo'),('coordinador','post_venta'),('coordinador','personal'),
    ('coordinador','biblioteca_academia'),
    ('contabilidad','dashboard'),('contabilidad','clientes'),('contabilidad','cotizaciones'),
    ('contabilidad','cobranzas'),('contabilidad','comprobantes'),('contabilidad','liquidaciones'),
    ('contabilidad','caja_bancos'),('contabilidad','rentabilidad'),('contabilidad','pagos_personal'),('contabilidad','reportes'),
    ('postventa','calendario'),('postventa','clientes'),('postventa','trabajos'),
    ('postventa','post_venta'),('postventa','biblioteca_academia'),
    ('analista','dashboard'),('analista','calendario'),('analista','clientes'),('analista','cotizaciones'),
    ('analista','inventario'),('analista','trabajos'),('analista','tiempo'),('analista','cobranzas'),
    ('analista','comprobantes'),('analista','liquidaciones'),('analista','caja_bancos'),('analista','rentabilidad'),
    ('analista','reportes'),
    ('tecnico','calendario'),('tecnico','inventario'),('tecnico','trabajos'),('tecnico','tiempo'),
    ('tecnico','biblioteca_academia'),
    ('gerente_comercial','dashboard'),('gerente_comercial','calendario'),('gerente_comercial','clientes'),
    ('gerente_comercial','cotizaciones'),('gerente_comercial','trabajos'),('gerente_comercial','post_venta'),
    ('gerente_comercial','marketing'),('gerente_comercial','sitio_web_reservas'),('gerente_comercial','reportes')
)
insert into public.perfil_permisos (perfil_id, permiso_codigo)
select p.id, a.modulo || '.ver'
  from presets a
  join public.perfiles p on p.empresa_id is null and p.codigo = a.perfil
  join public.permisos pm on pm.codigo = a.modulo || '.ver'
on conflict (perfil_id, permiso_codigo) do nothing;

insert into public.perfil_permisos (perfil_id, permiso_codigo)
select p.id, 'precios.ver'
  from public.perfiles p
  join public.permisos pm on pm.codigo = 'precios.ver'
 where p.empresa_id is null
   and p.codigo in ('supervisor','ventas','coordinador','contabilidad','postventa','analista','gerente_comercial')
on conflict (perfil_id, permiso_codigo) do nothing;

insert into public.perfil_permisos (perfil_id, permiso_codigo)
select p.id, 'servicios.validar'
  from public.perfiles p
  join public.permisos pm on pm.codigo = 'servicios.validar'
 where p.empresa_id is null
   and p.codigo = 'supervisor'
on conflict (perfil_id, permiso_codigo) do nothing;

update public.perfiles p
   set configuracion = jsonb_set(
         coalesce(p.configuracion, '{}'::jsonb),
         '{modulos}',
         coalesce(
           (
             select jsonb_agg(m.codigo order by m.orden)
               from public.perfil_permisos pp
               join public.permisos pm on pm.codigo = pp.permiso_codigo
               join public.modulos m on m.codigo = pm.modulo_codigo
              where pp.perfil_id = p.id
                and pp.permiso_codigo = m.codigo || '.ver'
                and coalesce(pp.alcance, 'todas') <> 'ninguna'
                and m.codigo <> 'configuraciones'
           ),
           '[]'::jsonb
         ),
         true
       )
 where p.empresa_id is null;

-- ---------------------------------------------------------------------
-- 9. Triggers de auditoría (23 tablas auditables; excluye intentos_ingreso y auditoria)
-- ---------------------------------------------------------------------
do $$
declare
  v_tabla text;
  v_tablas text[] := array[
    'planes', 'modulos', 'plan_modulos', 'permisos', 'staff_plataforma',
    'usuarios', 'cuentas', 'suscripciones', 'empresas', 'empresa_configuracion',
    'perfiles', 'perfil_permisos', 'membresias', 'invitaciones',
    'solicitudes_salida', 'casos_soporte', 'clientes', 'ordenes_trabajo',
    'plantillas_formulario', 'respuestas_formulario', 'evidencias_orden',
    'registros_tiempo', 'verificaciones'
  ];
begin
  foreach v_tabla in array v_tablas loop
    execute format(
      'create trigger auditar after insert or update or delete on public.%I for each row execute function public.auditar();',
      v_tabla
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 10. Supabase Storage: Buckets oficiales y políticas RLS
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('brand-assets',     'brand-assets',     true,  5242880,  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
  ('evidencias-campo', 'evidencias-campo', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "brand_assets_select" on storage.objects;
create policy "brand_assets_select"
  on storage.objects for select to public
  using (bucket_id = 'brand-assets');

drop policy if exists "brand_assets_insert" on storage.objects;
create policy "brand_assets_insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'brand-assets'
    and public.puede_editar_configuracion_empresa(
      case
        when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then ((storage.foldername(name))[1])::uuid
        else null
      end
    )
  );

drop policy if exists "brand_assets_update" on storage.objects;
create policy "brand_assets_update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'brand-assets'
    and public.puede_editar_configuracion_empresa(
      case
        when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then ((storage.foldername(name))[1])::uuid
        else null
      end
    )
  )
  with check (
    bucket_id = 'brand-assets'
    and public.puede_editar_configuracion_empresa(
      case
        when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then ((storage.foldername(name))[1])::uuid
        else null
      end
    )
  );

drop policy if exists "brand_assets_delete" on storage.objects;
create policy "brand_assets_delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'brand-assets'
    and public.puede_editar_configuracion_empresa(
      case
        when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then ((storage.foldername(name))[1])::uuid
        else null
      end
    )
  );

drop policy if exists "evidencias_campo_select" on storage.objects;
create policy "evidencias_campo_select"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'evidencias-campo'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.es_miembro(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "evidencias_campo_insert" on storage.objects;
create policy "evidencias_campo_insert"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'evidencias-campo'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.es_miembro(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "evidencias_campo_update" on storage.objects;
create policy "evidencias_campo_update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'evidencias-campo'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.es_miembro(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'evidencias-campo'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.es_miembro(((storage.foldername(name))[1])::uuid)
  );

drop policy if exists "evidencias_campo_delete" on storage.objects;
create policy "evidencias_campo_delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'evidencias-campo'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.es_miembro(((storage.foldername(name))[1])::uuid)
  );

commit;
