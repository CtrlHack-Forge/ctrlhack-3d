import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { manejarCotizaciones } from "../server/cotizaciones";
import { almacenLocal } from "../server/stores/local";
import { almacenSupabase } from "../server/stores/supabase";
import { validar } from "../shared/cotizacion";
import { calcularPrecio, type DatosPrecio, type ReglaEstimado } from "../shared/precios";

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
    const p = { id: "a", nombre: "A", descripcion: "", imagen: "", ejemplo: false };
    const d: DatosPrecio = { ...datos, servicio: "producto", productoId: "a" };
    expect(calcularPrecio(d, [], [{ ...p, precio: 15 }])).toEqual({ tipo: "fijo", unitario: 15, total: 45 });
    expect(calcularPrecio(d, [], [{ ...p, precio: null }]).tipo).toBe("personalizada");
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
