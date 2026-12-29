// Recorrido de la boquilla: convierte cada forma en los cordones que la
// impresora deposita (contornos primero y relleno en zigzag después).
import { InstancedMesh, Matrix4, Quaternion, Vector2, Vector3, type BufferGeometry, type Material, type Shape } from "three";

const PASO = 0.15; // largo máximo de cada tramo: define lo fino del avance
const SEPARACION = 0.085;
const DIAGONAL = Math.PI / 4;

export interface Cordones {
  malla: InstancedMesh;
  total: number;
  /** Posición (en el plano de la capa) del final de cada tramo. */
  puntos: Vector2[];
}

function trocear(a: Vector2, b: Vector2, salida: [Vector2, Vector2][]) {
  const n = Math.max(1, Math.ceil(a.distanceTo(b) / PASO));
  for (let i = 0; i < n; i++) salida.push([a.clone().lerp(b, i / n), a.clone().lerp(b, (i + 1) / n)]);
}

/** Líneas a 45° recortadas contra los bordes de la forma (regla par-impar). */
function rellenar(bordes: Vector2[][], salida: [Vector2, Vector2][]) {
  const cero = new Vector2();
  const girados = bordes.map((b) => b.map((p) => p.clone().rotateAround(cero, -DIAGONAL)));
  const ys = girados.flat().map((p) => p.y);
  const tope = Math.max(...ys);
  let ida = true;
  for (let y = Math.min(...ys) + SEPARACION; y < tope; y += SEPARACION) {
    const xs: number[] = [];
    for (const b of girados)
      for (let i = 0; i < b.length; i++) {
        const [p, q] = [b[i], b[(i + 1) % b.length]];
        if (p.y > y !== q.y > y) xs.push(p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x));
      }
    xs.sort((m, n) => m - n);
    const linea: [Vector2, Vector2][] = [];
    for (let i = 0; i + 1 < xs.length; i += 2) {
      // en paredes finas no cabe relleno entre los dos contornos
      if (xs[i + 1] - xs[i] < 0.26) continue;
      const a = new Vector2(xs[i] + 0.05, y).rotateAround(cero, DIAGONAL);
      const b = new Vector2(xs[i + 1] - 0.05, y).rotateAround(cero, DIAGONAL);
      linea.push(ida ? [a, b] : [b, a]);
    }
    if (!ida) linea.reverse();
    for (const [a, b] of linea) trocear(a, b, salida);
    ida = !ida;
  }
}

export function crearCordones(formas: Shape[], geometria: BufferGeometry, material: Material): Cordones {
  const tramos: [Vector2, Vector2][] = [];
  for (const forma of formas) {
    const bordes = [forma.getPoints(8), ...forma.holes.map((h) => h.getPoints(8))];
    for (const b of bordes) for (let i = 0; i < b.length; i++) if (!b[i].equals(b[(i + 1) % b.length])) trocear(b[i], b[(i + 1) % b.length], tramos);
    rellenar(bordes, tramos);
  }
  const malla = new InstancedMesh(geometria, material, tramos.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const eje = new Vector3(0, 1, 0);
  tramos.forEach(([a, b], i) => {
    const largo = a.distanceTo(b);
    q.setFromAxisAngle(eje, Math.atan2(b.y - a.y, b.x - a.x));
    malla.setMatrixAt(i, m.compose(new Vector3((a.x + b.x) / 2, 0, -(a.y + b.y) / 2), q, new Vector3(largo + 0.03, 1, 1)));
  });
  malla.frustumCulled = false;
  malla.matrixAutoUpdate = false;
  malla.visible = false;
  return { malla, total: tramos.length, puntos: tramos.map(([, b]) => b) };
}
