// Modelo comercial: qué es un producto, qué admite y qué se puede hacer con él.
// Aquí solo hay formas y reglas. Los datos viven en el servidor (server/datos o
// Supabase) y la página los pide a /api/catalogo.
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

export const MODALIDADES = {
  fijo: "Precio fijo",
  personalizable: "Personalizable",
  bajo_pedido: "Fabricado bajo pedido",
  cotizacion: "Se cotiza",
} as const;
export type Modalidad = keyof typeof MODALIDADES;

export const DISPONIBILIDADES = {
  disponible: { nombre: "Disponible", detalle: "Listo para entregar" },
  bajo_pedido: { nombre: "Bajo pedido", detalle: "Se fabrica cuando lo pides" },
  agotado: { nombre: "Agotado", detalle: "Sin unidades por ahora" },
  proximamente: { nombre: "Próximamente", detalle: "Aún no está a la venta" },
  descontinuado: { nombre: "Descontinuado", detalle: "Ya no se fabrica" },
  /** Solo lo ve el equipo: el servidor no lo envía a la página. */
  borrador: { nombre: "Borrador", detalle: "Sin publicar" },
} as const;
export type Disponibilidad = keyof typeof DISPONIBILIDADES;

export interface Categoria {
  id: string;
  nombre: string;
  orden: number;
  descripcion?: string;
  imagen?: string;
}
export interface Material {
  id: string;
  nombre: string;
  nota: string;
}
export interface Color {
  id: string;
  nombre: string;
  hex: string;
  /** Materiales en los que existe. Vacío = en todos. */
  materiales?: string[];
}

/**
 * Lo que una elección suma al precio de cada unidad.
 * 0 = incluido. null = sin precio definido: el pedido pasa a cotización.
 */
export type Recargo = number | null;

export interface Dimensiones {
  x: number;
  y: number;
  z: number;
}
export interface Variante {
  id: string;
  nombre: string;
  /** Precio propio. null = usa el precio base. */
  precio: number | null;
  /** Milímetros. null = las del producto. */
  dimensiones: Dimensiones | null;
  /** Si el tamaño solo se fabrica en un material o color concreto. */
  materialId?: string | null;
  colorId?: string | null;
  /** false = no se ofrece por ahora. */
  disponible?: boolean;
}

/** Formatos que el visor sabe abrir. */
export const MODELOS_3D = ["glb", "stl"] as const;
export type Formato3D = (typeof MODELOS_3D)[number];

interface OpcionBase {
  id: string;
  etiqueta: string;
  ayuda: string;
  obligatoria: boolean;
}
export type Opcion =
  /** Nombre, frase o grabado. */
  | (OpcionBase & { tipo: "texto"; max: number; recargo: Recargo })
  | (OpcionBase & { tipo: "lista"; valores: { id: string; nombre: string; recargo: Recargo }[] })
  /** Cambios que pide el cliente: siempre los revisa una persona. */
  | (OpcionBase & { tipo: "modificacion"; max: number })
  /** Fotos, bocetos o modelos: activa el paso de referencias. */
  | (OpcionBase & { tipo: "referencias" });

export interface Producto {
  id: string;
  nombre: string;
  /** Una frase, para la tarjeta. */
  resumen: string;
  descripcion: string;
  categorias: string[];
  /** La primera es la portada. */
  imagenes: { src: string; alt: string }[];
  /** Modelo que se puede girar en la ficha. */
  modelo: PiezaId | null;
  /** Archivo 3D subido y autorizado: se pide a /api/catalogo?modelo=<id>. */
  modelo3d?: Formato3D | null;
  dimensiones: Dimensiones | null;
  materiales: { id: string; recargo: Recargo }[];
  colores: { id: string; recargo: Recargo }[];
  variantes: Variante[];
  opciones: Opcion[];
  modalidad: Modalidad;
  disponibilidad: Disponibilidad;
  /** Precio base por unidad en MONEDA. null = sin definir. */
  precio: number | null;
  /** Días de fabricación. null = sin definir. */
  fabricacion: { min: number; max: number } | null;
  cuidados: string[];
  limitaciones: string[];
  /** Ids elegidos a mano. Vacío = se buscan por categoría. */
  relacionados: string[];
  /** Relevancia: primero los números bajos. */
  orden: number;
  /** Contenido de muestra: se dice de forma visible y no se puede comprar. */
  ejemplo: boolean;
}

