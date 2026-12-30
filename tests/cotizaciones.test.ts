import { describe, expect, it } from "vitest";
import { CATALOGO_PRUEBA } from "../server/datos/prueba";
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

const catalogo = publico(CATALOGO_PRUEBA);
const llavero = buscarProducto(catalogo, "p-llavero")!;
const organizador = buscarProducto(catalogo, "p-organizador")!;
const validar = (d: unknown) => validarCon(d, catalogo.productos);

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
