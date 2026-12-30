// Recorre la API real contra PostgreSQL con las migraciones reales. Auth y
// Storage son los de server/local: falta repetirlo con un proyecto de Supabase.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { manejarAdmin } from "../server/admin";
import { catalogoDe, manejarCatalogo, manejarNegocio } from "../server/catalogo";
import { manejarCotizaciones } from "../server/cotizaciones";
import { crearMiembroLocal } from "../server/local/equipo";
import { abrirSupabaseLocal, type SupabaseLocal } from "../server/local/supabase";
import { conectar, type Base } from "../server/supabase";
import { ESTADOS, TRANSICIONES, type Estado } from "../shared/cotizacion";
import type { CotizacionPanel, ProductoPanel } from "../shared/panel";

const ORIGEN = "http://panel.test";
const CLAVE = "una frase larga de prueba";
let local: SupabaseLocal;
let base: Base;
let ip = 0;

/** Navegador mínimo: guarda las cookies y habla con la API. */
function navegador() {
  const galletas = new Map<string, string>();
  const pedir = async (op: string, datos: object = {}, headers: Record<string, string> = {}) => {
    const r = await manejarAdmin(
      new Request(`${ORIGEN}/api/admin`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGEN, host: "panel.test", "x-real-ip": "10.0.0.1", cookie: [...galletas].map(([k, v]) => `${k}=${v}`).join("; "), ...headers },
        body: JSON.stringify({ op, ...datos }),
      }),
      base,
      local.env,
    );
    for (const g of r.headers.getSetCookie()) {
      const [k, v] = g.split(";")[0].split("=");
      if (v) galletas.set(k, v);
      else galletas.delete(k);
    }
    return { estado: r.status, d: (await r.json()) as any, cabeceras: r.headers.getSetCookie() };
  };
  return { pedir, galletas };
}
type Navegador = ReturnType<typeof navegador>;
const anonimo = () => navegador();
let admin: Navegador;
let operador: Navegador;

const cotizar = (metodo: string, cuerpo?: unknown, token?: string, desde = `10.1.0.${++ip}`) =>
  manejarCotizaciones(
    new Request("http://x/api/cotizaciones", { method: metodo, headers: { "x-real-ip": desde, ...(token && { authorization: `Bearer ${token}` }) }, body: cuerpo === undefined ? undefined : typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }),
    { base, fuente: catalogoDe(base), env: local.env },
  );
const catalogo = async () => (await manejarCatalogo(new Request("http://x/api/catalogo"), catalogoDe(base), base)).json();
const solicitud = { servicio: "funcional", descripcion: "Soporte para un sensor", cantidad: 2, medidas: null, nombre: "Persona de prueba", correo: "prueba@example.com", archivos: [] as object[] };
const nueva = async (extra = {}) => {
  const r = await (await cotizar("POST", { ...solicitud, ...extra })).json();
  const { d } = await admin.pedir("cotizaciones", { texto: r.codigo });
  return { ...r, id: d.filas[0].id as string } as { codigo: string; token: string; subidas: { nombre: string; url: string }[]; id: string };
};
const seguir = async (token: string) => (await cotizar("GET", undefined, token)).json();
const manana = (dias = 5) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(Date.now() + dias * 86400_000);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

async function subir(n: Navegador, destino: string, nombre: string, contenido: Uint8Array, tipo = "application/octet-stream", extra = {}) {
  const p = await n.pedir("preparar-archivo", { destino, nombre, bytes: contenido.length, ...extra });
  if (p.estado !== 200) return p;
  expect((await fetch(p.d.url, { method: "PUT", headers: { "content-type": tipo }, body: contenido as BodyInit })).status).toBe(200);
  return n.pedir("confirmar-archivo", { id: p.d.id });
}
const borrador = (extra = {}) => ({
  id: "", nombre: "Caja de prueba", resumen: "", descripcion: "", categorias: [], imagenes: [], dimensiones: null, materiales: [], colores: [], variantes: [], opciones: [],
  modalidad: "cotizacion", disponibilidad: "borrador", precio: null, fabricacion: null, cuidados: [], limitaciones: [], relacionados: [], orden: 0, modeloArchivo: null, modeloAutorizado: false, ...extra,
});

