-- F04.1 Amplía el catálogo de 0002 para administrarlo desde el panel.

-- Todo archivo subido se registra antes de subirse: así se sabe de quién es y
-- cuáles quedaron sin usar.
create table public.archivos_3d (
  id uuid primary key default gen_random_uuid(),
  bucket text not null check (bucket in ('productos-3d', 'modelos-3d', 'referencias-3d', 'internos-3d')),
  ruta text not null check (ruta !~ '\.\.' and ruta ~ '^[A-Za-z0-9][A-Za-z0-9/._-]*$'),
  nombre text not null,
  bytes bigint not null check (bytes > 0),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'subido', 'rechazado')),
  cotizacion_id uuid references public.cotizaciones_3d on delete restrict,
  subido_por uuid,
  creado_en timestamptz not null default now(),
  unique (bucket, ruta),
  check (bucket not in ('referencias-3d', 'internos-3d') or cotizacion_id is not null)
);
create index archivos_3d_cotizacion_idx on public.archivos_3d (cotizacion_id);
create index archivos_3d_pendientes_idx on public.archivos_3d (creado_en) where estado <> 'subido';

alter table public.categorias_3d
  add column descripcion text not null default '',
  add column imagen text not null default '';

-- «por_confirmar» no se muestra al público: nada se da por real hasta que el
-- equipo lo confirme.
alter table public.materiales_3d
  drop column activo,
  add column tipo text not null default '',
  add column descripcion text not null default '',
  add column caracteristicas jsonb not null default '[]' check (jsonb_typeof(caracteristicas) = 'array'),
  add column observaciones text not null default '',
  add column estado text not null default 'por_confirmar' check (estado in ('por_confirmar', 'disponible', 'agotado'));
alter table public.colores_3d
  drop column activo,
  add column estado text not null default 'por_confirmar' check (estado in ('por_confirmar', 'disponible', 'agotado'));

-- Sin filas para un color = sirve con cualquier material.
create table public.color_materiales_3d (
  color_id text not null references public.colores_3d on delete cascade,
  material_id text not null references public.materiales_3d on delete cascade,
  primary key (color_id, material_id)
);
create index color_materiales_3d_material_idx on public.color_materiales_3d (material_id);

-- Base para el cálculo de F05. Solo la ve un administrador y nada la usa todavía.
create table public.costos_material_3d (
  material_id text primary key references public.materiales_3d on delete cascade,
  costo_kg numeric(12, 2) check (costo_kg >= 0),
  densidad numeric(6, 3) check (densidad > 0), -- g/cm³
  notas text not null default '',
  actualizado_en timestamptz not null default now()
);

alter table public.productos_3d
  add column archivado boolean not null default false,
  add column modelo_archivo uuid references public.archivos_3d on delete restrict,
  -- el visor descarga el modelo: publicarlo exige una autorización expresa
  add column modelo_autorizado boolean not null default false,
  add check (modelo_archivo is not null or not modelo_autorizado),
  add check (disponibilidad = 'borrador' or (resumen <> '' and descripcion <> '')),
  add check (not archivado or disponibilidad = 'borrador');
create index productos_3d_modelo_idx on public.productos_3d (modelo_archivo);

alter table public.variantes_3d
  add column material_id text references public.materiales_3d on delete restrict,
  add column color_id text references public.colores_3d on delete restrict,
  add column disponible boolean not null default true;
create index variantes_3d_material_idx on public.variantes_3d (material_id);
create index variantes_3d_color_idx on public.variantes_3d (color_id);

