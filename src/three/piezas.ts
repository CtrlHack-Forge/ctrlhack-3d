// Piezas de demostración, descritas como las describe una impresora: un contorno
// por capa. Cada segmento es una forma 2D repetida entre dos capas; `en(t)`
// permite escalarla o girarla según la altura (t va de 0 a 1 en toda la pieza).
import { Path, Shape, Vector2 } from "three";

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

export type PiezaId = "tecla" | "engranaje" | "soporte" | "maceta" | "organizador";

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

// Letras «Ctrl» del isotipo oficial (mismos trazos que CtrlHack_03_Cobre_Fiel.svg).
const LETRAS = [
  "M860 320H790Q750 320 725 341Q698 364 684 410Q674 438 690 451Q702 462 729 462H807L813 430H746Q720 430 729 407Q737 385 753 364Q766 348 792 348H843Z",
  "M895 333H927L917 360H944L934 385H907L889 426Q885 434 896 434H920L910 462H879Q845 462 852 433L872 385H846L857 360H883Z",
  "M927 462L952 396Q967 360 1009 360H1038L1029 385H1008Q989 385 982 408L962 462Z",
  "M1066 320H1103L1052 462H1016Z",
];
/** Lee el subconjunto M/L/H/V/Q/Z de esos trazos y los centra en la tecla. */
function letra(d: string) {
  const k = 1.62 / 420;
  const X = (x: number) => (x - 890) * k;
  const Y = (y: number) => (391 - y) * k;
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
      { formas: LETRAS.map(letra), desde: 38, hasta: 42, tono: "marfil" },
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

export const PIEZAS: Record<PiezaId, () => Pieza> = { tecla, engranaje, soporte, maceta, organizador };
