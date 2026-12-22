-- =============================================================================
-- Migración: 20261207000100_VIT-43_modulos_plan_prueba_y_bloqueos.sql
-- Historia: VIT-43 (incluye remediación QA/seguridad)
-- Propósito:
--   1. Actualizar public.tiene_modulo() para desbloquear los 19 módulos durante
--      el período de prueba activa (estado = 'prueba' y prueba_hasta vigente).
--   2. Crear helper public.puede_gestionar_plan_empresa(p_empresa_id) y
--      endurecer public.cambiar_plan_empresa().
--   3. Crear tabla public.bloqueos_modulo con RLS estricto (ENABLE + FORCE),
--      solo SELECT directo (INSERT exclusivo vía RPC SECURITY DEFINER) y
--      deduplicación de 15 minutos en public.registrar_bloqueo_modulo().
--   4. Aplicar public.tiene_modulo(empresa_id, '<modulo>') en las 24 políticas
--      RLS operativas de clientes, ordenes_trabajo, plantillas_formulario,
--      respuestas_formulario, evidencias_orden y registros_tiempo.
--   5. Actualizar public.guardar_perfil_empresa() para usar public.tiene_modulo().
--   6. Sincronizar catálogo public.planes con tarifas y usuarios incluidos.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Actualizar public.tiene_modulo(p_empresa_id uuid, p_modulo text)
-- -----------------------------------------------------------------------------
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