export interface Catalogo {
  categorias: Categoria[];
  materiales: Material[];
  colores: Color[];
  productos: Producto[];
  /** Datos ficticios para probar en local. */
  prueba?: boolean;
}

export const CATALOGO_VACIO: Catalogo = { categorias: [], materiales: [], colores: [], productos: [] };

/** Lo que puede ver el público: sin borradores ni referencias a cosas que ya no existen. */
export function publico(c: Catalogo): Catalogo {
  const existe = (lista: { id: string }[]) => {
    const ids = new Set(lista.map((x) => x.id));
    return (id: string) => ids.has(id);
  };
  const [categoria, material, color] = [existe(c.categorias), existe(c.materiales), existe(c.colores)];
  const visibles = c.productos.filter((p) => p.disponibilidad !== "borrador");
  const producto = existe(visibles);
  const productos = visibles
    .map((p) => {
      const materiales = p.materiales.filter((m) => material(m.id));
      const colores = p.colores.filter((x) => color(x.id));
      const variantes = p.variantes.filter(
        (v) => v.disponible !== false && (!v.materialId || materiales.some((m) => m.id === v.materialId)) && (!v.colorId || colores.some((x) => x.id === v.colorId)),
      );
      // si todo lo que hay que elegir se agotó, el producto también
      const nada = (antes: unknown[], ahora: unknown[]) => antes.length > 0 && !ahora.length;
      const sinOpciones = nada(p.materiales, materiales) || nada(p.colores, colores) || nada(p.variantes, variantes);
      const enVenta = p.disponibilidad === "disponible" || p.disponibilidad === "bajo_pedido";
      return {
        ...p,
        disponibilidad: sinOpciones && enVenta ? ("agotado" as const) : p.disponibilidad,
        categorias: p.categorias.filter(categoria),
        materiales,
        colores,
        variantes,
        relacionados: p.relacionados.filter(producto),
      };
    })
    .sort((a, b) => a.orden - b.orden);
  const usada = (campo: "categorias" | "materiales" | "colores", id: string) =>
    productos.some((p) => p[campo].some((x) => (typeof x === "string" ? x : x.id) === id));
  return {
    ...c,
    // las listas vacías no se envían: no hay filtros sin productos
    categorias: c.categorias.filter((x) => usada("categorias", x.id)).sort((a, b) => a.orden - b.orden),
    materiales: c.materiales.filter((x) => usada("materiales", x.id)),
    colores: c.colores.filter((x) => usada("colores", x.id)),
    productos,
  };
}

/** Se puede pedir desde la página. Los de muestra también: sirven para probar el proceso. */
export const solicitable = (p: Producto) => p.ejemplo || p.disponibilidad === "disponible" || p.disponibilidad === "bajo_pedido";

export const nombreServicio = (id: string) => SERVICIOS.find((s) => s.id === id)?.nombre ?? id;
export const buscarProducto = (c: Catalogo, id: string | null | undefined) => c.productos.find((p) => p.id === id) ?? null;
export const nombreEn = (lista: { id: string; nombre: string }[], id: string) => lista.find((x) => x.id === id)?.nombre ?? "";

export function formatoPrecio(monto: number) {
  return new Intl.NumberFormat("es-BO", { style: "currency", currency: MONEDA }).format(monto);
}
export const formatoDias = ({ min, max }: { min: number; max: number }) => (min === max ? `${min} ${min === 1 ? "día" : "días"}` : `${min} a ${max} días`);
export const formatoMedidas = (d: Dimensiones) => `${d.x} × ${d.y} × ${d.z} mm`;
