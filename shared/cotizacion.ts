// Forma y validación de una solicitud. El mismo código corre en el formulario
// (para avisar al instante) y en el servidor (que nunca confía en el navegador).
import { SERVICIOS, solicitable, type Color, type Producto, type ServicioId } from "./catalogo.js";
import { pideReferencias, validarConfiguracion, type CampoConfiguracion, type Configuracion, type Detalle } from "./configuracion.js";
import type { Medidas, Precio } from "./precios.js";

export const ARCHIVOS = {
  extensiones: ["stl", "3mf", "obj", "step", "stp", "jpg", "jpeg", "png", "webp", "pdf"],
  maxCantidad: 5,
  maxMB: 25,
};

export interface ArchivoDeclarado {
  nombre: string;
  bytes: number;
}

export interface Solicitud {
  servicio: ServicioId;
  productoId: string | null;
  configuracion: Configuracion | null;
  descripcion: string;
  cantidad: number;
  medidas: Medidas | null;
  material: string;
  plazo: string;
  enlace: string;
  nombre: string;
  telefono: string;
  correo: string;
  archivos: ArchivoDeclarado[];
}

export type Campo = keyof Solicitud | "contacto" | CampoConfiguracion;
export type Errores = Partial<Record<Campo, string>>;

export const ESTADOS = {
  recibida: "Recibida",
  en_revision: "En revisión",
  requiere_info: "Requiere información",
  cotizada: "Cotizada",
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  vencida: "Vencida",
  cancelada: "Cancelada",
} as const;
export type Estado = keyof typeof ESTADOS;

/** Cambios válidos. La base de datos aplica el mismo mapa (privado.transicion). */
export const TRANSICIONES: Record<Estado, Estado[]> = {
  recibida: ["en_revision", "cancelada"],
  en_revision: ["requiere_info", "cotizada", "cancelada"],
  requiere_info: ["en_revision", "cancelada"],
  cotizada: ["aceptada", "rechazada", "vencida", "en_revision", "cancelada"],
  vencida: ["cotizada", "en_revision", "cancelada"],
  rechazada: ["en_revision"],
  aceptada: ["cancelada"],
  cancelada: [],
};

/** Lo que el cliente puede ver de su solicitud con su enlace privado. */
export interface Seguimiento {
  codigo: string;
  estado: Estado;
  servicio: string;
  /** Nombre del producto y lo elegido, si es del catálogo. */
  producto: string;
  detalle: Detalle[];
  descripcion: string;
  cantidad: number;
  creado: string;
  precio: Precio;
  propuesta: Propuesta | null;
  /** Mensajes del equipo y respuestas del cliente. Las notas internas nunca llegan aquí. */
  notas: { texto: string; deCliente: boolean; en: string }[];
  /** Cómo continuar la compra, según la configuración del negocio. */
  instrucciones: string;
}
export interface Propuesta {
  monto: number;
  /** AAAA-MM-DD, último día en que vale. */
  vigenteHasta: string;
  mensaje: string;
  dias: { min: number; max: number } | null;
}

export interface Subida {
  nombre: string;
  url: string | null;
}

export interface RespuestaCreada {
  codigo: string;
  token: string;
  subidas: Subida[];
}

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max + 1) : "");

export function errorDeArchivo(a: ArchivoDeclarado): string | null {
  const ext = a.nombre.split(".").pop()?.toLowerCase() ?? "";
  if (!a.nombre.includes(".") || !ARCHIVOS.extensiones.includes(ext)) return `«${a.nombre}» no es un formato admitido.`;
  if (a.bytes > ARCHIVOS.maxMB * 1024 * 1024) return `«${a.nombre}» supera los ${ARCHIVOS.maxMB} MB.`;
  if (a.bytes <= 0) return `«${a.nombre}» está vacío.`;
  return null;
}

