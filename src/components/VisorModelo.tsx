import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Formato3D } from "../../shared/catalogo";
import { soporta3D } from "../lib/ver";
import type { EscenaModelo } from "../three/modelo";
import { Icono } from "./Icono";

/** Modelo 3D subido por el equipo. Se descarga al abrir la vista, no antes. */
export function VisorModelo({ url, formato, nombre }: { url: () => Promise<string>; formato: Formato3D; nombre: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const escena = useRef<EscenaModelo | null>(null);
  const [estado, setEstado] = useState<"cargando" | "listo" | "sin3d" | "fallo">("cargando");
  const [intento, setIntento] = useState(0);
  const pedir = useRef(url);
  pedir.current = url;

  useEffect(() => {
    let vivo = true;
    const corte = new AbortController();
    if (!soporta3D()) return setEstado("sin3d");
    setEstado("cargando");
    (async () => {
      const [{ abrirModelo }, datos] = await Promise.all([
        import("../three/modelo"),
        (async () => {
          const r = await fetch(await pedir.current(), { signal: AbortSignal.any([corte.signal, AbortSignal.timeout(60_000)]) });
          if (!r.ok) throw new Error(`modelo: ${r.status}`);
          return r.arrayBuffer();
        })(),
      ]);
      if (!vivo || !canvas.current) return;
      const nueva = await abrirModelo(canvas.current, datos, formato, () => vivo && setEstado("fallo"));
      if (!vivo) return nueva.destruir();
      escena.current = nueva;
      setEstado("listo");
    })().catch((e) => {
      if (!vivo) return;
      console.warn("Modelo 3D no disponible", e);
      setEstado("fallo");
    });
    return () => {
      vivo = false;
      corte.abort();
      escena.current?.destruir();
      escena.current = null;
    };
  }, [formato, intento]);

  const acciones = {
    izquierda: () => escena.current?.girar(-Math.PI / 6),
    derecha: () => escena.current?.girar(Math.PI / 6),
    alejar: () => escena.current?.acercar(0.8),
    acercar: () => escena.current?.acercar(1.25),
    centrar: () => escena.current?.centrar(),
  };
  const tecla = (e: KeyboardEvent) => {
    const accion: Record<string, (() => void) | undefined> = {
      ArrowLeft: acciones.izquierda,
      ArrowRight: acciones.derecha,
      ArrowUp: () => escena.current?.inclinar(0.15),
      ArrowDown: () => escena.current?.inclinar(-0.15),
      "+": acciones.acercar,
      "-": acciones.alejar,
      "0": acciones.centrar,
    };
    if (!accion[e.key] || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    accion[e.key]!();
  };
  const listo = estado === "listo";
  return (
    <div className={`visor visor-completo visor-modelo${listo ? " lista" : ""}`}>
      <div
        className="visor-escena"
        {...(listo ? { tabIndex: 0, role: "group", "aria-label": `${nombre} en 3D. Flechas para girar e inclinar, más y menos para acercar, cero para reiniciar.`, onKeyDown: tecla } : {})}
      >
        <canvas key={intento} ref={canvas} aria-hidden="true" />
      </div>
      {!listo && (
        <p className="visor-aviso" role="status">
          {estado === "cargando" ? (
            <>
              <i aria-hidden="true" /> Preparando la vista 3D…
            </>
          ) : estado === "sin3d" ? (
            "Vista 3D no disponible en este navegador."
          ) : (
            <>
              No pudimos mostrar el modelo.{" "}
              <button type="button" onClick={() => setIntento((n) => n + 1)}>
                Reintentar
              </button>
            </>
          )}
        </p>
      )}
      {listo && (
        <div className="visor-control">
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
              <button key={tipo} type="button" aria-label={texto} title={texto} onClick={acciones[tipo]}>
                <Icono tipo={tipo} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
