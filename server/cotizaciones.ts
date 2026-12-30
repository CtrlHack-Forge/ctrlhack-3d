// API de cotizaciones. Usa Request/Response estándar: la misma función corre en
// Vercel (api/cotizaciones.ts) y en desarrollo (server/dev-api.ts).
import { createHash, randomBytes, randomInt } from "node:crypto";
import { CATALOGO_VACIO, buscarProducto, nombreServicio, publico } from "../shared/catalogo.js";
import { detallar } from "../shared/configuracion.js";
import { ARCHIVOS, validar, type RespuestaCreada, type Seguimiento, type Subida } from "../shared/cotizacion.js";
import { calcularPrecio } from "../shared/precios.js";
import { nombreSeguro, verificar } from "./archivos.js";
import type { FuenteCatalogo } from "./catalogo.js";
import { permitido } from "./limites.js";
import { ErrorBase, type Base, type Entorno } from "./supabase.js";

const MAX_CUERPO = 20_000;
const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sin caracteres que se confunden

const json = (cuerpo: unknown, status = 200) =>
  Response.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export interface Contexto {
  base: Base | null;
  fuente: FuenteCatalogo;
  env: Entorno;
}

export async function manejarCotizaciones(req: Request, { base, fuente, env }: Contexto): Promise<Response> {
  if (!base) return json({ error: "no_configurado" }, 503);
  try {
    if (req.method === "POST") return (await permitido(base, env, "cotizar", req)) ? await crear(req, base, fuente) : json({ error: "demasiadas" }, 429);
    if (req.method !== "GET" && req.method !== "PATCH") return json({ error: "metodo" }, 405);

    // Se entra con un token de 192 bits, no con el código: cambiar la dirección no lleva a otra solicitud.
    const token = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    if (!/^[\w-]{32}$/.test(token)) return json({ error: "no_encontrada" }, 404);
    if (!(await permitido(base, env, req.method === "GET" ? "seguir" : "responder", req))) return json({ error: "demasiadas" }, 429);
    return req.method === "GET" ? await consultar(hash(token), base) : await completar(req, hash(token), base);
  } catch (e) {
    console.error("[cotizaciones]", e);
    return json({ error: "interno" }, 500);
  }
}

async function leerCuerpo(req: Request): Promise<Record<string, unknown> | Response> {
  const cuerpo = await req.text();
  if (cuerpo.length > MAX_CUERPO) return json({ error: "muy_grande" }, 413);
  try {
    return JSON.parse(cuerpo) as Record<string, unknown>;
  } catch {
    return json({ error: "formato" }, 400);
  }
}

async function crear(req: Request, base: Base, fuente: FuenteCatalogo) {
  const datos = await leerCuerpo(req);
  if (datos instanceof Response) return datos;
  // Campo trampa: invisible para personas, los bots lo rellenan.
  if (datos?.sitio) return json({ error: "formato" }, 400);

  // Los precios y las opciones salen del catálogo del servidor, no de lo que diga el navegador.
  const catalogo = datos?.servicio === "producto" ? publico(await fuente.leer()) : CATALOGO_VACIO;
  const r = validar(datos, catalogo.productos, catalogo.colores);
  if (!r.ok) return json({ error: "validacion", errores: r.errores }, 422);
  const s = r.valor;
  const producto = buscarProducto(catalogo, s.productoId);

  const codigo = "CH3D-" + Array.from({ length: 6 }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");
  const token = randomBytes(24).toString("base64url");
  const archivos = s.archivos.map((a, i) => ({ ...a, ruta: `${codigo}/${i + 1}-${nombreSeguro(a.nombre)}` }));
  await base.web("web_crear_cotizacion", {
    fila: {
      codigo,
      token_hash: hash(token),
      servicio: s.servicio,
      producto_id: s.productoId,
      // Nombre y opciones tal como se veían al pedir: el catálogo puede cambiar después.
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
      precio_calculado: calcularPrecio({ ...s, producto }),
    },
    archivos,
  });

  // La solicitud ya está guardada: si falla la subida, se avisa pero no se pierde.
  const subidas = await Promise.all(
    archivos.map(async (a): Promise<Subida> => {
      try {
        return { nombre: a.nombre, url: await base.archivos.subida("referencias-3d", a.ruta) };
      } catch (e) {
        console.error("[cotizaciones] subida", e);
        return { nombre: a.nombre, url: null };
      }
    }),
  );
  return json({ codigo, token, subidas } satisfies RespuestaCreada, 201);
}

async function consultar(p_hash: string, base: Base) {
  const s = await base.web<Seguimiento | null>("web_seguimiento", { p_hash });
  return s ? json({ ...s, servicio: nombreServicio(s.servicio) }) : json({ error: "no_encontrada" }, 404);
}

/** PATCH: el cliente terminó de subir sus archivos, o responde a lo que se le preguntó. */
async function completar(req: Request, p_hash: string, base: Base) {
  const datos = await leerCuerpo(req);
  if (datos instanceof Response) return datos;
  if (datos?.archivos === true) {
    const pendientes = await base.web<Parameters<typeof verificar>[1][]>("web_archivos_pendientes", { p_hash });
    const estados = await Promise.all(pendientes.map((a) => verificar(base, a, ARCHIVOS.maxMB)));
    return json({ rechazados: estados.filter((e) => e === "rechazado").length });
  }
  const texto = typeof datos?.respuesta === "string" ? datos.respuesta.trim() : "";
  if (!texto || texto.length > 3000) return json({ error: "formato" }, 400);
  try {
    await base.web("web_responder", { p_hash, p_texto: texto });
  } catch (e) {
    if (e instanceof ErrorBase && e.motivo === "transicion") return json({ error: "ya_respondida" }, 409);
    throw e;
  }
  return consultar(p_hash, base);
}
