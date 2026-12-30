// API del panel. Un solo punto de entrada: POST /api/admin con { op, … }.
//
// La sesión va en cookies HttpOnly que solo viajan a esta ruta. Cada operación
// llama a una función `panel_*` con la sesión de la persona, y es la base quien
// comprueba rol y RLS. La clave secreta se usa solo después de esa comprobación.
import { ARCHIVOS } from "../shared/cotizacion.js";
import {
  ROLES, errorDeClave, esCorreo, esId, esUuid, aId, validarCategoria, validarColor, validarConfigurable, validarMaterial, validarProducto, validarPropuesta,
  type CotizacionPanel, type ErroresPanel, type ProductoPanel, type Resultado, type Yo,
} from "../shared/panel.js";
import { DESTINOS, errorDeSubida, extension, verificar, type Destino } from "./archivos.js";
import { permitido } from "./limites.js";
import { ErrorBase, type Base, type Bucket, type Entorno, type Sesion } from "./supabase.js";

type Datos = Record<string, unknown>;
class Rechazo extends Error {
  constructor(
    public error: string,
    public estado: number,
    public errores?: ErroresPanel,
  ) {
    super(error);
  }
}
interface Ctx {
  req: Request;
  base: Base;
  env: Entorno;
  d: Datos;
  token: string;
  galletas: string[];
}

const MAX_CUERPO = 120_000;
const RUTA = "/api/admin";
const ACCESO = "ch3d_acceso";
const RENOVAR = "ch3d_renovar";

function galleta(req: Request, nombre: string, valor: string, segundos: number) {
  const segura = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  return `${nombre}=${valor}; Path=${RUTA}; Max-Age=${segundos}; HttpOnly; SameSite=Strict${segura ? "; Secure" : ""}`;
}
const leerGalleta = (req: Request, nombre: string) =>
  req.headers.get("cookie")?.split("; ").find((c) => c.startsWith(`${nombre}=`))?.slice(nombre.length + 1) ?? "";
const abrirSesion = (c: Ctx, s: Sesion) => {
  c.token = s.access_token;
  c.galletas = [galleta(c.req, ACCESO, s.access_token, s.expires_in), galleta(c.req, RENOVAR, s.refresh_token, 7 * 86400)];
};
const cerrarSesion = (c: Ctx) => void (c.galletas = [galleta(c.req, ACCESO, "", 0), galleta(c.req, RENOVAR, "", 0)]);

/** Otra web no puede usar la sesión: ni la cookie viaja (Strict) ni el origen coincide. */
function mismoOrigen(req: Request) {
  const origen = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  if (!req.headers.get("content-type")?.startsWith("application/json")) return false;
  try {
    return !!origen && new URL(origen).host === host;
  } catch {
    return false;
  }
}

const texto = (v: unknown, max = 3000) => {
  const t = typeof v === "string" ? v.trim() : "";
  if (t.length > max) throw new Rechazo("validacion", 422, { texto: `Usa hasta ${max} caracteres.` });
  return t;
};
const uuid = (v: unknown) => {
  if (!esUuid(v)) throw new Rechazo("no_existe", 404);
  return v;
};
const valido = <T>(r: Resultado<T>): T => {
  if (!r.ok) throw new Rechazo("validacion", 422, r.errores);
  return r.valor;
};
const hoy = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(new Date());
const imagenes = (c: Ctx) => [c.base.imagenPublica, "/piezas/"];
const enlaceClave = (c: Ctx, tipo: string, token: string) => `${c.req.headers.get("origin")}/panel/clave#tipo=${tipo}&token=${token}`;

