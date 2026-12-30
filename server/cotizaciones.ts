// API de cotizaciones. Usa Request/Response estándar: la misma función corre en
// Vercel (api/cotizaciones.ts) y en desarrollo (server/dev-api.ts).
import { createHash, randomBytes, randomInt } from "node:crypto";
import { CATALOGO_VACIO, buscarProducto, nombreServicio, publico } from "../shared/catalogo.js";
import { detallar, type Configuracion, type Detalle } from "../shared/configuracion.js";
import { validar, type Estado, type RespuestaCreada, type Seguimiento, type Subida } from "../shared/cotizacion.js";
import { calcularPrecio, type Medidas, type Precio } from "../shared/precios.js";
import type { FuenteCatalogo } from "./catalogo.js";

/** Fila guardada. Los nombres coinciden con las columnas de la tabla en Supabase. */
export interface Fila {
  codigo: string;
  token_hash: string;
  estado: Estado;
  servicio: string;
  producto_id: string | null;
  /** Nombre y opciones tal como se veían al pedir: el catálogo puede cambiar después. */
  producto_nombre: string;
  configuracion: Configuracion | null;
  detalle: Detalle[];
  descripcion: string;
  cantidad: number;
  medidas: Medidas | null;
  material: string;
  plazo: string;
  enlace: string;
  nombre: string;
  telefono: string;
  correo: string;
  archivos: { nombre: string; bytes: number; ruta: string }[];
  precio_calculado: Precio;
  oferta_monto: number | null;
  oferta_mensaje: string;
  creado_en: string;
}

export interface Almacen {
  crear(fila: Fila): Promise<void>;
  /** Direcciones temporales donde el navegador sube cada archivo directamente. */
  subidas(fila: Fila): Promise<Subida[]>;
  buscar(tokenHash: string): Promise<Fila | null>;
}

const MAX_CUERPO = 20_000;
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sin caracteres que se confunden

const json = (cuerpo: unknown, status = 200) =>
  Response.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function manejarCotizaciones(req: Request, almacen: Almacen | null, fuente: FuenteCatalogo): Promise<Response> {
  if (!almacen) return json({ error: "no_configurado" }, 503);
  try {
    if (req.method === "POST") return await crear(req, almacen, fuente);
    if (req.method === "GET") return await consultar(req, almacen);
    return json({ error: "metodo" }, 405);
  } catch (e) {
    console.error("[cotizaciones]", e);
    return json({ error: "interno" }, 500);
  }
}

async function crear(req: Request, almacen: Almacen, fuente: FuenteCatalogo) {
  const cuerpo = await req.text();
  if (cuerpo.length > MAX_CUERPO) return json({ error: "muy_grande" }, 413);
  let datos: Record<string, unknown>;
  try {
    datos = JSON.parse(cuerpo);
  } catch {
    return json({ error: "formato" }, 400);
  }
  // Campo trampa: invisible para personas, los bots lo rellenan.
  if (datos?.sitio) return json({ error: "formato" }, 400);

  // Los precios y las opciones salen del catálogo del servidor, no de lo que diga el navegador.
  const catalogo = datos?.servicio === "producto" ? publico(await fuente.leer()) : CATALOGO_VACIO;
  const r = validar(datos, catalogo.productos);
  if (!r.ok) return json({ error: "validacion", errores: r.errores }, 422);
  const s = r.valor;
  const producto = buscarProducto(catalogo, s.productoId);

  const codigo = "CH3D-" + Array.from({ length: 6 }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");
  const token = randomBytes(24).toString("base64url");
  const fila: Fila = {
    codigo,
    token_hash: hash(token),
    estado: "recibida",
    servicio: s.servicio,
    producto_id: s.productoId,
    producto_nombre: producto?.nombre ?? "",
    configuracion: s.configuracion,
    detalle: producto && s.configuracion ? detallar(producto, s.configuracion, catalogo) : [],
    descripcion: s.descripcion,
    cantidad: s.cantidad,
    medidas: s.medidas,
    material: s.material,
    plazo: s.plazo,
    enlace: s.enlace,
    nombre: s.nombre,
    telefono: s.telefono,
    correo: s.correo,
    archivos: s.archivos.map((a, i) => ({ ...a, ruta: `${codigo}/${i + 1}-${nombreSeguro(a.nombre)}` })),
    precio_calculado: calcularPrecio({ ...s, producto }),
    oferta_monto: null,
    oferta_mensaje: "",
    creado_en: new Date().toISOString(),
  };
  await almacen.crear(fila);

  // La solicitud ya está guardada: si falla la subida, se avisa pero no se pierde.
  let subidas: Subida[] = fila.archivos.map((a) => ({ nombre: a.nombre, url: null }));
  if (subidas.length) {
    try {
      subidas = await almacen.subidas(fila);
    } catch (e) {
      console.error("[cotizaciones] subidas", e);
    }
  }
  return json({ codigo, token, subidas } satisfies RespuestaCreada, 201);
}

async function consultar(req: Request, almacen: Almacen) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!/^[\w-]{32}$/.test(token)) return json({ error: "no_encontrada" }, 404);
  const f = await almacen.buscar(hash(token));
  if (!f) return json({ error: "no_encontrada" }, 404);
  const monto = f.oferta_monto == null ? null : Number(f.oferta_monto);
  return json({
    codigo: f.codigo,
    estado: f.estado,
    servicio: nombreServicio(f.servicio),
    producto: f.producto_nombre ?? "",
    detalle: f.detalle ?? [],
    descripcion: f.descripcion,
    cantidad: f.cantidad,
    creado: f.creado_en,
    precio: f.precio_calculado,
    oferta: monto != null || f.oferta_mensaje ? { monto, mensaje: f.oferta_mensaje } : null,
  } satisfies Seguimiento);
}

function nombreSeguro(nombre: string) {
  const limpio = nombre.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/\.{2,}/g, ".").replace(/^[-.]+/, "");
  return limpio.slice(-80) || "archivo";
}
