import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { PiezaId } from "../../shared/modelos";
import { sinMovimiento, soporta3D } from "../lib/ver";
import type { Escena } from "../three/escena";
import { Icono } from "./Icono";

interface Props {
  pieza: PiezaId;
  nombre: string;
  /** «portada»: la escena ocupa el fondo de la sección y solo se controla la impresión. */
  modo?: "completo" | "portada";
}

const GIRO = Math.PI / 6;
/** Si en este tiempo no arranca, se avisa y se ofrece reintentar. */
const ESPERA = 45_000;

/**
 * Visor de impresión. Three.js se descarga solo cuando el visor se acerca a la
 * pantalla; hasta entonces queda la imagen. Si no se puede mostrar, lo dice.
 */
export function Visor({ pieza, nombre, modo = "completo" }: Props) {
  const portada = modo === "portada";
  const caja = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const escena = useRef<Escena | null>(null);
  const actual = useRef(pieza);
  actual.current = pieza;
  const [lista, setLista] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [fallo, setFallo] = useState<"" | "sin3d" | "carga">("");
  const [intento, setIntento] = useState(0);
  const perdidas = useRef(0);
  const [capas, setCapas] = useState(1);
  const [capa, setCapa] = useState(0);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [tocada, setTocada] = useState(false);
  const id = useId();

  const reintentar = () => {
    setFallo("");
    setIntento((n) => n + 1);
  };
  const empezar = (e: Escena) => {
    const total = e.ponerPieza(actual.current);
    setCapas(total);
    if (sinMovimiento()) {
      e.ponerCapa(Math.round(total * 0.6));
      setImprimiendo(false);
    } else {
      e.imprimir();
      setImprimiendo(true);
    }
  };

  useEffect(() => {
    let vivo = true;
    let pedida = false;
    let reloj = 0;
    const fallar = (motivo: "sin3d" | "carga") => {
      clearTimeout(reloj);
      if (!vivo) return;
      escena.current?.destruir();
      escena.current = null;
      setCargando(false);
      setLista(false);
      setFallo(motivo);
    };
    const ver = new IntersectionObserver(
      async ([e]) => {
        escena.current?.activar(e.isIntersecting);
        if (!e.isIntersecting || pedida) return;
        pedida = true;
        if (!soporta3D()) return fallar("sin3d");
        setCargando(true);
        let vencida = false;
        reloj = window.setTimeout(() => {
          vencida = true;
          fallar("carga");
        }, ESPERA);
        try {
          const { crearEscena } = await import("../three/escena");
          if (!vivo || vencida || !canvas.current) return;
          const nueva = crearEscena(canvas.current, {
            alCambiarCapa: setCapa,
            alTerminar: () => setImprimiendo(false),
            // El sistema puede quitar la tarjeta gráfica (suspensión, otra
            // aplicación). La primera vez se recupera sola.
            alPerder: () => {
              if (!vivo) return;
              fallar("carga");
              if (perdidas.current++ < 1) reintentar();
            },
            alInteractuar: () => setTocada(true),
            completa: portada,
            quieta: sinMovimiento(),
            foco: portada ? (w) => (w > 900 ? { x: 0.71, y: 0.455, ancho: 0.58 } : { x: 0.5, ancho: 1 }) : undefined,
          });
          escena.current = nueva;
          nueva.ponerPieza(actual.current);
          await nueva.preparar();
          if (!vivo || escena.current !== nueva) return;
          clearTimeout(reloj);
          empezar(nueva);
          setCargando(false);
          setLista(true);
        } catch (err) {
          console.warn("Visor 3D no disponible", err);
          fallar("carga");
        }
      },
      { rootMargin: "200px" },
    );
    ver.observe(caja.current!);
    return () => {
      vivo = false;
      clearTimeout(reloj);
      ver.disconnect();
      escena.current?.destruir();
      escena.current = null;
    };
  }, [portada, intento]);

  useEffect(() => {
    if (escena.current && lista) empezar(escena.current);
    // al cargar ya empieza sola: aquí solo interesa el cambio de pieza
    // eslint-disable-next-line
  }, [pieza]);

  const terminada = capa >= capas;
  const alternar = () => {
    if (imprimiendo) escena.current?.detener();
    else escena.current?.imprimir();
    setImprimiendo(!imprimiendo);
  };
  const vista = {
    izquierda: () => escena.current?.girar(-GIRO),
    derecha: () => escena.current?.girar(GIRO),
    acercar: () => escena.current?.acercar(1.25),
    alejar: () => escena.current?.acercar(0.8),
    centrar: () => escena.current?.reiniciarVista(),
  };
  const tecla = (e: KeyboardEvent) => {
    const accion: Record<string, (() => void) | undefined> = {
      ArrowLeft: vista.izquierda,
      ArrowRight: vista.derecha,
      ArrowUp: () => escena.current?.inclinar(0.15),
      ArrowDown: () => escena.current?.inclinar(-0.15),
      "+": vista.acercar,
      "-": vista.alejar,
      "0": vista.centrar,
    };
    if (!accion[e.key] || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    accion[e.key]!();
  };

  const activo = lista && !fallo;
  const etiqueta = imprimiendo ? "Pausar" : terminada ? "Repetir" : "Imprimir";
  return (
    <div className={`visor visor-${modo}${activo ? " lista" : ""}`} ref={caja}>
      <div
        className="visor-escena"
        {...(activo && !portada
          ? { tabIndex: 0, role: "group", "aria-label": `${nombre} en 3D. Flechas para girar e inclinar, más y menos para acercar, cero para reiniciar.`, onKeyDown: tecla }
          : {})}
      >
        <img src={`/piezas/${pieza}.webp`} alt={`Modelo de demostración: ${nombre}`} width="960" height="720" />
        {!fallo && <canvas key={intento} ref={canvas} aria-hidden="true" />}
        {activo && !portada && (
          <>
            <span className="visor-estado" role="status">
              {imprimiendo ? "Imprimiendo" : terminada ? "Pieza terminada" : "En pausa"}
            </span>
            <span className={`visor-pista${tocada ? " oculta" : ""}`} aria-hidden="true">
              <Icono tipo="girar" /> Arrastra para girar
            </span>
          </>
        )}
      </div>
      {(cargando || fallo) && (
        <p className="visor-aviso" role="status">
          {cargando ? (
            <>
              <i aria-hidden="true" /> Preparando la vista 3D…
            </>
          ) : fallo === "sin3d" ? (
            "Vista 3D no disponible en este navegador."
          ) : (
            <>
              La vista 3D no arrancó.{" "}
              <button type="button" onClick={reintentar}>
                Reintentar
              </button>
            </>
          )}
        </p>
      )}
      {activo && (
        <div className="visor-control">
          <button type="button" className="visor-play" onClick={alternar}>
            <Icono tipo={imprimiendo ? "pausar" : terminada ? "repetir" : "imprimir"} />
            <span>{etiqueta}</span>
          </button>
          <div className="visor-capas">
            <label htmlFor={id}>
              Capa <b>{String(capa).padStart(2, "0")}</b> de {capas}
              <span>{Math.round((capa / capas) * 100)} %</span>
            </label>
            <input
              id={id}
              type="range"
              min={0}
              max={capas}
              value={capa}
              aria-valuetext={`Capa ${capa} de ${capas}`}
              style={{ "--avance": `${(capa / capas) * 100}%` } as React.CSSProperties}
              onChange={(e) => {
                setImprimiendo(false);
                escena.current?.ponerCapa(Number(e.target.value));
              }}
            />
          </div>
          {!portada && (
            <div className="visor-vista" role="group" aria-label="Vista">
              {(
                [
                  ["izquierda", "Girar a la izquierda"],
                  ["derecha", "Girar a la derecha"],
                  ["alejar", "Alejar"],
                  ["acercar", "Acercar"],
                  ["centrar", "Reiniciar la vista"],
                ] as const
              ).map(([tipo, texto]) => (
                <button key={tipo} type="button" aria-label={texto} title={texto} onClick={vista[tipo]}>
                  <Icono tipo={tipo} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
