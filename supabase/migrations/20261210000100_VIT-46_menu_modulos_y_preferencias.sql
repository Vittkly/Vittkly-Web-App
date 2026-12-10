-- =============================================================================
-- Migración: 20261210000100_VIT-46_menu_modulos_y_preferencias.sql
-- Historia: VIT-46 (Menú agrupado de la Central, modelos operativos y preferencias)
-- Propósito:
--   1. Sincronizar catálogo public.modulos con los 23 módulos canónicos
--      (agregando los 4 módulos Pronto: contratos, ocurrencias, calidad,
--      valorizaciones; actualizando nombre de tiempo a 'Tiempo y asistencia'
--      y asignando modelo operativo 'comun' | 'visita' | 'contrato' y orden).
--   2. Registrar permisos '.ver' para los 4 nuevos módulos e incluirlos en
--      public.plan_modulos según su plan mínimo.
--   3. Crear tabla public.preferencias_usuario con ENABLE + FORCE ROW LEVEL
--      SECURITY y políticas atómicas (SELECT, INSERT, UPDATE, DELETE) para
--      el usuario autenticado.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Sincronizar public.modulos (23 módulos canónicos + configuraciones)
-- -----------------------------------------------------------------------------
insert into public.modulos (codigo, nombre, grupo, modelo, etapa, disponible, orden) values
  -- Sin proceso (acceso directo en raíz del Sidebar — parte superior)
  ('dashboard',           'Inicio',                'sin_grupo',     'comun',    1, true,  1),
  ('calendario',          'Calendario',            'sin_grupo',     'comun',    1, false, 2),

  -- Proceso: Ventas
  ('clientes',            'Clientes',              'ventas',        'comun',    1, false, 3),
  ('cotizaciones',        'Cotizaciones',          'ventas',        'comun',    1, false, 4),
  ('contratos',           'Contratos',             'ventas',        'contrato', 3, false, 5),

  -- Proceso: Operación
  ('inventario',          'Inventario',            'operacion',     'comun',    2, false, 6),
  ('trabajos',            'Trabajos',              'operacion',     'comun',    1, false, 7),
  ('ocurrencias',         'Ocurrencias',           'operacion',     'comun',    3, false, 8),
  ('tiempo',              'Tiempo y asistencia',   'operacion',     'comun',    2, true,  9),
  ('calidad',             'Calidad',               'operacion',     'contrato', 3, false, 10),
  ('post_venta',          'Post venta',            'operacion',     'visita',   2, false, 11),

  -- Proceso: Finanzas
  ('cobranzas',           'Cobranzas',             'finanzas',      'comun',    1, false, 12),
  ('comprobantes',        'Comprobantes',          'finanzas',      'comun',    1, false, 13),
  ('liquidaciones',       'Liquidaciones',         'finanzas',      'comun',    1, false, 14),
  ('valorizaciones',      'Valorizaciones',        'finanzas',      'contrato', 3, false, 15),
  ('caja_bancos',         'Caja y bancos',         'finanzas',      'comun',    2, false, 16),
  ('rentabilidad',        'Rentabilidad',          'finanzas',      'comun',    2, false, 17),

  -- Proceso: Equipo
  ('personal',            'Personal',              'equipo',        'comun',    1, false, 18),
  ('pagos_personal',      'Pagos al personal',     'equipo',        'comun',    2, false, 19),
  ('biblioteca_academia', 'Biblioteca y Academia', 'equipo',        'comun',    2, false, 20),

  -- Proceso: Crecimiento
  ('marketing',           'Marketing',             'crecimiento',   'visita',   3, false, 21),
  ('sitio_web_reservas',  'Sitio web y reservas',  'crecimiento',   'visita',   3, false, 22),

  -- Sin proceso (acceso directo inferior en Sidebar)
  ('reportes',            'Reportes',              'reportes',      'comun',    2, false, 23),

  -- Módulo interno de sistema
  ('configuraciones',     'Configuraciones',       'configuracion', 'comun',    0, true,  99)
on conflict (codigo) do update
   set nombre     = excluded.nombre,
       grupo      = excluded.grupo,
       modelo     = excluded.modelo,
       etapa      = excluded.etapa,
       disponible = excluded.disponible,
       orden      = excluded.orden;

-- Permisos '<modulo>.ver' para los módulos nuevos y actualización de 'tiempo.ver'
insert into public.permisos (codigo, modulo_codigo, descripcion, con_alcance)
select m.codigo || '.ver', m.codigo, 'Entrar a ' || m.nombre, false
  from public.modulos m
 where m.codigo in ('contratos', 'ocurrencias', 'tiempo', 'calidad', 'valorizaciones')
on conflict (codigo) do update
   set modulo_codigo = excluded.modulo_codigo,
       descripcion   = excluded.descripcion;

-- -----------------------------------------------------------------------------
-- 2. Mapear los 4 nuevos módulos Pronto en public.plan_modulos
-- -----------------------------------------------------------------------------
with nuevos_plan_modulos(plan_codigo, modulo_codigo) as (
  values
    ('inicia',  'ocurrencias'),
    ('crece',   'ocurrencias'),
    ('crece',   'contratos'),
    ('crece',   'calidad'),
    ('crece',   'valorizaciones'),
    ('empresa', 'ocurrencias'),
    ('empresa', 'contratos'),
    ('empresa', 'calidad'),
    ('empresa', 'valorizaciones')
)
insert into public.plan_modulos (plan_id, modulo_codigo)
select p.id, n.modulo_codigo
  from nuevos_plan_modulos n
  join public.planes p on p.codigo = n.plan_codigo
on conflict (plan_id, modulo_codigo) do nothing;

-- -----------------------------------------------------------------------------
-- 3. Crear tabla public.preferencias_usuario (estado de menú por usuario)
-- -----------------------------------------------------------------------------
create table if not exists public.preferencias_usuario (
  usuario_id      uuid primary key references public.usuarios(id) on delete cascade,
  menu_contraido  boolean not null default false,
  grupos_abiertos jsonb not null default '{}'::jsonb,
  actualizado_en  timestamptz not null default now()
);

revoke all on public.preferencias_usuario from public, anon;
grant select, insert, update, delete on public.preferencias_usuario to authenticated;

alter table public.preferencias_usuario enable row level security;
alter table public.preferencias_usuario force row level security;

drop policy if exists "preferencias_usuario_select_own" on public.preferencias_usuario;
create policy "preferencias_usuario_select_own" on public.preferencias_usuario
  for select to authenticated
  using (usuario_id = (select auth.uid()));

drop policy if exists "preferencias_usuario_insert_own" on public.preferencias_usuario;
create policy "preferencias_usuario_insert_own" on public.preferencias_usuario
  for insert to authenticated
  with check (usuario_id = (select auth.uid()));

drop policy if exists "preferencias_usuario_update_own" on public.preferencias_usuario;
create policy "preferencias_usuario_update_own" on public.preferencias_usuario
  for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));

drop policy if exists "preferencias_usuario_delete_own" on public.preferencias_usuario;
create policy "preferencias_usuario_delete_own" on public.preferencias_usuario
  for delete to authenticated
  using (usuario_id = (select auth.uid()));

commit;
