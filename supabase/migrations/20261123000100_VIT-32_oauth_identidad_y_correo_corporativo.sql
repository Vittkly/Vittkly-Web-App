-- =====================================================================
-- Migración: 20261123000100_VIT-32_oauth_identidad_y_correo_corporativo.sql
-- Historia: VIT-32 · OAuth Google/Microsoft, completado de identidad,
--           activación de invitaciones OAuth y correo corporativo por empresa
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Columna correo_corporativo en public.membresias (aislada por empresa/RLS)
-- ---------------------------------------------------------------------
alter table public.membresias
  add column if not exists correo_corporativo text;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'membresias_correo_corporativo_check'
       and conrelid = 'public.membresias'::regclass
  ) then
    alter table public.membresias
      add constraint membresias_correo_corporativo_check
      check (
        correo_corporativo is null
        or correo_corporativo ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
      );
  end if;
end $$;

comment on column public.membresias.correo_corporativo is
  'Correo institucional o secundario asignado exclusivamente para esta empresa (aislado por RLS de membresias). El inicio de sesión usa el correo principal de public.usuarios.';

-- ---------------------------------------------------------------------
-- 2. Índices de búsqueda rápida para onboarding OAuth e invitaciones
-- ---------------------------------------------------------------------
create index if not exists usuarios_correo_lower_idx
  on public.usuarios (lower(btrim(correo)))
  where correo is not null;

create index if not exists invitaciones_pendiente_correo_lower_idx
  on public.invitaciones (lower(btrim(correo)))
  where estado = 'pendiente' and correo is not null;

create index if not exists invitaciones_pendiente_doc_lookup_idx
  on public.invitaciones (tipo_documento, upper(btrim(numero_documento)))
  where estado = 'pendiente'
    and tipo_documento is not null
    and numero_documento is not null;

