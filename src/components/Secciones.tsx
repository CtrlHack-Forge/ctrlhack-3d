import { useState } from "react";
import { DEMOS, TRABAJOS } from "../data/contenido";
import { Visor } from "./Visor";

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
      </div>
      <Visor pieza="tecla" nombre="tecla Ctrl de CtrlHack" modo="portada" />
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
              {TRABAJOS.length ? "Explora" : "explora"} estos modelos de demostración: gíralos, acércate y recorre sus capas.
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
          <Visor pieza={demo.id} nombre={demo.nombre} />
        </div>
      </div>
    </section>
  );
}
