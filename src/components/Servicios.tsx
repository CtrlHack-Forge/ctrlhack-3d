import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { ServicioId } from "../../shared/catalogo";
import { LINEAS, type LineaId } from "../data/contenido";
import { useVisto } from "../lib/ver";
import { GATO } from "../three/trazos";

const pieza = (nombre: string, clase = "", alto = 560) => (
  <img className={clase} src={`/piezas/recorte-${nombre}.webp`} alt="" width={alto === 480 ? 480 : 640} height={alto} loading="lazy" />
);

/** Malla digital que se vuelve pieza de abajo hacia arriba, según --p (0 a 1). */
export function DeMallaAPieza({ nombre }: { nombre: string }) {
  return (
    <div className="impresa">
      {pieza(`${nombre}-malla`, "impresa-malla")}
      {pieza(nombre, "impresa-solida")}
      <i />
    </div>
  );
}

function Repisa() {
  return (
    <div className="repisa">
      {pieza("maceta")}
      {pieza("tecla")}
      {pieza("organizador")}
    </div>
  );
}

function Boceto() {
  return (
    <div className="boceto">
      <svg viewBox="0 0 200 200" className="boceto-hoja">
        <g pathLength={1}>
          <path pathLength={1} d={GATO.cuerpo} />
          {GATO.cara.map((d) => (
            <path key={d} pathLength={1} d={d} />
          ))}
          <circle pathLength={1} cx={GATO.ojal.x} cy={GATO.ojal.y} r={GATO.ojal.r} />
        </g>
      </svg>
      {pieza("gato", "boceto-pieza")}
    </div>
  );
}

function Engranajes() {
  return (
    <div className="engranajes">
      {pieza("engranaje", "gira-a", 480)}
      {pieza("engranaje", "gira-b", 480)}
    </div>
  );
}

function Modelo() {
  return (
    <div className="modelo">
      <DeMallaAPieza nombre="soporte" />
      <span className="modelo-archivo">tu-modelo.stl</span>
    </div>
  );
}

// ---- Curva editable: el perfil de un jarrón y su malla de revolución ----
const ALTO = 250;
const RADIOS = { base: 58, cuello: 62 };
const NODOS = [
  { t: 0.36, nombre: "Vientre", min: 45, max: 128 },
  { t: 0.74, nombre: "Cuello", min: 26, max: 110 },
];
/** Curva suave que pasa por la base, los dos nodos y la boca (interpolación de Lagrange). */
function radio(t: number, n: number[]) {
  const xs = [0, NODOS[0].t, NODOS[1].t, 1];
  const ys = [RADIOS.base, n[0], n[1], RADIOS.cuello];
  let r = 0;
  for (let i = 0; i < 4; i++) {
    let l = ys[i];
    for (let j = 0; j < 4; j++) if (j !== i) l *= (t - xs[j]) / (xs[i] - xs[j]);
    r += l;
  }
  return Math.max(12, r);
}

function CurvaEditable() {
  const [nodos, setNodos] = useState([104, 48]);
  const [activo, setActivo] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const Y = (t: number) => 285 - t * ALTO;
  const X = 210;
  const niveles = Array.from({ length: 15 }, (_, i) => i / 14);
  const poner = (i: number, v: number) =>
    setNodos((n) => n.map((x, j) => (j === i ? Math.round(Math.min(NODOS[i].max, Math.max(NODOS[i].min, v))) : x)));
  const mover = (e: PointerEvent) => {
    if (activo == null || !svg.current) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current.getScreenCTM()!.inverse());
    poner(activo, p.x - X);
  };
  const tecla = (i: number) => (e: KeyboardEvent) => {
    const paso = { ArrowRight: 4, ArrowUp: 4, ArrowLeft: -4, ArrowDown: -4 }[e.key];
    if (!paso) return;
    e.preventDefault();
    poner(i, nodos[i] + paso);
  };
  const linea = (a: number) =>
    "M" + Array.from({ length: 41 }, (_, i) => i / 40).map((t) => `${(X + radio(t, nodos) * Math.cos(a)).toFixed(1)} ${(Y(t) + radio(t, nodos) * 0.24 * Math.sin(a)).toFixed(1)}`).join("L");
  return (
    <div className="curva">
      <svg ref={svg} viewBox="0 0 440 330" onPointerMove={mover} onPointerUp={() => setActivo(null)} onPointerCancel={() => setActivo(null)}>
        <g className="curva-malla">
          {niveles.map((t) => (
            <ellipse key={t} cx={X} cy={Y(t)} rx={radio(t, nodos)} ry={radio(t, nodos) * 0.24} />
          ))}
          {Array.from({ length: 12 }, (_, i) => (
            <path key={i} d={linea((i / 12) * Math.PI * 2)} />
          ))}
        </g>
        <path className="curva-eje" d={`M${X} 12V312`} />
        <path className="curva-perfil" d={linea(0)} />
        {NODOS.map((n, i) => (
          <g key={n.nombre}>
            <path className="curva-tirador" d={`M${X} ${Y(n.t)}H${X + nodos[i]}`} />
            <g
              className="curva-nodo"
              role="slider"
              tabIndex={0}
              aria-label={`${n.nombre} del jarrón`}
              aria-valuemin={n.min}
              aria-valuemax={n.max}
              aria-valuenow={nodos[i]}
              transform={`translate(${X + nodos[i]} ${Y(n.t)})`}
              onKeyDown={tecla(i)}
              onPointerDown={(e) => {
                setActivo(i);
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
            >
              <circle r="24" fill="transparent" />
              <rect x="-7" y="-7" width="14" height="14" transform="rotate(45)" />
            </g>
          </g>
        ))}
      </svg>
      <p>Mueve los puntos: así se modela.</p>
    </div>
  );
}

const FIGURAS: Record<LineaId, ReactNode> = {
  propios: <Repisa />,
  personalizadas: <Boceto />,
  funcionales: <Engranajes />,
  impresion: <Modelo />,
  modelado: <CurvaEditable />,
};

function Zona({ linea: l, alCotizar }: { linea: (typeof LINEAS)[number]; alCotizar: (s: ServicioId) => void }) {
  const [ref, visto] = useVisto<HTMLLIElement>();
  return (
    <li ref={ref} className={`zona zona-${l.id}${visto ? " vista" : ""}`} style={{ "--p": visto ? 1 : 0 } as CSSProperties}>
      {/* la curva se puede manejar; el resto es ilustración */}
      <div className="zona-figura" aria-hidden={l.id !== "modelado" || undefined}>
        {FIGURAS[l.id]}
      </div>
      <div className="zona-texto">
        <h3>{l.titulo}</h3>
        <p>{l.texto}</p>
        <a className="btn-linea" href={l.cotizar ? "#cotizar" : "#catalogo"} onClick={() => l.cotizar && alCotizar(l.cotizar)}>
          {l.accion}
        </a>
      </div>
    </li>
  );
}

export function Servicios({ alCotizar }: { alCotizar: (s: ServicioId) => void }) {
  return (
    <section id="servicios" className="ancho">
      <div className="titulo">
        <h2>Qué hacemos</h2>
        <p>Entra por donde estés: con una idea suelta, con medidas o con el archivo listo.</p>
      </div>
      <ul className="mesa">
        {LINEAS.map((l) => (
          <Zona key={l.id} linea={l} alCotizar={alCotizar} />
        ))}
      </ul>
      <p className="nota-ia">Modelamos a mano y nos apoyamos en herramientas de IA cuando ayudan. Una persona del equipo revisa cada pieza.</p>
    </section>
  );
}