export function validar(crudo: unknown, productos: Producto[], colores: Color[] = []): { ok: true; valor: Solicitud } | { ok: false; errores: Errores } {
  const d = (typeof crudo === "object" && crudo !== null ? crudo : {}) as Record<string, unknown>;
  const errores: Errores = {};

  const servicio = SERVICIOS.find((s) => s.id === d.servicio)?.id;
  if (!servicio) errores.servicio = "Elige qué necesitas.";

  let productoId: string | null = null;
  let configuracion: Configuracion | null = null;
  let producto: Producto | null = null;
  if (servicio === "producto") {
    producto = productos.find((p) => p.id === d.productoId) ?? null;
    productoId = producto?.id ?? null;
    if (!producto) errores.productoId = "Elige un producto del catálogo.";
    else if (!solicitable(producto)) errores.productoId = "Este producto no se puede pedir por ahora.";
    else {
      const r = validarConfiguracion(producto, d.configuracion, colores);
      configuracion = r.valor;
      Object.assign(errores, r.errores);
    }
  }

  const descripcion = texto(d.descripcion, 3000);
  if (descripcion.length > 3000) errores.descripcion = "Resume la descripción a 3000 caracteres.";
  // quien trae su modelo ya lo explicó con el archivo
  else if (servicio !== "producto" && servicio !== "impresion" && descripcion.length < 10)
    errores.descripcion = "Cuéntanos un poco más: qué es y para qué sirve.";

  const cantidad = Number(d.cantidad);
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 10000)
    errores.cantidad = "Escribe un número entero, de 1 a 10000.";

  let medidas: Medidas | null = null;
  if (d.medidas != null) {
    const m = d.medidas as Record<string, unknown>;
    const [x, y, z] = [Number(m.x), Number(m.y), Number(m.z)];
    if ([x, y, z].every((n) => Number.isFinite(n) && n > 0 && n <= 10000)) medidas = { x, y, z };
    else errores.medidas = "Completa las tres medidas en milímetros o déjalas vacías.";
  }

  const material = texto(d.material, 200);
  if (material.length > 200) errores.material = "Usa hasta 200 caracteres.";
  const plazo = texto(d.plazo, 100);
  if (plazo.length > 100) errores.plazo = "Usa hasta 100 caracteres.";

  const enlace = texto(d.enlace, 500);
  if (enlace && (enlace.length > 500 || !esUrl(enlace))) errores.enlace = "Pega el enlace completo, empezando por https://";

  const nombre = texto(d.nombre, 100);
  if (nombre.length < 2 || nombre.length > 100) errores.nombre = "Escribe tu nombre.";

  const telefono = texto(d.telefono, 30);
  const correo = texto(d.correo, 200);
  const digitos = telefono.replace(/\D/g, "").length;
  if (telefono && (!/^[+\d\s()-]+$/.test(telefono) || digitos < 7 || digitos > 15))
    errores.telefono = "Revisa el número: solo dígitos y código de país.";
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) errores.correo = "Revisa el correo: falta algo.";
  if (!telefono && !correo) errores.contacto = "Déjanos un WhatsApp o un correo para responderte.";

  const archivos: ArchivoDeclarado[] = [];
  const lista = Array.isArray(d.archivos) ? d.archivos : [];
  if (lista.length > ARCHIVOS.maxCantidad) errores.archivos = `Adjunta hasta ${ARCHIVOS.maxCantidad} archivos.`;
  else
    for (const a of lista as Record<string, unknown>[]) {
      const archivo = { nombre: texto(a?.nombre, 200), bytes: Number(a?.bytes) || 0 };
      const error = errorDeArchivo(archivo);
      if (error) errores.archivos ??= error;
      archivos.push(archivo);
    }
  if (producto?.opciones.some((o) => o.tipo === "referencias" && o.obligatoria) && !lista.length && !enlace)
    errores.archivos ??= "Adjunta tu referencia o pega un enlace.";
  if (producto && !pideReferencias(producto) && (lista.length || enlace)) errores.archivos ??= "Este producto no admite archivos.";
  if (servicio === "impresion" && !lista.length && !enlace) errores.archivos ??= "Adjunta tu modelo o pega un enlace para descargarlo.";

  if (!servicio || Object.keys(errores).length) return { ok: false, errores };
  return {
    ok: true,
    valor: { servicio, productoId, configuracion, descripcion, cantidad, medidas, material, plazo, enlace, nombre, telefono, correo, archivos },
  };
}

function esUrl(v: string) {
  try {
    return ["http:", "https:"].includes(new URL(v).protocol);
  } catch {
    return false;
  }
}
