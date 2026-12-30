-- F04.1 Operaciones. Cada función es una transacción: o se guarda todo o nada.
--   web_*   las llama el servidor de la página pública (clave secreta)
--   panel_* las llama el servidor del panel con la sesión de la persona; corren
--           con sus permisos (security invoker), así que RLS se aplica siempre.

create function privado.lista(j jsonb) returns jsonb language sql immutable set search_path = '' as $$ select coalesce(j, '[]'::jsonb) $$;

-- Un producto con la forma de shared/catalogo.ts. `interno` añade lo que solo ve el equipo.
create function privado.producto(p public.productos_3d, interno boolean) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nombre', p.nombre, 'resumen', p.resumen, 'descripcion', p.descripcion,
    'imagenes', p.imagenes, 'modelo', p.modelo, 'dimensiones', p.dimensiones, 'opciones', p.opciones,
    'modalidad', p.modalidad, 'disponibilidad', p.disponibilidad, 'precio', p.precio, 'fabricacion', p.fabricacion,
    'cuidados', p.cuidados, 'limitaciones', p.limitaciones, 'relacionados', p.relacionados, 'orden', p.orden, 'ejemplo', p.ejemplo,
    'modelo3d', (select case when interno or p.modelo_autorizado then lower(substring(a.ruta from '[^.]+$')) end from public.archivos_3d a where a.id = p.modelo_archivo),
    'categorias', privado.lista((select jsonb_agg(categoria_id order by categoria_id) from public.producto_categorias_3d where producto_id = p.id)),
    'materiales', privado.lista((select jsonb_agg(jsonb_build_object('id', material_id, 'recargo', recargo) order by orden) from public.producto_materiales_3d where producto_id = p.id)),
    'colores', privado.lista((select jsonb_agg(jsonb_build_object('id', color_id, 'recargo', recargo) order by orden) from public.producto_colores_3d where producto_id = p.id)),
    'variantes', privado.lista((select jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre, 'precio', v.precio, 'dimensiones', v.dimensiones,
      'materialId', v.material_id, 'colorId', v.color_id, 'disponible', v.disponible) order by v.orden) from public.variantes_3d v where v.producto_id = p.id))
  ) || case when interno then jsonb_build_object(
    'archivado', p.archivado, 'modeloArchivo', p.modelo_archivo, 'modeloAutorizado', p.modelo_autorizado, 'version', p.actualizado_en::text,
    'modeloNombre', (select nombre from public.archivos_3d where id = p.modelo_archivo)) else '{}' end
$$;

-- Página pública ----------------------------------------------------------------

create function public.web_catalogo() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'categorias', privado.lista((select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'orden', orden, 'descripcion', descripcion, 'imagen', imagen) order by orden, nombre)
      from public.categorias_3d where activa)),
    'materiales', privado.lista((select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'nota', nota) order by orden, nombre)
      from public.materiales_3d where estado = 'disponible')),
    'colores', privado.lista((select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'hex', c.hex,
        'materiales', privado.lista((select jsonb_agg(material_id order by material_id) from public.color_materiales_3d where color_id = c.id))) order by c.orden, c.nombre)
      from public.colores_3d c where c.estado = 'disponible')),
    'productos', privado.lista((select jsonb_agg(privado.producto(p, false) order by p.orden, p.nombre)
      from public.productos_3d p where p.disponibilidad <> 'borrador' and not p.archivado)))
$$;

create function public.web_modelo(p_producto text) returns text language sql stable set search_path = '' as $$
  select a.ruta from public.productos_3d p join public.archivos_3d a on a.id = p.modelo_archivo
  where p.id = p_producto and p.disponibilidad <> 'borrador' and not p.archivado and p.modelo_autorizado and a.estado = 'subido'
$$;

create function public.web_negocio() returns jsonb language sql stable set search_path = '' as $$
  select to_jsonb(c) - 'id' - 'actualizado_en' - 'vigencia_dias' from public.configuracion_3d c
$$;

