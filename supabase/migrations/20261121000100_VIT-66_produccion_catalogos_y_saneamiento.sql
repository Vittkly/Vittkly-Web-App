-- =====================================================================
-- Migración: 20261121000100_VIT-66_produccion_catalogos_y_saneamiento.sql
-- Propósito: Habilitar la cadena completa de `supabase/migrations/` para
--            inicializar una base de datos limpia de PRODUCCIÓN sin
--            depender de `supabase/seed.sql` (que incluye datos de prueba).
--
-- Incluye de forma idempotente:
--   1. Catálogo oficial de planes (`inicia`, `crece`, `empresa`).
--   2. Re-sincronización de los 19 módulos + `configuraciones`, 34 permisos
--      y matriz `plan_modulos` (10 / 16 / 19).
--   3. Las 9 plantillas globales de `perfiles` (`empresa_id IS NULL`),
--      sus `perfil_permisos` y `configuracion->'modulos'`.
--   4. Eliminación de la sobrecarga legada `crear_cuenta_y_empresa(text, text, text)`
--      para evitar ambigüedad RPC en PostgREST.
--   5. Saneamiento de políticas duplicadas en `public.usuarios` e índices FK.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Catálogo oficial de Planes
-- ---------------------------------------------------------------------
insert into public.planes (codigo, nombre, usuarios_incluidos, orden, activo) values
  ('inicia',  'Inicia',  2,  1, true),
  ('crece',   'Crece',   5,  2, true),
  ('empresa', 'Empresa', 15, 3, true)
on conflict (codigo) do nothing;

-- Garantizar matriz oficial de módulos por plan (Inicia 10 / Crece 16 / Empresa 19)
-- (En instalaciones limpias VIT-64 corrió antes de que existieran filas en public.planes)
with plan_matrix(plan_codigo, modulo_codigo) as (
  values
    -- Plan Inicia (10)
    ('inicia','dashboard'),('inicia','calendario'),('inicia','clientes'),('inicia','cotizaciones'),
    ('inicia','inventario'),('inicia','trabajos'),('inicia','tiempo'),
    ('inicia','cobranzas'),('inicia','comprobantes'),('inicia','personal'),
    -- Plan Crece (16)
    ('crece','dashboard'),('crece','calendario'),('crece','clientes'),('crece','cotizaciones'),
    ('crece','inventario'),('crece','trabajos'),('crece','tiempo'),('crece','post_venta'),
    ('crece','cobranzas'),('crece','comprobantes'),('crece','liquidaciones'),('crece','rentabilidad'),
    ('crece','personal'),('crece','pagos_personal'),('crece','biblioteca_academia'),('crece','reportes'),
    -- Plan Empresa (19)
    ('empresa','dashboard'),('empresa','calendario'),('empresa','clientes'),('empresa','cotizaciones'),
    ('empresa','inventario'),('empresa','trabajos'),('empresa','tiempo'),('empresa','post_venta'),
    ('empresa','cobranzas'),('empresa','comprobantes'),('empresa','liquidaciones'),('empresa','caja_bancos'),
    ('empresa','rentabilidad'),('empresa','personal'),('empresa','pagos_personal'),('empresa','biblioteca_academia'),
    ('empresa','marketing'),('empresa','sitio_web_reservas'),('empresa','reportes')
)
insert into public.plan_modulos (plan_id, modulo_codigo)
select p.id, m.modulo_codigo
  from plan_matrix m
  join public.planes p on p.codigo = m.plan_codigo
  join public.modulos md on md.codigo = m.modulo_codigo
on conflict (plan_id, modulo_codigo) do nothing;

-- ---------------------------------------------------------------------
-- 2. Plantillas globales oficiales de perfiles (9 perfiles base)
-- ---------------------------------------------------------------------
do $$
begin
  perform set_config('app.omitir_auditoria_perfil_permisos', 'true', true);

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

  -- Administrador global: todos los permisos del catálogo (alcance 'todas' cuando aplica)
  insert into public.perfil_permisos (perfil_id, permiso_codigo, alcance)
  select p.id, x.codigo, case when x.con_alcance then 'todas' else null end
    from public.perfiles p
    cross join public.permisos x
   where p.empresa_id is null
     and p.codigo = 'admin'
  on conflict (perfil_id, permiso_codigo) do nothing;

  -- Permisos <modulo>.ver para los demás perfiles base globales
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

  -- Sincronizar configuracion->'modulos' solo en plantillas globales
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

  perform set_config('app.omitir_auditoria_perfil_permisos', 'false', true);
end $$;

-- ---------------------------------------------------------------------
-- 3. Eliminar sobrecarga legada 3-args de crear_cuenta_y_empresa(...)
-- ---------------------------------------------------------------------
drop function if exists public.crear_cuenta_y_empresa(text, text, text);

-- ---------------------------------------------------------------------
-- 4. Aislamiento estricto de identidad en public.usuarios (sin duplicados)
-- ---------------------------------------------------------------------
alter table public.usuarios enable row level security;
alter table public.usuarios force row level security;

drop policy if exists "ver mi usuario" on public.usuarios;
drop policy if exists "editar mi usuario" on public.usuarios;
drop policy if exists "admin empresa ve usuarios de su empresa" on public.usuarios;
drop policy if exists "admin empresa edita datos basicos de usuarios" on public.usuarios;
drop policy if exists "usuarios_select_propio" on public.usuarios;
drop policy if exists "usuarios_select_companeros_empresa" on public.usuarios;
drop policy if exists "usuarios_insert_propio" on public.usuarios;
drop policy if exists "usuarios_update_propio" on public.usuarios;

create policy "usuarios_select_propio"
  on public.usuarios
  for select
  to authenticated
  using (id = (select auth.uid()));

create policy "usuarios_select_companeros_empresa"
  on public.usuarios
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.membresias m_target
        join public.membresias m_actor
          on m_actor.empresa_id = m_target.empresa_id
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

create policy "usuarios_insert_propio"
  on public.usuarios
  for insert
  to authenticated
  with check (id = (select auth.uid()));

create policy "usuarios_update_propio"
  on public.usuarios
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 5. Índices en llaves foráneas frecuentes para rendimiento RLS/JOIN
-- ---------------------------------------------------------------------
create index if not exists cuentas_propietario_idx
  on public.cuentas (propietario_id);

create index if not exists suscripciones_plan_idx
  on public.suscripciones (plan_id);

create index if not exists invitaciones_usuario_idx
  on public.invitaciones (usuario_id)
  where usuario_id is not null;

create index if not exists invitaciones_perfil_idx
  on public.invitaciones (perfil_id);

create index if not exists membresias_perfil_idx
  on public.membresias (perfil_id);

create index if not exists solicitudes_salida_membresia_idx
  on public.solicitudes_salida (membresia_id);

create index if not exists solicitudes_salida_usuario_idx
  on public.solicitudes_salida (usuario_id);

create index if not exists casos_soporte_empresa_idx
  on public.casos_soporte (empresa_id)
  where empresa_id is not null;

create index if not exists casos_soporte_usuario_idx
  on public.casos_soporte (usuario_id)
  where usuario_id is not null;

create index if not exists verificaciones_usuario_idx
  on public.verificaciones (usuario_id)
  where usuario_id is not null;

commit;
