import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogoFijo } from "../server/catalogo";
import { manejarCotizaciones as manejar, type Almacen } from "../server/cotizaciones";
import { CATALOGO_PRUEBA } from "../server/datos/prueba";
import { almacenLocal } from "../server/stores/local";
import { almacenSupabase } from "../server/stores/supabase";
import { buscarProducto, publico } from "../shared/catalogo";
import { configuracionInicial } from "../shared/configuracion";
import { validar as validarCon } from "../shared/cotizacion";
import { calcularPrecio, type DatosPrecio, type ReglaEstimado } from "../shared/precios";
import { VACIO, armarSolicitud, erroresDe, pasoConError, pasosDe } from "../src/lib/pasos";

const base = {
  servicio: "funcional",
  descripcion: "Soporte para un sensor de distancia",
  cantidad: 2,
  medidas: null,
  nombre: "Persona de prueba",
  correo: "prueba@example.com",
  archivos: [{ nombre: "../mi soporte.stl", bytes: 5 }],
};
const post = (d: unknown) =>
  new Request("http://x/api/cotizaciones", { method: "POST", body: typeof d === "string" ? d : JSON.stringify(d) });
const get = (t: string) => new Request("http://x/api/cotizaciones", { headers: { Authorization: `Bearer ${t}` } });

const catalogo = publico(CATALOGO_PRUEBA);
const llavero = buscarProducto(catalogo, "p-llavero")!;
const organizador = buscarProducto(catalogo, "p-organizador")!;
const validar = (d: unknown) => validarCon(d, catalogo.productos);
const manejarCotizaciones = (req: Request, almacen: Almacen | null) => manejar(req, almacen, catalogoFijo(CATALOGO_PRUEBA));

describe("precios", () => {
  const datos: DatosPrecio = { servicio: "funcional", cantidad: 3, medidas: { x: 10, y: 10, z: 10 }, material: "" };
  const regla: ReglaEstimado = {
    id: "prueba",
    servicios: ["funcional"],
    requiere: ["medidas"],
    calcular: (d) => (d.medidas!.x > 100 ? null : { min: d.cantidad, max: d.cantidad * 2 }),
  };
  it("sin reglas no inventa un estimado", () => expect(calcularPrecio(datos)).toEqual({ tipo: "personalizada", faltan: [] }));
  it("estima cuando hay regla y datos", () =>
    expect(calcularPrecio(datos, [regla])).toEqual({ tipo: "estimado", min: 3, max: 6, regla: "prueba" }));
  it("dice qué dato falta", () =>
    expect(calcularPrecio({ ...datos, medidas: null }, [regla])).toEqual({ tipo: "personalizada", faltan: ["medidas"] }));
  it("pasa a personalizada si la pieza no es sencilla o el rango es inválido", () => {
    expect(calcularPrecio({ ...datos, medidas: { x: 200, y: 1, z: 1 } }, [regla]).tipo).toBe("personalizada");
    expect(calcularPrecio(datos, [{ ...regla, calcular: () => ({ min: NaN, max: 1 }) }]).tipo).toBe("personalizada");
  });
});