create function public.web_crear_cotizacion(fila jsonb, archivos jsonb) returns void
language plpgsql set search_path = '' as $$
declare nueva uuid;
begin
  insert into public.cotizaciones_3d (codigo, token_hash, servicio, producto_id, producto_nombre, configuracion, detalle, descripcion,
      cantidad, medidas, material, plazo, enlace, nombre, telefono, correo, precio_calculado)
    select f.codigo, f.token_hash, f.servicio, f.producto_id, f.producto_nombre, f.configuracion, f.detalle, f.descripcion,
      f.cantidad, f.medidas, f.material, f.plazo, f.enlace, f.nombre, f.telefono, f.correo, f.precio_calculado
    from jsonb_populate_record(null::public.cotizaciones_3d, fila) f
    returning id into nueva;
  insert into public.archivos_3d (bucket, ruta, nombre, bytes, cotizacion_id)
    select 'referencias-3d', a ->> 'ruta', a ->> 'nombre', (a ->> 'bytes')::bigint, nueva from jsonb_array_elements(archivos) a;
end $$;

-- Lo que ve el cliente con su enlace. Ni datos de contacto ni notas internas.
create function public.web_seguimiento(p_hash text) returns jsonb
language plpgsql set search_path = '' as $$
declare c public.cotizaciones_3d;
begin
  perform privado.vencer();
  select * into c from public.cotizaciones_3d where token_hash = p_hash;
  if not found then return null; end if;
  return jsonb_build_object(
    'codigo', c.codigo, 'estado', c.estado, 'servicio', c.servicio, 'producto', c.producto_nombre, 'detalle', c.detalle,
    'descripcion', c.descripcion, 'cantidad', c.cantidad, 'creado', c.creado_en, 'precio', c.precio_calculado,
    'propuesta', (select jsonb_build_object('monto', monto, 'vigenteHasta', vigente_hasta, 'mensaje', mensaje, 'dias', case when dias_min is not null then jsonb_build_object('min', dias_min, 'max', dias_max) end)
      from public.propuestas_3d where cotizacion_id = c.id and c.estado in ('cotizada', 'aceptada', 'rechazada', 'vencida') order by creada_en desc limit 1),
    'notas', privado.lista((select jsonb_agg(jsonb_build_object('texto', texto, 'deCliente', de_cliente, 'en', en) order by en) from public.notas_3d where cotizacion_id = c.id and visible)),
    'instrucciones', (select instrucciones from public.configuracion_3d));
end $$;

create function public.web_responder(p_hash text, p_texto text) returns void
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from public.cotizaciones_3d where token_hash = p_hash and estado = 'requiere_info' for update;
  if not found then raise exception 'transicion' using errcode = 'P0001'; end if;
  insert into public.notas_3d (cotizacion_id, texto, visible, de_cliente, autor) values (v_id, p_texto, true, true, 'Cliente');
  update public.cotizaciones_3d set estado = 'en_revision' where id = v_id;
end $$;

