// Genera las imágenes estáticas de public/piezas (npm run piezas).
import { crearEscena } from "../src/three/escena";
import type { PiezaId } from "../src/three/piezas";

const escena = crearEscena(document.getElementById("c") as HTMLCanvasElement);
declare global {
  interface Window {
    render: (id: PiezaId, avance: number, ancho: number, alto: number) => string;
  }
}
window.render = (id, avance, ancho, alto) => {
  const capas = escena.ponerPieza(id);
  escena.ponerCapa(Math.round(capas * avance));
  return escena.foto(ancho, alto);
};
