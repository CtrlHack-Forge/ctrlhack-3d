// Lo que el cliente elige de un producto: valores iniciales, validación y resumen.
import { nombreEn, type Catalogo, type Color, type Producto } from "./catalogo.js";

export interface Configuracion {
  varianteId: string;
  materialId: string;
  colorId: string;
  /** Respuesta de cada opción: texto, o id del valor si es una lista. */
  opciones: Record<string, string>;
}
export type CampoConfiguracion = "varianteId" | "materialId" | "colorId" | `opcion.${string}`;

export const CONFIGURACION_VACIA: Configuracion = { varianteId: "", materialId: "", colorId: "", opciones: {} };

/** Materiales y colores que admite lo ya elegido: el tamaño limita el material, y ambos limitan el color. */
export function compatibles(p: Producto, colores: Color[], varianteId: string, materialId: string) {
  const v = p.variantes.find((x) => x.id === varianteId);
  return {
    materiales: p.materiales.filter((m) => !v?.materialId || m.id === v.materialId),
    colores: p.colores.filter((c) => {
      const sirve = colores.find((x) => x.id === c.id)?.materiales ?? [];
      return (!v?.colorId || c.id === v.colorId) && (!materialId || !sirve.length || sirve.includes(materialId));
    }),
  };
}

/** Tras un cambio, reemplaza el material o color que dejó de ser posible. */
export function ajustar(p: Producto, colores: Color[], c: Configuracion): Configuracion {
  const queda = (lista: { id: string }[], id: string) => (lista.some((x) => x.id === id) ? id : (lista[0]?.id ?? ""));
  const materialId = queda(compatibles(p, colores, c.varianteId, "").materiales, c.materialId);
  return { ...c, materialId, colorId: queda(compatibles(p, colores, c.varianteId, materialId).colores, c.colorId) };
}

/** Con una sola posibilidad se elige sola; con varias, la primera es solo la propuesta. */
export const configuracionInicial = (p?: Producto | null, colores: Color[] = []): Configuracion => ({
  varianteId: p?.variantes[0]?.id ?? "",
  ...(p ? (({ materialId, colorId }) => ({ materialId, colorId }))(ajustar(p, colores, { ...CONFIGURACION_VACIA, varianteId: p.variantes[0]?.id ?? "" })) : { materialId: "", colorId: "" }),
  opciones: Object.fromEntries((p?.opciones ?? []).flatMap((o) => (o.tipo === "lista" && o.obligatoria && o.valores[0] ? [[o.id, o.valores[0].id]] : []))),
});

const una = (v: unknown, lista: { id: string }[]) => lista.find((x) => x.id === v)?.id ?? "";

/** Descarta lo que el producto no admite y señala lo que falta. */
export function validarConfiguracion(p: Producto, crudo: unknown, colores: Color[] = []) {
  const d = (typeof crudo === "object" && crudo !== null ? crudo : {}) as Record<string, unknown>;
  const dadas = (typeof d.opciones === "object" && d.opciones !== null ? d.opciones : {}) as Record<string, unknown>;
  const errores: Partial<Record<CampoConfiguracion, string>> = {};
  const valor: Configuracion = {
    varianteId: una(d.varianteId, p.variantes),
    materialId: una(d.materialId, p.materiales),
    colorId: una(d.colorId, p.colores),
    opciones: {},
  };
  if (p.variantes.length && !valor.varianteId) errores.varianteId = "Elige un tamaño.";
  if (p.materiales.length && !valor.materialId) errores.materialId = "Elige un material.";
  if (p.colores.length && !valor.colorId) errores.colorId = "Elige un color.";
  const posibles = compatibles(p, colores, valor.varianteId, valor.materialId);
  if (valor.materialId && !posibles.materiales.some((m) => m.id === valor.materialId)) errores.materialId = "Este tamaño no se hace en ese material.";
  if (valor.colorId && !posibles.colores.some((x) => x.id === valor.colorId)) errores.colorId = "Ese color no está disponible con lo que elegiste.";
  for (const o of p.opciones) {
    if (o.tipo === "referencias") continue; // se adjuntan en su propio paso
    const v = o.tipo === "lista" ? una(dadas[o.id], o.valores) : typeof dadas[o.id] === "string" ? (dadas[o.id] as string).trim() : "";
    if (o.tipo !== "lista" && v.length > o.max) errores[`opcion.${o.id}`] = `Usa hasta ${o.max} caracteres.`;
    else if (o.obligatoria && !v) errores[`opcion.${o.id}`] = "Completa este dato.";
    if (v) valor.opciones[o.id] = v;
  }
  return { valor, errores };
}

export interface Detalle {
  etiqueta: string;
  valor: string;
}
/** Lo elegido, en palabras. Se guarda con la solicitud aunque luego cambie el catálogo. */
export function detallar(p: Producto, c: Configuracion, cat: Pick<Catalogo, "materiales" | "colores">): Detalle[] {
  return [
    { etiqueta: "Tamaño", valor: nombreEn(p.variantes, c.varianteId) },
    { etiqueta: "Material", valor: nombreEn(cat.materiales, c.materialId) },
    { etiqueta: "Color", valor: nombreEn(cat.colores, c.colorId) },
    ...p.opciones.map((o) => ({
      etiqueta: o.etiqueta,
      valor: o.tipo === "lista" ? nombreEn(o.valores, c.opciones[o.id] ?? "") : (c.opciones[o.id] ?? "").trim(),
    })),
  ].filter((d) => d.valor);
}

/** Hay algo hecho a pedido: aunque el producto esté listo, esta unidad se fabrica. */
export const personalizado = (p: Producto, c: Configuracion) => p.opciones.some((o) => !!c.opciones[o.id]?.trim());
export const pideReferencias = (p: Producto | null) => !!p?.opciones.some((o) => o.tipo === "referencias");
