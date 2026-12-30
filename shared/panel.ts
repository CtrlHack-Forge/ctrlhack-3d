// Formas y validación del panel. Como en shared/cotizacion.ts, el mismo código
// avisa en el formulario y decide en el servidor.
import { DISPONIBILIDADES, MODALIDADES, type Dimensiones, type Opcion, type Producto, type Recargo, type Variante } from "./catalogo.js";
import type { Detalle, Configuracion } from "./configuracion.js";
import type { Estado } from "./cotizacion.js";
import type { Precio } from "./precios.js";

export const ROLES = { admin: "Administrador", operador: "Operador" } as const;
export type Rol = keyof typeof ROLES;
export interface Yo {
  id: string;
  nombre: string;
  correo: string;
  rol: Rol;
}
export interface Miembro {
  user_id: string;
  nombre: string;
  correo: string;
  rol: Rol;
  activo: boolean;
}

export const EXISTENCIAS = { por_confirmar: "Por confirmar", disponible: "Disponible", agotado: "Agotado" } as const;
export type Existencia = keyof typeof EXISTENCIAS;

export interface ProductoPanel extends Producto {
  archivado: boolean;
  modeloArchivo: string | null;
  modeloNombre: string | null;
  modeloAutorizado: boolean;
  /** Vacía si todavía no se guardó. */
  version: string;
}
export interface CategoriaPanel {
  id: string;
  nombre: string;
  descripcion: string;
  imagen: string;
  orden: number;
  activa: boolean;
  usos: number;
}
export interface MaterialPanel {
  id: string;
  nombre: string;
  tipo: string;
  /** Lo que lee el cliente al elegirlo. */
  nota: string;
  descripcion: string;
  caracteristicas: string[];
  /** Solo para el equipo. */
  observaciones: string;
  orden: number;
  estado: Existencia;
  usos: number;
  /** Solo lo recibe un administrador. Preparado para F05. */
  costo: { costo_kg: number | null; densidad: number | null; notas: string } | null;
}
export interface ColorPanel {
  id: string;
  nombre: string;
  hex: string;
  orden: number;
  estado: Existencia;
  materiales: string[];
  usos: number;
}
export interface Recursos {
  categorias: CategoriaPanel[];
  materiales: MaterialPanel[];
  colores: ColorPanel[];
}

export interface FilaCotizacion {
  id: string;
  codigo: string;
  estado: Estado;
  servicio: string;
  producto_nombre: string;
  nombre: string;
  cantidad: number;
  creado_en: string;
  monto: number | null;
  vence: string | null;
}
export interface CotizacionPanel extends Omit<FilaCotizacion, "monto" | "vence"> {
  producto_id: string | null;
  configuracion: Configuracion | null;
  detalle: Detalle[];
  descripcion: string;
  medidas: Dimensiones | null;
  material: string;
  plazo: string;
  enlace: string;
  telefono: string;
  correo: string;
  precio_calculado: Precio;
  propuestas: { id: string; monto: number; vigente_hasta: string; dias_min: number | null; dias_max: number | null; mensaje: string; autor: string; creada_en: string }[];
  notas: { id: string; texto: string; visible: boolean; de_cliente: boolean; autor: string; en: string }[];
  historial: { id: number; de: Estado | null; a: Estado; motivo: string; actor_nombre: string; en: string }[];
  archivos: { id: string; nombre: string; bytes: number; estado: "pendiente" | "subido" | "rechazado"; interno: boolean }[];
}
export interface Resumen {
  cotizaciones: Partial<Record<Estado, number>>;
  productos: Partial<Record<Producto["disponibilidad"], number>>;
  publicados: number;
  porVencer: { id: string; codigo: string; vence: string }[];
  actividad: { entidad: "cotizacion" | "producto"; entidad_id: string; nombre: string; accion: string; actor: string; en: string }[];
}
export interface Avisos {
  sinLeer: number;
  lista: { id: number; tipo: string; texto: string; entidad: "cotizacion" | "producto"; entidad_id: string; en: string; leida: boolean }[];
}
export const REDES = ["instagram", "facebook", "tiktok", "youtube", "x"] as const;
export interface Negocio {
  nombre: string;
  whatsapp: string;
  correo: string;
  moneda: "BOB";
  ubicacion: string;
  horario: string;
  /** Cómo seguir después de cotizar; sale en el seguimiento. */
  instrucciones: string;
  redes: Partial<Record<(typeof REDES)[number], string>>;
}
export type Configurable = Negocio & { vigencia_dias: number | null };
export interface Registro {
  id: number;
  actor_nombre: string;
  accion: string;
  entidad: string;
  entidad_id: string;
  cambios: Record<string, unknown>;
  en: string;
}

