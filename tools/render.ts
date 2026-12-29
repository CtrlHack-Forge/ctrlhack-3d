// Genera las imágenes estáticas de public/piezas (npm run piezas).
import { crearEscena, type Toma } from "../src/three/escena";
import type { PiezaId } from "../shared/modelos";
import { hornearEntorno } from "./entorno";

const escena = crearEscena(document.getElementById("c") as HTMLCanvasElement);
declare global {
  interface Window {
    hornearEntorno: () => string;
    lista: () => Promise<void>;
    render: (id: PiezaId, avance: number, ancho: number, alto: number, toma?: Toma & { sola?: boolean }) => string;
  }
}
window.hornearEntorno = hornearEntorno;
window.lista = async () => {
  escena.ponerPieza("tecla");
  await escena.preparar();
};
window.render = (id, avance, ancho, alto, toma) => {
  const capas = escena.ponerPieza(id);
  escena.ponerCapa(Math.round(capas * avance));
  return escena.foto(ancho, alto, toma);
};
