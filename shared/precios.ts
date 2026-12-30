// Los tres tipos de precio: fijo, estimado automático y cotización personalizada.
import { type Producto, type ServicioId } from "./catalogo.js";
import { CONFIGURACION_VACIA, type Configuracion } from "./configuracion.js";

export interface Medidas {
  x: number;
  y: number;
  z: number;
}

export interface DatosPrecio {
  servicio: ServicioId;
  /** Solo si el servicio es un producto del catálogo. */
  producto?: Producto | null;
  configuracion?: Configuracion | null;
  cantidad: number;
  medidas: Medidas | null;
  material: string;
}

type Requisito = "medidas" | "material";

/** Regla que convierte los datos de una pieza sencilla en un rango de precio. */
export interface ReglaEstimado {
  id: string;
  servicios: ServicioId[];
  /** Datos sin los cuales la regla no puede calcular. */
  requiere: Requisito[];
  /** Devuelve el rango en MONEDA, o null si la pieza no es "sencilla" para esta regla. */
  calcular(datos: DatosPrecio): { min: number; max: number } | null;
}

// AÚN SIN REGLAS: CtrlHack 3D no ha definido costos ni fórmulas, así que no se
// muestra ningún estimado y todo pasa a cotización personalizada. Al añadir una
// regla aquí, el formulario y el servidor empiezan a usarla. Ver README.
export const REGLAS: ReglaEstimado[] = [];

export type Precio =
  /** `desglose`: base y recargos por unidad, solo si hay recargos. */
  | { tipo: "fijo"; unitario: number; total: number; desglose: { concepto: string; monto: number }[] }
  | { tipo: "estimado"; min: number; max: number; regla: string }
  | { tipo: "personalizada"; faltan: Requisito[] };

export function calcularPrecio(
  datos: DatosPrecio,
  reglas: ReglaEstimado[] = REGLAS,
): Precio {
  if (datos.servicio === "producto")
    return (datos.producto && precioProducto(datos.producto, datos.configuracion ?? CONFIGURACION_VACIA, datos.cantidad)) || { tipo: "personalizada", faltan: [] };

  let faltan: Requisito[] = [];
  for (const regla of reglas) {
    if (!regla.servicios.includes(datos.servicio)) continue;
    const pendientes = regla.requiere.filter((r) => (r === "medidas" ? !datos.medidas : !datos.material.trim()));
    if (pendientes.length) {
      if (!faltan.length) faltan = pendientes;
      continue;
    }
    const rango = regla.calcular(datos);
    if (rango && Number.isFinite(rango.min) && Number.isFinite(rango.max) && rango.min >= 0 && rango.max >= rango.min) {
      return { tipo: "estimado", ...rango, regla: regla.id };
    }
  }
  return { tipo: "personalizada", faltan };
}

/**
 * Precio de un producto tal como se configuró, o null si hay que cotizarlo:
 * porque se vende así, porque aún no tiene precio base, porque pide cambios a
 * medida o porque algo de lo elegido no tiene recargo definido.
 */
export function precioProducto(p: Producto, c: Configuracion, cantidad: number): Extract<Precio, { tipo: "fijo" }> | null {
  const variante = p.variantes.find((v) => v.id === c.varianteId);
  const base = variante?.precio ?? p.precio;
  if (p.modalidad === "cotizacion" || base == null) return null;
  const recargos: { concepto: string; monto: number | null }[] = [
    { concepto: "Material", monto: p.materiales.find((m) => m.id === c.materialId)?.recargo ?? (c.materialId ? null : 0) },
    { concepto: "Color", monto: p.colores.find((x) => x.id === c.colorId)?.recargo ?? (c.colorId ? null : 0) },
  ];
  for (const o of p.opciones) {
    const v = c.opciones[o.id]?.trim();
    if (!v || o.tipo === "referencias") continue;
    if (o.tipo === "modificacion") return null;
    recargos.push({ concepto: o.etiqueta, monto: o.tipo === "texto" ? o.recargo : (o.valores.find((x) => x.id === v)?.recargo ?? null) });
  }
  if (recargos.some((r) => r.monto == null)) return null;
  const extras = recargos.filter((r): r is { concepto: string; monto: number } => r.monto !== 0);
  // en centavos, para no arrastrar decimales binarios
  const centavos = Math.round(base * 100) + extras.reduce((t, r) => t + Math.round(r.monto * 100), 0);
  return {
    tipo: "fijo",
    unitario: centavos / 100,
    total: (centavos * cantidad) / 100,
    desglose: extras.length ? [{ concepto: variante ? `Base, ${variante.nombre}` : "Precio base", monto: base }, ...extras] : [],
  };
}

/** Precio más bajo del producto, para la tarjeta y para ordenar. */
export function desdePrecio(p: Producto): { monto: number; varia: boolean } | null {
  if (p.modalidad === "cotizacion") return null;
  const bases = (p.variantes.length ? p.variantes.map((v) => v.precio ?? p.precio) : [p.precio]).filter((x): x is number => x != null);
  if (!bases.length) return null;
  // recargo mínimo de lo que hay que elegir sí o sí
  const obligados = [p.materiales, p.colores, ...p.opciones.flatMap((o) => (o.tipo === "lista" && o.obligatoria ? [o.valores] : []))].filter((l) => l.length);
  let extra = 0;
  let varia = new Set(bases).size > 1 || p.opciones.some((o) => o.tipo === "texto" && !!o.recargo);
  for (const lista of obligados) {
    const montos = lista.map((x) => x.recargo).filter((x): x is number => x != null);
    if (!montos.length) return null;
    extra += Math.min(...montos);
    varia ||= new Set(montos).size > 1;
  }
  return { monto: Math.min(...bases) + extra, varia };
}
