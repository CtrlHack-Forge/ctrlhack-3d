// CATÁLOGO FICTICIO: precios, materiales, colores y plazos inventados para probar
// compras, recargos y estados. Solo se usa en local (`npm run dev:prueba`) y en
// los tests; la función de Vercel no lo importa.
import type { Catalogo } from "../../shared/catalogo.js";
import { CATALOGO } from "./catalogo.js";

const [organizador, llavero, maceta, soporte, engranaje, tecla] = CATALOGO.productos.map((p) => ({ ...p, ejemplo: false }));

export const CATALOGO_PRUEBA: Catalogo = {
  prueba: true,
  categorias: CATALOGO.categorias,
  materiales: [
    { id: "a", nombre: "Material A (prueba)", nota: "Uso en interiores." },
    { id: "b", nombre: "Material B (prueba)", nota: "Resiste más calor." },
  ],
  colores: [
    { id: "cobre", nombre: "Cobre", hex: "#b87333" },
    { id: "marfil", nombre: "Marfil", hex: "#ffdab9" },
    { id: "grafito", nombre: "Grafito", hex: "#3a332f" },
  ],
  productos: [
    {
      ...organizador,
      id: "p-organizador",
      disponibilidad: "disponible",
      precio: 60,
      dimensiones: { x: 120, y: 110, z: 45 },
      colores: [
        { id: "cobre", recargo: 0 },
        { id: "grafito", recargo: 0 },
      ],
      variantes: [
        { id: "s", nombre: "7 celdas", precio: null, dimensiones: null },
        { id: "l", nombre: "19 celdas", precio: 110, dimensiones: { x: 200, y: 185, z: 45 } },
      ],
      cuidados: ["Límpialo con un paño húmedo."],
      limitaciones: ["No lo dejes junto a una fuente de calor."],
    },
    {
      ...llavero,
      id: "p-llavero",
      disponibilidad: "bajo_pedido",
      precio: 25,
      fabricacion: { min: 2, max: 4 },
      colores: [
        { id: "cobre", recargo: 0 },
        { id: "marfil", recargo: 0 },
      ],
      materiales: [
        { id: "a", recargo: 0 },
        { id: "b", recargo: 5.5 },
      ],
      opciones: [
        { id: "nombre", tipo: "texto", etiqueta: "Nombre", ayuda: "Hasta 12 letras.", obligatoria: true, max: 12, recargo: 0 },
        { id: "grabado", tipo: "texto", etiqueta: "Grabado al reverso", ayuda: "Una fecha o frase corta.", obligatoria: false, max: 20, recargo: 10 },
        {
          id: "argolla",
          tipo: "lista",
          etiqueta: "Argolla",
          ayuda: "",
          obligatoria: true,
          valores: [
            { id: "simple", nombre: "Simple", recargo: 0 },
            { id: "cadena", nombre: "Con cadena", recargo: null },
          ],
        },
        ...llavero.opciones.filter((o) => o.tipo === "modificacion" || o.tipo === "referencias"),
      ],
    },
    { ...maceta, id: "p-maceta", disponibilidad: "agotado", precio: 80 },
    { ...soporte, id: "p-soporte", disponibilidad: "bajo_pedido", fabricacion: { min: 5, max: 5 } },
    { ...engranaje, id: "p-engranaje", disponibilidad: "descontinuado" },
    { ...tecla, id: "p-tecla", disponibilidad: "proximamente" },
    { ...tecla, id: "p-borrador", nombre: "Producto secreto", disponibilidad: "borrador", orden: 0 },
  ],
};
