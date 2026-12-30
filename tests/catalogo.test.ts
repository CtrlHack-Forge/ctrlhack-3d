import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogoFijo, manejarCatalogo } from "../server/catalogo";
import { CATALOGO } from "../server/datos/catalogo";
import { CATALOGO_PRUEBA } from "../server/datos/prueba";
import { catalogoSupabase } from "../server/stores/catalogo-supabase";
import { SIN_FILTRO, buscarProductos, filtrosUtiles, relacionados, type Filtro } from "../shared/busqueda";
import { buscarProducto, publico, solicitable, type Producto } from "../shared/catalogo";
import { configuracionInicial, detallar, validarConfiguracion, type Configuracion } from "../shared/configuracion";
import { validar } from "../shared/cotizacion";
import { desdePrecio, precioProducto } from "../shared/precios";

const cat = publico(CATALOGO_PRUEBA);
const de = (id: string) => buscarProducto(cat, id)!;
const [organizador, llavero, soporte] = [de("p-organizador"), de("p-llavero"), de("p-soporte")];
const con = (p: Producto, c: Partial<Configuracion>, opciones: Record<string, string> = {}): Configuracion => {
  const i = configuracionInicial(p);
  return { ...i, ...c, opciones: { ...i.opciones, ...opciones } };
};

describe("catálogo público", () => {
  it("nunca incluye borradores", async () => {
    const r = await manejarCatalogo(new Request("http://x/api/catalogo"), catalogoFijo(CATALOGO_PRUEBA));
    const t = await r.text();
    expect(r.status).toBe(200);
    expect(t).toContain("p-organizador");
    expect(t).not.toMatch(/secreto|borrador/);
    expect((await manejarCatalogo(new Request("http://x", { method: "POST" }), catalogoFijo())).status).toBe(405);
  });
  it("no envía categorías, materiales ni colores que nadie usa", () => {
    const c = publico({ ...CATALOGO_PRUEBA, productos: CATALOGO_PRUEBA.productos.filter((p) => p.id === "p-organizador") });
    expect(c.categorias.map((x) => x.id)).toEqual(["escritorio"]);
    expect(c.materiales).toEqual([]);
    expect(c.colores.map((x) => x.id)).toEqual(["cobre", "grafito"]);
  });
  it("quita referencias a categorías o productos que ya no existen", () => {
    const [p] = CATALOGO_PRUEBA.productos;
    expect(publico({ ...CATALOGO_PRUEBA, productos: [{ ...p, categorias: ["borrada", "hogar"], relacionados: ["p-borrador"] }] }).productos[0]).toMatchObject({ categorias: ["hogar"], relacionados: [] });
  });
  it("el catálogo publicado es coherente y no inventa datos", () => {
    const ids = CATALOGO.productos.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of CATALOGO.productos) {
      expect(p.imagenes.length).toBeGreaterThan(0);
      expect(p.categorias.every((c) => CATALOGO.categorias.some((x) => x.id === c))).toBe(true);
      expect(new Set(p.opciones.map((o) => o.id)).size).toBe(p.opciones.length);
      if (p.ejemplo) expect(p).toMatchObject({ precio: null, dimensiones: null, fabricacion: null, colores: [], materiales: [], variantes: [], disponibilidad: "proximamente" });
    }
  });
});

describe("precio según lo elegido", () => {
  it("usa el precio base o el del tamaño, por cantidad", () => {
    expect(precioProducto(organizador, con(organizador, {}), 3)).toMatchObject({ unitario: 60, total: 180, desglose: [] });
    expect(precioProducto(organizador, con(organizador, { varianteId: "l" }), 2)).toMatchObject({ unitario: 110, total: 220 });
  });
  it("suma los recargos definidos y los desglosa", () => {
    const r = precioProducto(llavero, con(llavero, { materialId: "b" }, { nombre: "Ana", grabado: "Hola" }), 3)!;
    expect(r).toMatchObject({ tipo: "fijo", unitario: 40.5, total: 121.5 });
    expect(r.desglose.map((d) => d.monto)).toEqual([25, 5.5, 10]);
  });
  it("pasa a cotización sin precio base, con cambios a medida o con algo sin recargo", () => {
    expect(precioProducto(soporte, con(soporte, {}), 1)).toBeNull();
    expect(precioProducto({ ...organizador, modalidad: "cotizacion" }, con(organizador, {}), 1)).toBeNull();
    expect(precioProducto(llavero, con(llavero, {}, { nombre: "Ana", cambios: "Orejas redondas" }), 1)).toBeNull();
    expect(precioProducto(llavero, con(llavero, {}, { nombre: "Ana", argolla: "cadena" }), 1)).toBeNull();
  });
  it("el precio de la tarjeta es el mínimo y avisa si puede subir", () => {
    expect(desdePrecio(organizador)).toEqual({ monto: 60, varia: true });
    expect(desdePrecio({ ...organizador, variantes: [] })).toEqual({ monto: 60, varia: false });
    expect(desdePrecio(soporte)).toBeNull();
  });
});