// Sin sesión ------------------------------------------------------------------------
const ABIERTAS: Record<string, (c: Ctx) => Promise<unknown>> = {
  async entrar(c) {
    if (!(await permitido(c.base, c.env, "entrar", c.req))) throw new Rechazo("demasiadas", 429);
    const [correo, clave] = [texto(c.d.correo, 200), typeof c.d.clave === "string" ? c.d.clave : ""];
    try {
      abrirSesion(c, await c.base.auth.entrar(correo, clave));
    } catch (e) {
      // el mismo aviso exista o no la cuenta
      if (e instanceof ErrorBase && e.estado < 500 && e.estado !== 429) throw new Rechazo("credenciales", 401);
      throw e;
    }
    return entrarSiEsEquipo(c);
  },
  async recuperar(c) {
    if (!(await permitido(c.base, c.env, "recuperar", c.req))) throw new Rechazo("demasiadas", 429);
    const correo = texto(c.d.correo, 200);
    // no se revela si la cuenta existe; el motivo real queda en los registros
    if (esCorreo(correo)) await c.base.auth.recuperar(correo, `${c.req.headers.get("origin")}/panel/clave`).catch((e) => console.error("[admin] recuperar", e));
    return {};
  },
  /** Desde una invitación o una recuperación: el enlace demuestra quién es. */
  async "definir-clave"(c) {
    if (!(await permitido(c.base, c.env, "entrar", c.req))) throw new Rechazo("demasiadas", 429);
    const clave = typeof c.d.clave === "string" ? c.d.clave : "";
    const error = errorDeClave(clave);
    if (error) throw new Rechazo("validacion", 422, { clave: error });
    let token = typeof c.d.acceso === "string" ? c.d.acceso : "";
    try {
      if (!token) token = (await c.base.auth.canjear(c.d.tipo === "invite" ? "invite" : "recovery", texto(c.d.token, 500))).access_token;
      const yo = await c.base.panel<Yo>(token, "panel_sesion");
      await c.base.auth.cambiarClave(token, clave);
      await c.base.auth.salir(token, "global"); // cierra cualquier otra sesión abierta
      abrirSesion(c, await c.base.auth.entrar(yo.correo, clave));
    } catch (e) {
      if (e instanceof ErrorBase && e.codigo === "weak_password") throw new Rechazo("validacion", 422, { clave: "Elige una contraseña menos común." });
      if (e instanceof ErrorBase && e.codigo === "same_password") throw new Rechazo("validacion", 422, { clave: "Usa una contraseña distinta de la anterior." });
      if (e instanceof ErrorBase && e.estado < 500) throw new Rechazo("enlace_vencido", 400);
      throw e;
    }
    return entrarSiEsEquipo(c);
  },
};

async function entrarSiEsEquipo(c: Ctx) {
  try {
    return await c.base.panel<Yo>(c.token, "panel_sesion");
  } catch (e) {
    await c.base.auth.salir(c.token).catch(() => {});
    cerrarSesion(c);
    throw e;
  }
}