describe("pasos del cotizador", () => {
  const sel = { servicio: "personalizada", productoId: "p-organizador", configuracion: configuracionInicial(organizador) } as const;
  const datos = { ...VACIO, descripcion: "Un llavero de gato", x: "10", y: "20", z: "3", material: "negro", cantidad: "4", enlace: "https://x.com", nombre: "Ana", correo: "a@b.co" };
  const archivos = [{ name: "foto.png", size: 9 }];
  it("un producto solo pasa por referencias si las admite", () => {
    expect(pasosDe("producto", organizador)).not.toContain("referencias");
    expect(pasosDe("producto", llavero)).toContain("referencias");
    expect(pasosDe("impresion", null)).toHaveLength(5);
  });
  it("solo envía lo que pregunta el servicio elegido", () => {
    expect(armarSolicitud(sel, datos, archivos, null)).toMatchObject({ productoId: null, configuracion: null, cantidad: 4, material: "negro", archivos: [{ nombre: "foto.png", bytes: 9 }] });
    expect(armarSolicitud({ ...sel, servicio: "producto" }, datos, archivos, organizador)).toMatchObject({ productoId: "p-organizador", configuracion: { varianteId: "s", colorId: "cobre" }, medidas: null, material: "", enlace: "", archivos: [] });
    expect(armarSolicitud({ ...sel, servicio: "modelado" }, datos, archivos, null)).toMatchObject({ cantidad: 1, material: "", medidas: { x: 10, y: 20, z: 3 } });
  });
  it("cada error lleva al paso donde se corrige", () => {
    const e = { correo: "x", descripcion: "y" };
    expect(pasoConError("personalizada", e, null)).toBe("pieza");
    expect(erroresDe("contacto", e)).toEqual({ correo: "x" });
    expect(pasoConError("personalizada", {}, null)).toBeUndefined();
    expect(pasoConError("producto", { "opcion.nombre": "x" }, llavero)).toBe("pieza");
  });
  it("imprimir un modelo pide el archivo o un enlace, no una descripción", () => {
    const pedir = (d: object, a = archivos) => validar(armarSolicitud({ ...sel, servicio: "impresion" }, { ...datos, descripcion: "", enlace: "", ...d }, a, null));
    expect(pedir({}).ok).toBe(true);
    expect(pedir({ enlace: "https://x.com/a.stl" }, []).ok).toBe(true);
    expect(pedir({}, [])).toMatchObject({ ok: false, errores: { archivos: expect.any(String) } });
  });
});

describe("validación", () => {
  const err = (c: object) => {
    const r = validar({ ...base, ...c });
    return r.ok ? [] : Object.keys(r.errores);
  };
  it("acepta una solicitud completa", () => expect(err({})).toEqual([]));
  it("rechaza datos incorrectos", () => {
    expect(err({ correo: "" })).toEqual(["contacto"]);
    expect(err({ correo: "sin-arroba" })).toEqual(["correo"]);
    expect(err({ telefono: "abc" })).toEqual(["telefono"]);
    expect(err({ cantidad: 1.5 })).toEqual(["cantidad"]);
    expect(err({ medidas: { x: 10, y: 0, z: 5 } })).toEqual(["medidas"]);
    expect(err({ enlace: "javascript:alert(1)" })).toEqual(["enlace"]);
    expect(err({ archivos: [{ nombre: "virus.exe", bytes: 5 }] })).toEqual(["archivos"]);
    expect(err({ archivos: [{ nombre: "a.stl", bytes: 26 * 1024 * 1024 }] })).toEqual(["archivos"]);
    expect(err({ servicio: "producto", productoId: "no-existe" })).toEqual(["productoId"]);
  });
  it("tolera cuerpos absurdos", () => {
    for (const v of [null, 5, "x", [], { archivos: [null], medidas: 3 }]) expect(validar(v).ok).toBe(false);
  });
});