// Validación ----------------------------------------------------------------------

export type ErroresPanel = Record<string, string>;
export type Resultado<T> = { ok: true; valor: T } | { ok: false; errores: ErroresPanel };
type Crudo = Record<string, unknown>;

export const aId = (nombre: string) =>
  nombre.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
export const esId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{1,64}$/.test(v);
export const esUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export const esCorreo = (v: string) => v.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const objeto = (v: unknown): Crudo => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Crudo) : {});
const lista = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

/** Junta los errores mientras convierte cada campo a su tipo. */
function lector(crudo: unknown) {
  const d = objeto(crudo);
  const errores: ErroresPanel = {};
  const mal = (campo: string, texto: string) => void (errores[campo] ??= texto);
  return {
    d,
    errores,
    mal,
    texto(campo: string, max: number, falta = "", de: Crudo = d, clave = campo.split(".").pop()!) {
      const v = typeof de[clave] === "string" ? (de[clave] as string).trim() : "";
      if (!v && falta) mal(campo, falta);
      if (v.length > max) mal(campo, `Usa hasta ${max} caracteres.`);
      return v;
    },
    /** null = sin definir, que no es lo mismo que cero. */
    numero(campo: string, min: number, max: number, op: { entero?: boolean; decimales?: number } = {}, de: Crudo = d, clave = campo.split(".").pop()!): number | null {
      const v = de[clave];
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      const fino = 10 ** (op.decimales ?? 2);
      if (!Number.isFinite(n) || n < min || n > max || (op.entero && !Number.isInteger(n))) mal(campo, `Escribe un número${op.entero ? " entero" : ""} de ${min} a ${max}.`);
      return Math.round(n * fino) / fino;
    },
    frases: (campo: string) => lista(d[campo], 12).flatMap((x) => (typeof x === "string" && x.trim() ? [x.trim().slice(0, 200)] : [])),
    fin: <T>(valor: T): Resultado<T> => (Object.keys(errores).length ? { ok: false, errores } : { ok: true, valor }),
  };
}
const una = <D extends object>(v: unknown, de: D, si: keyof D): keyof D => (typeof v === "string" && Object.hasOwn(de, v) ? (v as keyof D) : si);

