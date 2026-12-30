// Qué pregunta cada paso del cotizador según el servicio, y cómo se arma la
// solicitud. Sin React: se prueba aparte.
import type { Color, Producto, ServicioId } from "../../shared/catalogo";
import { configuracionInicial, pideReferencias, type Configuracion } from "../../shared/configuracion";
import type { Campo, Errores } from "../../shared/cotizacion";

export type PasoId = "servicio" | "pieza" | "referencias" | "contacto" | "resumen";

export const VACIO = {
  descripcion: "",
  cantidad: "1",
  x: "",
  y: "",
  z: "",
  material: "",
  plazo: "",
  enlace: "",
  nombre: "",
  telefono: "",
  correo: "",
  sitio: "",
};
export type Datos = typeof VACIO;

export interface Seleccion {
  servicio: ServicioId;
  productoId: string;
  configuracion: Configuracion;
}

/** Selección inicial de un producto, con sus opciones por defecto. */
export const elegir = (p?: Producto | null, colores: Color[] = []) => ({ productoId: p?.id ?? "", configuracion: configuracionInicial(p, colores) });

type CampoPieza = "descripcion" | "cantidad" | "medidas" | "material" | "plazo";

/** Campos del paso «pieza». Lo que no figura no se pide ni se envía. */
export const CAMPOS: Record<ServicioId, CampoPieza[]> = {
  personalizada: ["descripcion", "cantidad", "medidas", "material", "plazo"],
  funcional: ["descripcion", "medidas", "cantidad", "material", "plazo"],
  // el tamaño ya viene en el archivo
  impresion: ["cantidad", "material", "plazo", "descripcion"],
  // se entrega un archivo: no hay unidades ni material que elegir
  modelado: ["descripcion", "medidas", "plazo"],
  producto: ["cantidad", "plazo", "descripcion"],
};

export const TITULOS: Record<PasoId, string> = {
  servicio: "¿Qué necesitas?",
  pieza: "La pieza",
  referencias: "Referencias",
  contacto: "Tus datos",
  resumen: "Revisa y envía",
};

/** Un producto solo pasa por referencias si las admite. */
export const pasosDe = (servicio: ServicioId, producto: Producto | null): PasoId[] =>
  servicio === "producto" && !pideReferencias(producto) ? ["servicio", "pieza", "contacto", "resumen"] : ["servicio", "pieza", "referencias", "contacto", "resumen"];

/** Lo que no figura (tamaño, color, opciones del producto) se corrige en «pieza». */
const DUENO: Partial<Record<Campo, PasoId>> = {
  servicio: "servicio",
  archivos: "referencias",
  enlace: "referencias",
  nombre: "contacto",
  telefono: "contacto",
  correo: "contacto",
  contacto: "contacto",
};

export const erroresDe = (paso: PasoId, errores: Errores): Errores =>
  Object.fromEntries(Object.entries(errores).filter(([c]) => (DUENO[c as Campo] ?? "pieza") === paso));

/** Primer paso con algo por corregir. */
export const pasoConError = (servicio: ServicioId, errores: Errores, producto: Producto | null) =>
  pasosDe(servicio, producto).find((p) => Object.keys(erroresDe(p, errores)).length > 0);

export const aMedidas = (d: Datos) => (d.x || d.y || d.z ? { x: Number(d.x), y: Number(d.y), z: Number(d.z) } : null);

/** Solo envía lo que el servicio pregunta, aunque haya datos de otro servicio escritos. */
export function armarSolicitud(sel: Seleccion, d: Datos, archivos: { name: string; size: number }[], elegido: Producto | null) {
  const pide = (c: CampoPieza) => CAMPOS[sel.servicio].includes(c);
  const producto = sel.servicio === "producto";
  const conReferencias = pasosDe(sel.servicio, elegido).includes("referencias");
  return {
    servicio: sel.servicio,
    productoId: producto ? sel.productoId : null,
    configuracion: producto ? sel.configuracion : null,
    descripcion: pide("descripcion") ? d.descripcion : "",
    cantidad: pide("cantidad") ? Number(d.cantidad) : 1,
    medidas: pide("medidas") ? aMedidas(d) : null,
    material: pide("material") ? d.material : "",
    plazo: pide("plazo") ? d.plazo : "",
    enlace: conReferencias ? d.enlace : "",
    nombre: d.nombre,
    telefono: d.telefono,
    correo: d.correo,
    sitio: d.sitio,
    archivos: conReferencias ? archivos.map((a) => ({ nombre: a.name, bytes: a.size })) : [],
  };
}