/** Con el mismo script que se usará en el proyecto real. */
async function primerAdmin(correo: string, nombre: string) {
  const { stdout } = await promisify(execFile)(process.execPath, ["scripts/primer-admin.mjs", correo, nombre, ORIGEN], { env: { ...process.env, ...local.env } });
  return { token: /token=(\S+)/.exec(stdout)![1] };
}

beforeAll(async () => {
  local = await abrirSupabaseLocal({ raiz: process.cwd() });
  base = conectar(local.env)!;
  const entrar = async (correo: string, rol: "admin" | "operador") => {
    const n = navegador();
    const { token } = rol === "admin" ? await primerAdmin(correo, "Ada") : await crearMiembroLocal(local, correo, "Omar", rol);
    expect((await n.pedir("definir-clave", { tipo: "invite", token, clave: CLAVE }, { "x-real-ip": `10.9.0.${++ip}` })).d).toMatchObject({ rol });
    return n;
  };
  admin = await entrar("ada@example.com", "admin");
  operador = await entrar("omar@example.com", "operador");
}, 60_000);
afterAll(() => local?.cerrar());

it("el script del primer administrador no sirve cuando ya hay uno", async () => {
  await expect(primerAdmin("intrusa@example.com", "Intrusa")).rejects.toThrow(/Ya hay un administrador/);
});

describe("base de datos", () => {
  it("toda tabla tiene RLS y el rol anónimo no tiene ningún permiso", async () => {
    const sin = await local.db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity");
    expect(sin.rows).toEqual([]);
    const abiertas = await local.db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and has_table_privilege('anon', oid, 'select,insert,update,delete')");
    expect(abiertas.rows).toEqual([]);
    const funciones = await local.db.query("select proname from pg_proc where pronamespace = 'public'::regnamespace and (has_function_privilege('anon', oid, 'execute') or (proname like 'web\\_%' and has_function_privilege('authenticated', oid, 'execute')) or (proname like 'panel\\_%' and has_function_privilege('service_role', oid, 'execute')))");
    expect(funciones.rows).toEqual([]);
  });
  it("las transiciones de SQL y de TypeScript son las mismas", async () => {
    for (const de of Object.keys(ESTADOS) as Estado[]) {
      const { rows } = await local.db.query<{ e: string }>("select e from unnest($1::text[]) e where privado.transicion($2, e)", [Object.keys(ESTADOS), de]);
      expect(rows.map((r) => r.e).sort()).toEqual([...TRANSICIONES[de]].sort());
    }
  });
});

