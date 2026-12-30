// Búsqueda, filtros, orden y relacionados del catálogo.
import { type Catalogo, type Disponibilidad, type Producto } from "./catalogo.js";
import { desdePrecio } from "./precios.js";

export type Orden = "relevancia" | "menor" | "mayor";
export interface Filtro {
  texto: string;
  categoria: string | null;
  disponibilidad: Disponibilidad | null;
  venta: "fijo" | "cotizar" | null;
  orden: Orden;
}
export const SIN_FILTRO: Filtro = { texto: "", categoria: null, disponibilidad: null, venta: null, orden: "relevancia" };

/** Sin tildes ni mayúsculas. */
export const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** 0 = no coincide. Todas las palabras deben aparecer; pesa más el nombre. */
function puntos(p: Producto, palabras: string[], c: Catalogo) {
  const nombre = normalizar(p.nombre);
  const resto = normalizar([p.resumen, p.descripcion, ...p.categorias.map((id) => c.categorias.find((x) => x.id === id)?.nombre ?? "")].join(" "));
  let total = 0;
  for (const w of palabras) {
    const n = nombre.startsWith(w) ? 4 : nombre.includes(" " + w) ? 3 : nombre.includes(w) ? 2 : resto.includes(w) ? 1 : 0;
    if (!n) return 0;
    total += n;
  }
  return total;
}

export function buscarProductos(c: Catalogo, f: Filtro): Producto[] {
  const palabras = normalizar(f.texto).split(/\s+/).filter(Boolean);
  const hallados = c.productos
    .map((p) => ({ p, puntos: palabras.length ? puntos(p, palabras, c) : 1, precio: desdePrecio(p)?.monto ?? null }))
    .filter(
      ({ p, puntos, precio }) =>
        puntos > 0 &&
        (!f.categoria || p.categorias.includes(f.categoria)) &&
        // lo descontinuado solo aparece si se busca o se filtra
        (f.disponibilidad ? p.disponibilidad === f.disponibilidad : p.disponibilidad !== "descontinuado" || palabras.length > 0) &&
        (!f.venta || (f.venta === "fijo") === (precio != null)),
    );
  if (f.orden === "relevancia") hallados.sort((a, b) => b.puntos - a.puntos || a.p.orden - b.p.orden);
  else {
    const signo = f.orden === "menor" ? 1 : -1;
    // sin precio, siempre al final
    hallados.sort((a, b) => (a.precio == null ? 1 : 0) - (b.precio == null ? 1 : 0) || signo * ((a.precio ?? 0) - (b.precio ?? 0)));
  }
  return hallados.map((h) => h.p);
}

/** Filtros que sirven de algo con estos productos: los demás no se muestran. */
export function filtrosUtiles(c: Catalogo) {
  const lista = c.productos;
  const precios = lista.map((p) => desdePrecio(p)?.monto ?? null);
  const conPrecio = precios.filter((x) => x != null);
  const estados = [...new Set(lista.map((p) => p.disponibilidad))];
  return {
    categorias: c.categorias.filter((k) => lista.some((p) => p.disponibilidad !== "descontinuado" && p.categorias.includes(k.id))),
    disponibilidades: estados.length > 1 ? estados : [],
    venta: conPrecio.length > 0 && conPrecio.length < lista.length,
    precio: new Set(conPrecio).size > 1,
  };
}

export function relacionados(c: Catalogo, p: Producto, max = 3): Producto[] {
  const candidatos = c.productos.filter((x) => x.id !== p.id && x.disponibilidad !== "descontinuado");
  const elegidos = p.relacionados.flatMap((id) => candidatos.find((x) => x.id === id) ?? []);
  const comunes = (x: Producto) => x.categorias.filter((k) => p.categorias.includes(k)).length;
  const parecidos = candidatos.filter((x) => !elegidos.includes(x) && comunes(x) > 0).sort((a, b) => comunes(b) - comunes(a) || a.orden - b.orden);
  return [...elegidos, ...parecidos].slice(0, max);
}
