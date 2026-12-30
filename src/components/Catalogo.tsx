import { useDeferredValue, useMemo, useRef, useState } from "react";
import { SIN_FILTRO, buscarProductos, filtrosUtiles, type Filtro, type Orden } from "../../shared/busqueda";
import { DISPONIBILIDADES, formatoPrecio, type Catalogo as Datos, type Disponibilidad, type Producto } from "../../shared/catalogo";
import type { Configuracion } from "../../shared/configuracion";
import { desdePrecio } from "../../shared/precios";
import type { FaseCatalogo } from "../lib/catalogo";
import { Ficha } from "./Ficha";
import { Icono } from "./Icono";

export type AlCotizar = (p: Producto, configuracion: Configuracion, cantidad: string) => void;

const TANDA = 12;

function etiquetaPrecio(p: Producto) {
  const desde = desdePrecio(p);
  if (desde) return (desde.varia ? "Desde " : "") + formatoPrecio(desde.monto);
  return p.modalidad === "cotizacion" ? "Se cotiza" : "Precio por definir";
}

export function Estado({ de }: { de: Disponibilidad }) {
  return (
    <span className={`estado estado-${de}`}>
      <i aria-hidden="true" /> {DISPONIBILIDADES[de].nombre}
    </span>
  );
}

interface Props {
  catalogo: Datos;
  fase: FaseCatalogo;
  reintentar: () => void;
  alCotizar: AlCotizar;
}

