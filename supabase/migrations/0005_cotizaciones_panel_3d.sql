-- F04.1 Gestión de cotizaciones: estados, propuestas, notas, historial,
-- notificaciones y configuración del negocio.

-- Las propuestas y los archivos pasan a tener tabla propia. Si hubiera filas
-- anteriores, se conservan.
create table public.propuestas_3d (
  id uuid primary key default gen_random_uuid(),
  cotizacion_id uuid not null references public.cotizaciones_3d on delete restrict,
  monto numeric(12, 2) not null check (monto > 0),
  vigente_hasta date not null,
  dias_min integer check (dias_min > 0),
  dias_max integer check (dias_max <= 365),
  mensaje text not null default '',
  autor text not null,
  creada_en timestamptz not null default clock_timestamp(),
  check ((dias_min is null) = (dias_max is null) and dias_min <= dias_max)
);
create index propuestas_3d_cotizacion_idx on public.propuestas_3d (cotizacion_id, creada_en desc);

create table public.notas_3d (
  id uuid primary key default gen_random_uuid(),
  cotizacion_id uuid not null references public.cotizaciones_3d on delete restrict,
  texto text not null check (texto <> '' and length(texto) <= 3000),
  -- false = interna: nunca sale en el seguimiento
  visible boolean not null default false,
  de_cliente boolean not null default false,
  autor text not null,
  en timestamptz not null default clock_timestamp(),
  check (visible or not de_cliente)
);
create index notas_3d_cotizacion_idx on public.notas_3d (cotizacion_id, en);

create table public.historial_3d (
  id bigint generated always as identity primary key,
  cotizacion_id uuid not null references public.cotizaciones_3d on delete restrict,
  de text,
  a text not null,
  motivo text not null default '',
  actor uuid,
  actor_nombre text not null,
  en timestamptz not null default clock_timestamp()
);
create index historial_3d_cotizacion_idx on public.historial_3d (cotizacion_id, en);
create index historial_3d_en_idx on public.historial_3d (en desc);

insert into public.propuestas_3d (cotizacion_id, monto, vigente_hasta, mensaje, autor)
  select id, oferta_monto, current_date + 15, oferta_mensaje, 'Equipo' from public.cotizaciones_3d where oferta_monto > 0;
insert into public.notas_3d (cotizacion_id, texto, visible, autor)
  select id, oferta_mensaje, true, 'Equipo' from public.cotizaciones_3d where oferta_monto is null and oferta_mensaje <> '';
insert into public.archivos_3d (bucket, ruta, nombre, bytes, estado, cotizacion_id)
  select 'referencias-3d', a ->> 'ruta', a ->> 'nombre', (a ->> 'bytes')::bigint, 'subido', c.id
  from public.cotizaciones_3d c, jsonb_array_elements(c.archivos) a;

alter table public.cotizaciones_3d drop constraint cotizaciones_3d_estado_check;
update public.cotizaciones_3d set estado = 'cancelada' where estado = 'cerrada';
alter table public.cotizaciones_3d
  drop column oferta_monto, drop column oferta_mensaje, drop column archivos,
  add column actualizado_en timestamptz not null default now(),
  add constraint cotizaciones_3d_estado_check check (estado in
    ('recibida', 'en_revision', 'requiere_info', 'cotizada', 'aceptada', 'rechazada', 'vencida', 'cancelada'));
create index cotizaciones_3d_fecha_idx on public.cotizaciones_3d (creado_en desc);

-- El mismo mapa está en shared/cotizacion.ts (TRANSICIONES); una prueba los compara.
create function privado.transicion(de text, a text) returns boolean
language sql immutable set search_path = '' as $$
  select a = any(case de
    when 'recibida' then array['en_revision', 'cancelada']
    when 'en_revision' then array['requiere_info', 'cotizada', 'cancelada']
    when 'requiere_info' then array['en_revision', 'cancelada']
    when 'cotizada' then array['aceptada', 'rechazada', 'vencida', 'en_revision', 'cancelada']
    when 'vencida' then array['cotizada', 'en_revision', 'cancelada']
    when 'rechazada' then array['en_revision']
    when 'aceptada' then array['cancelada']
    else array[]::text[] end)
