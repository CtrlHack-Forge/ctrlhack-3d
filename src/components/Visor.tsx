import { useEffect, useId, useRef, useState } from "react";
import type { Escena } from "../three/escena";
import type { PiezaId } from "../three/piezas";

interface Props {
  pieza: PiezaId;
  nombre: string;
  /** Imprime la pieza sola la primera vez que se ve. */
  auto?: boolean;
}

const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Visor con control de capas. Three.js se descarga solo cuando el visor se
 * acerca a la pantalla; hasta entonces (o si no hay WebGL) queda la imagen.
 */
export function Visor({ pieza, nombre, auto = false }: Props) {
  const caja = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const escena = useRef<Escena | null>(null);
  const actual = useRef(pieza);
  actual.current = pieza;
  const [lista, setLista] = useState(false);
  const [fallo, setFallo] = useState(false);
  const [capas, setCapas] = useState(1);
  const [capa, setCapa] = useState(0);
  const [imprimiendo, setImprimiendo] = useState(false);
  const id = useId();

  useEffect(() => {
    let vivo = true;
    let pedida = false;
    const ver = new IntersectionObserver(
      async ([e]) => {
        escena.current?.activar(e.isIntersecting);
        if (!e.isIntersecting || pedida) return;
        pedida = true;
        try {
          const { crearEscena } = await import("../three/escena");
          if (!vivo || !canvas.current) return;
          const nueva = crearEscena(canvas.current, {
            alCambiarCapa: setCapa,
            alTerminar: () => setImprimiendo(false),
            alPerder: () => setFallo(true),
          });
          escena.current = nueva;
          const total = nueva.ponerPieza(actual.current);
          setCapas(total);
          if (auto && !sinMovimiento()) {
            nueva.imprimir();
            setImprimiendo(true);
          } else nueva.ponerCapa(Math.round(total * 0.6));
          setLista(true);
        } catch (err) {
          console.warn("Visor 3D no disponible", err);
          if (vivo) setFallo(true);
        }
      },
      { rootMargin: "200px" },
    );
    ver.observe(caja.current!);
    return () => {
      vivo = false;
      ver.disconnect();
      escena.current?.destruir();
      escena.current = null;
    };
  }, [auto]);

  useEffect(() => {
    const e = escena.current;
    if (!e) return;
    const total = e.ponerPieza(pieza);
    setCapas(total);
    e.ponerCapa(sinMovimiento() ? Math.round(total * 0.6) : 0);
    if (!sinMovimiento()) {
      e.imprimir();
      setImprimiendo(true);
    }
  }, [pieza]);

  const alternar = () => {
    if (imprimiendo) escena.current?.detener();
    else escena.current?.imprimir();
    setImprimiendo(!imprimiendo);
  };

  return (
    <div className={`visor${lista && !fallo ? " lista" : ""}`} ref={caja}>
      <div className="visor-escena">
        <img src={`/piezas/${pieza}.webp`} alt={`Modelo de demostración: ${nombre}`} width="960" height="720" />
        {!fallo && <canvas ref={canvas} aria-hidden="true" />}
      </div>
      {lista && !fallo && (
        <div className="visor-control">
          <label htmlFor={id}>
            Capa <output>{String(capa).padStart(2, "0")}</output> de {capas}
          </label>
          <input
            id={id}
            type="range"
            min={0}
            max={capas}
            value={capa}
            style={{ "--avance": `${(capa / capas) * 100}%` } as React.CSSProperties}
            onChange={(e) => {
              setImprimiendo(false);
              escena.current?.ponerCapa(Number(e.target.value));
            }}
          />
          <button type="button" onClick={alternar}>
            {imprimiendo ? "Pausar" : capa >= capas ? "Repetir" : "Imprimir"}
          </button>
        </div>
      )}
    </div>
  );
}
