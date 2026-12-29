-- =============================================================================
-- Migración: 20261229000100_VIT-107_cliente_vistas_guardadas.sql
-- Historia: VIT-107 (Vistas guardadas personales del directorio de clientes)
-- Propósito:
--   Crear tabla public.cliente_vistas_guardadas para persistir combinaciones
--   personales de búsqueda, filtros avanzados, orden y segmento por usuario y
--   empresa, con ENABLE + FORCE ROW LEVEL SECURITY y políticas atómicas.
-- =============================================================================

begin;

create table if not exists public.cliente_vistas_guardadas (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  usuario_id     uuid not null references public.usuarios(id) on delete cascade,
  nombre         text not null check (char_length(btrim(nombre)) between 1 and 40),
  filtros        jsonb not null default '{}'::jsonb,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index if not exists idx_cliente_vistas_guardadas_empresa_usuario
  on public.cliente_vistas_guardadas (empresa_id, usuario_id, creado_en desc);

revoke all on public.cliente_vistas_guardadas from public, anon;
grant select, insert, update, delete on public.cliente_vistas_guardadas to authenticated;

alter table public.cliente_vistas_guardadas enable row level security;
alter table public.cliente_vistas_guardadas force row level security;

drop policy if exists "cliente_vistas_guardadas_select_own" on public.cliente_vistas_guardadas;
create policy "cliente_vistas_guardadas_select_own"
  on public.cliente_vistas_guardadas
  for select to authenticated
  using (
    usuario_id = (select auth.uid())
    and public.es_miembro(empresa_id)
  );

drop policy if exists "cliente_vistas_guardadas_insert_own" on public.cliente_vistas_guardadas;
create policy "cliente_vistas_guardadas_insert_own"
  on public.cliente_vistas_guardadas
  for insert to authenticated
  with check (
    usuario_id = (select auth.uid())
    and public.es_miembro(empresa_id)
  );

drop policy if exists "cliente_vistas_guardadas_update_own" on public.cliente_vistas_guardadas;
create policy "cliente_vistas_guardadas_update_own"
  on public.cliente_vistas_guardadas
  for update to authenticated
  using (
    usuario_id = (select auth.uid())
    and public.es_miembro(empresa_id)
  )
  with check (
    usuario_id = (select auth.uid())
    and public.es_miembro(empresa_id)
  );

drop policy if exists "cliente_vistas_guardadas_delete_own" on public.cliente_vistas_guardadas;
create policy "cliente_vistas_guardadas_delete_own"
  on public.cliente_vistas_guardadas
  for delete to authenticated
  using (
    usuario_id = (select auth.uid())
    and public.es_miembro(empresa_id)
  );

commit;
