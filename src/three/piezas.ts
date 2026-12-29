// Piezas de demostración, descritas como las describe una impresora: un contorno
// por capa. Cada segmento es una forma 2D repetida entre dos capas; `en(t)`
// permite escalarla o girarla según la altura (t va de 0 a 1 en toda la pieza).
import { Path, Shape, Vector2 } from "three";
import type { PiezaId } from "../../shared/modelos";
import { GATO, LETRAS } from "./trazos";

export type Tono = "cobre" | "marfil" | "grafito";
export interface Segmento {
  formas: Shape[];
  desde: number;
  hasta: number;
  tono?: Tono;
  /** Contorno exterior: guía el fantasma del modelo y la boquilla. */
  contorno?: boolean;
  en?: (t: number) => { escala?: number; giro?: number };
}
export interface Pieza {
  capas: number;
  altoCapa: number;
  /** Giro inicial de la cámara, en radianes. */
  vista: number;
  segmentos: Segmento[];
}

const TAU = Math.PI * 2;

function circulo(r: number, x = 0, y = 0) {
  return new Path().absarc(x, y, r, 0, TAU, true);
}
function polar(n: number, radio: (a: number) => number) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU;
    return new Vector2(Math.cos(a) * radio(a), Math.sin(a) * radio(a));
  });
}
function rectangulo(w: number, h: number, r: number, x = 0, y = 0) {
  const s = new Shape();
  const [a, b] = [w / 2 - r, h / 2 - r];
  s.absarc(x + a, y + b, r, 0, TAU / 4, false);
  s.absarc(x - a, y + b, r, TAU / 4, TAU / 2, false);
  s.absarc(x - a, y - b, r, TAU / 2, TAU * 0.75, false);
  s.absarc(x + a, y - b, r, TAU * 0.75, TAU, false);
  s.closePath();
  return s;
}
/** Convierte una forma en pared: resta otra forma interior. */
function pared(fuera: Shape, dentro: Shape) {
  fuera.holes.push(new Path(dentro.getPoints(10).reverse()));
  return fuera;
}
function barra(a: Vector2, b: Vector2, ancho: number) {
  const n = b.clone().sub(a).normalize().rotateAround(new Vector2(), TAU / 4).multiplyScalar(ancho / 2);
  return new Shape([a.clone().add(n), b.clone().add(n), b.clone().sub(n), a.clone().sub(n)]);
}
/** Relleno en rejilla a 45°, como el de una impresión real a medio hacer. */
function relleno(mx: number, my: number, paso: number, ancho: number) {
  const barras: Shape[] = [];
  const lim = mx + my - 0.35;
  for (let c = -lim; c <= lim; c += paso) {
    const x0 = Math.max(-mx, c - my);
    const x1 = Math.min(mx, c + my);
    if (x1 - x0 < 0.1) continue;
    barras.push(barra(new Vector2(x0, c - x0), new Vector2(x1, c - x1), ancho));
    barras.push(barra(new Vector2(x0, x0 - c), new Vector2(x1, x1 - c), ancho));
  }
  return barras;
}

/** Convierte un trazo de trazos.ts en forma, con escala k y centrado en (cx, cy). */
function trazo(d: string, k: number, cx: number, cy: number) {
  const X = (x: number) => (x - cx) * k;
  const Y = (y: number) => (cy - y) * k;
  const s = new Shape();
  let x = 0;
  let y = 0;
  for (const [, cmd, args] of d.matchAll(/([MLHVQZ])([^MLHVQZ]*)/g)) {
    const n = args.trim().split(/[\s,]+/).map(Number);
    if (cmd === "Z") s.closePath();
    else if (cmd === "Q") {
      [x, y] = [n[2], n[3]];
      s.quadraticCurveTo(X(n[0]), Y(n[1]), X(x), Y(y));
    } else {
      if (cmd === "H") x = n[0];
      else if (cmd === "V") y = n[0];
      else [x, y] = n;
      if (cmd === "M") s.moveTo(X(x), Y(y));
      else s.lineTo(X(x), Y(y));
    }
  }
  return s;
}

function tecla(): Pieza {
  const en = (t: number) => ({ escala: 1 - 0.2 * t ** 0.85 });
  const base = () => rectangulo(2.75, 2.15, 0.3);
  return {
    capas: 42,
    altoCapa: 0.029,
    vista: 0.42,
    segmentos: [
      { formas: [base()], desde: 0, hasta: 2, contorno: true, en },
      { formas: [pared(base(), rectangulo(2.57, 1.97, 0.22))], desde: 2, hasta: 33, contorno: true, en },
      { formas: relleno(1.29, 0.99, 0.46, 0.05), desde: 2, hasta: 33, en },
      { formas: [base()], desde: 33, hasta: 36, contorno: true, en },
      { formas: [rectangulo(2.5, 1.9, 0.2)], desde: 36, hasta: 38, tono: "grafito", en },
      { formas: [pared(base(), rectangulo(2.55, 1.95, 0.21))], desde: 36, hasta: 40, contorno: true, en },
      { formas: LETRAS.map((d) => trazo(d, 1.62 / 420, 890, 391)), desde: 38, hasta: 42, tono: "marfil" },
    ],
  };
}

