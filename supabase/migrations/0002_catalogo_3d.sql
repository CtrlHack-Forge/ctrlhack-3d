-- Catálogo de CtrlHack 3D. La página lo lee a través del servidor (/api/catalogo),
-- que usa la clave secreta: RLS activo y sin políticas = nadie más entra. El panel
-- administrativo añadirá sus propias políticas para el equipo.

create table public.categorias_3d (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  nombre text not null,
  orden integer not null default 0,
  activa boolean not null default true
);

create table public.materiales_3d (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  nombre text not null,
  nota text not null default '',
  orden integer not null default 0,
  activo boolean not null default true
);

create table public.colores_3d (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  nombre text not null,
  hex text not null check (hex ~ '^#[0-9a-fA-F]{6}$'),
  orden integer not null default 0,
  activo boolean not null default true
);

create table public.productos_3d (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  nombre text not null,
  resumen text not null default '',
  descripcion text not null default '',
  imagenes jsonb not null default '[]' check (jsonb_typeof(imagenes) = 'array'),   -- [{src, alt}]
  modelo text,
  dimensiones jsonb,                                                               -- {x, y, z} en mm
  opciones jsonb not null default '[]' check (jsonb_typeof(opciones) = 'array'),   -- personalización: ver Opcion en shared/catalogo.ts
  modalidad text not null default 'cotizacion'
    check (modalidad in ('fijo', 'personalizable', 'bajo_pedido', 'cotizacion')),
  disponibilidad text not null default 'borrador'
    check (disponibilidad in ('disponible', 'bajo_pedido', 'agotado', 'proximamente', 'borrador', 'descontinuado')),
  precio numeric(12, 2) check (precio >= 0),                                       -- bolivianos; null = sin definir
  fabricacion jsonb,                                                               -- {min, max} en días
  cuidados jsonb not null default '[]',
  limitaciones jsonb not null default '[]',
  relacionados jsonb not null default '[]',
  orden integer not null default 0,
  ejemplo boolean not null default false,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  -- la página necesita una portada para publicar
  check (disponibilidad = 'borrador' or jsonb_array_length(imagenes) > 0)
);
create index productos_3d_publicos_idx on public.productos_3d (orden) where disponibilidad <> 'borrador';

create table public.producto_categorias_3d (
  producto_id text not null references public.productos_3d on delete cascade,
  categoria_id text not null references public.categorias_3d on delete restrict,
  primary key (producto_id, categoria_id)
);
create index producto_categorias_3d_categoria_idx on public.producto_categorias_3d (categoria_id);

-- recargo: 0 = incluido; null = sin precio, el pedido pasa a cotización
create table public.producto_materiales_3d (
  producto_id text not null references public.productos_3d on delete cascade,
  material_id text not null references public.materiales_3d on delete restrict,
  recargo numeric(12, 2) check (recargo >= 0),
  orden integer not null default 0,
  primary key (producto_id, material_id)
);
create index producto_materiales_3d_material_idx on public.producto_materiales_3d (material_id);

create table public.producto_colores_3d (
  producto_id text not null references public.productos_3d on delete cascade,
  color_id text not null references public.colores_3d on delete restrict,
  recargo numeric(12, 2) check (recargo >= 0),
  orden integer not null default 0,
  primary key (producto_id, color_id)
);
create index producto_colores_3d_color_idx on public.producto_colores_3d (color_id);

create table public.variantes_3d (
  producto_id text not null references public.productos_3d on delete cascade,
  id text not null check (id ~ '^[a-z0-9-]+$'),
  nombre text not null,
  precio numeric(12, 2) check (precio >= 0),
  dimensiones jsonb,
  orden integer not null default 0,
  primary key (producto_id, id)
);

create function public.marcar_actualizado_3d() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.actualizado_en = now();
  return new;
end $$;
create trigger productos_3d_actualizado before update on public.productos_3d
  for each row execute function public.marcar_actualizado_3d();

alter table public.categorias_3d enable row level security;
alter table public.materiales_3d enable row level security;
alter table public.colores_3d enable row level security;
alter table public.productos_3d enable row level security;
alter table public.producto_categorias_3d enable row level security;
alter table public.producto_materiales_3d enable row level security;
alter table public.producto_colores_3d enable row level security;
alter table public.variantes_3d enable row level security;

revoke all on public.categorias_3d, public.materiales_3d, public.colores_3d, public.productos_3d,
  public.producto_categorias_3d, public.producto_materiales_3d, public.producto_colores_3d, public.variantes_3d
  from anon, authenticated;
grant select, insert, update, delete on public.categorias_3d, public.materiales_3d, public.colores_3d, public.productos_3d,
  public.producto_categorias_3d, public.producto_materiales_3d, public.producto_colores_3d, public.variantes_3d
  to service_role;

insert into public.categorias_3d (id, nombre, orden) values
  ('hogar', 'Hogar y decoración', 1),
  ('escritorio', 'Escritorio y organización', 2),
  ('figuras', 'Figuras y coleccionables', 3),
  ('regalos', 'Regalos personalizados', 4),
  ('tecnologia', 'Accesorios tecnológicos', 5),
  ('robotica', 'Robótica y electrónica', 6),
  ('repuestos', 'Repuestos y piezas funcionales', 7),
  ('arte', 'Arte y diseño', 8);