export function Catalogo({ catalogo, fase, reintentar, alCotizar }: Props) {
  const [filtro, setFiltro] = useState<Filtro>(SIN_FILTRO);
  const [tope, setTope] = useState(TANDA);
  const [abierto, setAbierto] = useState<Producto | null>(null);
  const buscador = useRef<HTMLInputElement>(null);
  const texto = useDeferredValue(filtro.texto);
  const utiles = useMemo(() => filtrosUtiles(catalogo), [catalogo]);
  const lista = useMemo(() => buscarProductos(catalogo, { ...filtro, texto }), [catalogo, filtro, texto]);
  const cuantos = (categoria: string | null) => buscarProductos(catalogo, { ...filtro, texto, categoria }).length;
  const categoria = catalogo.categorias.find((c) => c.id === filtro.categoria);
  const filtrar = (cambio: Partial<Filtro>) => {
    setFiltro((f) => ({ ...f, ...cambio }));
    setTope(TANDA);
  };
  const filtrado = !!(filtro.texto || filtro.categoria || filtro.disponibilidad || filtro.venta);
  const todoEjemplo = catalogo.productos.length > 0 && catalogo.productos.every((p) => p.ejemplo);

  return (
    <section id="catalogo" className="ancho">
      <div className="titulo">
        <h2>Catálogo</h2>
        <p>
          {todoEjemplo
            ? "Estamos preparando los primeros productos. Estos son demostraciones de cómo se verán: todavía no están a la venta."
            : "Diseños propios, listos para entregar o fabricados a pedido. Ábrelos para elegir tus opciones."}
        </p>
        {catalogo.prueba && <p className="aviso">Catálogo ficticio para pruebas: ni los productos ni los precios son reales.</p>}
      </div>

      {fase === "cargando" && (
        <div className="productos" role="status">
          <span className="solo-lector">Cargando el catálogo…</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="producto-hueco" aria-hidden="true" />
          ))}
        </div>
      )}
      {fase === "fallo" && (
        <div className="vacio" role="alert">
          <p>No pudimos cargar el catálogo. Puedes cotizar tu pieza igualmente.</p>
          <button type="button" className="btn-linea" onClick={reintentar}>
            Volver a intentar
          </button>
        </div>
      )}
      {fase === "listo" && !catalogo.productos.length && (
        <div className="vacio">
          <p>
            Todavía no hay productos publicados. <a href="#cotizar">Cuéntanos qué necesitas</a> y lo cotizamos.
          </p>
        </div>
      )}

      {catalogo.productos.length > 0 && (
        <>
          <div className="buscar" role="search" aria-label="Buscar en el catálogo">
            <div className="buscar-texto">
              <Icono tipo="buscar" />
              <input
                ref={buscador}
                type="search"
                aria-label="Buscar por nombre o descripción"
                placeholder="Buscar en el catálogo"
                autoComplete="off"
                enterKeyHint="search"
                value={filtro.texto}
                onChange={(e) => filtrar({ texto: e.target.value })}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              />
            </div>
            {utiles.disponibilidades.length > 0 && (
              <select aria-label="Disponibilidad" value={filtro.disponibilidad ?? ""} onChange={(e) => filtrar({ disponibilidad: (e.target.value || null) as Disponibilidad | null })}>
                <option value="">Toda disponibilidad</option>
                {utiles.disponibilidades.map((d) => (
                  <option key={d} value={d}>
                    {DISPONIBILIDADES[d].nombre}
                  </option>
                ))}
              </select>
            )}
            {utiles.venta && (
              <select aria-label="Tipo de precio" value={filtro.venta ?? ""} onChange={(e) => filtrar({ venta: (e.target.value || null) as Filtro["venta"] })}>
                <option value="">Todos los precios</option>
                <option value="fijo">Con precio</option>
                <option value="cotizar">A cotizar</option>
              </select>
            )}
            {utiles.precio && (
              <select aria-label="Ordenar" value={filtro.orden} onChange={(e) => filtrar({ orden: e.target.value as Orden })}>
                <option value="relevancia">Más relevantes</option>
                <option value="menor">Menor precio</option>
                <option value="mayor">Mayor precio</option>
              </select>
            )}
          </div>
          {utiles.categorias.length > 1 && (
            <div className="filtros" role="group" aria-label="Categoría">
              {[{ id: null, nombre: "Todo" }, ...utiles.categorias].map((c) => (
                <button key={c.nombre} type="button" aria-pressed={filtro.categoria === c.id} onClick={() => filtrar({ categoria: c.id })}>
                  {c.nombre} <span>{cuantos(c.id)}</span>
                </button>
              ))}
            </div>
          )}
          {categoria?.descripcion && <p className="filtro-nota">{categoria.descripcion}</p>}
          <p className="solo-lector" role="status">
            {lista.length} {lista.length === 1 ? "producto" : "productos"}
          </p>
          {lista.length ? (
            <ul className="productos">
              {lista.slice(0, tope).map((p) => (
                <li key={p.id} className="producto">
                  <button type="button" className="producto-abrir" onClick={() => setAbierto(p)} aria-label={`Ver ${p.nombre}`} tabIndex={-1}>
                    <Foto producto={p} />
                  </button>
                  <h3>{p.nombre}</h3>
                  <p className="producto-resumen">{p.resumen}</p>
                  <p className="producto-precio">
                    <strong>{etiquetaPrecio(p)}</strong>
                    <Estado de={p.disponibilidad} />
                  </p>
                  <button type="button" className="btn-linea" onClick={() => setAbierto(p)} aria-label={`Ver detalles de ${p.nombre}`}>
                    Ver detalles
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="vacio">
              <p>Ningún producto coincide con lo que buscas.</p>
              <button
                type="button"
                className="btn-linea"
                onClick={() => {
                  setFiltro(SIN_FILTRO);
                  buscador.current?.focus();
                }}
              >
                {filtrado ? "Quitar los filtros" : "Ver todo"}
              </button>
            </div>
          )}
          {lista.length > tope && (
            <button type="button" className="btn-linea ver-mas" onClick={() => setTope(tope + TANDA)}>
              Ver más productos
            </button>
          )}
        </>
      )}
      {abierto && <Ficha producto={abierto} catalogo={catalogo} alAbrir={setAbierto} alCerrar={() => setAbierto(null)} alCotizar={alCotizar} />}
    </section>
  );
}

function Foto({ producto: p }: { producto: Producto }) {
  return (
    <span className="producto-foto">
      {p.imagenes[0] ? <img src={p.imagenes[0].src} alt="" width="960" height="720" loading="lazy" /> : <span className="sin-foto">Sin imagen</span>}
      {p.imagenes[1] && <img className="producto-otra" src={p.imagenes[1].src} alt="" width="960" height="720" loading="lazy" />}
      {p.ejemplo && <span className="etiqueta">Demostración</span>}
    </span>
  );
}