-- RLS ---------------------------------------------------------------------------
alter table public.archivos_3d enable row level security;
alter table public.color_materiales_3d enable row level security;
alter table public.costos_material_3d enable row level security;
revoke all on public.archivos_3d, public.color_materiales_3d, public.costos_material_3d from anon, authenticated, service_role;
grant select, insert, update, delete on public.archivos_3d to service_role;
grant select on public.color_materiales_3d to service_role;
grant select, insert, delete on public.archivos_3d to authenticated;
grant select, insert, update, delete on public.costos_material_3d, public.color_materiales_3d to authenticated;
grant select, insert, update on public.categorias_3d, public.materiales_3d, public.colores_3d, public.productos_3d to authenticated;
grant select, insert, update, delete on public.producto_categorias_3d, public.producto_materiales_3d, public.producto_colores_3d, public.variantes_3d to authenticated;

create policy archivos_ver on public.archivos_3d for select to authenticated using ((select privado.rol()) is not null);
create policy archivos_crear on public.archivos_3d for insert to authenticated
  with check ((select privado.rol()) is not null and subido_por = (select auth.uid()) and estado = 'pendiente' and bucket <> 'referencias-3d');
create policy archivos_quitar on public.archivos_3d for delete to authenticated using ((select privado.es_admin()));

do $$
declare t text;
begin
  -- lo que define la oferta del negocio lo cambia un administrador
  foreach t in array array['categorias_3d', 'materiales_3d', 'colores_3d', 'color_materiales_3d'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select privado.rol()) is not null)', t || '_ver', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select privado.es_admin()))', t || '_crear', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()))', t || '_editar', t);
  end loop;
end $$;
create policy color_materiales_3d_quitar on public.color_materiales_3d for delete to authenticated using ((select privado.es_admin()));
create policy costos_admin on public.costos_material_3d for all to authenticated using ((select privado.es_admin())) with check ((select privado.es_admin()));

-- Un operador prepara borradores; publicar y tocar lo publicado es de un administrador.
create policy productos_ver on public.productos_3d for select to authenticated using ((select privado.rol()) is not null);
create policy productos_crear on public.productos_3d for insert to authenticated
  with check ((select privado.es_admin()) or ((select privado.rol()) = 'operador' and disponibilidad = 'borrador' and not archivado and not modelo_autorizado));
create policy productos_editar on public.productos_3d for update to authenticated
  using ((select privado.es_admin()) or ((select privado.rol()) = 'operador' and disponibilidad = 'borrador' and not archivado))
  with check ((select privado.es_admin()) or ((select privado.rol()) = 'operador' and disponibilidad = 'borrador' and not archivado and not modelo_autorizado));

create function privado.puede_editar(p_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_admin() or (privado.rol() = 'operador'
    and exists (select 1 from public.productos_3d where id = p_id and disponibilidad = 'borrador' and not archivado))
$$;
do $$
declare t text;
begin
  foreach t in array array['producto_categorias_3d', 'producto_materiales_3d', 'producto_colores_3d', 'variantes_3d'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select privado.rol()) is not null)', t || '_ver', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (privado.puede_editar(producto_id))', t || '_crear', t);
    execute format('create policy %I on public.%I for update to authenticated using (privado.puede_editar(producto_id)) with check (privado.puede_editar(producto_id))', t || '_editar', t);
    execute format('create policy %I on public.%I for delete to authenticated using (privado.puede_editar(producto_id))', t || '_quitar', t);
  end loop;
  foreach t in array array['categorias_3d', 'materiales_3d', 'colores_3d', 'color_materiales_3d', 'costos_material_3d', 'productos_3d', 'producto_categorias_3d', 'producto_materiales_3d', 'producto_colores_3d', 'variantes_3d'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function privado.auditar()', t || '_auditoria', t);
  end loop;
end $$;

-- Buckets. Sin políticas en storage.objects: solo se entra con una dirección
-- firmada por el servidor (salvo leer «productos-3d», que es público).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('productos-3d', 'productos-3d', true, 5 * 1024 * 1024, array['image/webp', 'image/jpeg', 'image/png']),
  ('modelos-3d', 'modelos-3d', false, 15 * 1024 * 1024, null),
  ('internos-3d', 'internos-3d', false, 25 * 1024 * 1024, null);