$$;
create function privado.hoy() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date $$;
create function privado.vigencia(p_cotizacion uuid) returns date
language sql stable security definer set search_path = '' as $$
  select vigente_hasta from public.propuestas_3d where cotizacion_id = p_cotizacion order by creada_en desc limit 1
$$;

create table public.notificaciones_3d (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('nueva', 'actualizada', 'por_vencer', 'producto')),
  texto text not null,
  entidad text not null check (entidad in ('cotizacion', 'producto')),
  entidad_id text not null,
  -- evita avisar dos veces de lo mismo
  clave text unique,
  -- para un futuro envío por correo o WhatsApp: null = no se envió fuera del panel
  enviada_en timestamptz,
  en timestamptz not null default clock_timestamp()
);
create index notificaciones_3d_en_idx on public.notificaciones_3d (en desc);
create table public.notificaciones_leidas_3d (
  user_id uuid not null references public.equipo_3d on delete cascade,
  notificacion_id bigint not null references public.notificaciones_3d on delete cascade,
  primary key (user_id, notificacion_id)
);
create index notificaciones_leidas_3d_idx on public.notificaciones_leidas_3d (notificacion_id);
create function privado.notificar(tipo text, texto text, entidad text, entidad_id text, clave text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.notificaciones_3d (tipo, texto, entidad, entidad_id, clave) values (tipo, texto, entidad, entidad_id, clave)
  on conflict do nothing
$$;

create function privado.vigilar_estado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.estado = old.estado then return new; end if;
    if not privado.transicion(old.estado, new.estado) then raise exception 'transicion' using errcode = 'P0001'; end if;
    if new.estado in ('cotizada', 'aceptada') and coalesce(privado.vigencia(new.id) < privado.hoy(), true) then
      raise exception 'sin_propuesta' using errcode = 'P0001';
    end if;
    new.actualizado_en = now();
  end if;
  return new;
end $$;
create trigger cotizaciones_3d_estado before update on public.cotizaciones_3d
  for each row execute function privado.vigilar_estado();

create function privado.registrar_estado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare quien text := privado.actor();
begin
  if tg_op = 'UPDATE' and new.estado = old.estado then return null; end if;
  insert into public.historial_3d (cotizacion_id, de, a, motivo, actor, actor_nombre)
  values (new.id, case when tg_op = 'UPDATE' then old.estado end, new.estado,
    coalesce(current_setting('privado.motivo', true), ''),
    case when quien <> 'Sistema' then auth.uid() end, quien);
  if tg_op = 'INSERT' then
    perform privado.notificar('nueva', 'Nueva solicitud ' || new.codigo, 'cotizacion', new.id::text);
  elsif quien in ('Cliente', 'Sistema') then
    perform privado.notificar('actualizada', case when new.estado = 'vencida' then new.codigo || ' venció sin respuesta' else new.codigo || ': el cliente respondió' end, 'cotizacion', new.id::text);
  end if;
  return null;
end $$;
create trigger cotizaciones_3d_historial after insert or update on public.cotizaciones_3d
  for each row execute function privado.registrar_estado();

create function privado.avisar_producto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.notificar('producto', new.nombre || ': ' || case new.disponibilidad
    when 'disponible' then 'disponible' when 'bajo_pedido' then 'bajo pedido' when 'agotado' then 'agotado'
    when 'proximamente' then 'próximamente' when 'descontinuado' then 'descontinuado' else 'retirado del catálogo' end,
    'producto', new.id);
  return null;
end $$;
create trigger productos_3d_aviso after update on public.productos_3d
  for each row when (old.disponibilidad is distinct from new.disponibilidad) execute function privado.avisar_producto();

-- El plan gratuito no garantiza tareas programadas: se llama al leer.
create function privado.vencer() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('privado.sistema', '1', true);
  update public.cotizaciones_3d c set estado = 'vencida'
    where c.estado = 'cotizada' and privado.vigencia(c.id) < privado.hoy();
  perform privado.notificar('por_vencer', c.codigo || ' vence el ' || to_char(p.vigente_hasta, 'DD/MM/YYYY'), 'cotizacion', c.id::text, 'vence:' || p.id)
    from public.cotizaciones_3d c
    join lateral (select id, vigente_hasta from public.propuestas_3d where cotizacion_id = c.id order by creada_en desc limit 1) p on true
    where c.estado = 'cotizada' and p.vigente_hasta <= privado.hoy() + 2;
  perform set_config('privado.sistema', '', true);
end $$;

-- Una sola fila. Lo que está vacío no se muestra en la página.
create table public.configuracion_3d (
  id boolean primary key default true check (id),
  nombre text not null default 'CtrlHack 3D' check (nombre <> ''),
  whatsapp text not null default '' check (whatsapp ~ '^([0-9]{8,15})?$'),
  correo text not null default '',
  moneda text not null default 'BOB' check (moneda = 'BOB'),
  vigencia_dias integer check (vigencia_dias between 1 and 180),
  ubicacion text not null default '',
  horario text not null default '',
  instrucciones text not null default '',
  redes jsonb not null default '{}' check (jsonb_typeof(redes) = 'object'),
  actualizado_en timestamptz not null default now()
);
insert into public.configuracion_3d default values;
create trigger configuracion_3d_auditoria after update on public.configuracion_3d for each row execute function privado.auditar();

alter table public.propuestas_3d enable row level security;
alter table public.notas_3d enable row level security;
alter table public.historial_3d enable row level security;
alter table public.notificaciones_3d enable row level security;
alter table public.notificaciones_leidas_3d enable row level security;
alter table public.configuracion_3d enable row level security;
revoke all on public.propuestas_3d, public.notas_3d, public.historial_3d, public.notificaciones_3d, public.notificaciones_leidas_3d, public.configuracion_3d
  from anon, authenticated, service_role;
revoke all on public.cotizaciones_3d from anon, authenticated;
grant select on public.cotizaciones_3d, public.historial_3d, public.notificaciones_3d, public.configuracion_3d, public.propuestas_3d, public.notas_3d to authenticated;
-- del pedido del cliente el equipo solo puede cambiar el estado
grant update (estado) on public.cotizaciones_3d to authenticated;
grant insert on public.propuestas_3d, public.notas_3d to authenticated;
grant select, insert on public.notificaciones_leidas_3d to authenticated;
grant update on public.configuracion_3d to authenticated;
grant select on public.configuracion_3d, public.propuestas_3d, public.notas_3d to service_role;
grant insert on public.notas_3d to service_role;

create policy cotizaciones_ver on public.cotizaciones_3d for select to authenticated using ((select privado.rol()) is not null);
create policy cotizaciones_mover on public.cotizaciones_3d for update to authenticated using ((select privado.rol()) is not null) with check ((select privado.rol()) is not null);
create policy propuestas_ver on public.propuestas_3d for select to authenticated using ((select privado.rol()) is not null);
create policy propuestas_crear on public.propuestas_3d for insert to authenticated with check ((select privado.rol()) is not null and autor = (select privado.actor())
  and exists (select 1 from public.cotizaciones_3d c where c.id = cotizacion_id and c.estado in ('en_revision', 'cotizada', 'vencida')));
create policy notas_ver on public.notas_3d for select to authenticated using ((select privado.rol()) is not null);
create policy notas_crear on public.notas_3d for insert to authenticated with check ((select privado.rol()) is not null and not de_cliente and autor = (select privado.actor()));
create policy historial_ver on public.historial_3d for select to authenticated using ((select privado.rol()) is not null);
create policy notificaciones_ver on public.notificaciones_3d for select to authenticated using ((select privado.rol()) is not null);
create policy leidas_propias on public.notificaciones_leidas_3d for all to authenticated
  using (user_id = (select auth.uid()) and (select privado.rol()) is not null) with check (user_id = (select auth.uid()) and (select privado.rol()) is not null);
create policy configuracion_ver on public.configuracion_3d for select to authenticated using ((select privado.rol()) is not null);
create policy configuracion_editar on public.configuracion_3d for update to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));