export function validarProducto(crudo: unknown, prefijosImagen: string[]): Resultado<Omit<ProductoPanel, "archivado" | "modeloNombre" | "version" | "modelo" | "ejemplo" | "modelo3d" | "modeloArchivo" | "modeloAutorizado"> & { modelo_archivo: string | null; modelo_autorizado: boolean }> {
  const l = lector(crudo);
  const { d, mal } = l;
  const disponibilidad = una(d.disponibilidad, DISPONIBILIDADES, "borrador");
  const publicar = disponibilidad !== "borrador";
  const falta = (t: string) => (publicar ? t : "");
  const nombre = l.texto("nombre", 100, "Escribe el nombre.");
  const resumen = l.texto("resumen", 160, falta("Escribe una frase para la tarjeta."));
  const descripcion = l.texto("descripcion", 3000, falta("Describe el producto antes de publicarlo."));

  const imagenes = lista(d.imagenes, 12).flatMap((x) => {
    const { src, alt } = objeto(x);
    return typeof src === "string" && prefijosImagen.some((p) => src.startsWith(p)) && !src.includes("..") ? [{ src, alt: typeof alt === "string" && alt.trim() ? alt.trim().slice(0, 200) : nombre }] : [];
  });
  if (publicar && !imagenes.length) mal("imagenes", "Añade al menos una imagen antes de publicar.");
  const categorias = [...new Set(lista(d.categorias, 20).filter(esId))];
  if (publicar && !categorias.length) mal("categorias", "Elige al menos una categoría antes de publicar.");

  const medidas = (campo: string, v: unknown): Dimensiones | null => {
    if (v === null || v === undefined) return null;
    const o = objeto(v);
    const [x, y, z] = ["x", "y", "z"].map((k) => (o[k] === "" || o[k] === null || o[k] === undefined ? NaN : Number(o[k])));
    if ([x, y, z].every(Number.isNaN)) return null;
    if (![x, y, z].every((n) => n > 0 && n <= 10000)) mal(campo, "Completa las tres medidas en milímetros o déjalas vacías.");
    return { x, y, z };
  };
  const recargos = (campo: "materiales" | "colores") => {
    const vistos = new Set<string>();
    return lista(d[campo], 40).flatMap((x) => {
      const o = objeto(x);
      if (!esId(o.id) || vistos.has(o.id)) return [];
      vistos.add(o.id);
      return [{ id: o.id, recargo: l.numero(campo, 0, 100000, {}, o, "recargo") as Recargo }];
    });
  };
  const materiales = recargos("materiales");
  const colores = recargos("colores");

  const ids = new Set<string>();
  const variantes = lista(d.variantes, 30).map((x, i): Variante => {
    const o = objeto(x);
    const c = `variantes.${i}`;
    const nom = l.texto(`${c}.nombre`, 60, "Escribe el nombre del tamaño.", o);
    let id = esId(o.id) ? o.id : aId(nom) || `v${i + 1}`;
    while (ids.has(id)) id += "-2";
    ids.add(id);
    const materialId = esId(o.materialId) ? o.materialId : null;
    const colorId = esId(o.colorId) ? o.colorId : null;
    if (materialId && !materiales.some((m) => m.id === materialId)) mal(`${c}.materialId`, "Añade antes ese material al producto.");
    if (colorId && !colores.some((m) => m.id === colorId)) mal(`${c}.colorId`, "Añade antes ese color al producto.");
    return { id, nombre: nom, precio: l.numero(`${c}.precio`, 0, 1_000_000, {}, o), dimensiones: medidas(`${c}.dimensiones`, o.dimensiones), materialId, colorId, disponible: o.disponible !== false };
  });

  const idsOpcion = new Set<string>();
  const opciones = lista(d.opciones, 12).map((x, i): Opcion => {
    const o = objeto(x);
    const c = `opciones.${i}`;
    const etiqueta = l.texto(`${c}.etiqueta`, 60, "Escribe qué se pide al cliente.", o);
    let id = esId(o.id) ? o.id : aId(etiqueta) || `o${i + 1}`;
    while (idsOpcion.has(id)) id += "-2";
    idsOpcion.add(id);
    const base = { id, etiqueta, ayuda: l.texto(`${c}.ayuda`, 160, "", o), obligatoria: o.obligatoria === true };
    const max = () => l.numero(`${c}.max`, 1, 1000, { entero: true }, o) ?? 60;
    if (o.tipo === "referencias") return { ...base, tipo: "referencias" };
    if (o.tipo === "modificacion") return { ...base, tipo: "modificacion", max: max() };
    if (o.tipo === "lista") {
      const usados = new Set<string>();
      const valores = lista(o.valores, 30).map((v, j) => {
        const w = objeto(v);
        const nom = l.texto(`${c}.valores.${j}`, 60, "Escribe el nombre de cada valor.", w, "nombre");
        let vid = esId(w.id) ? w.id : aId(nom) || `x${j + 1}`;
        while (usados.has(vid)) vid += "-2";
        usados.add(vid);
        return { id: vid, nombre: nom, recargo: l.numero(`${c}.valores.${j}`, 0, 100000, {}, w, "recargo") };
      });
      if (!valores.length) mal(`${c}.valores`, "Añade al menos un valor.");
      return { ...base, tipo: "lista", valores };
    }
    return { ...base, tipo: "texto", max: max(), recargo: l.numero(`${c}.recargo`, 0, 100000, {}, o) };
  });

  const modalidad = una(d.modalidad, MODALIDADES, "cotizacion");
  const precio = l.numero("precio", 0, 1_000_000);
  if (precio === 0) mal("precio", "Un precio de cero se vendería gratis. Déjalo vacío si aún no está definido.");
  if (publicar && modalidad === "fijo" && (disponibilidad === "disponible" || disponibilidad === "bajo_pedido") && precio == null && !(variantes.length && variantes.every((v) => v.precio != null)))
    mal("precio", "Un producto de precio fijo necesita su precio para ponerse a la venta.");

  const f = objeto(d.fabricacion);
  const min = l.numero("fabricacion", 1, 365, { entero: true }, f, "min");
  const max = l.numero("fabricacion", 1, 365, { entero: true }, f, "max");
  if ((min == null) !== (max == null) || (min != null && max! < min)) mal("fabricacion", "Escribe los dos plazos, del menor al mayor, o déjalos vacíos.");

  const modelo_archivo = esUuid(d.modeloArchivo) ? d.modeloArchivo : null;
  return l.fin({
    id: esId(d.id) ? d.id : "",
    nombre,
    resumen,
    descripcion,
    categorias,
    imagenes,
    dimensiones: medidas("dimensiones", d.dimensiones),
    materiales,
    colores,
    variantes,
    opciones,
    modalidad,
    disponibilidad,
    precio,
    fabricacion: min != null && max != null ? { min, max } : null,
    cuidados: l.frases("cuidados"),
    limitaciones: l.frases("limitaciones"),
    relacionados: [...new Set(lista(d.relacionados, 6).filter(esId))].filter((x) => x !== d.id),
    orden: l.numero("orden", 0, 9999, { entero: true }) ?? 0,
    modelo_archivo,
    modelo_autorizado: modelo_archivo !== null && d.modeloAutorizado === true,
  });
}

