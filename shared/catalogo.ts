// Servicios y productos. Lo usan la página y el servidor, así el precio fijo
// que ve el cliente es el mismo que se guarda con la solicitud.

export const MONEDA = "BOB";

export const SERVICIOS = [
  { id: "personalizada", nombre: "Pieza personalizada" },
  { id: "funcional", nombre: "Pieza funcional o prototipo" },
  { id: "impresion", nombre: "Impresión de mi modelo 3D" },
  { id: "modelado", nombre: "Diseño y modelado 3D" },
  { id: "producto", nombre: "Producto del catálogo" },
] as const;

export type ServicioId = (typeof SERVICIOS)[number]["id"];

export interface Producto {
  id: string;
  nombre: string;
  descripcion: string;
  imagen: string;
  /** Precio fijo por unidad en MONEDA. null = todavía sin definir. */
  precio: number | null;
  /** true = contenido de muestra; la tarjeta lo dice de forma visible. */
  ejemplo: boolean;
}

// CONTENIDO DE EJEMPLO: ninguno de estos productos está a la venta.
// Reemplázalos por los reales (con foto, precio y ejemplo: false).
export const PRODUCTOS: Producto[] = [
  {
    id: "ejemplo-organizador",
    nombre: "Organizador hexagonal",
    descripcion: "Siete celdas para tornillos, clips o componentes pequeños.",
    imagen: "/piezas/organizador.webp",
    precio: null,
    ejemplo: true,
  },
  {
    id: "ejemplo-maceta",
    nombre: "Maceta espiral",
    descripcion: "Pared ondulada que gira a medida que sube cada capa.",
    imagen: "/piezas/maceta.webp",
    precio: null,
    ejemplo: true,
  },
  {
    id: "ejemplo-tecla",
    nombre: "Tecla Ctrl de escritorio",
    descripcion: "La tecla de CtrlHack como objeto, con letras en relieve.",
    imagen: "/piezas/tecla.webp",
    precio: null,
    ejemplo: true,
  },
];

export const nombreServicio = (id: string) => SERVICIOS.find((s) => s.id === id)?.nombre ?? id;
export const buscarProducto = (id: string | null | undefined, lista = PRODUCTOS) =>
  lista.find((p) => p.id === id) ?? null;

export function formatoPrecio(monto: number) {
  return new Intl.NumberFormat("es-BO", { style: "currency", currency: MONEDA }).format(monto);
}