// Con sesión ------------------------------------------------------------------------
const OPS: Record<string, (c: Ctx) => Promise<unknown>> = {
  sesion: (c) => c.base.panel(c.token, "panel_sesion"),
  async salir(c) {
    await c.base.auth.salir(c.token, c.d.todas === true ? "global" : "local").catch((e) => console.error("[admin] salir", e));
    cerrarSesion(c);
    return {};
  },
  async "cambiar-clave"(c) {
    if (!(await permitido(c.base, c.env, "entrar", c.req))) throw new Rechazo("demasiadas", 429);
    const nueva = typeof c.d.nueva === "string" ? c.d.nueva : "";
    const error = errorDeClave(nueva);
    if (error) throw new Rechazo("validacion", 422, { nueva: error });
    const yo = await c.base.panel<Yo>(c.token, "panel_sesion");
    let s: Sesion;
    try {
      s = await c.base.auth.entrar(yo.correo, String(c.d.actual ?? ""));
    } catch {
      throw new Rechazo("validacion", 422, { actual: "La contraseña actual no es correcta." });
    }
    try {
      await c.base.auth.cambiarClave(s.access_token, nueva);
    } catch (e) {
      if (e instanceof ErrorBase && e.estado === 422) throw new Rechazo("validacion", 422, { nueva: "Elige otra contraseña: es muy común o igual a la anterior." });
      throw e;
    }
    await c.base.auth.salir(s.access_token, "global");
    abrirSesion(c, await c.base.auth.entrar(yo.correo, nueva));
    return {};
  },

  resumen: (c) => c.base.panel(c.token, "panel_resumen"),
  avisos: (c) => c.base.panel(c.token, "panel_notificaciones"),
  "leer-avisos": (c) => c.base.panel(c.token, "panel_leer", { p_hasta: Math.trunc(Number(c.d.hasta)) || 0 }),

  productos: (c) => c.base.panel(c.token, "panel_productos"),
  recursos: (c) => c.base.panel(c.token, "panel_recursos"),
  async "guardar-producto"(c) {
    const p = valido(validarProducto(c.d.producto, imagenes(c)));
    const version = typeof c.d.version === "string" && c.d.version ? c.d.version : null;
    if (version) return c.base.panel<ProductoPanel>(c.token, "panel_guardar_producto", { p, p_version: version });
    // si un operador intenta autorizar el modelo, la base lo rechaza
    return crearProducto(c, { ...p, disponibilidad: "borrador" });
  },
  async "duplicar-producto"(c) {
    const p = (await c.base.panel<ProductoPanel[]>(c.token, "panel_productos")).find((x) => x.id === c.d.id);
    if (!p) throw new Rechazo("no_existe", 404);
    const nombre = `${p.nombre.slice(0, 92)} (copia)`;
    // la autorización para publicar un modelo no se hereda
    return crearProducto(c, valido(validarProducto({ ...p, id: "", nombre, disponibilidad: "borrador", modeloAutorizado: false }, imagenes(c))));
  },
  async "archivar-producto"(c) {
    if (!esId(c.d.id)) throw new Rechazo("no_existe", 404);
    return c.base.panel(c.token, "panel_archivar_producto", { p_id: c.d.id, p_archivado: c.d.archivado === true });
  },
  "guardar-categoria": (c) => c.base.panel(c.token, "panel_guardar_categoria", { p: valido(validarCategoria(c.d.valor, imagenes(c))), p_nueva: c.d.nueva === true }),
  "guardar-material": (c) => c.base.panel(c.token, "panel_guardar_material", { p: valido(validarMaterial(c.d.valor)), p_nueva: c.d.nueva === true }),
  "guardar-color": (c) => c.base.panel(c.token, "panel_guardar_color", { p: valido(validarColor(c.d.valor)), p_nueva: c.d.nueva === true }),

  cotizaciones: (c) =>
    c.base.panel(c.token, "panel_cotizaciones", { p_texto: texto(c.d.texto, 100), p_estado: typeof c.d.estado === "string" && c.d.estado ? c.d.estado : null, p_desde: Math.max(0, Math.trunc(Number(c.d.desde)) || 0) }),
  async cotizacion(c) {
    const id = uuid(c.d.id);
    const leer = () => c.base.panel<CotizacionPanel | null>(c.token, "panel_cotizacion", { p_id: id });
    let q = await leer();
    if (!q) throw new Rechazo("no_existe", 404);
    // quizá el cliente cerró la página antes de confirmar sus archivos
    const pendientes = q.archivos.filter((a) => a.estado === "pendiente");
    if (pendientes.length) {
      const r = await Promise.all(pendientes.map((a) => revisar(c, a.id).catch(() => "falta")));
      if (r.some((x) => x !== "falta")) q = (await leer())!;
    }
    return q;
  },
  mover: (c) => c.base.panel(c.token, "panel_mover", { p_id: uuid(c.d.id), p_estado: String(c.d.estado), p_motivo: texto(c.d.motivo, 500) }),
  nota(c) {
    const p_texto = texto(c.d.texto);
    if (!p_texto) throw new Rechazo("validacion", 422, { texto: "Escribe la nota." });
    return c.base.panel(c.token, "panel_nota", { p_id: uuid(c.d.id), p_texto, p_visible: c.d.visible === true });
  },
  "pedir-info"(c) {
    const p_texto = texto(c.d.texto);
    if (!p_texto) throw new Rechazo("validacion", 422, { texto: "Escribe qué necesitas saber." });
    return c.base.panel(c.token, "panel_pedir_info", { p_id: uuid(c.d.id), p_texto });
  },
  proponer(c) {
    const p = valido(validarPropuesta(c.d, hoy()));
    return c.base.panel(c.token, "panel_proponer", { p_id: uuid(c.d.id), p_monto: p.monto, p_hasta: p.hasta, p_min: p.min, p_max: p.max, p_mensaje: p.mensaje });
  },

  /** Reserva el archivo y devuelve adónde subirlo; el contenido nunca pasa por aquí. */
  async "preparar-archivo"(c) {
    if (typeof c.d.destino !== "string" || !Object.hasOwn(DESTINOS, c.d.destino)) throw new Rechazo("no_existe", 404);
    const destino = c.d.destino as Destino;
    const nombre = texto(c.d.nombre, 200);
    const bytes = Math.trunc(Number(c.d.bytes)) || 0;
    const error = errorDeSubida(destino, nombre, bytes);
    if (error) throw new Rechazo("validacion", 422, { archivo: error });
    const a = await c.base.panel<{ id: string; bucket: Bucket; ruta: string }>(c.token, "panel_preparar_archivo", {
      p_bucket: DESTINOS[destino].bucket, p_nombre: nombre, p_ext: extension(nombre), p_bytes: bytes, p_cotizacion: destino === "interno" ? uuid(c.d.cotizacion) : null,
    });
    return { id: a.id, url: await c.base.archivos.subida(a.bucket, a.ruta) };
  },
  async "confirmar-archivo"(c) {
    const a = await c.base.panel<{ propio: boolean; ruta: string; bucket: Bucket }>(c.token, "panel_archivo", { p_id: uuid(c.d.id) });
    if (!a.propio) throw new Rechazo("permiso", 403);
    if ((await revisar(c, uuid(c.d.id))) !== "subido") throw new Rechazo("validacion", 422, { archivo: "El contenido no corresponde a ese formato. No se guardó." });
    return { id: c.d.id, src: a.bucket === "productos-3d" ? c.base.imagenPublica + a.ruta : null };
  },
  async "bajar-archivo"(c) {
    const a = await c.base.panel<{ bucket: Bucket; ruta: string; nombre: string; estado: string }>(c.token, "panel_archivo", { p_id: uuid(c.d.id) });
    if (a.estado !== "subido") throw new Rechazo("no_existe", 404);
    return { url: await c.base.archivos.bajada(a.bucket, a.ruta, 60, c.d.ver === true && a.bucket === "modelos-3d" ? undefined : a.nombre), formato: extension(a.ruta) };
  },
  huerfanos: (c) => c.base.panel(c.token, "panel_huerfanos"),
  async "limpiar-huerfanos"(c) {
    // la lista se vuelve a calcular aquí: no se borra lo que diga el navegador
    const lista = await c.base.panel<{ id: string; bucket: Bucket; ruta: string }[]>(c.token, "panel_huerfanos");
    for (const bucket of new Set(lista.map((a) => a.bucket))) await c.base.archivos.borrar(bucket, lista.filter((a) => a.bucket === bucket).map((a) => a.ruta));
    if (lista.length) await c.base.panel(c.token, "panel_olvidar_archivos", { p_ids: lista.map((a) => a.id) });
    return { borrados: lista.length };
  },

  configuracion: (c) => c.base.panel(c.token, "panel_configuracion"),
  "guardar-configuracion": (c) => c.base.panel(c.token, "panel_guardar_configuracion", { p: valido(validarConfigurable(c.d.valor)) }),

  equipo: (c) => c.base.panel(c.token, "panel_equipo"),
  async invitar(c) {
    await c.base.panel(c.token, "panel_exigir_admin");
    const correo = texto(c.d.correo, 200).toLowerCase();
    const nombre = texto(c.d.nombre, 80);
    const errores: ErroresPanel = {};
    if (!nombre) errores.nombre = "Escribe su nombre.";
    if (!esCorreo(correo)) errores.correo = "Revisa el correo: falta algo.";
    if (Object.keys(errores).length) throw new Rechazo("validacion", 422, errores);
    let e: { id: string; token: string };
    try {
      e = await c.base.auth.enlace("invite", correo);
    } catch (x) {
      if (x instanceof ErrorBase && x.codigo === "email_exists") throw new Rechazo("validacion", 422, { correo: "Ese correo ya tiene una cuenta." });
      throw x;
    }
    await c.base.panel(c.token, "panel_agregar_miembro", { p_user: e.id, p_nombre: nombre, p_correo: correo, p_rol: rol(c.d.rol) });
    return { enlace: enlaceClave(c, "invite", e.token) };
  },
  /** Para quien perdió su contraseña o su invitación: el administrador le pasa el enlace. */
  async "enlace-clave"(c) {
    const m = (await c.base.panel<{ user_id: string; correo: string; activo: boolean }[]>(c.token, "panel_equipo")).find((x) => x.user_id === c.d.id && x.activo);
    if (!m) throw new Rechazo("no_existe", 404);
    return { enlace: enlaceClave(c, "recovery", (await c.base.auth.enlace("recovery", m.correo)).token) };
  },
  "cambiar-miembro": (c) => c.base.panel(c.token, "panel_cambiar_miembro", { p_user: uuid(c.d.id), p_rol: rol(c.d.rol), p_activo: c.d.activo === true }),
  auditoria: (c) => c.base.panel(c.token, "panel_auditoria", { p_antes: Math.trunc(Number(c.d.antes)) || null }),
};