describe("API con almacén en disco", () => {
  let dir = "";
  beforeAll(async () => void (dir = await mkdtemp(path.join(tmpdir(), "ch3d-"))));
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("guarda, recibe el archivo y permite el seguimiento sin exponer datos personales", async () => {
    const local = almacenLocal(dir);
    const r = await manejarCotizaciones(post(base), local.almacen);
    expect(r.status).toBe(201);
    const { codigo, token, subidas } = await r.json();
    expect(codigo).toMatch(/^CH3D-[A-Z2-9]{6}$/);

    const ruta = subidas[0].url.replace("/api/archivos/", "");
    expect(ruta).toBe(`${codigo}/1-mi-soporte.stl`);
    const put = (p: string) => local.recibirArchivo(p, new Request("http://x", { method: "PUT", body: "solid" }));
    expect((await put(ruta)).status).toBe(200);
    expect(await readFile(path.join(dir, ruta), "utf8")).toBe("solid");
    expect((await put(`${codigo}/../../fuera.stl`)).status).toBe(404);
    expect((await put(`${codigo}/cotizacion.json`)).status).toBe(404);

    const guardado = await readFile(path.join(dir, codigo, "cotizacion.json"), "utf8");
    expect(guardado).not.toContain(token);

    const s = await (await manejarCotizaciones(get(token), local.almacen)).json();
    expect(s).toMatchObject({ codigo, estado: "recibida", cantidad: 2, precio: { tipo: "personalizada" }, oferta: null });
    expect(JSON.stringify(s)).not.toContain("example.com");
    expect((await manejarCotizaciones(get("x".repeat(32)), local.almacen)).status).toBe(404);
  });

  it("guarda lo elegido con el precio del servidor y lo muestra en el seguimiento", async () => {
    const { almacen } = almacenLocal(dir);
    const pedido = { ...base, servicio: "producto", productoId: "p-llavero", archivos: [], cantidad: 2, total: 1, configuracion: { colorId: "cobre", materialId: "b", opciones: { nombre: "Ana", grabado: "2026", argolla: "simple", inventada: "x" } } };
    const { token } = await (await manejarCotizaciones(post(pedido), almacen)).json();
    const s = await (await manejarCotizaciones(get(token), almacen)).json();
    expect(s).toMatchObject({ producto: "Llavero de gato con nombre", precio: { tipo: "fijo", unitario: 40.5, total: 81 } });
    expect(s.detalle).toContainEqual({ etiqueta: "Nombre", valor: "Ana" });
    expect(JSON.stringify(s)).not.toContain("inventada");
  });

  it("responde con el error correcto", async () => {
    const { almacen } = almacenLocal(dir);
    expect((await manejarCotizaciones(post(base), null)).status).toBe(503);
    expect((await manejarCotizaciones(post("{"), almacen)).status).toBe(400);
    expect((await manejarCotizaciones(post("null"), almacen)).status).toBe(422);
    expect((await manejarCotizaciones(post({ ...base, sitio: "bot" }), almacen)).status).toBe(400);
    expect((await manejarCotizaciones(post("x".repeat(20_001)), almacen)).status).toBe(413);
    expect((await manejarCotizaciones(post({ ...base, nombre: "" }), almacen)).status).toBe(422);
  });
});

// Servidor que imita las tres llamadas a Supabase; no sustituye probar con un proyecto real.
describe("almacén Supabase (simulado)", () => {
  let server: Server;
  let url = "";
  let filas: Record<string, unknown>[] = [];
  let falla = false;
  beforeAll(async () => {
    server = createServer(async (req, res) => {
      let c = "";
      for await (const t of req) c += t;
      if (falla || req.headers.apikey !== "clave") return void res.writeHead(500).end("error");
      const u = new URL(req.url!, "http://x");
      if (u.pathname.startsWith("/storage/v1/object/upload/sign/")) {
        res.end(JSON.stringify({ url: u.pathname.replace("/storage/v1", "") + "?token=t" }));
      } else if (req.method === "POST") {
        filas.push(JSON.parse(c));
        res.writeHead(201).end();
      } else res.end(JSON.stringify(filas.filter((f) => `eq.${f.token_hash}` === u.searchParams.get("token_hash"))));
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => void server.close());

  it("no existe sin credenciales", () => expect(almacenSupabase({ SUPABASE_URL: "x" })).toBeNull());
  it("crea, firma subidas y consulta", async () => {
    const almacen = almacenSupabase({ SUPABASE_URL: url + "/", SUPABASE_SECRET_KEY: "clave" });
    const r = await (await manejarCotizaciones(post(base), almacen)).json();
    expect(r.subidas[0].url).toBe(`${url}/storage/v1/object/upload/sign/referencias-3d/${r.codigo}/1-mi-soporte.stl?token=t`);
    expect((await manejarCotizaciones(get(r.token), almacen)).status).toBe(200);
  });
  it("si la base falla, no dice que se guardó", async () => {
    falla = true;
    const almacen = almacenSupabase({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: "clave" });
    expect((await manejarCotizaciones(post(base), almacen)).status).toBe(500);
    falla = false;
    filas = [];
  });
});
