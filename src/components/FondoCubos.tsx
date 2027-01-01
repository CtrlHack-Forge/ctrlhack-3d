import { useEffect, useRef, useState } from "react";
import { sinMovimiento } from "../lib/ver";

/** Equipos en los que el fondo no merece la pena: queda el color liso. */
function puede(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (sinMovimiento() || nav.connection?.saveData) return false;
  return (nav.deviceMemory ?? 8) > 1 && (nav.hardwareConcurrency ?? 8) > 2;
}

/**
 * Fondo de cubos de toda la página pública. Se pide cuando el navegador está
 * libre, para no competir con la primera carga.
 */
export function FondoCubos() {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [estado, setEstado] = useState<"espera" | "listo" | "apagado">("espera");

  useEffect(() => {
    let vivo = true;
    let apagar: (() => void) | undefined;
    let reloj = 0;
    const fallar = () => {
      apagar?.();
      apagar = undefined;
      if (vivo) setEstado("apagado");
    };
    const empezar = async () => {
      if (!puede()) return;
      try {
        const { crearCubos } = await import("../three/cubos");
        if (!vivo || !lienzo.current) return;
        apagar = crearCubos(lienzo.current, fallar);
        setEstado("listo");
      } catch (e) {
        console.warn("Fondo 3D no disponible", e);
        fallar();
      }
    };
    const programar = () => (reloj = window.setTimeout(empezar, 600));
    if (document.readyState === "complete") programar();
    else addEventListener("load", programar, { once: true });
    return () => {
      vivo = false;
      clearTimeout(reloj);
      removeEventListener("load", programar);
      apagar?.();
    };
  }, []);

  if (estado === "apagado") return null;
  return (
    <div className={`fondo-cubos${estado === "listo" ? " listo" : ""}`} aria-hidden="true">
      <canvas ref={lienzo} />
    </div>
  );
}