-- Archivos por verificar de una solicitud (cliente) o uno del equipo.
create function public.web_archivos_pendientes(p_hash text default null, p_id uuid default null) returns jsonb
language sql stable set search_path = '' as $$
  select privado.lista((select jsonb_agg(jsonb_build_object('id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'bytes', a.bytes))
    from public.archivos_3d a left join public.cotizaciones_3d c on c.id = a.cotizacion_id
    where a.estado = 'pendiente' and ((p_id is not null and a.id = p_id) or (p_hash is not null and c.token_hash = p_hash and a.bucket = 'referencias-3d'))))
$$;
create function public.web_resolver_archivo(p_id uuid, p_estado text, p_bytes bigint) returns void
language sql set search_path = '' as $$
  update public.archivos_3d set estado = p_estado, bytes = greatest(p_bytes, 1) where id = p_id and estado = 'pendiente'
$$;

-- Alta de quien administra por primera vez (scripts/primer-admin.mjs). Con un
-- administrador ya dado de alta, se niega: los demás se invitan desde el panel.
create function public.web_primer_admin(p_user uuid, p_nombre text, p_correo text) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.equipo_3d where rol = 'admin' and activo and user_id <> p_user) then
    raise exception 'ya_hay_admin' using errcode = 'P0001';
  end if;
  insert into public.equipo_3d (user_id, nombre, correo, rol) values (p_user, p_nombre, p_correo, 'admin') on conflict (user_id) do nothing;
end $$;

-- Panel -------------------------------------------------------------------------

create function public.panel_sesion() returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  return (select jsonb_build_object('id', user_id, 'nombre', nombre, 'correo', correo, 'rol', rol) from public.equipo_3d where user_id = auth.uid());
end $$;

create function public.panel_resumen() returns jsonb language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  perform privado.vencer();
  return jsonb_build_object(
    'cotizaciones', (select coalesce(jsonb_object_agg(estado, n), '{}') from (select estado, count(*) n from public.cotizaciones_3d group by estado) x),
    'productos', (select coalesce(jsonb_object_agg(disponibilidad, n), '{}') from (select disponibilidad, count(*) n from public.productos_3d where not archivado group by disponibilidad) x),
    'publicados', (select count(*) from public.productos_3d where disponibilidad <> 'borrador' and not archivado),
    'porVencer', privado.lista((select jsonb_agg(jsonb_build_object('id', c.id, 'codigo', c.codigo, 'vence', privado.vigencia(c.id)) order by privado.vigencia(c.id))
      from public.cotizaciones_3d c where c.estado = 'cotizada' and privado.vigencia(c.id) <= privado.hoy() + 2)),
    'actividad', privado.lista((select jsonb_agg(to_jsonb(x) order by x.en desc) from (
      select 'cotizacion' as entidad, c.id::text as entidad_id, c.codigo as nombre, h.a as accion, h.actor_nombre as actor, h.en
        from public.historial_3d h join public.cotizaciones_3d c on c.id = h.cotizacion_id
      union all
      -- la auditoría solo la ve un administrador: RLS la deja vacía para los demás
      select 'producto', p.id, p.nombre, a.accion, a.actor_nombre, a.en
        from public.auditoria_3d a join public.productos_3d p on p.id = a.entidad_id where a.entidad = 'productos'
      order by en desc limit 12) x)));
end $$;

create function public.panel_productos() returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  return privado.lista((select jsonb_agg(privado.producto(p, true) order by p.archivado, p.orden, p.nombre) from public.productos_3d p));
end $$;

create function public.panel_recursos() returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  return jsonb_build_object(
    'categorias', privado.lista((select jsonb_agg(to_jsonb(c) || jsonb_build_object('usos', (select count(*) from public.producto_categorias_3d where categoria_id = c.id)) order by c.orden, c.nombre) from public.categorias_3d c)),
    'materiales', privado.lista((select jsonb_agg(to_jsonb(m) || jsonb_build_object('usos', (select count(*) from public.producto_materiales_3d where material_id = m.id),
        'costo', (select jsonb_build_object('costo_kg', costo_kg, 'densidad', densidad, 'notas', notas) from public.costos_material_3d where material_id = m.id)) order by m.orden, m.nombre) from public.materiales_3d m)),
    'colores', privado.lista((select jsonb_agg(to_jsonb(c) || jsonb_build_object('usos', (select count(*) from public.producto_colores_3d where color_id = c.id),
        'materiales', privado.lista((select jsonb_agg(material_id order by material_id) from public.color_materiales_3d where color_id = c.id))) order by c.orden, c.nombre) from public.colores_3d c)));
end $$;

-- Crea (sin versión) o edita. La versión evita pisar lo que otra persona acaba de guardar.
create function public.panel_guardar_producto(p jsonb, p_version text default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  n public.productos_3d := jsonb_populate_record(null::public.productos_3d, p);
  viejo public.productos_3d;
begin
  perform privado.exigir_equipo();
  if n.modelo_archivo is not null and not exists (select 1 from public.archivos_3d where id = n.modelo_archivo and bucket = 'modelos-3d' and estado = 'subido') then
    raise exception 'modelo' using errcode = 'P0001';
  end if;
  if n.disponibilidad <> 'borrador' and jsonb_array_length(p -> 'categorias') = 0 then raise exception 'incompleto' using errcode = 'P0001'; end if;
  if p_version is null then
    insert into public.productos_3d (id, nombre, resumen, descripcion, imagenes, modelo, dimensiones, opciones, modalidad, disponibilidad, precio, fabricacion, cuidados, limitaciones, relacionados, orden, modelo_archivo, modelo_autorizado)
    values (n.id, n.nombre, n.resumen, n.descripcion, n.imagenes, null, n.dimensiones, n.opciones, n.modalidad, 'borrador', n.precio, n.fabricacion, n.cuidados, n.limitaciones, n.relacionados, n.orden, n.modelo_archivo, false);
  else
    select * into viejo from public.productos_3d where id = n.id for update;
    if not found then raise exception 'permiso' using errcode = '42501'; end if;
    if viejo.actualizado_en::text <> p_version then raise exception 'version' using errcode = 'P0001'; end if;
  end if;

  delete from public.producto_categorias_3d where producto_id = n.id and not (p -> 'categorias') ? categoria_id;
  insert into public.producto_categorias_3d select n.id, x from jsonb_array_elements_text(p -> 'categorias') x on conflict do nothing;
  delete from public.producto_materiales_3d where producto_id = n.id and material_id not in (select x ->> 'id' from jsonb_array_elements(p -> 'materiales') x);
  insert into public.producto_materiales_3d as t select n.id, x ->> 'id', (x ->> 'recargo')::numeric, i from jsonb_array_elements(p -> 'materiales') with ordinality y(x, i)
    on conflict (producto_id, material_id) do update set recargo = excluded.recargo, orden = excluded.orden;
  delete from public.producto_colores_3d where producto_id = n.id and color_id not in (select x ->> 'id' from jsonb_array_elements(p -> 'colores') x);
  insert into public.producto_colores_3d as t select n.id, x ->> 'id', (x ->> 'recargo')::numeric, i from jsonb_array_elements(p -> 'colores') with ordinality y(x, i)
    on conflict (producto_id, color_id) do update set recargo = excluded.recargo, orden = excluded.orden;
  delete from public.variantes_3d where producto_id = n.id and id not in (select x ->> 'id' from jsonb_array_elements(p -> 'variantes') x);
  insert into public.variantes_3d as t (producto_id, id, nombre, precio, dimensiones, material_id, color_id, disponible, orden)
    select n.id, x ->> 'id', x ->> 'nombre', (x ->> 'precio')::numeric, nullif(x -> 'dimensiones', 'null'), x ->> 'materialId', x ->> 'colorId', (x ->> 'disponible')::boolean, i
    from jsonb_array_elements(p -> 'variantes') with ordinality y(x, i)
    on conflict (producto_id, id) do update set nombre = excluded.nombre, precio = excluded.precio, dimensiones = excluded.dimensiones,
      material_id = excluded.material_id, color_id = excluded.color_id, disponible = excluded.disponible, orden = excluded.orden;

  -- lo último: publicar o retirar cambia lo que un operador puede tocar
  update public.productos_3d set nombre = n.nombre, resumen = n.resumen, descripcion = n.descripcion, imagenes = n.imagenes,
    dimensiones = nullif(n.dimensiones, 'null'), opciones = n.opciones, modalidad = n.modalidad, disponibilidad = n.disponibilidad, precio = n.precio,
    fabricacion = nullif(n.fabricacion, 'null'), cuidados = n.cuidados, limitaciones = n.limitaciones, relacionados = n.relacionados, orden = n.orden,
    modelo_archivo = n.modelo_archivo, modelo_autorizado = n.modelo_autorizado
    where id = n.id;
  if not found then raise exception 'permiso' using errcode = '42501'; end if;
  return (select privado.producto(x, true) from public.productos_3d x where x.id = n.id);
end $$;

create function public.panel_archivar_producto(p_id text, p_archivado boolean) returns void
language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_admin();
  -- al restaurarlo vuelve como borrador: publicarlo es otra decisión
  update public.productos_3d set archivado = p_archivado, disponibilidad = 'borrador' where id = p_id;
  if not found then raise exception 'no_existe' using errcode = 'P0001'; end if;
end $$;

create function public.panel_guardar_categoria(p jsonb, p_nueva boolean) returns void
language plpgsql set search_path = '' as $$
declare n public.categorias_3d := jsonb_populate_record(null::public.categorias_3d, p);
begin
  perform privado.exigir_admin();
  if p_nueva then insert into public.categorias_3d (id, nombre, descripcion, imagen, orden, activa) values (n.id, n.nombre, n.descripcion, n.imagen, n.orden, n.activa);
  else
    update public.categorias_3d set nombre = n.nombre, descripcion = n.descripcion, imagen = n.imagen, orden = n.orden, activa = n.activa where id = n.id;
    if not found then raise exception 'no_existe' using errcode = 'P0001'; end if;
  end if;
end $$;

create function public.panel_guardar_material(p jsonb, p_nueva boolean) returns void
language plpgsql set search_path = '' as $$
declare n public.materiales_3d := jsonb_populate_record(null::public.materiales_3d, p);
begin
  perform privado.exigir_admin();
  if p_nueva then insert into public.materiales_3d (id, nombre, tipo, nota, descripcion, caracteristicas, observaciones, orden, estado)
    values (n.id, n.nombre, n.tipo, n.nota, n.descripcion, n.caracteristicas, n.observaciones, n.orden, n.estado);
  else
    update public.materiales_3d set nombre = n.nombre, tipo = n.tipo, nota = n.nota, descripcion = n.descripcion, caracteristicas = n.caracteristicas,
      observaciones = n.observaciones, orden = n.orden, estado = n.estado where id = n.id;
    if not found then raise exception 'no_existe' using errcode = 'P0001'; end if;
  end if;
  insert into public.costos_material_3d (material_id, costo_kg, densidad, notas)
    values (n.id, (p -> 'costo' ->> 'costo_kg')::numeric, (p -> 'costo' ->> 'densidad')::numeric, coalesce(p -> 'costo' ->> 'notas', ''))
    on conflict (material_id) do update set costo_kg = excluded.costo_kg, densidad = excluded.densidad, notas = excluded.notas, actualizado_en = now();
end $$;

create function public.panel_guardar_color(p jsonb, p_nueva boolean) returns void
language plpgsql set search_path = '' as $$
declare n public.colores_3d := jsonb_populate_record(null::public.colores_3d, p);
begin
  perform privado.exigir_admin();
  if p_nueva then insert into public.colores_3d (id, nombre, hex, orden, estado) values (n.id, n.nombre, n.hex, n.orden, n.estado);
  else
    update public.colores_3d set nombre = n.nombre, hex = n.hex, orden = n.orden, estado = n.estado where id = n.id;
    if not found then raise exception 'no_existe' using errcode = 'P0001'; end if;
  end if;
  delete from public.color_materiales_3d where color_id = n.id and not (p -> 'materiales') ? material_id;
  insert into public.color_materiales_3d select n.id, x from jsonb_array_elements_text(p -> 'materiales') x on conflict do nothing;
end $$;

create function public.panel_cotizaciones(p_texto text default '', p_estado text default null, p_desde integer default 0) returns jsonb
language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  perform privado.vencer();
  return (with f as (
      select c.id, c.codigo, c.estado, c.servicio, c.producto_nombre, c.nombre, c.cantidad, c.creado_en,
        (select monto from public.propuestas_3d where cotizacion_id = c.id order by creada_en desc limit 1) as monto,
        case when c.estado = 'cotizada' then privado.vigencia(c.id) end as vence
      from public.cotizaciones_3d c
      where (p_estado is null or c.estado = p_estado)
        and (p_texto = '' or strpos(lower(concat_ws(' ', c.codigo, c.nombre, c.telefono, c.correo, c.producto_nombre, c.descripcion)), lower(p_texto)) > 0))
    select jsonb_build_object('total', (select count(*) from f),
      'filas', privado.lista((select jsonb_agg(to_jsonb(x) order by x.creado_en desc) from (select * from f order by creado_en desc offset greatest(p_desde, 0) limit 25) x))));
end $$;

create function public.panel_cotizacion(p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  perform privado.vencer();
  return (select to_jsonb(c) - 'token_hash' || jsonb_build_object(
    'propuestas', privado.lista((select jsonb_agg(to_jsonb(x) order by x.creada_en desc) from public.propuestas_3d x where x.cotizacion_id = c.id)),
    'notas', privado.lista((select jsonb_agg(to_jsonb(x) order by x.en) from public.notas_3d x where x.cotizacion_id = c.id)),
    'historial', privado.lista((select jsonb_agg(to_jsonb(x) order by x.en desc) from public.historial_3d x where x.cotizacion_id = c.id)),
    'archivos', privado.lista((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'bytes', x.bytes, 'estado', x.estado, 'interno', x.bucket = 'internos-3d') order by x.creado_en, x.nombre) from public.archivos_3d x where x.cotizacion_id = c.id)))
    from public.cotizaciones_3d c where c.id = p_id);
end $$;

create function public.panel_mover(p_id uuid, p_estado text, p_motivo text default '') returns void
language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  if p_estado = 'vencida' then raise exception 'transicion' using errcode = 'P0001'; end if; -- la fecha decide, no una persona
  perform set_config('privado.motivo', p_motivo, true);
  update public.cotizaciones_3d set estado = p_estado where id = p_id;
  if not found then raise exception 'no_existe' using errcode = 'P0001'; end if;
end $$;

-- Pide datos al cliente: el mensaje y el cambio de estado van juntos.
create function public.panel_pedir_info(p_id uuid, p_texto text) returns void
language plpgsql set search_path = '' as $$
begin
  perform public.panel_mover(p_id, 'requiere_info');
  insert into public.notas_3d (cotizacion_id, texto, visible, autor) values (p_id, p_texto, true, privado.actor());
end $$;

create function public.panel_nota(p_id uuid, p_texto text, p_visible boolean) returns void
language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  insert into public.notas_3d (cotizacion_id, texto, visible, autor) values (p_id, p_texto, p_visible, privado.actor());
end $$;

create function public.panel_proponer(p_id uuid, p_monto numeric, p_hasta date, p_min integer, p_max integer, p_mensaje text) returns void
language plpgsql set search_path = '' as $$
declare v_estado text;
begin
  perform privado.exigir_equipo();
  select estado into v_estado from public.cotizaciones_3d where id = p_id for update;
  if v_estado is null then raise exception 'no_existe' using errcode = 'P0001'; end if;
  if v_estado not in ('en_revision', 'cotizada', 'vencida') then raise exception 'transicion' using errcode = 'P0001'; end if;
  if p_hasta < privado.hoy() then raise exception 'sin_propuesta' using errcode = 'P0001'; end if;
  insert into public.propuestas_3d (cotizacion_id, monto, vigente_hasta, dias_min, dias_max, mensaje, autor) values (p_id, p_monto, p_hasta, p_min, p_max, p_mensaje, privado.actor());
  update public.cotizaciones_3d set estado = 'cotizada' where id = p_id;
end $$;

create function public.panel_preparar_archivo(p_bucket text, p_nombre text, p_ext text, p_bytes bigint, p_cotizacion uuid default null) returns jsonb
language plpgsql set search_path = '' as $$
declare v_id uuid := gen_random_uuid();
begin
  perform privado.exigir_equipo();
  insert into public.archivos_3d (id, bucket, ruta, nombre, bytes, cotizacion_id, subido_por) values (v_id, p_bucket, v_id || '.' || p_ext, p_nombre, p_bytes, p_cotizacion, auth.uid());
  return jsonb_build_object('id', v_id, 'bucket', p_bucket, 'ruta', v_id || '.' || p_ext);
end $$;
create function public.panel_archivo(p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare a public.archivos_3d;
begin
  perform privado.exigir_equipo();
  select * into a from public.archivos_3d where id = p_id;
  if not found then raise exception 'no_existe' using errcode = 'P0001'; end if;
  if a.bucket = 'referencias-3d' then perform privado.anotar('descargar', 'archivos', a.id::text, jsonb_build_object('nombre', a.nombre)); end if;
  return jsonb_build_object('id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'nombre', a.nombre, 'estado', a.estado, 'propio', a.subido_por = auth.uid());
end $$;

-- Un día de margen: quizá alguien todavía está editando.
create function public.panel_huerfanos() returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform privado.exigir_admin();
  return privado.lista((select jsonb_agg(jsonb_build_object('id', a.id, 'bucket', a.bucket, 'ruta', a.ruta, 'nombre', a.nombre, 'bytes', a.bytes) order by a.creado_en)
    from public.archivos_3d a
    where a.creado_en < now() - interval '1 day' and (a.estado <> 'subido'
      or (a.bucket = 'modelos-3d' and not exists (select 1 from public.productos_3d where modelo_archivo = a.id))
      or (a.bucket = 'productos-3d'
        and not exists (select 1 from public.productos_3d where strpos(imagenes::text, a.ruta) > 0)
        and not exists (select 1 from public.categorias_3d where strpos(imagen, a.ruta) > 0)))));
end $$;
create function public.panel_olvidar_archivos(p_ids uuid[]) returns void language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_admin();
  delete from public.archivos_3d where id = any(p_ids);
  perform privado.anotar('limpiar', 'archivos', '', jsonb_build_object('cantidad', cardinality(p_ids)));
end $$;

create function public.panel_notificaciones() returns jsonb language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  perform privado.vencer();
  return (with n as (select x.*, exists (select 1 from public.notificaciones_leidas_3d l where l.notificacion_id = x.id and l.user_id = auth.uid()) as leida from public.notificaciones_3d x)
    select jsonb_build_object('sinLeer', (select count(*) from n where not leida),
      'lista', privado.lista((select jsonb_agg(to_jsonb(y) - 'clave' - 'enviada_en' order by y.id desc) from (select * from n order by id desc limit 40) y))));
end $$;
create function public.panel_leer(p_hasta bigint) returns void language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  insert into public.notificaciones_leidas_3d select auth.uid(), id from public.notificaciones_3d where id <= p_hasta on conflict do nothing;
end $$;

create function public.panel_configuracion() returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform privado.exigir_equipo();
  return (select to_jsonb(c) - 'id' from public.configuracion_3d c);
end $$;
create function public.panel_guardar_configuracion(p jsonb) returns void language plpgsql set search_path = '' as $$
declare n public.configuracion_3d := jsonb_populate_record(null::public.configuracion_3d, p);
begin
  perform privado.exigir_admin();
  update public.configuracion_3d set nombre = n.nombre, whatsapp = n.whatsapp, correo = n.correo, vigencia_dias = n.vigencia_dias,
    ubicacion = n.ubicacion, horario = n.horario, instrucciones = n.instrucciones, redes = n.redes, actualizado_en = now() where id;
end $$;

create function public.panel_equipo() returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform privado.exigir_admin();
  return privado.lista((select jsonb_agg(to_jsonb(e) order by e.creado_en) from public.equipo_3d e));
end $$;
create function public.panel_exigir_admin() returns void language sql stable set search_path = '' as $$ select privado.exigir_admin() $$;
create function public.panel_agregar_miembro(p_user uuid, p_nombre text, p_correo text, p_rol text) returns void language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_admin();
  insert into public.equipo_3d (user_id, nombre, correo, rol) values (p_user, p_nombre, p_correo, p_rol);
end $$;
create function public.panel_cambiar_miembro(p_user uuid, p_rol text, p_activo boolean) returns void language plpgsql set search_path = '' as $$
begin
  perform privado.exigir_admin();
  update public.equipo_3d set rol = p_rol, activo = p_activo where user_id = p_user;
  if not found then raise exception 'no_existe' using errcode = 'P0001'; end if;
end $$;
create function public.panel_auditoria(p_antes bigint default null) returns jsonb language plpgsql stable set search_path = '' as $$
begin
  perform privado.exigir_admin();
  return privado.lista((select jsonb_agg(to_jsonb(x) order by x.id desc) from (select * from public.auditoria_3d where p_antes is null or id < p_antes order by id desc limit 50) x));
end $$;

-- Permisos: Supabase da acceso a todos por defecto; aquí se quita y se da solo lo justo.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like 'web\_%' or p.proname like 'panel\_%' or p.proname = 'marcar_actualizado_3d') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
    if f::text like '%web\_%' then execute format('grant execute on function %s to service_role', f);
    elsif f::text like '%panel\_%' then execute format('grant execute on function %s to authenticated', f); end if;
  end loop;
end $$;
revoke all on all functions in schema privado from public;
grant execute on all functions in schema privado to authenticated, service_role;
-- estas saltan RLS y solo deben correr desde otras funciones o disparadores
grant update on public.archivos_3d to service_role;