export function validarCategoria(crudo: unknown, prefijosImagen: string[]): Resultado<Omit<CategoriaPanel, "usos">> {
  const l = lector(crudo);
  const imagen = typeof l.d.imagen === "string" ? l.d.imagen : "";
  if (imagen && (!prefijosImagen.some((p) => imagen.startsWith(p)) || imagen.includes(".."))) l.mal("imagen", "Sube la imagen desde el panel.");
  const nombre = l.texto("nombre", 60, "Escribe el nombre.");
  return l.fin({ id: esId(l.d.id) ? l.d.id : aId(nombre), nombre, descripcion: l.texto("descripcion", 300), imagen, orden: l.numero("orden", 0, 9999, { entero: true }) ?? 0, activa: l.d.activa !== false });
}

export function validarMaterial(crudo: unknown): Resultado<Omit<MaterialPanel, "usos">> {
  const l = lector(crudo);
  const c = objeto(l.d.costo);
  const nombre = l.texto("nombre", 60, "Escribe el nombre.");
  const densidad = l.numero("costo.densidad", 0, 30, { decimales: 3 }, c);
  return l.fin({
    id: esId(l.d.id) ? l.d.id : aId(nombre),
    nombre,
    tipo: l.texto("tipo", 60),
    nota: l.texto("nota", 160),
    descripcion: l.texto("descripcion", 1000),
    caracteristicas: l.frases("caracteristicas"),
    observaciones: l.texto("observaciones", 1000),
    orden: l.numero("orden", 0, 9999, { entero: true }) ?? 0,
    estado: una(l.d.estado, EXISTENCIAS, "por_confirmar"),
    costo: { costo_kg: l.numero("costo.costo_kg", 0, 100000, {}, c), densidad: densidad || null, notas: l.texto("costo.notas", 500, "", c) },
  });
}

