// Servicios y productos. Lo usan la página y el servidor, así el precio fijo
// que ve el cliente es el mismo que se guarda con la solicitud.

import type { PiezaId } from "./modelos.js";

export const MONEDA = "BOB";

export const SERVICIOS = [
  { id: "personalizada", nombre: "Pieza personalizada" },
  { id: "funcional", nombre: "Pieza funcional o prototipo" },
  { id: "impresion", nombre: "Impresión de mi modelo 3D" },
  { id: "modelado", nombre: "Diseño y modelado 3D" },
  { id: "producto", nombre: "Producto del catálogo" },
] as const;

export type ServicioId = (typeof SERVICIOS)[number]["id"];

/** Categorías del catálogo. Solo se muestran las que tienen productos. */
export const CATEGORIAS = [
  { id: "escritorio", nombre: "Escritorio" },
  { id: "hogar", nombre: "Hogar" },
] as const;
export type CategoriaId = (typeof CATEGORIAS)[number]["id"];

export interface Variante {
  id: string;
  nombre: string;
  /** Precio propio de la variante. null = usa el del producto. */
  precio: number | null;
}

export interface Producto {
  id: string;
  nombre: string;
  categoria: CategoriaId;
  descripcion: string;
  /** La primera es la portada; el resto son otros ángulos. */
  imagenes: { src: string; alt: string }[];
  /** Modelo que se puede girar en la ficha, si existe. */
  modelo?: PiezaId;
  /** Largo, ancho y alto en milímetros. null = por definir. */
  dimensiones: { x: number; y: number; z: number } | null;
  /** Colores que se pueden pedir. Vacío = por definir. */
  colores: { nombre: string; hex: string }[];
  variantes: Variante[];
  /** Precio fijo por unidad en MONEDA. null = se cotiza. */
  precio: number | null;
  /** true = contenido de muestra; la tarjeta lo dice de forma visible. */
  ejemplo: boolean;
}

const angulos = (pieza: string, nombre: string) => [
  { src: `/piezas/${pieza}.webp`, alt: nombre },
  { src: `/piezas/${pieza}-detalle.webp`, alt: `${nombre}, detalle de las capas` },
  { src: `/piezas/${pieza}-arriba.webp`, alt: `${nombre} desde arriba` },
];

// CONTENIDO DE EJEMPLO: ninguno de estos productos está a la venta. Medidas,
// colores y precio quedan sin definir a propósito. Reemplázalos por los reales
// (con fotos, precio y ejemplo: false).
export const PRODUCTOS: Producto[] = [
  {
    id: "ejemplo-organizador",
    nombre: "Organizador hexagonal",
    categoria: "escritorio",
    descripcion: "Siete celdas para tornillos, clips o componentes pequeños.",
    imagenes: angulos("organizador", "Organizador hexagonal"),
    modelo: "organizador",
    dimensiones: null,
    colores: [],
    variantes: [],
    precio: null,
    ejemplo: true,
  },
  {
    id: "ejemplo-maceta",
    nombre: "Maceta espiral",
    categoria: "hogar",
    descripcion: "Pared ondulada que gira a medida que sube cada capa.",
    imagenes: angulos("maceta", "Maceta espiral"),
    modelo: "maceta",
    dimensiones: null,
    colores: [],
    variantes: [],
    precio: null,
    ejemplo: true,
  },
  {
    id: "ejemplo-tecla",
    nombre: "Tecla Ctrl de escritorio",
    categoria: "escritorio",
    descripcion: "La tecla de CtrlHack como objeto, con letras en relieve.",
    imagenes: angulos("tecla", "Tecla Ctrl de escritorio"),
    modelo: "tecla",
    dimensiones: null,
    colores: [],
    variantes: [],
    precio: null,
    ejemplo: true,
  },
];

/** Precio fijo de un producto con la variante elegida; null = se cotiza. */
export const precioDe = (p: Producto, varianteId?: string | null) =>
  p.variantes.find((v) => v.id === varianteId)?.precio ?? p.precio;

export interface Filtro {
  categoria: CategoriaId | null;
  venta: "fijo" | "cotizar" | null;
}
const tieneFijo = (p: Producto) => p.precio != null || p.variantes.some((v) => v.precio != null);
export const filtrarProductos = (lista: Producto[], f: Filtro) =>
  lista.filter((p) => (!f.categoria || p.categoria === f.categoria) && (!f.venta || (f.venta === "fijo") === tieneFijo(p)));

export const nombreServicio = (id: string) => SERVICIOS.find((s) => s.id === id)?.nombre ?? id;
export const buscarProducto = (id: string | null | undefined, lista = PRODUCTOS) =>
  lista.find((p) => p.id === id) ?? null;

export function formatoPrecio(monto: number) {
  return new Intl.NumberFormat("es-BO", { style: "currency", currency: MONEDA }).format(monto);
}
