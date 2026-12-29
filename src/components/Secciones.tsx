import { useState } from "react";
import { PRODUCTOS, formatoPrecio, type ServicioId } from "../../shared/catalogo";
import { DEMOS, LINEAS, PASOS, TIPOS_PRECIO, TRABAJOS } from "../data/contenido";
import { Visor } from "./Visor";
import { BotonWhatsApp } from "./WhatsApp";

type Cotizar = (servicio: ServicioId, productoId?: string) => void;

export function Portada() {
  return (
    <section className="portada">
      <div className="ancho">
        <div className="portada-texto">
          <h1>Lo imaginas. Lo hacemos capa&nbsp;por&nbsp;capa.</h1>
          <p>Diseñamos, modelamos e imprimimos piezas en 3D: productos propios, encargos a tu medida y prototipos que funcionan.</p>
          <div className="acciones">
            <a className="btn" href="#cotizar">
              Cotizar mi pieza
            </a>
            <a className="btn-linea" href="#catalogo">
              Ver catálogo
            </a>
          </div>
        </div>
        <Visor pieza="tecla" nombre="tecla Ctrl de CtrlHack" auto />
      </div>
    </section>
  );
}

export function Servicios({ alCotizar }: { alCotizar: Cotizar }) {
  return (
    <section id="servicios" className="ancho">
      <div className="titulo">
        <h2>Qué hacemos</h2>
        <p>Entra por donde estés: con una idea suelta, con medidas o con el archivo listo.</p>
      </div>
      <ul className="lineas">
        {LINEAS.map((l) => (
          <li key={l.titulo}>
            <div>
              <h3>{l.titulo}</h3>
              <p>{l.texto}</p>
            </div>
            <dl>
              <div>
                <dt>Traes</dt>
                <dd>{l.traes}</dd>
              </div>
              <div>
                <dt>Recibes</dt>
                <dd>{l.recibes}</dd>
              </div>
            </dl>
            <a
              className="btn-linea"
              href={l.cotizar ? "#cotizar" : "#catalogo"}
              onClick={() => l.cotizar && alCotizar(l.cotizar)}
            >
              {l.accion}
            </a>
          </li>
        ))}
      </ul>
      <p className="nota-ia">
        Modelamos a mano y nos apoyamos en herramientas de IA cuando ayudan. Una persona del equipo revisa cada pieza.
      </p>
    </section>
  );
}

export function Catalogo({ alCotizar }: { alCotizar: Cotizar }) {
  const hayEjemplos = PRODUCTOS.some((p) => p.ejemplo);
  return (
    <section id="catalogo" className="ancho">
      <div className="titulo">
        <h2>Catálogo</h2>
        <p>
          {hayEjemplos
            ? "Estamos preparando los primeros productos. Estos son ejemplos de cómo se verán: todavía no están a la venta."
            : "Diseños propios. Elige uno y coordina la compra por WhatsApp."}
        </p>
      </div>
      <ul className="productos">
        {PRODUCTOS.map((p) => (
          <li key={p.id} className="producto">
            <div className="producto-foto">
              <img src={p.imagen} alt={p.nombre} width="960" height="720" loading="lazy" />
              {p.ejemplo && <span className="etiqueta">Ejemplo</span>}
            </div>
            <h3>{p.nombre}</h3>
            <p>{p.descripcion}</p>
            <p className="producto-precio">{p.precio == null ? "Precio por definir" : formatoPrecio(p.precio)}</p>
            <div className="acciones">
              <BotonWhatsApp
                className="btn"
                mensaje={
                  p.precio == null || p.ejemplo
                    ? `Hola, CtrlHack 3D. Quiero consultar por «${p.nombre}».`
                    : `Hola, CtrlHack 3D. Quiero comprar «${p.nombre}» (${formatoPrecio(p.precio)}).`
                }
              >
                {p.precio == null || p.ejemplo ? "Consultar" : "Comprar por WhatsApp"}
              </BotonWhatsApp>
              <a className="btn-linea" href="#cotizar" onClick={() => alCotizar("producto", p.id)} aria-label={`Cotizar ${p.nombre}`}>
                Cotizar aquí
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Trabajos() {
  const [i, setI] = useState(0);
  const demo = DEMOS[i];
  return (
    <section id="trabajos" className="trabajos">
      <div className="ancho">
        {TRABAJOS.length > 0 && (
          <>
            <div className="titulo">
              <h2>Trabajos</h2>
            </div>
            <ul className="productos">
              {TRABAJOS.map((t) => (
                <li key={t.titulo} className="producto">
                  <div className="producto-foto">
                    <img src={t.imagen} alt={t.titulo} loading="lazy" />
                  </div>
                  <h3>{t.titulo}</h3>
                  <p>{t.texto}</p>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="taller">
          <div className="taller-texto">
            <h2>{TRABAJOS.length ? "Míralo por dentro" : "Trabajos y ejemplos"}</h2>
            <p>
              {!TRABAJOS.length && "Aquí irán nuestros trabajos terminados. Mientras tanto, "}
              {TRABAJOS.length ? "Explora" : "explora"} estos modelos de demostración: mueve las capas y arrastra la pieza para girarla.
            </p>
            <div className="taller-lista" role="group" aria-label="Modelos de demostración">
              {DEMOS.map((d, n) => (
                <button key={d.id} type="button" aria-pressed={n === i} onClick={() => setI(n)}>
                  <strong>{d.nombre}</strong>
                  <span>{d.texto}</span>
                </button>
              ))}
            </div>
          </div>
          <Visor pieza={demo.id} nombre={demo.nombre} auto />
        </div>
      </div>
    </section>
  );
}

export function Proceso() {
  return (
    <section id="proceso" className="ancho">
      <div className="titulo">
        <h2>Cómo funciona</h2>
      </div>
      <ol className="pasos">
        {PASOS.map((p) => (
          <li key={p.titulo}>
            <h3>{p.titulo}</h3>
            <p>{p.texto}</p>
          </li>
        ))}
      </ol>
      <div className="precios">
        <h3>Tres formas de poner precio</h3>
        <dl>
          {TIPOS_PRECIO.map((t) => (
            <div key={t.titulo}>
              <dt>{t.titulo}</dt>
              <dd>{t.texto}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