describe("acceso", () => {
  it("rechaza lo que no viene del propio panel", async () => {
    expect((await admin.pedir("sesion", {}, { origin: "https://otra.test" })).estado).toBe(403);
    expect((await admin.pedir("sesion", {}, { "content-type": "text/plain" })).estado).toBe(403);
    expect((await manejarAdmin(new Request(ORIGEN, { method: "GET" }), base, local.env)).status).toBe(405);
  });
  it("sin configurar responde 503", async () => {
    const r = await manejarAdmin(new Request(`${ORIGEN}/api/admin`, { method: "POST", headers: { "content-type": "application/json", origin: ORIGEN, host: "panel.test" }, body: "{}" }), null, {});
    expect(r.status).toBe(503);
  });
  it("sin sesión no responde ninguna operación privada", async () => {
    for (const op of ["resumen", "productos", "cotizaciones", "equipo", "configuracion", "huerfanos"]) expect((await anonimo().pedir(op)).estado).toBe(401);
    expect((await anonimo().pedir("constructor")).estado).toBe(404);
  });
  it("entra, usa cookies protegidas y sale", async () => {
    const n = navegador();
    const mal = await n.pedir("entrar", { correo: "ada@example.com", clave: "incorrecta" }, { "x-real-ip": "10.2.0.1" });
    const noExiste = await n.pedir("entrar", { correo: "nadie@example.com", clave: "incorrecta" }, { "x-real-ip": "10.2.0.1" });
    expect(mal).toMatchObject({ estado: 401, d: { error: "credenciales" } });
    expect(noExiste.d).toEqual(mal.d);
    const r = await n.pedir("entrar", { correo: "ada@example.com", clave: CLAVE }, { "x-real-ip": "10.2.0.1" });
    expect(r.d).toMatchObject({ nombre: "Ada", rol: "admin" });
    expect(JSON.stringify(r.d)).not.toContain(n.galletas.get("ch3d_acceso"));
    for (const g of r.cabeceras) expect(g).toMatch(/Path=\/api\/admin; .*HttpOnly; SameSite=Strict/);
    n.galletas.delete("ch3d_acceso"); // vencida: se renueva sola
    expect((await n.pedir("sesion")).estado).toBe(200);
    expect(n.galletas.get("ch3d_acceso")).toBeTruthy();
    n.galletas.set("ch3d_acceso", "falsa.x");
    expect((await n.pedir("sesion")).estado).toBe(200);
    const renovar = n.galletas.get("ch3d_renovar")!;
    await n.pedir("salir");
    expect(n.galletas.size).toBe(0);
    n.galletas.set("ch3d_renovar", renovar);
    expect((await n.pedir("sesion")).estado).toBe(401);
  });
  it("frena los intentos repetidos", async () => {
    const estados = [];
    for (let i = 0; i < 12; i++) estados.push((await anonimo().pedir("entrar", { correo: "ada@example.com", clave: "x" }, { "x-real-ip": "10.3.0.1" })).estado);
    expect(estados.slice(0, 10).every((e) => e === 401)).toBe(true);
    expect(estados.slice(10)).toEqual([429, 429]);
  });
  it("una cuenta fuera del equipo no entra ni leyendo la base directamente", async () => {
    const e = await base.auth.enlace("invite", "ajena@example.com");
    const s = await base.auth.canjear("invite", e.token);
    await expect(base.panel(s.access_token, "panel_cotizaciones")).rejects.toMatchObject({ codigo: "42501", motivo: "sin_acceso" });
    const filas = await local.db.transaction(async (t) => {
      await t.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: e.id, role: "authenticated", aal: "aal1" })]);
      await t.exec("set local role authenticated");
      return (await t.query("select * from public.equipo_3d")).rows;
    });
    expect(filas).toEqual([]);
  });
  it("con segundo factor activo exige haberlo usado", async () => {
    const { rows } = await local.db.query<{ id: string }>("insert into auth.mfa_factors (user_id, status) select user_id, 'verified' from public.equipo_3d where rol = 'operador' returning id");
    expect((await operador.pedir("sesion")).estado).toBe(403);
    await local.db.query("delete from auth.mfa_factors where id = $1", [rows[0].id]);
    expect((await operador.pedir("sesion")).estado).toBe(200);
  });
  it("recupera la contraseña sin revelar si la cuenta existe, y el enlace sirve una vez", async () => {
    const pedir = (correo: string) => anonimo().pedir("recuperar", { correo }, { "x-real-ip": "10.4.0.1" });
    expect((await pedir("nadie@example.com")).d).toEqual((await pedir("omar@example.com")).d);
    expect(local.correos).toHaveLength(1);
    const { d } = await admin.pedir("equipo");
    const omar = d.find((m: { rol: string }) => m.rol === "operador");
    const { d: e } = await admin.pedir("enlace-clave", { id: omar.user_id });
    const token = new URLSearchParams(new URL(e.enlace).hash.slice(1)).get("token");
    const definir = (clave: string) => operador.pedir("definir-clave", { tipo: "recovery", token, clave }, { "x-real-ip": "10.4.0.2" });
    expect((await definir("corta")).estado).toBe(422);
    expect((await definir(`${CLAVE} nueva`)).estado).toBe(200);
    expect((await definir(`${CLAVE} otra`)).d.error).toBe("enlace_vencido");
    expect((await operador.pedir("sesion")).estado).toBe(200);
  });
});