const rol = (v: unknown) => {
  if (typeof v !== "string" || !Object.hasOwn(ROLES, v)) throw new Rechazo("validacion", 422, { rol: "Elige un rol." });
  return v;
};

async function revisar(c: Ctx, id: string) {
  const [a] = await c.base.web<{ id: string; bucket: Bucket; ruta: string }[]>("web_archivos_pendientes", { p_id: id });
  if (!a) return "falta";
  const maximo = Object.values(DESTINOS).find((x) => x.bucket === a.bucket)?.maxMB ?? ARCHIVOS.maxMB;
  return verificar(c.base, a, maximo);
}

/** El id sale del nombre; si ya existe, se numera. */
async function crearProducto(c: Ctx, p: Datos & { nombre: string }) {
  const raiz = aId(p.nombre) || "producto";
  for (let i = 1; i < 30; i++) {
    try {
      return await c.base.panel<ProductoPanel>(c.token, "panel_guardar_producto", { p: { ...p, id: i === 1 ? raiz : `${raiz}-${i}` }, p_version: null });
    } catch (e) {
      if (!(e instanceof ErrorBase && e.codigo === "23505")) throw e;
    }
  }
  throw new Rechazo("repetido", 409);
}

export async function manejarAdmin(req: Request, base: Base | null, env: Entorno): Promise<Response> {
  const c: Ctx = { req, base: base!, env, d: {}, token: "", galletas: [] };
  const responder = (cuerpo: unknown, status = 200) => {
    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const g of c.galletas) headers.append("Set-Cookie", g);
    return Response.json(cuerpo ?? {}, { status, headers });
  };
  try {
    if (req.method !== "POST") return responder({ error: "metodo" }, 405);
    if (!mismoOrigen(req)) return responder({ error: "origen" }, 403);
    if (!base) return responder({ error: "no_configurado" }, 503);
    const cuerpo = await req.text();
    if (cuerpo.length > MAX_CUERPO) return responder({ error: "muy_grande" }, 413);
    try {
      c.d = Object(JSON.parse(cuerpo)) as Datos;
    } catch {
      return responder({ error: "formato" }, 400);
    }
    const op = typeof c.d.op === "string" ? c.d.op : "";
    if (Object.hasOwn(ABIERTAS, op)) return responder(await ABIERTAS[op](c));
    if (!Object.hasOwn(OPS, op)) return responder({ error: "no_existe" }, 404);

    c.token = leerGalleta(req, ACCESO);
    const renovar = leerGalleta(req, RENOVAR);
    const renovada = async () => {
      if (!renovar) throw new Rechazo("sin_sesion", 401);
      try {
        abrirSesion(c, await base.auth.renovar(renovar));
      } catch (e) {
        if (e instanceof ErrorBase && e.estado < 500) {
          cerrarSesion(c);
          throw new Rechazo("sin_sesion", 401);
        }
        throw e;
      }
    };
    const recien = !c.token;
    if (recien) await renovada();
    try {
      return responder(await OPS[op](c));
    } catch (e) {
      // el token venció antes que la cookie: se renueva y se repite una vez
      if (recien || !(e instanceof ErrorBase && e.estado === 401)) throw e;
      await renovada();
      return responder(await OPS[op](c));
    }
  } catch (e) {
    if (e instanceof Rechazo) return responder({ error: e.error, errores: e.errores }, e.estado);
    if (e instanceof ErrorBase) {
      if (e.codigo === "42501") return responder({ error: e.motivo === "sin_acceso" ? "sin_acceso" : "permiso" }, 403);
      if (e.codigo === "P0001") return responder({ error: e.motivo }, 409);
      if (e.codigo === "23505") return responder({ error: "repetido" }, 409);
      if (e.codigo === "23503") return responder({ error: "en_uso" }, 409);
      if (e.estado === 401) return responder({ error: "sin_sesion" }, 401);
      if (e.estado === 429) return responder({ error: "demasiadas" }, 429);
    }
    console.error("[admin]", e);
    return responder({ error: "interno" }, 500);
  }
}
