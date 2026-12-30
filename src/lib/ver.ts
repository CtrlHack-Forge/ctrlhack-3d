import { useEffect, useRef, useState } from "react";

export const sinMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** true desde la primera vez que el elemento se ve lo suficiente. */
export function useVisto<T extends Element>(parte = 0.45) {
  const ref = useRef<T>(null);
  const [visto, setVisto] = useState(false);
  useEffect(() => {
    if (sinMovimiento()) return setVisto(true);
    const ver = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setVisto(true);
        ver.disconnect();
      },
      { threshold: parte },
    );
    ver.observe(ref.current!);
    return () => ver.disconnect();
  }, [parte]);
  return [ref, visto] as const;
}

let puede3D: boolean | undefined;
/** Comprueba WebGL 2 antes de descargar el motor 3D. Se mira una sola vez. */
export function soporta3D() {
  if (puede3D === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2");
    puede3D = !!gl;
    // los navegadores limitan los contextos abiertos: este ya no hace falta
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return puede3D;
}