describe("permisos y equipo", () => {
  it("el operador no administra", async () => {
    for (const [op, d] of [
      ["equipo", {}], ["auditoria", {}], ["huerfanos", {}], ["invitar", { nombre: "X", correo: "x@example.com", rol: "admin" }],
      ["guardar-configuracion", { valor: { nombre: "Otro" } }], ["guardar-categoria", { nueva: true, valor: { nombre: "X" } }], ["guardar-material", { nueva: true, valor: { nombre: "X" } }], ["guardar-color", { nueva: true, valor: { nombre: "X", hex: "#000000" } }],
    ] as const) expect([op, (await operador.pedir(op, d)).estado]).toEqual([op, 403]);
  });
  it("no puede cambiarse el rol ni escribiendo directo en la base", async () => {
    const [yo] = (await local.db.query<{ user_id: string }>("select user_id from public.equipo_3d where rol = 'operador'")).rows;
    const n = await local.db.transaction(async (t) => {
      await t.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: yo.user_id, role: "authenticated", aal: "aal1" })]);
      await t.exec("set local role authenticated");
      return (await t.query("update public.equipo_3d set rol = 'admin'")).affectedRows;
    });
    expect(n).toBe(0);
  });
  it("invita con un enlace, da de baja y nunca se queda sin administrador", async () => {
    const r = await admin.pedir("invitar", { nombre: "Eva", correo: "Eva@example.com", rol: "operador" });
    expect(r.d.enlace).toMatch(/^http:\/\/panel\.test\/panel\/clave#tipo=invite&token=/);
    const eva = navegador();
    const token = r.d.enlace.split("token=")[1];
    expect((await eva.pedir("definir-clave", { tipo: "invite", token, clave: CLAVE }, { "x-real-ip": "10.5.0.1" })).estado).toBe(200);
    const equipo = (await admin.pedir("equipo")).d as { user_id: string; nombre: string }[];
    const id = (n: string) => equipo.find((m) => m.nombre === n)!.user_id;
    expect((await admin.pedir("cambiar-miembro", { id: id("Eva"), rol: "operador", activo: false })).estado).toBe(200);
    expect((await eva.pedir("sesion")).estado).toBe(403);
    expect((await admin.pedir("cambiar-miembro", { id: id("Ada"), rol: "operador", activo: true })).d.error).toBe("ultimo_admin");
  });
});

