import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { manejarCotizaciones } from "../server/cotizaciones";
import { almacenLocal } from "../server/stores/local";
import { almacenSupabase } from "../server/stores/supabase";
import { PRODUCTOS, filtrarProductos, type Filtro, type Producto } from "../shared/catalogo";
import { validar } from "../shared/cotizacion";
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

const productoReal: Producto = {
  id: "a",
  nombre: "A",
  categoria: "hogar",
  descripcion: "",
  imagenes: [{ src: "/a.webp", alt: "A" }],
  dimensiones: { x: 10, y: 20, z: 30 },
  colores: [{ nombre: "Negro", hex: "#000" }],
  variantes: [
    { id: "s", nombre: "Pequeña", precio: null },
    { id: "l", nombre: "Grande", precio: 40 },
  ],
  precio: 15,
  ejemplo: false,
};

describe("precios", () => {
  const datos: DatosPrecio = { servicio: "funcional", productoId: null, cantidad: 3, medidas: { x: 10, y: 10, z: 10 }, material: "" };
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
  it("precio fijo por cantidad, y personalizada si aún no tiene precio", () => {
    const p = productoReal;
    const d: DatosPrecio = { ...datos, servicio: "producto", productoId: "a" };
    expect(calcularPrecio(d, [], [{ ...p, precio: 15 }])).toEqual({ tipo: "fijo", unitario: 15, total: 45 });
    expect(calcularPrecio(d, [], [{ ...p, precio: null }]).tipo).toBe("personalizada");
  });
});

describe("catálogo", () => {
  const cotizable: Producto = { ...productoReal, id: "b", categoria: "escritorio", precio: null, variantes: [] };
  const ids = (f: Filtro) => filtrarProductos([productoReal, cotizable], f).map((p) => p.id);
  it("filtra por categoría y por tipo de precio", () => {
    expect(ids({ categoria: null, venta: null })).toEqual(["a", "b"]);
    expect(ids({ categoria: "hogar", venta: null })).toEqual(["a"]);
    expect(ids({ categoria: null, venta: "cotizar" })).toEqual(["b"]);
    expect(ids({ categoria: "escritorio", venta: "fijo" })).toEqual([]);
  });
  it("la variante puede tener su propio precio", () => {
    const d: DatosPrecio = { servicio: "producto", productoId: "a", cantidad: 2, medidas: null, material: "" };
    expect(calcularPrecio({ ...d, varianteId: "l" }, [], [productoReal])).toEqual({ tipo: "fijo", unitario: 40, total: 80 });
    expect(calcularPrecio({ ...d, varianteId: "s" }, [], [productoReal])).toEqual({ tipo: "fijo", unitario: 15, total: 30 });
  });
  it("exige una variante y un color que existan", () => {
    const pedir = (c: object) => validar({ ...base, servicio: "producto", productoId: "a", archivos: [], ...c }, [productoReal]);
    expect(pedir({ varianteId: "l", color: "Negro" })).toMatchObject({ ok: true, valor: { varianteId: "l", color: "Negro" } });
    expect(pedir({ varianteId: "x", color: "Rosa" })).toMatchObject({ ok: false, errores: { varianteId: expect.any(String), color: expect.any(String) } });
  });
  it("las demostraciones no llevan precio, medidas ni colores inventados", () => {
    for (const p of PRODUCTOS.filter((x) => x.ejemplo)) expect(p).toMatchObject({ precio: null, dimensiones: null, colores: [], variantes: [] });
  });
});

describe("pasos del cotizador", () => {
  const sel = { servicio: "personalizada", productoId: "a", varianteId: "l", color: "Negro" } as const;
  const datos = { ...VACIO, descripcion: "Un llavero de gato", x: "10", y: "20", z: "3", material: "negro", cantidad: "4", enlace: "https://x.com", nombre: "Ana", correo: "a@b.co" };
  const archivos = [{ name: "foto.png", size: 9 }];
  it("un producto no pasa por referencias", () => {
    expect(pasosDe("producto")).not.toContain("referencias");
    expect(pasosDe("impresion")).toHaveLength(5);
  });
  it("solo envía lo que pregunta el servicio elegido", () => {
    expect(armarSolicitud(sel, datos, archivos)).toMatchObject({ productoId: null, color: "", cantidad: 4, material: "negro", archivos: [{ nombre: "foto.png", bytes: 9 }] });
    expect(armarSolicitud({ ...sel, servicio: "producto" }, datos, archivos)).toMatchObject({ productoId: "a", varianteId: "l", medidas: null, material: "", enlace: "", archivos: [] });
    expect(armarSolicitud({ ...sel, servicio: "modelado" }, datos, archivos)).toMatchObject({ cantidad: 1, material: "", medidas: { x: 10, y: 20, z: 3 } });
  });
  it("cada error lleva al paso donde se corrige", () => {
    const e = { correo: "x", descripcion: "y" };
    expect(pasoConError("personalizada", e)).toBe("pieza");
    expect(erroresDe("contacto", e)).toEqual({ correo: "x" });
    expect(pasoConError("personalizada", {})).toBeUndefined();
  });
  it("imprimir un modelo pide el archivo o un enlace, no una descripción", () => {
    const pedir = (d: object, a = archivos) => validar(armarSolicitud({ ...sel, servicio: "impresion" }, { ...datos, descripcion: "", enlace: "", ...d }, a));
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