describe("configuración", () => {
  it("exige lo obligatorio y descarta lo que el producto no admite", () => {
    const r = validarConfiguracion(llavero, { colorId: "rosa", materialId: "a", varianteId: "x", opciones: { argolla: "oro", otra: "x" } });
    expect(Object.keys(r.errores).sort()).toEqual(["colorId", "opcion.argolla", "opcion.nombre"]);
    expect(r.valor).toEqual({ varianteId: "", materialId: "a", colorId: "", opciones: {} });
    expect(validarConfiguracion(llavero, con(llavero, {}, { nombre: "Un nombre demasiado largo" })).errores).toHaveProperty(["opcion.nombre"]);
  });
  it("describe lo elegido con nombres, no con ids", () => {
    expect(detallar(llavero, con(llavero, {}, { nombre: "Ana" }), cat)).toEqual([
      { etiqueta: "Material", valor: "Material A (prueba)" },
      { etiqueta: "Color", valor: "Cobre" },
      { etiqueta: "Nombre", valor: "Ana" },
      { etiqueta: "Argolla", valor: "Simple" },
    ]);
  });
  it("no se pide lo agotado, próximo o descontinuado, ni se adjunta donde no se admite", () => {
    expect(cat.productos.filter(solicitable).map((p) => p.id)).toEqual(["p-organizador", "p-llavero", "p-soporte"]);
    const pedir = (p: Producto, extra = {}) => validar({ servicio: "producto", productoId: p.id, cantidad: 1, configuracion: con(p, {}), nombre: "Ana", correo: "a@b.co", ...extra }, cat.productos);
    expect(pedir(organizador).ok).toBe(true);
    expect(pedir(de("p-maceta"))).toMatchObject({ ok: false, errores: { productoId: expect.any(String) } });
    expect(pedir(organizador, { archivos: [{ nombre: "a.png", bytes: 5 }] })).toMatchObject({ ok: false, errores: { archivos: expect.any(String) } });
    expect(pedir(soporte, { archivos: [{ nombre: "a.png", bytes: 5 }] }).ok).toBe(true);
  });
});

describe("búsqueda", () => {
  const ids = (f: Partial<Filtro>) => buscarProductos(cat, { ...SIN_FILTRO, ...f }).map((p) => p.id);
  it("busca en nombre y descripción, sin tildes ni mayúsculas, y prioriza el nombre", () => {
    expect(ids({ texto: "MACETA" })).toEqual(["p-maceta"]);
    expect(ids({ texto: "robotica" })).toEqual(["p-soporte", "p-engranaje"]);
    expect(ids({ texto: "gato nombre" })).toEqual(["p-llavero"]);
    expect(ids({ texto: "zzz" })).toEqual([]);
    expect(ids({ texto: "engranaje" })[0]).toBe("p-engranaje");
  });
  it("filtra por categoría y disponibilidad; lo descontinuado solo sale si se pide", () => {
    expect(ids({})).not.toContain("p-engranaje");
    expect(ids({ disponibilidad: "descontinuado" })).toEqual(["p-engranaje"]);
    expect(ids({ categoria: "arte" })).toEqual(["p-maceta"]);
    expect(ids({ disponibilidad: "bajo_pedido" })).toEqual(["p-llavero", "p-soporte"]);
  });
  it("ordena por precio y deja al final lo que no tiene", () => {
    expect(ids({ orden: "menor" })).toEqual(["p-llavero", "p-organizador", "p-maceta", "p-soporte", "p-tecla"]);
    expect(ids({ orden: "mayor" }).slice(0, 3)).toEqual(["p-maceta", "p-organizador", "p-llavero"]);
  });
  it("solo ofrece filtros que sirven", () => {
    expect(filtrosUtiles(cat)).toMatchObject({ venta: true, precio: true });
    expect(filtrosUtiles(cat).categorias.map((c) => c.id)).not.toContain("repuestos");
    expect(filtrosUtiles(publico(CATALOGO))).toMatchObject({ disponibilidades: [], venta: false, precio: false });
  });
  it("relaciona por elección o por categoría, sin repetirse", () => {
    expect(relacionados(cat, organizador).map((p) => p.id)).toEqual(["p-tecla"]);
    expect(relacionados(cat, { ...organizador, relacionados: ["p-maceta"] }).map((p) => p.id)).toEqual(["p-maceta", "p-tecla"]);
  });
});

// Imita la respuesta REST de Supabase; no sustituye probar con un proyecto real.
describe("catálogo desde Supabase (simulado)", () => {
  let server: Server;
  let url = "";
  beforeAll(async () => {
    const p = CATALOGO_PRUEBA.productos[1];
    const tablas: Record<string, unknown[]> = {
      categorias_3d: CATALOGO_PRUEBA.categorias,
      materiales_3d: CATALOGO_PRUEBA.materiales,
      colores_3d: CATALOGO_PRUEBA.colores,
      productos_3d: [
        {
          ...p,
          categorias: p.categorias.map((categoria_id) => ({ categoria_id })),
          materiales: p.materiales.map((m, orden) => ({ material_id: m.id, recargo: m.recargo, orden })).reverse(),
          colores: p.colores.map((c, orden) => ({ color_id: c.id, recargo: c.recargo, orden })),
          variantes: [],
        },
      ],
    };
    server = createServer((req, res) => {
      const t = tablas[new URL(req.url!, "http://x").pathname.split("/").pop()!];
      if (req.headers.apikey !== "clave") return void res.writeHead(401).end();
      res.end(JSON.stringify(t));
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => void server.close());

  it("devuelve la misma forma que el archivo", async () => {
    const r = await catalogoSupabase({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: "clave" })!.leer();
    expect(r.productos).toEqual([CATALOGO_PRUEBA.productos[1]]);
  });
  it("si la base falla responde 500, no un catálogo vacío", async () => {
    const fuente = catalogoSupabase({ SUPABASE_URL: url, SUPABASE_SECRET_KEY: "otra" })!;
    expect((await manejarCatalogo(new Request("http://x"), fuente)).status).toBe(500);
  });
});