describe("catálogo", () => {
  let p: ProductoPanel;
  let src = "";
  it("sin productos reales muestra las demostraciones, nunca mezcladas", async () => {
    expect((await catalogo()).productos.every((x: { ejemplo: boolean }) => x.ejemplo)).toBe(true);
  });
  it("crea categorías, materiales y colores; lo no confirmado no es público", async () => {
    expect((await admin.pedir("guardar-categoria", { nueva: true, valor: { nombre: "Cajas" } })).estado).toBe(200);
    expect((await admin.pedir("guardar-categoria", { nueva: true, valor: { nombre: "Cajas" } })).d.error).toBe("repetido");
    for (const [nombre, estado] of [["Mat uno", "disponible"], ["Mat dos", "por_confirmar"]]) expect((await admin.pedir("guardar-material", { nueva: true, valor: { nombre, estado, observaciones: "nota secreta", costo: { costo_kg: 80 } } })).estado).toBe(200);
    expect((await admin.pedir("guardar-color", { nueva: true, valor: { nombre: "Rojo", hex: "#ff0000", estado: "disponible", materiales: ["mat-uno"] } })).estado).toBe(200);
    expect((await admin.pedir("recursos")).d.materiales.find((m: { id: string }) => m.id === "mat-uno").costo).toMatchObject({ costo_kg: 80 });
    expect((await operador.pedir("recursos")).d.materiales.every((m: { costo: unknown }) => m.costo === null)).toBe(true);
  });
  it("el operador prepara un borrador pero no lo publica", async () => {
    const r = await operador.pedir("guardar-producto", { producto: borrador({ materiales: [{ id: "mat-uno", recargo: 0 }, { id: "mat-dos", recargo: null }], colores: [{ id: "rojo", recargo: 0 }], variantes: [{ nombre: "Chica", precio: 30, materialId: "mat-uno" }] }) });
    expect(r.d).toMatchObject({ id: "caja-de-prueba", disponibilidad: "borrador", variantes: [{ id: "chica", materialId: "mat-uno", disponible: true }] });
    p = r.d;
    const imagen = await subir(operador, "imagen", "foto.png", PNG, "image/png");
    src = imagen.d.src;
    expect(await (await fetch(src)).arrayBuffer()).toHaveProperty("byteLength", PNG.length);
    p = { ...p, resumen: "Una caja", descripcion: "Caja con tapa", categorias: ["cajas"], imagenes: [{ src, alt: "" }] };
    const g = await operador.pedir("guardar-producto", { producto: p, version: p.version });
    expect(g.d.imagenes[0].alt).toBe("Caja de prueba");
    p = g.d;
    expect((await operador.pedir("guardar-producto", { producto: { ...p, disponibilidad: "bajo_pedido" }, version: p.version })).estado).toBe(403);
    expect(JSON.stringify(await catalogo())).not.toContain("caja-de-prueba");
  });
  it("exige lo necesario para publicar y rechaza imágenes ajenas", async () => {
    const r = await admin.pedir("guardar-producto", { version: p.version, producto: borrador({ id: p.id, disponibilidad: "disponible", modalidad: "fijo", imagenes: [{ src: "https://otra.test/x.png" }] }) });
    expect(Object.keys(r.d.errores).sort()).toEqual(["categorias", "descripcion", "imagenes", "precio", "resumen"]);
  });
  it("al publicar sale solo lo real y lo confirmado, sin datos internos", async () => {
    const r = await admin.pedir("guardar-producto", { producto: { ...p, disponibilidad: "bajo_pedido", modalidad: "fijo" }, version: p.version });
    expect(r.estado).toBe(200);
    const vieja = p.version;
    p = r.d;
    const c = await catalogo();
    expect(c.productos.map((x: { id: string }) => x.id)).toEqual(["caja-de-prueba"]);
    expect(c.productos[0].materiales).toEqual([{ id: "mat-uno", recargo: 0 }]);
    expect(JSON.stringify(c)).not.toMatch(/secreta|costo|archivado|modeloArchivo|version/);
    expect((await admin.pedir("guardar-producto", { producto: p, version: vieja })).d.error).toBe("version");
    expect((await operador.pedir("guardar-producto", { producto: { ...p, precio: 1 }, version: p.version })).estado).toBe(403);
  });
  it("el modelo 3D solo se sirve publicado y autorizado", async () => {
    const pedir = () => manejarCatalogo(new Request("http://x/api/catalogo?modelo=caja-de-prueba"), catalogoDe(base), base);
    expect((await subir(admin, "modelo", "malo.glb", PNG)).d.errores).toHaveProperty("archivo");
    const m = await subir(admin, "modelo", "caja.glb", new TextEncoder().encode("glTF....datos"));
    p = (await admin.pedir("guardar-producto", { producto: { ...p, modeloArchivo: m.d.id }, version: p.version })).d;
    expect((await pedir()).status).toBe(404);
    expect((await catalogo()).productos[0].modelo3d).toBeNull();
    p = (await admin.pedir("guardar-producto", { producto: { ...p, modeloAutorizado: true }, version: p.version })).d;
    const r = await pedir();
    expect(r.status).toBe(302);
    expect(await (await fetch(r.headers.get("location")!)).text()).toContain("glTF");
    expect((await catalogo()).productos[0].modelo3d).toBe("glb");
    expect((await fetch(`${local.env.SUPABASE_URL}/storage/v1/object/public/modelos-3d/x.glb`)).status).toBe(400);
  });
  it("al crear respeta la autorización del modelo, y solo la da un administrador", async () => {
    const m = await subir(admin, "modelo", "otra.glb", new TextEncoder().encode("glTF....otra"));
    const con = (nombre: string) => ({ producto: borrador({ nombre, modeloArchivo: m.d.id, modeloAutorizado: true }) });
    expect((await admin.pedir("guardar-producto", con("Con modelo"))).d).toMatchObject({ disponibilidad: "borrador", modeloAutorizado: true });
    expect((await operador.pedir("guardar-producto", con("Del operador"))).estado).toBe(403);
  });
  it("duplica como borrador sin heredar la autorización", async () => {
    const { d } = await operador.pedir("duplicar-producto", { id: p.id });
    expect(d).toMatchObject({ id: "caja-de-prueba-copia", disponibilidad: "borrador", modeloAutorizado: false, categorias: ["cajas"] });
  });
  it("calcula el precio en el servidor, no el que mande el navegador", async () => {
    const pedido = { ...solicitud, servicio: "producto", productoId: p.id, cantidad: 2, precio: 1, configuracion: { varianteId: "chica", materialId: "mat-uno", colorId: "rojo", opciones: {} } };
    const s = await seguir((await (await cotizar("POST", pedido)).json()).token);
    expect(s.precio).toMatchObject({ tipo: "fijo", total: 60 });
  });
  it("una categoría en uso se desactiva sin romper el producto", async () => {
    await admin.pedir("guardar-categoria", { valor: { id: "cajas", nombre: "Cajas", activa: false } });
    const c = await catalogo();
    expect(c.productos[0].categorias).toEqual([]);
    expect(c.categorias).toEqual([]);
    await admin.pedir("guardar-categoria", { valor: { id: "cajas", nombre: "Cajas", activa: true } });
  });
  it("archivar lo saca del catálogo y restaurar no lo publica", async () => {
    expect((await operador.pedir("archivar-producto", { id: p.id, archivado: true })).estado).toBe(403);
    await admin.pedir("archivar-producto", { id: p.id, archivado: true });
    expect(JSON.stringify(await catalogo())).not.toContain("caja-de-prueba");
    await admin.pedir("archivar-producto", { id: p.id, archivado: false });
    expect(((await admin.pedir("productos")).d as ProductoPanel[]).find((x) => x.id === p.id)).toMatchObject({ archivado: false, disponibilidad: "borrador" });
  });
});