function engranaje(): Pieza {
  const dientes = 18;
  const perfil = new Shape(
    polar(dientes * 16, (a) => {
      const f = ((a / TAU) * dientes) % 1;
      const subida = Math.min(1, Math.max(0, 0.5 - Math.abs(f - 0.5) - 0.17) / 0.12);
      return 1.18 + 0.24 * subida;
    }),
  );
  perfil.holes.push(circulo(0.3));
  for (let i = 0; i < 6; i++) perfil.holes.push(circulo(0.2, Math.cos((i / 6) * TAU) * 0.79, Math.sin((i / 6) * TAU) * 0.79));
  const cubo = new Shape().absarc(0, 0, 0.5, 0, TAU, false) as Shape;
  cubo.holes.push(circulo(0.3));
  return {
    capas: 32,
    altoCapa: 0.032,
    vista: 0.5,
    segmentos: [
      { formas: [perfil], desde: 0, hasta: 16, contorno: true },
      { formas: [cubo], desde: 16, hasta: 32, contorno: true },
    ],
  };
}

function soporte(): Pieza {
  const base = rectangulo(2.7, 1.5, 0.16);
  for (const x of [-1.12, 1.12]) for (const y of [-0.5, 0.5]) base.holes.push(circulo(0.1, x, y));
  base.holes.push(new Path(rectangulo(0.9, 0.5, 0.1).getPoints(6).reverse()));
  const lados = [-0.78, 0.78].map((x) => rectangulo(0.2, 1.3, 0.05, x));
  const topes = [-0.78, 0.78].map((x) => {
    const s = rectangulo(0.44, 1.3, 0.05, x * 1.15);
    for (const y of [-0.4, 0.4]) s.holes.push(circulo(0.07, x * 1.2, y));
    return s;
  });
  return {
    capas: 44,
    altoCapa: 0.03,
    vista: 0.65,
    segmentos: [
      { formas: [base], desde: 0, hasta: 7, contorno: true },
      { formas: lados, desde: 7, hasta: 38, contorno: true },
      { formas: topes, desde: 38, hasta: 44, contorno: true },
    ],
  };
}

function maceta(): Pieza {
  const onda = (r: number) => new Shape(polar(160, (a) => r + 0.09 * Math.cos(a * 9)));
  const en = (t: number) => ({ escala: 0.74 + 0.34 * Math.sin(t * 1.9), giro: t * 1.15 });
  return {
    capas: 58,
    altoCapa: 0.032,
    vista: 0,
    segmentos: [
      { formas: [onda(1)], desde: 0, hasta: 3, contorno: true, en },
      { formas: [pared(onda(1), onda(0.92))], desde: 3, hasta: 58, contorno: true, en },
    ],
  };
}

function organizador(): Pieza {
  const hex = (r: number, x = 0, y = 0) =>
    new Shape(Array.from({ length: 6 }, (_, i) => new Vector2(x + r * Math.cos((i / 6) * TAU), y + r * Math.sin((i / 6) * TAU))));
  const d = 0.56 * Math.sqrt(3);
  const centros = [[0, 0], ...Array.from({ length: 6 }, (_, i) => [d * Math.cos(((i + 0.5) / 6) * TAU), d * Math.sin(((i + 0.5) / 6) * TAU)])];
  return {
    capas: 34,
    altoCapa: 0.032,
    vista: 0.2,
    segmentos: [
      { formas: centros.map(([x, y]) => hex(0.585, x, y)), desde: 0, hasta: 3, contorno: true },
      { formas: centros.map(([x, y]) => pared(hex(0.585, x, y), hex(0.515, x, y))), desde: 3, hasta: 34, contorno: true },
    ],
  };
}

function gato(): Pieza {
  const de = (d: string) => trazo(d, 0.0142, 100, 102);
  const cuerpo = de(GATO.cuerpo);
  const { x, y, r } = GATO.ojal;
  cuerpo.holes.push(circulo(r * 0.0142, (x - 100) * 0.0142, (102 - y) * 0.0142));
  return {
    capas: 14,
    altoCapa: 0.03,
    vista: 0.35,
    segmentos: [
      { formas: [cuerpo], desde: 0, hasta: 10, contorno: true },
      { formas: GATO.cara.map(de), desde: 10, hasta: 14, tono: "marfil" },
    ],
  };
}

/** Para sumar un modelo: escribe su función, añádelo a PiezaId y a este registro. */
export const PIEZAS: Record<PiezaId, () => Pieza> = { tecla, engranaje, soporte, maceta, organizador, gato };
