import { useEffect, useRef, useState } from "react";
import { CATEGORIAS, PRODUCTOS, filtrarProductos, formatoPrecio, precioDe, type Filtro, type Producto } from "../../shared/catalogo";
import { Icono } from "./Icono";
import { Visor } from "./Visor";
import { BotonWhatsApp } from "./WhatsApp";

export type OpcionesProducto = { varianteId: string; color: string };
type AlCotizar = (p: Producto, o: OpcionesProducto) => void;

/** «Desde» solo si alguna variante cambia el precio. */
function etiquetaPrecio(p: Producto) {
  const precios = [...new Set((p.variantes.length ? p.variantes.map((v) => precioDe(p, v.id)) : [p.precio]).filter((x) => x != null))];
  if (!precios.length) return p.ejemplo ? "Precio por definir" : "Precio a cotizar";
  return (precios.length > 1 ? "Desde " : "") + formatoPrecio(Math.min(...precios));
}

export function Catalogo({ alCotizar, productos = PRODUCTOS }: { alCotizar: AlCotizar; productos?: Producto[] }) {
  const [filtro, setFiltro] = useState<Filtro>({ categoria: null, venta: null });
  const [abierto, setAbierto] = useState<Producto | null>(null);
  const cuantos = (f: Partial<Filtro>) => filtrarProductos(productos, { ...filtro, ...f }).length;
  const categorias = CATEGORIAS.filter((c) => productos.some((p) => p.categoria === c.id));
  const hayDosVentas = (["fijo", "cotizar"] as const).every((venta) => filtrarProductos(productos, { categoria: null, venta }).length);
  const lista = filtrarProductos(productos, filtro);
  const hayEjemplos = productos.some((p) => p.ejemplo);

  return (
    <section id="catalogo" className="ancho">
      <div className="titulo">
        <h2>Catálogo</h2>
        <p>
          {hayEjemplos
            ? "Estamos preparando los primeros productos. Estos son demostraciones de cómo se verán: todavía no están a la venta."
            : "Diseños propios. Elige uno y coordina la compra por WhatsApp."}
        </p>
      </div>
      <div className="filtros">
        <div role="group" aria-label="Categoría">
          {[{ id: null, nombre: "Todo" }, ...categorias].map((c) => (
            <button key={c.nombre} type="button" aria-pressed={filtro.categoria === c.id} onClick={() => setFiltro({ ...filtro, categoria: c.id })}>
              {c.nombre} <span>{cuantos({ categoria: c.id })}</span>
            </button>
          ))}
        </div>
        {hayDosVentas && (
          <div role="group" aria-label="Tipo de precio">
            {(
              [
                ["fijo", "Precio fijo"],
                ["cotizar", "A cotizar"],
              ] as const
            ).map(([venta, nombre]) => (
              <button key={venta} type="button" aria-pressed={filtro.venta === venta} onClick={() => setFiltro({ ...filtro, venta: filtro.venta === venta ? null : venta })}>
                {nombre} <span>{cuantos({ venta })}</span>
              </button>
            ))}
          </div>
        )}
        <p className="solo-lector" role="status">
          {lista.length} {lista.length === 1 ? "producto" : "productos"}
        </p>
      </div>
      {lista.length ? (
        <ul className="productos">
          {lista.map((p) => (
            <li key={p.id} className="producto">
              <button type="button" className="producto-abrir" onClick={() => setAbierto(p)} aria-label={`Ver ${p.nombre}`}>
                <span className="producto-foto">
                  <img src={p.imagenes[0].src} alt="" width="960" height="720" loading="lazy" />
                  {p.imagenes[1] && <img className="producto-otra" src={p.imagenes[1].src} alt="" width="960" height="720" loading="lazy" />}
                  {p.ejemplo && <span className="etiqueta">Demostración</span>}
                </span>
              </button>
              <h3>{p.nombre}</h3>
              <p className="producto-precio">{etiquetaPrecio(p)}</p>
              <button type="button" className="btn-linea" onClick={() => setAbierto(p)} aria-label={`Ver detalles de ${p.nombre}`}>
                Ver detalles
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>No hay productos con estos filtros.</p>
      )}
      {abierto && <Ficha producto={abierto} alCerrar={() => setAbierto(null)} alCotizar={alCotizar} />}
    </section>
  );
}

function Ficha({ producto: p, alCerrar, alCotizar }: { producto: Producto; alCerrar: () => void; alCotizar: AlCotizar }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [vista, setVista] = useState<number | "3d">(0);
  const [varianteId, setVariante] = useState(p.variantes[0]?.id ?? "");
  const [color, setColor] = useState(p.colores[0]?.nombre ?? "");
  const precio = precioDe(p, varianteId);
  const comprable = precio != null && !p.ejemplo;
  const eleccion = [p.variantes.find((v) => v.id === varianteId)?.nombre, color].filter(Boolean).join(", ");

  useEffect(() => dialogo.current?.showModal(), []);

  return (
    <dialog
      ref={dialogo}
      className="ficha"
      aria-labelledby="ficha-titulo"
      onClose={alCerrar}
      onClick={(e) => e.target === e.currentTarget && dialogo.current?.close()}
    >
      <div className="ficha-cuerpo">
        <button type="button" className="ficha-cerrar" aria-label="Cerrar" onClick={() => dialogo.current?.close()}>
          <Icono tipo="cerrar" />
        </button>
        <div className="ficha-galeria">
          {vista === "3d" && p.modelo ? (
            <Visor pieza={p.modelo} nombre={p.nombre} />
          ) : (
            <img className="ficha-imagen" src={p.imagenes[vista as number].src} alt={p.imagenes[vista as number].alt} width="960" height="720" />
          )}
          <div className="ficha-vistas" role="group" aria-label="Vistas del producto">
            {p.imagenes.map((im, i) => (
              <button key={im.src} type="button" aria-pressed={vista === i} aria-label={im.alt} onClick={() => setVista(i)}>
                <img src={im.src} alt="" width="960" height="720" />
              </button>
            ))}
            {p.modelo && (
              <button type="button" className="ficha-3d" aria-pressed={vista === "3d"} onClick={() => setVista("3d")}>
                Ver en 3D
              </button>
            )}
          </div>
        </div>
        <div className="ficha-datos">
          {p.ejemplo && <span className="etiqueta">Demostración</span>}
          <h2 id="ficha-titulo">{p.nombre}</h2>
          <p>{p.descripcion}</p>
          <div className="ficha-precio">
            {precio != null ? (
              <>
                <strong>{formatoPrecio(precio)}</strong>
                <span>Precio fijo por unidad</span>
              </>
            ) : (
              <>
                <strong>{p.ejemplo ? "Precio por definir" : "Precio a cotizar"}</strong>
                <span>{p.ejemplo ? "Aún no está a la venta" : "Te respondemos con el valor exacto"}</span>
              </>
            )}
          </div>
          {p.variantes.length > 0 && (
            <fieldset>
              <legend>Variante</legend>
              <div className="opciones">
                {p.variantes.map((v) => (
                  <label key={v.id}>
                    <input type="radio" name="variante" checked={varianteId === v.id} onChange={() => setVariante(v.id)} />
                    <span>{v.nombre}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {p.colores.length > 0 && (
            <fieldset>
              <legend>Color</legend>
              <div className="opciones">
                {p.colores.map((c) => (
                  <label key={c.nombre}>
                    <input type="radio" name="color" checked={color === c.nombre} onChange={() => setColor(c.nombre)} />
                    <span>
                      <i className="muestra" style={{ background: c.hex }} /> {c.nombre}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <dl>
            <div>
              <dt>Dimensiones</dt>
              <dd>{p.dimensiones ? `${p.dimensiones.x} × ${p.dimensiones.y} × ${p.dimensiones.z} mm` : "Por definir"}</dd>
            </div>
            {!p.colores.length && (
              <div>
                <dt>Colores</dt>
                <dd>Por definir</dd>
              </div>
            )}
            <div>
              <dt>Categoría</dt>
              <dd>{CATEGORIAS.find((c) => c.id === p.categoria)?.nombre}</dd>
            </div>
          </dl>
          <div className="acciones">
            <a
              className="btn"
              href="#cotizar"
              onClick={() => {
                dialogo.current?.close();
                alCotizar(p, { varianteId, color });
              }}
            >
              {comprable ? "Pedir aquí" : "Cotizar aquí"}
            </a>
            <BotonWhatsApp
              mensaje={
                comprable
                  ? `Hola, CtrlHack 3D. Quiero comprar «${p.nombre}»${eleccion && ` (${eleccion})`} a ${formatoPrecio(precio)}.`
                  : `Hola, CtrlHack 3D. Quiero consultar por «${p.nombre}»${eleccion && ` (${eleccion})`}.`
              }
            >
              {comprable ? "Comprar por WhatsApp" : "Consultar por WhatsApp"}
            </BotonWhatsApp>
          </div>
        </div>
      </div>
    </dialog>
  );
}
