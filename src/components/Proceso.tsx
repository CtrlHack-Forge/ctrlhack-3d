import { useEffect, useRef, type ReactNode } from "react";
import { ETAPAS, TIPOS_PRECIO } from "../data/contenido";
import { sinMovimiento } from "../lib/ver";
import { DeMallaAPieza } from "./Servicios";

const imagen = (n: string) => <img src={`/piezas/recorte-${n}.webp`} alt="" width="640" height="560" loading="lazy" />;

// La misma maceta recorre las cinco etapas. Cada figura se mueve con --p (0 a 1).
const FIGURAS: ReactNode[] = [
  <svg viewBox="0 0 320 280" className="f-idea">
    <path className="f-hoja" d="M52 18H250L272 40V262H52Z" />
    <g className="f-lapiz">
      <path pathLength={1} d="M104 104Q120 92 136 102Q152 112 166 101Q182 91 198 102Q210 110 218 102" />
      <path pathLength={1} d="M104 104Q100 160 126 218H194Q222 160 218 102" />
      <path pathLength={1} d="M128 108Q122 160 146 217M160 106Q152 160 172 217M192 101Q186 156 192 216" />
      <path pathLength={1} d="M160 98Q158 74 168 56M163 78Q142 74 138 56Q158 54 164 74M167 68Q186 66 192 46Q170 44 166 64" />
    </g>
  </svg>,
  <div className="f-modelo">
    {imagen("maceta-malla")}
    <svg viewBox="0 0 320 280">
      <path pathLength={1} d="M48 52V232M40 52H56M40 232H56" />
      <path pathLength={1} d="M78 262H242M78 254V270M242 254V270" />
    </svg>
    <span className="cota cota-y">Alto</span>
    <span className="cota cota-x">Ancho</span>
  </div>,
  <div className="f-ticket">
    <div>
      <b>Tu cotización</b>
      <code>CH3D-••••••</code>
      <i>Pieza</i>
      <i>Cantidad</i>
      <i>Material</i>
      <strong>Tu precio</strong>
    </div>
  </div>,
  <div className="f-chat">
    <p>Hola, quiero continuar con mi cotización.</p>
    <p>¡Perfecto! Coordinemos la compra y la entrega.</p>
  </div>,
  <div className="f-entrega">
    <DeMallaAPieza nombre="maceta" />
    <svg viewBox="0 0 320 280">
      <path d="M160 74Q156 44 166 14M162 52Q128 50 116 22Q150 14 163 46M165 38Q192 34 204 8Q172 2 165 32" />
    </svg>
  </div>,
];

export function Proceso() {
  const lista = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const ol = lista.current!;
    const textos = [...ol.querySelectorAll<HTMLElement>(".etapa-texto")];
    const figuras = [...ol.querySelectorAll<HTMLElement>(".etapa-figura")];
    const quieto = sinMovimiento();
    let pedido = 0;
    const medir = () => {
      pedido = 0;
      const vh = window.innerHeight;
      const fija = getComputedStyle(figuras[0]).position === "sticky";
      let activa = 0;
      // en escritorio manda el texto (la figura está fija); en celular, la propia figura
      const avances = (fija ? textos : figuras).map((e, i) => {
        const r = e.getBoundingClientRect();
        const p = Math.min(1, Math.max(0, (vh * (fija ? 0.72 : 0.92) - r.top) / (vh * (fija ? 0.42 : 0.55))));
        if (p > 0.12) activa = i;
        return p;
      });
      figuras.forEach((f, i) => {
        f.style.setProperty("--p", quieto ? "1" : avances[i].toFixed(3));
        f.classList.toggle("activa", i === activa);
        textos[i].classList.toggle("activa", i === activa);
      });
      const total = ol.getBoundingClientRect();
      ol.style.setProperty("--avance", Math.min(1, Math.max(0, (vh * 0.6 - total.top) / total.height)).toFixed(3));
    };
    const pedir = () => void (pedido ||= requestAnimationFrame(medir));
    const ver = new IntersectionObserver(([e]) => {
      const f = e.isIntersecting ? window.addEventListener : window.removeEventListener;
      f("scroll", pedir, { passive: true } as AddEventListenerOptions);
      f("resize", pedir);
      pedir();
    });
    ver.observe(ol);
    return () => {
      ver.disconnect();
      cancelAnimationFrame(pedido);
      window.removeEventListener("scroll", pedir);
      window.removeEventListener("resize", pedir);
    };
  }, []);

  return (
    <section id="proceso" className="proceso">
      <div className="ancho">
        <div className="titulo">
          <h2>Cómo funciona</h2>
        </div>
        <ol className="etapas" ref={lista}>
          {ETAPAS.map((e, i) => (
            <li key={e.titulo}>
              <div className="etapa-texto" style={{ gridRow: i + 1 }}>
                <span aria-hidden="true">{i + 1}</span>
                <h3>{e.titulo}</h3>
                <p>{e.texto}</p>
              </div>
              <div className="etapa-figura" aria-hidden="true">
                {FIGURAS[i]}
              </div>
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
      </div>
    </section>
  );
}