describe("cotizaciones", () => {
  it("recorre el ciclo completo y el cliente ve solo lo suyo", async () => {
    const q = await nueva();
    const ver = async () => (await admin.pedir("cotizacion", { id: q.id })).d as CotizacionPanel;
    expect(JSON.stringify(await ver())).not.toContain("token_hash");
    expect((await operador.pedir("mover", { id: q.id, estado: "cotizada" })).d.error).toBe("transicion");
    expect((await operador.pedir("mover", { id: q.id, estado: "en_revision" })).estado).toBe(200);
    await operador.pedir("nota", { id: q.id, texto: "margen interno 40", visible: false });
    expect((await operador.pedir("mover", { id: q.id, estado: "cotizada" })).d.error).toBe("sin_propuesta");
    expect((await operador.pedir("pedir-info", { id: q.id, texto: "¿Qué sensor es?" })).estado).toBe(200);

    let s = await seguir(q.token);
    expect(s).toMatchObject({ estado: "requiere_info", notas: [{ texto: "¿Qué sensor es?", deCliente: false }], propuesta: null });
    expect(JSON.stringify(s)).not.toMatch(/margen|example\.com|Omar/);
    expect((await cotizar("PATCH", { respuesta: "HC-SR04" }, q.token)).status).toBe(200);
    expect((await cotizar("PATCH", { respuesta: "otra vez" }, q.token)).status).toBe(409);

    expect(Object.keys((await operador.pedir("proponer", { id: q.id, monto: 0, hasta: "2020-01-01" })).d.errores)).toEqual(["monto", "hasta"]);
    expect((await operador.pedir("proponer", { id: q.id, monto: 150, hasta: manana(), min: 3, max: 5, mensaje: "Incluye tornillos" })).estado).toBe(200);
    s = await seguir(q.token);
    expect(s).toMatchObject({ estado: "cotizada", propuesta: { monto: 150, vigenteHasta: manana(), dias: { min: 3, max: 5 } } });
    expect((await operador.pedir("mover", { id: q.id, estado: "aceptada", motivo: "Confirmó por WhatsApp" })).estado).toBe(200);
    expect((await ver()).historial.map((h) => [h.a, h.actor_nombre])).toEqual([["aceptada", "Omar"], ["cotizada", "Omar"], ["en_revision", "Cliente"], ["requiere_info", "Omar"], ["en_revision", "Omar"], ["recibida", "Cliente"]]);
  });
  it("vence sola y no se puede aceptar vencida", async () => {
    const q = await nueva();
    await admin.pedir("mover", { id: q.id, estado: "en_revision" });
    await admin.pedir("proponer", { id: q.id, monto: 10, hasta: manana(1) });
    expect((await admin.pedir("avisos")).d.lista.some((a: { tipo: string; entidad_id: string }) => a.tipo === "por_vencer" && a.entidad_id === q.id)).toBe(true);
    await local.db.query("update public.propuestas_3d set vigente_hasta = current_date - 3 where cotizacion_id = $1", [q.id]);
    expect(await seguir(q.token)).toMatchObject({ estado: "vencida", propuesta: { monto: 10 } });
    expect((await admin.pedir("mover", { id: q.id, estado: "aceptada" })).d.error).toBe("transicion");
    const { d } = await admin.pedir("cotizacion", { id: q.id });
    expect(d.historial[0]).toMatchObject({ a: "vencida", actor_nombre: "Sistema" });
  });
  it("sin el enlace no hay acceso: ni con el código ni con otro token", async () => {
    const q = await nueva();
    for (const t of [q.codigo, "x".repeat(32), "", undefined]) expect((await cotizar("GET", undefined, t)).status).toBe(404);
    expect((await admin.pedir("cotizacion", { id: "1' or '1'='1" })).estado).toBe(404);
  });
  it("busca con texto literal, sin interpretarlo como SQL", async () => {
    const q = await nueva({ descripcion: "Pieza 100%_única" });
    expect((await admin.pedir("cotizaciones", { texto: "100%_ú" })).d.filas.map((f: { codigo: string }) => f.codigo)).toEqual([q.codigo]);
    expect((await admin.pedir("cotizaciones", { texto: "'; drop table x; --" })).d).toEqual({ total: 0, filas: [] });
    expect((await admin.pedir("cotizaciones", { estado: "aceptada" })).d.total).toBe(1);
  });
  it("responde con el error correcto y limita el spam", async () => {
    expect((await manejarCotizaciones(new Request("http://x", { method: "POST" }), { base: null, fuente: catalogoDe(null), env: {} })).status).toBe(503);
    expect((await cotizar("POST", "{")).status).toBe(400);
    expect((await cotizar("POST", "null")).status).toBe(422);
    expect((await cotizar("POST", { ...solicitud, sitio: "bot" })).status).toBe(400);
    expect((await cotizar("POST", "x".repeat(20_001))).status).toBe(413);
    const estados = [];
    for (let i = 0; i < 9; i++) estados.push((await cotizar("POST", "{", undefined, "10.7.0.1")).status);
    expect(estados.at(-1)).toBe(429);
  });
  it("si la base falla, no dice que se guardó", async () => {
    const rota = conectar({ ...local.env, SUPABASE_SECRET_KEY: "otra" })!;
    const r = await manejarCotizaciones(new Request("http://x", { method: "POST", body: JSON.stringify(solicitud) }), { base: rota, fuente: catalogoDe(null), env: local.env });
    expect(r.status).toBe(500);
  });
});