export function validarColor(crudo: unknown): Resultado<Omit<ColorPanel, "usos">> {
  const l = lector(crudo);
  const nombre = l.texto("nombre", 60, "Escribe el nombre.");
  const hex = l.texto("hex", 7, "Elige un color.");
  if (hex && !/^#[0-9a-f]{6}$/i.test(hex)) l.mal("hex", "Usa el formato #RRGGBB.");
  return l.fin({ id: esId(l.d.id) ? l.d.id : aId(nombre), nombre, hex, orden: l.numero("orden", 0, 9999, { entero: true }) ?? 0, estado: una(l.d.estado, EXISTENCIAS, "por_confirmar"), materiales: [...new Set(lista(l.d.materiales, 40).filter(esId))] });
}

export function validarPropuesta(crudo: unknown, hoy: string) {
  const l = lector(crudo);
  const monto = l.numero("monto", 0.01, 1_000_000);
  if (monto == null) l.mal("monto", "Escribe el precio.");
  const hasta = l.texto("hasta", 10, "Elige hasta cuándo vale.");
  if (hasta && (!/^\d{4}-\d\d-\d\d$/.test(hasta) || Number.isNaN(Date.parse(hasta)))) l.mal("hasta", "Elige una fecha válida.");
  else if (hasta && hasta < hoy) l.mal("hasta", "Elige una fecha de hoy en adelante.");
  const min = l.numero("min", 1, 365, { entero: true });
  const max = l.numero("max", 1, 365, { entero: true });
  if ((min == null) !== (max == null) || (min != null && max! < min)) l.mal("min", "Escribe los dos plazos, del menor al mayor, o déjalos vacíos.");
  return l.fin({ monto: monto ?? 0, hasta, min, max, mensaje: l.texto("mensaje", 2000) });
}

const esHttps = (v: string) => {
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
};
export function validarConfigurable(crudo: unknown): Resultado<Omit<Configurable, "moneda">> {
  const l = lector(crudo);
  const whatsapp = l.texto("whatsapp", 30).replace(/[\s+()-]/g, "");
  if (whatsapp && !/^\d{8,15}$/.test(whatsapp)) l.mal("whatsapp", "Escribe el número con código de país, solo dígitos.");
  const correo = l.texto("correo", 200);
  if (correo && !esCorreo(correo)) l.mal("correo", "Revisa el correo: falta algo.");
  const redes: Negocio["redes"] = {};
  for (const r of REDES) {
    const v = l.texto(`redes.${r}`, 300, "", objeto(l.d.redes));
    if (!v) continue;
    if (!esHttps(v)) l.mal(`redes.${r}`, "Pega el enlace completo, empezando por https://");
    redes[r] = v;
  }
  return l.fin({
    nombre: l.texto("nombre", 60, "Escribe el nombre comercial."),
    whatsapp,
    correo,
    vigencia_dias: l.numero("vigencia_dias", 1, 180, { entero: true }),
    ubicacion: l.texto("ubicacion", 200),
    horario: l.texto("horario", 200),
    instrucciones: l.texto("instrucciones", 600),
    redes,
  });
}

export const CLAVE_MIN = 12;
export const errorDeClave = (v: string) => (v.length < CLAVE_MIN ? `Usa al menos ${CLAVE_MIN} caracteres. Una frase larga sirve.` : v.length > 72 ? "Usa hasta 72 caracteres." : null);
