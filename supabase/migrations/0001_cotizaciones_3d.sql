-- Cotizaciones de CtrlHack 3D. Solo entra el servidor con la clave secreta:
-- RLS activo y sin políticas = nadie más puede leer ni escribir.
create table public.cotizaciones_3d (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  token_hash text not null unique,
  estado text not null default 'recibida'
    check (estado in ('recibida', 'en_revision', 'cotizada', 'aceptada', 'cerrada')),
  servicio text not null,
  producto_id text,
  -- Copia de lo elegido al pedir: no cambia aunque después cambie el catálogo.
  producto_nombre text not null default '',
  configuracion jsonb,
  detalle jsonb not null default '[]',
  descripcion text not null default '',
  cantidad integer not null check (cantidad > 0),
  medidas jsonb,
  material text not null default '',
  plazo text not null default '',
  enlace text not null default '',
  nombre text not null,
  telefono text not null default '',
  correo text not null default '',
  archivos jsonb not null default '[]',
  precio_calculado jsonb not null,
  -- El equipo completa estos dos campos y pasa el estado a 'cotizada'.
  oferta_monto numeric(12, 2) check (oferta_monto >= 0),
  oferta_mensaje text not null default '',
  creado_en timestamptz not null default now(),
  check (telefono <> '' or correo <> '')
);

create index cotizaciones_3d_estado_idx on public.cotizaciones_3d (estado, creado_en desc);

alter table public.cotizaciones_3d enable row level security;
revoke all on public.cotizaciones_3d from anon, authenticated;
grant select, insert, update on public.cotizaciones_3d to service_role;

-- Bucket privado; el navegador sube con una dirección firmada de un solo archivo.
insert into storage.buckets (id, name, public, file_size_limit)
values ('referencias-3d', 'referencias-3d', false, 25 * 1024 * 1024);
