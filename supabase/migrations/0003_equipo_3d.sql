-- F04.1 Equipo, permisos, auditoría y límites.
--
-- Nadie entra a las tablas sin estar en equipo_3d: tener una cuenta en Auth no
-- basta. `privado` no se expone por la API; ahí viven las comprobaciones.
create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to authenticated, service_role;

create table public.equipo_3d (
  user_id uuid primary key references auth.users on delete cascade,
  nombre text not null check (nombre <> ''),
  correo text not null unique,
  rol text not null check (rol in ('admin', 'operador')),
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Rol de quien llama, o null. Si la persona activó un segundo factor, exige que
-- la sesión lo haya usado (aal2): así 2FA protege los datos, no solo la pantalla.
create function privado.rol() returns text
language sql stable security definer set search_path = '' as $$
  select e.rol from public.equipo_3d e
  where e.user_id = auth.uid() and e.activo
    and (auth.jwt() ->> 'aal' = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = e.user_id and f.status = 'verified'))
$$;
create function privado.es_admin() returns boolean
language sql stable set search_path = '' as $$ select coalesce(privado.rol() = 'admin', false) $$;

-- Quién firma un cambio en el historial.
create function privado.actor() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when current_setting('privado.sistema', true) = '1' then 'Sistema'
    when auth.uid() is null then 'Cliente'
    else coalesce((select nombre from public.equipo_3d where user_id = auth.uid()), 'Equipo')
  end
$$;

create function privado.exigir_equipo() returns void language plpgsql stable set search_path = '' as $$
begin
  if privado.rol() is null then raise exception 'sin_acceso' using errcode = '42501'; end if;
end $$;
create function privado.exigir_admin() returns void language plpgsql stable set search_path = '' as $$
begin
  if not privado.es_admin() then raise exception 'permiso' using errcode = '42501'; end if;
end $$;

-- Siempre queda alguien que pueda administrar.
create function privado.cuidar_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(7304); -- dos bajas a la vez no pueden dejar cero
  if not exists (select 1 from public.equipo_3d where rol = 'admin' and activo) then
    raise exception 'ultimo_admin' using errcode = 'P0001';
  end if;
  return null;
end $$;
create trigger equipo_3d_admin after update or delete on public.equipo_3d
  for each row when (old.rol = 'admin' and old.activo) execute function privado.cuidar_admin();

create table public.auditoria_3d (
  id bigint generated always as identity primary key,
  actor uuid,
  actor_nombre text not null,
  accion text not null,
  entidad text not null,
  entidad_id text not null default '',
  cambios jsonb not null default '{}',
  en timestamptz not null default now()
);
create index auditoria_3d_en_idx on public.auditoria_3d (en desc);

create function privado.anotar(accion text, entidad text, entidad_id text, cambios jsonb default '{}') returns void
language sql security definer set search_path = '' as $$
  insert into public.auditoria_3d (actor, actor_nombre, accion, entidad, entidad_id, cambios)
  values (auth.uid(), case when auth.uid() is null then 'Sistema' else privado.actor() end, accion, entidad, entidad_id, cambios)
$$;

-- Anota solo las columnas que cambiaron. Lo que hace un cliente va en historial_3d.
create function privado.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  viejo jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  nuevo jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  todo jsonb := viejo || nuevo;
  cambios jsonb;
begin
  if auth.uid() is null and tg_table_name <> 'equipo_3d' then return null; end if;
  select coalesce(jsonb_object_agg(k, jsonb_build_object('antes', viejo -> k, 'despues', nuevo -> k)), '{}')
    into cambios
    from jsonb_object_keys(todo) k
    where viejo -> k is distinct from nuevo -> k and k not in ('creado_en', 'actualizado_en', 'token_hash');
  if cambios = '{}' then return null; end if;
  perform privado.anotar(
    case tg_op when 'INSERT' then 'crear' when 'UPDATE' then 'editar' else 'quitar' end,
    replace(tg_table_name, '_3d', ''),
    coalesce(todo ->> 'producto_id', todo ->> 'id', todo ->> 'color_id', todo ->> 'material_id', todo ->> 'user_id', ''),
    cambios);
  return null;
end $$;
create trigger equipo_3d_auditoria after insert or update or delete on public.equipo_3d
  for each row execute function privado.auditar();

-- Contador de intentos por origen. La clave llega ya cifrada: no se guardan IP.
create table public.limites_3d (
  clave text primary key,
  desde timestamptz not null default now(),
  usos integer not null default 1
);
create function public.web_limite(p_clave text, p_max integer, p_segundos integer) returns boolean
language plpgsql set search_path = '' as $$
declare n integer;
begin
  if random() < 0.02 then delete from public.limites_3d where desde < now() - interval '2 days'; end if;
  insert into public.limites_3d as l (clave) values (p_clave)
  on conflict (clave) do update set
    usos = case when l.desde < now() - make_interval(secs => p_segundos) then 1 else l.usos + 1 end,
    desde = case when l.desde < now() - make_interval(secs => p_segundos) then now() else l.desde end
  returning usos into n;
  return n <= p_max;
end $$;

alter table public.equipo_3d enable row level security;
alter table public.auditoria_3d enable row level security;
alter table public.limites_3d enable row level security;
revoke all on public.equipo_3d, public.auditoria_3d, public.limites_3d from anon, authenticated, service_role;
grant select, insert, update on public.equipo_3d to authenticated, service_role;
grant select on public.auditoria_3d to authenticated;
grant select, insert, update, delete on public.limites_3d to service_role;

create policy equipo_ver on public.equipo_3d for select to authenticated using ((select privado.rol()) is not null);
create policy equipo_crear on public.equipo_3d for insert to authenticated with check ((select privado.es_admin()));
create policy equipo_editar on public.equipo_3d for update to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));
create policy auditoria_ver on public.auditoria_3d for select to authenticated using ((select privado.es_admin()));
-- limites_3d queda sin políticas a propósito: solo la usa el servidor.
