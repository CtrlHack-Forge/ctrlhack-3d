// Los tres tipos de precio: fijo, estimado automático y cotización personalizada.
import { PRODUCTOS, buscarProducto, precioDe, type Producto, type ServicioId } from "./catalogo.js";

export interface Medidas {
  x: number;
  y: number;
  z: number;
}

export interface DatosPrecio {
  servicio: ServicioId;
  productoId: string | null;
  varianteId?: string | null;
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
  | { tipo: "fijo"; unitario: number; total: number }
  | { tipo: "estimado"; min: number; max: number; regla: string }
  | { tipo: "personalizada"; faltan: Requisito[] };

export function calcularPrecio(
  datos: DatosPrecio,
  reglas: ReglaEstimado[] = REGLAS,
  productos: Producto[] = PRODUCTOS,
): Precio {
  if (datos.servicio === "producto") {
    const producto = buscarProducto(datos.productoId, productos);
    const precio = producto && precioDe(producto, datos.varianteId);
    if (precio != null) return { tipo: "fijo", unitario: precio, total: precio * datos.cantidad };
    return { tipo: "personalizada", faltan: [] };
  }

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