revoke all on function public.tiene_modulo(uuid, text) from public, anon;
grant execute on function public.tiene_modulo(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Helper public.puede_gestionar_plan_empresa(p_empresa_id uuid)
-- -----------------------------------------------------------------------------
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

revoke all on function public.puede_gestionar_plan_empresa(uuid) from public, anon;
grant execute on function public.puede_gestionar_plan_empresa(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Tabla public.bloqueos_modulo + índices + RLS estricto (solo SELECT)
-- -----------------------------------------------------------------------------
create table if not exists public.bloqueos_modulo (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  usuario_id     uuid not null references public.usuarios(id) on delete cascade,
  perfil_id      uuid references public.perfiles(id) on delete set null,
  modulo_codigo  text not null references public.modulos(codigo) on delete cascade,
  creado_en      timestamptz not null default now()
);

comment on table public.bloqueos_modulo is
  'Registro de intentos de acceso a módulos bloqueados por el plan de la empresa.';

create index if not exists bloqueos_modulo_empresa_creado_idx
  on public.bloqueos_modulo (empresa_id, creado_en desc);

create index if not exists bloqueos_modulo_usuario_idx
  on public.bloqueos_modulo (usuario_id);

create index if not exists bloqueos_modulo_dedupe_idx
  on public.bloqueos_modulo (empresa_id, usuario_id, modulo_codigo, creado_en desc);

alter table public.bloqueos_modulo enable row level security;
alter table public.bloqueos_modulo force row level security;

revoke all on public.bloqueos_modulo from public, anon, authenticated;
grant select on public.bloqueos_modulo to authenticated;
grant all on public.bloqueos_modulo to service_role;

drop policy if exists "bloqueos_modulo_select_admin_staff" on public.bloqueos_modulo;
create policy "bloqueos_modulo_select_admin_staff"
  on public.bloqueos_modulo
  for select
  to authenticated
  using (
    public.es_staff()
    or public.puede_editar_configuracion_empresa(empresa_id)
  );

drop policy if exists "bloqueos_modulo_insert_miembro" on public.bloqueos_modulo;

-- -----------------------------------------------------------------------------
-- 4. RPC public.registrar_bloqueo_modulo (dedupe 15 min + valida tiene_modulo)
-- -----------------------------------------------------------------------------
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

revoke all on function public.registrar_bloqueo_modulo(uuid, text) from public, anon;
grant execute on function public.registrar_bloqueo_modulo(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. RPC public.cambiar_plan_empresa (hardening de estado, permisos, seats, cupón)
-- -----------------------------------------------------------------------------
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

revoke all on function public.cambiar_plan_empresa(uuid, text, text, text) from public, anon;
grant execute on function public.cambiar_plan_empresa(uuid, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Sincronizar catálogo public.planes
-- -----------------------------------------------------------------------------
insert into public.planes (codigo, nombre, precio_mensual_centimos, precio_anual_centimos, moneda, usuarios_incluidos, orden, activo)
values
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

-- -----------------------------------------------------------------------------
-- 7. Actualizar public.guardar_perfil_empresa() para usar public.tiene_modulo()
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 8. Políticas RLS operativas (24 políticas en 6 tablas con tiene_modulo)
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.clientes') is not null then
    alter table public.clientes enable row level security;
    alter table public.clientes force row level security;

    drop policy if exists "clientes_select" on public.clientes;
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

    drop policy if exists "clientes_insert" on public.clientes;
    create policy "clientes_insert" on public.clientes for insert to authenticated
      with check (
        public.es_miembro(empresa_id)
        and (public.tiene_permiso(empresa_id, 'clientes.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'clientes')
      );

    drop policy if exists "clientes_update" on public.clientes;
    create policy "clientes_update" on public.clientes for update to authenticated
      using (
        public.es_miembro(empresa_id)
        and (public.tiene_permiso(empresa_id, 'clientes.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'clientes')
      )
      with check (
        public.es_miembro(empresa_id)
        and (public.tiene_permiso(empresa_id, 'clientes.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'clientes')
      );

    drop policy if exists "clientes_delete" on public.clientes;
    create policy "clientes_delete" on public.clientes for delete to authenticated
      using (
        public.es_miembro(empresa_id)
        and (public.tiene_permiso(empresa_id, 'clientes.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'clientes')
      );
  end if;

  if to_regclass('public.ordenes_trabajo') is not null then
    alter table public.ordenes_trabajo enable row level security;
    alter table public.ordenes_trabajo force row level security;

    drop policy if exists "ordenes_trabajo_select" on public.ordenes_trabajo;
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

    drop policy if exists "ordenes_trabajo_insert" on public.ordenes_trabajo;
    create policy "ordenes_trabajo_insert" on public.ordenes_trabajo for insert to authenticated
      with check (
        public.es_miembro(empresa_id)
        and public.cliente_pertenece_empresa(cliente_id, empresa_id)
        and (public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "ordenes_trabajo_update" on public.ordenes_trabajo;
    create policy "ordenes_trabajo_update" on public.ordenes_trabajo for update to authenticated
      using (
        public.es_miembro(empresa_id)
        and (tecnico_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'pagos.registrar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      )
      with check (
        public.es_miembro(empresa_id)
        and public.cliente_pertenece_empresa(cliente_id, empresa_id)
        and (tecnico_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'pagos.registrar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "ordenes_trabajo_delete" on public.ordenes_trabajo;
    create policy "ordenes_trabajo_delete" on public.ordenes_trabajo for delete to authenticated
      using (
        public.es_miembro(empresa_id)
        and (public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );
  end if;

  if to_regclass('public.plantillas_formulario') is not null then
    alter table public.plantillas_formulario enable row level security;
    alter table public.plantillas_formulario force row level security;

    drop policy if exists "plantillas_formulario_select" on public.plantillas_formulario;
    create policy "plantillas_formulario_select" on public.plantillas_formulario for select to authenticated
      using (
        public.es_miembro(empresa_id)
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "plantillas_formulario_insert" on public.plantillas_formulario;
    create policy "plantillas_formulario_insert" on public.plantillas_formulario for insert to authenticated
      with check (
        public.es_miembro(empresa_id)
        and (public.tiene_permiso(empresa_id, 'configuracion.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "plantillas_formulario_update" on public.plantillas_formulario;
    create policy "plantillas_formulario_update" on public.plantillas_formulario for update to authenticated
      using (
        public.es_miembro(empresa_id)
        and (public.tiene_permiso(empresa_id, 'configuracion.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      )
      with check (
        public.es_miembro(empresa_id)
        and (public.tiene_permiso(empresa_id, 'configuracion.editar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'servicios.validar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "plantillas_formulario_delete" on public.plantillas_formulario;
    create policy "plantillas_formulario_delete" on public.plantillas_formulario for delete to authenticated
      using (
        public.es_miembro(empresa_id)
        and (public.tiene_permiso(empresa_id, 'configuracion.editar') or public.tiene_permiso(empresa_id, 'programacion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );
  end if;

  if to_regclass('public.respuestas_formulario') is not null then
    alter table public.respuestas_formulario enable row level security;
    alter table public.respuestas_formulario force row level security;

    drop policy if exists "respuestas_formulario_select" on public.respuestas_formulario;
    create policy "respuestas_formulario_select" on public.respuestas_formulario for select to authenticated
      using (
        public.es_miembro(empresa_id)
        and (usuario_id = (select auth.uid()) or public.puede_operar_orden(orden_trabajo_id, empresa_id) or public.tiene_permiso(empresa_id, 'ordenes.ver_todas'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "respuestas_formulario_insert" on public.respuestas_formulario;
    create policy "respuestas_formulario_insert" on public.respuestas_formulario for insert to authenticated
      with check (
        public.es_miembro(empresa_id)
        and usuario_id = (select auth.uid())
        and public.puede_operar_orden(orden_trabajo_id, empresa_id)
        and (plantilla_id is null or public.plantilla_pertenece_empresa(plantilla_id, empresa_id))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "respuestas_formulario_update" on public.respuestas_formulario;
    create policy "respuestas_formulario_update" on public.respuestas_formulario for update to authenticated
      using (
        public.es_miembro(empresa_id)
        and public.puede_operar_orden(orden_trabajo_id, empresa_id)
        and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      )
      with check (
        public.es_miembro(empresa_id)
        and public.puede_operar_orden(orden_trabajo_id, empresa_id)
        and (plantilla_id is null or public.plantilla_pertenece_empresa(plantilla_id, empresa_id))
        and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "respuestas_formulario_delete" on public.respuestas_formulario;
    create policy "respuestas_formulario_delete" on public.respuestas_formulario for delete to authenticated
      using (
        public.es_miembro(empresa_id)
        and public.tiene_permiso(empresa_id, 'configuracion.editar')
        and public.tiene_modulo(empresa_id, 'trabajos')
      );
  end if;

  if to_regclass('public.evidencias_orden') is not null then
    alter table public.evidencias_orden enable row level security;
    alter table public.evidencias_orden force row level security;

    drop policy if exists "evidencias_orden_select" on public.evidencias_orden;
    create policy "evidencias_orden_select" on public.evidencias_orden for select to authenticated
      using (
        public.es_miembro(empresa_id)
        and (usuario_id = (select auth.uid()) or public.puede_operar_orden(orden_trabajo_id, empresa_id) or public.tiene_permiso(empresa_id, 'ordenes.ver_todas'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "evidencias_orden_insert" on public.evidencias_orden;
    create policy "evidencias_orden_insert" on public.evidencias_orden for insert to authenticated
      with check (
        public.es_miembro(empresa_id)
        and usuario_id = (select auth.uid())
        and public.puede_operar_orden(orden_trabajo_id, empresa_id)
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "evidencias_orden_update" on public.evidencias_orden;
    create policy "evidencias_orden_update" on public.evidencias_orden for update to authenticated
      using (
        public.es_miembro(empresa_id)
        and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      )
      with check (
        public.es_miembro(empresa_id)
        and public.orden_pertenece_empresa(orden_trabajo_id, empresa_id)
        and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );

    drop policy if exists "evidencias_orden_delete" on public.evidencias_orden;
    create policy "evidencias_orden_delete" on public.evidencias_orden for delete to authenticated
      using (
        public.es_miembro(empresa_id)
        and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'trabajos')
      );
  end if;

  if to_regclass('public.registros_tiempo') is not null then
    alter table public.registros_tiempo enable row level security;
    alter table public.registros_tiempo force row level security;

    drop policy if exists "registros_tiempo_select" on public.registros_tiempo;
    create policy "registros_tiempo_select" on public.registros_tiempo for select to authenticated
      using (
        public.es_miembro(empresa_id)
        and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'usuarios.ver') or public.tiene_permiso(empresa_id, 'servicios.validar') or public.tiene_permiso(empresa_id, 'programacion.editar') or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'tiempo')
      );

    drop policy if exists "registros_tiempo_insert" on public.registros_tiempo;
    create policy "registros_tiempo_insert" on public.registros_tiempo for insert to authenticated
      with check (
        public.es_miembro(empresa_id)
        and usuario_id = (select auth.uid())
        and (orden_trabajo_id is null or public.orden_pertenece_empresa(orden_trabajo_id, empresa_id))
        and public.tiene_modulo(empresa_id, 'tiempo')
      );

    drop policy if exists "registros_tiempo_update" on public.registros_tiempo;
    create policy "registros_tiempo_update" on public.registros_tiempo for update to authenticated
      using (
        public.es_miembro(empresa_id)
        and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'tiempo')
      )
      with check (
        public.es_miembro(empresa_id)
        and (orden_trabajo_id is null or public.orden_pertenece_empresa(orden_trabajo_id, empresa_id))
        and (usuario_id = (select auth.uid()) or public.tiene_permiso(empresa_id, 'configuracion.editar'))
        and public.tiene_modulo(empresa_id, 'tiempo')
      );

    drop policy if exists "registros_tiempo_delete" on public.registros_tiempo;
    create policy "registros_tiempo_delete" on public.registros_tiempo for delete to authenticated
      using (
        public.es_miembro(empresa_id)
        and public.tiene_permiso(empresa_id, 'configuracion.editar')
        and public.tiene_modulo(empresa_id, 'tiempo')
      );
  end if;
end $$;

commit;