-- ---------------------------------------------------------------------
-- 3. Actualizar crear_invitacion_empresa():
--    Las cuentas OAuth incompletas (sin documento, sin membresías y sin cuentas)
--    NO deben bloquear nuevas invitaciones por correo o celular.
-- ---------------------------------------------------------------------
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

  -- Expirar pendientes vencidas antes de validar unicidad
  update public.invitaciones
     set estado = 'vencida'
   where empresa_id = p_empresa_id
     and estado = 'pendiente'
     and vence_en < now();

  -- Derivar autoritativamente en servidor si el documento pertenece a una cuenta global
  select u.id,
         u.nombre,
         u.nombres,
         u.apellidos,
         lower(btrim(u.correo)) as correo,
         u.celular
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
           or (
             i.tipo_documento = v_tipo
             and upper(btrim(coalesce(i.numero_documento, ''))) = v_numero
           )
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
      empresa_id,
      tipo,
      usuario_id,
      tipo_documento,
      numero_documento,
      nombres,
      apellidos,
      correo,
      celular,
      datos_enmascarados,
      perfil_id,
      cargo,
      acceso_web,
      acceso_app,
      codigo_hash,
      token_hash,
      estado,
      creado_por
    )
    values (
      p_empresa_id,
      'cuenta_existente',
      v_usuario.id,
      v_tipo,
      null,
      v_mask_nombre,
      null,
      null,
      null,
      v_datos_enmascarados,
      v_perfil_id,
      v_cargo,
      coalesce(p_acceso_web, false),
      coalesce(p_acceso_app, true),
      v_token_hash,
      v_token_hash,
      'pendiente',
      v_actor_id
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

  -- Flujo nueva_cuenta: validación estricta + bloqueo por colisión con cuentas completas/activas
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

  -- Ignorar cuentas OAuth incompletas (sin documento, sin membresías y sin cuentas)
  select u.id
    into v_colision_id
    from public.usuarios u
   where (
           lower(btrim(coalesce(u.correo, ''))) = v_correo
           or (u.celular is not null and btrim(u.celular) = v_celular)
         )
     and (
           (u.tipo_documento is not null and nullif(btrim(coalesce(u.numero_documento, '')), '') is not null)
           or exists (select 1 from public.membresias m where m.usuario_id = u.id)
           or exists (select 1 from public.cuentas c where c.propietario_id = u.id and c.eliminado_en is null)
         )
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
         (
           i.tipo_documento = v_tipo
           and upper(btrim(coalesce(i.numero_documento, ''))) = v_numero
         )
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
    empresa_id,
    tipo,
    usuario_id,
    tipo_documento,
    numero_documento,
    nombres,
    apellidos,
    correo,
    celular,
    datos_enmascarados,
    perfil_id,
    cargo,
    acceso_web,
    acceso_app,
    codigo_hash,
    token_hash,
    estado,
    creado_por
  )
  values (
    p_empresa_id,
    'nueva_cuenta',
    null,
    v_tipo,
    v_numero,
    v_nombres,
    v_apellidos,
    v_correo,
    v_celular,
    v_datos_enmascarados,
    v_perfil_id,
    v_cargo,
    coalesce(p_acceso_web, false),
    coalesce(p_acceso_app, true),
    v_token_hash,
    v_token_hash,
    'pendiente',
    v_actor_id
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

revoke all on function public.crear_invitacion_empresa(
  uuid, text, text, uuid, boolean, boolean, text, text, text, text, text, text
) from public, anon;

grant execute on function public.crear_invitacion_empresa(
  uuid, text, text, uuid, boolean, boolean, text, text, text, text, text, text
) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. Actualizar mis_accesos():
--    Expone correo_corporativo por empresa, estado perfil_completo del usuario
--    y metadata segura de invitaciones (tipo y correo_invitacion en nueva_cuenta).
-- ---------------------------------------------------------------------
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
  v_nombres          text;
  v_apellidos        text;
  v_tipo_doc         text;
  v_num_doc          text;
  v_perfil_completo  boolean;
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
         u.nombres,
         u.apellidos,
         u.tipo_documento,
         u.numero_documento,
         lower(u.correo),
         u.celular,
         u.ultima_empresa_id,
         u.prueba_usada_en
    into v_nombre, v_nombres, v_apellidos, v_tipo_doc, v_num_doc, v_correo, v_celular, v_ultima_empresa, v_prueba_usada_en
    from public.usuarios u
   where u.id = v_uid;

  v_perfil_completo := (
    v_tipo_doc is not null
    and nullif(btrim(coalesce(v_num_doc, '')), '') is not null
  );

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
        'acceso_app', m.acceso_app,
        'correo_corporativo', m.correo_corporativo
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
        'correo_corporativo', m.correo_corporativo,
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
        'tipo', i.tipo,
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
        'correo_invitacion', case
          when i.tipo = 'nueva_cuenta' then nullif(lower(btrim(i.correo)), '')
          else null
        end,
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
              (v_correo is not null and lower(btrim(i.correo)) = v_correo)
              or (v_celular is not null and i.celular = v_celular)
            )
          )
        )
    ) sub;

  return jsonb_build_object(
    'usuario', jsonb_build_object(
      'id', v_uid,
      'nombre', coalesce(nullif(btrim(v_nombre), ''), v_correo, 'Usuario'),
      'nombres', v_nombres,
      'apellidos', v_apellidos,
      'tipo_documento', v_tipo_doc,
      'numero_documento', v_num_doc,
      'correo', v_correo,
      'celular', v_celular,
      'perfil_completo', v_perfil_completo,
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

revoke all on function public.mis_accesos() from public, anon;
grant execute on function public.mis_accesos() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Actualizar responder_invitacion():
--    Guarda correo_corporativo en membresias si difiere del correo principal
--    y nunca sobrescribe los datos globales ya confirmados del usuario.
-- ---------------------------------------------------------------------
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
  v_uid                uuid := auth.uid();
  v_correo             text;
  v_celular            text;
  v_inv                public.invitaciones;
  v_inv_correo         text;
  v_correo_corporativo text;
begin
  if v_uid is null then
    raise exception 'Hay que iniciar sesión para responder una invitación';
  end if;

  select nullif(lower(btrim(u.correo)), ''), u.celular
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
           (v_correo is not null and lower(btrim(i.correo)) = v_correo)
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
    v_inv_correo := nullif(lower(btrim(coalesce(v_inv.correo, ''))), '');
    v_correo_corporativo := case
      when v_inv_correo is not null and (v_correo is null or v_inv_correo <> v_correo)
        then v_inv_correo
      else null
    end;

    insert into public.membresias (
      empresa_id,
      usuario_id,
      perfil_id,
      acceso_web,
      acceso_app,
      cargo,
      correo_corporativo,
      estado,
      activo,
      desde,
      invitacion_id,
      invitado_por,
      creado_por
    )
    values (
      v_inv.empresa_id,
      v_uid,
      v_inv.perfil_id,
      v_inv.acceso_web,
      v_inv.acceso_app,
      v_inv.cargo,
      v_correo_corporativo,
      'activa',
      true,
      now(),
      v_inv.id,
      v_inv.creado_por,
      v_uid
    )
    on conflict (empresa_id, usuario_id)
    do update set
      perfil_id = excluded.perfil_id,
      acceso_web = excluded.acceso_web,
      acceso_app = excluded.acceso_app,
      cargo = coalesce(excluded.cargo, public.membresias.cargo),
      correo_corporativo = coalesce(excluded.correo_corporativo, public.membresias.correo_corporativo),
      estado = 'activa',
      activo = true,
      desde = case
        when public.membresias.estado = 'desvinculada' then now()
        else coalesce(public.membresias.desde, public.membresias.creado_en, now())
      end,
      desvinculada_en = null,
      invitacion_id = excluded.invitacion_id;

    -- Backfill de identidad documental solo si la invitación fue de nueva cuenta y el usuario aún no la tiene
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
       set estado = 'aceptada',
           usuario_id = coalesce(usuario_id, v_uid),
           respondida_en = now(),
           usada_en = now(),
           usada_por = v_uid
     where id = v_inv.id;

    return jsonb_build_object(
      'empresa_id', v_inv.empresa_id,
      'acceso_web', v_inv.acceso_web,
      'aceptada', true,
      'correo_corporativo', v_correo_corporativo
    );
  else
    update public.invitaciones
       set estado = 'rechazada',
           motivo_rechazo = nullif(btrim(p_motivo), ''),
           respondida_en = now()
     where id = v_inv.id;

    return jsonb_build_object(
      'empresa_id', v_inv.empresa_id,
      'aceptada', false
    );
  end if;
end;
$$;

revoke all on function public.responder_invitacion(uuid, boolean, text) from public, anon;
grant execute on function public.responder_invitacion(uuid, boolean, text) to authenticated;

-- Reafirmar RLS estricto en membresias
alter table public.membresias enable row level security;
alter table public.membresias force row level security;

commit;