describe("archivos privados", () => {
  it("verifica lo que sube el cliente y solo el equipo lo descarga", async () => {
    const q = await nueva({ archivos: [{ nombre: "../mi pieza.stl", bytes: 12 }, { nombre: "falso.png", bytes: 5 }, { nombre: "nunca.pdf", bytes: 5 }] });
    expect(new URL(q.subidas[0].url).pathname).toBe(`/storage/v1/object/upload/sign/referencias-3d/${q.codigo}/1-mi-pieza.stl`);
    const put = (i: number, c: string) => fetch(q.subidas[i].url, { method: "PUT", body: c });
    await put(0, "solid pieza");
    await put(1, "<script>");
    expect((await put(0, "solid otra")).status).toBe(409);
    expect(await (await cotizar("PATCH", { archivos: true }, q.token)).json()).toEqual({ rechazados: 1 });
    const { archivos } = (await operador.pedir("cotizacion", { id: q.id })).d as CotizacionPanel;
    expect(archivos.map((a) => a.estado).sort()).toEqual(["pendiente", "rechazado", "subido"]);
    const id = (e: string) => archivos.find((a) => a.estado === e)!.id;
    const { d } = await operador.pedir("bajar-archivo", { id: id("subido") });
    const r = await fetch(d.url);
    expect(r.headers.get("content-disposition")).toContain("attachment");
    expect(await r.text()).toBe("solid pieza");
    expect((await fetch(d.url.replace(/token=[^&]+/, "token=x.y"))).status).toBe(400);
    expect((await operador.pedir("bajar-archivo", { id: id("rechazado") })).estado).toBe(404);
    expect((await anonimo().pedir("bajar-archivo", { id: id("subido") })).estado).toBe(401);
    expect((await admin.pedir("auditoria")).d.some((x: { accion: string }) => x.accion === "descargar")).toBe(true);
    expect((await subir(operador, "interno", "plano.pdf", new TextEncoder().encode("%PDF-1.7"), "application/pdf", { cotizacion: q.id })).estado).toBe(200);
    expect(JSON.stringify(await seguir(q.token))).not.toContain("plano");
  });
  it("rechaza tipos y tamaños antes de subir", async () => {
    const p = (d: object) => admin.pedir("preparar-archivo", d);
    expect((await p({ destino: "imagen", nombre: "x.svg", bytes: 5 })).estado).toBe(422);
    expect((await p({ destino: "imagen", nombre: "x.png", bytes: 6 * 1024 * 1024 })).estado).toBe(422);
    expect((await p({ destino: "referencias-3d", nombre: "x.png", bytes: 5 })).estado).toBe(404);
  });
  it("limpia solo lo que nadie usa", async () => {
    const suelta = await subir(admin, "imagen", "suelta.png", PNG, "image/png");
    await local.db.exec("update public.archivos_3d set creado_en = now() - interval '2 days'");
    const antes = (await admin.pedir("huerfanos")).d as { nombre: string }[];
    expect(antes.map((a) => a.nombre)).toContain("suelta.png");
    expect(antes.map((a) => a.nombre)).not.toContain("foto.png");
    expect(antes.map((a) => a.nombre)).not.toContain("mi pieza.stl");
    expect((await admin.pedir("limpiar-huerfanos")).d.borrados).toBe(antes.length);
    expect((await fetch(suelta.d.src)).status).toBe(404);
    expect((await admin.pedir("huerfanos")).d).toEqual([]);
  });
});

describe("inicio, avisos y configuración", () => {
  it("resume datos reales y marca avisos como leídos por persona", async () => {
    const { d } = await admin.pedir("resumen");
    expect(d.cotizaciones.aceptada).toBe(1);
    expect(d.actividad.length).toBeGreaterThan(0);
    const a = (await admin.pedir("avisos")).d;
    expect(a.sinLeer).toBeGreaterThan(0);
    await admin.pedir("leer-avisos", { hasta: a.lista[0].id });
    expect((await admin.pedir("avisos")).d.sinLeer).toBe(0);
    expect((await operador.pedir("avisos")).d.sinLeer).toBeGreaterThan(0);
  });
  it("valida la configuración y solo publica lo público", async () => {
    const valor = { nombre: "CtrlHack 3D", whatsapp: "+591 700-00000", correo: "", vigencia_dias: 10, ubicacion: "", horario: "", instrucciones: "Escríbenos", redes: { instagram: "https://instagram.com/prueba" } };
    expect(Object.keys((await admin.pedir("guardar-configuracion", { valor: { ...valor, whatsapp: "12", redes: { x: "javascript:1" } } })).d.errores)).toEqual(["whatsapp", "redes.x"]);
    expect((await admin.pedir("guardar-configuracion", { valor })).estado).toBe(200);
    expect((await operador.pedir("configuracion")).d).toMatchObject({ whatsapp: "59170000000", vigencia_dias: 10, moneda: "BOB" });
    const n = await (await manejarNegocio(new Request("http://x"), base)).json();
    expect(n).toMatchObject({ whatsapp: "59170000000", instrucciones: "Escríbenos" });
    expect(n).not.toHaveProperty("vigencia_dias");
  });
});
