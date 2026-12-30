// Catálogo mientras no haya Supabase. No llega al navegador tal cual: pasa por
// /api/catalogo, que quita los borradores.
//
// CONTENIDO DE EJEMPLO: ninguno de estos productos está a la venta. Medidas,
// materiales, colores, plazos y precios están sin definir a propósito.
import type { Catalogo, Producto } from "../../shared/catalogo.js";

const angulos = (pieza: string, nombre: string) => [
  { src: `/piezas/${pieza}.webp`, alt: nombre },
  { src: `/piezas/${pieza}-detalle.webp`, alt: `${nombre}, detalle de las capas` },
  { src: `/piezas/${pieza}-arriba.webp`, alt: `${nombre} desde arriba` },
];

/** Punto de partida de un producto: todo sin definir. */
const base = {
  dimensiones: null,
  materiales: [],
  colores: [],
  variantes: [],
  opciones: [],
  precio: null,
  fabricacion: null,
  cuidados: [],
  limitaciones: [],
  relacionados: [],
} satisfies Partial<Producto>;
const demo = { ...base, disponibilidad: "proximamente", ejemplo: true } as const;

export const CATALOGO: Catalogo = {
  categorias: [
    { id: "hogar", nombre: "Hogar y decoración", orden: 1 },
    { id: "escritorio", nombre: "Escritorio y organización", orden: 2 },
    { id: "figuras", nombre: "Figuras y coleccionables", orden: 3 },
    { id: "regalos", nombre: "Regalos personalizados", orden: 4 },
    { id: "tecnologia", nombre: "Accesorios tecnológicos", orden: 5 },
    { id: "robotica", nombre: "Robótica y electrónica", orden: 6 },
    { id: "repuestos", nombre: "Repuestos y piezas funcionales", orden: 7 },
    { id: "arte", nombre: "Arte y diseño", orden: 8 },
  ],
  // Se completan cuando el equipo confirme qué materiales y colores ofrece.
  materiales: [],
  colores: [],
  productos: [
    {
      ...demo,
      id: "ejemplo-organizador",
      nombre: "Organizador hexagonal",
      resumen: "Siete celdas para tornillos, clips o componentes pequeños.",
      descripcion: "Siete celdas hexagonales que comparten paredes, para tener a la vista tornillos, clips o componentes pequeños.",
      categorias: ["escritorio"],
      imagenes: angulos("organizador", "Organizador hexagonal"),
      modelo: "organizador",
      modalidad: "fijo",
      orden: 1,
    },
    {
      ...demo,
      id: "ejemplo-llavero",
      nombre: "Llavero de gato con nombre",
      resumen: "Una silueta sencilla que puede llevar el nombre que elijas.",
      descripcion: "Muestra cómo se verá un producto personalizable: escribes el nombre, adjuntas una referencia si quieres y nosotros revisamos el resultado antes de fabricar.",
      categorias: ["regalos", "figuras"],
      imagenes: angulos("gato", "Llavero de gato"),
      modelo: "gato",
      modalidad: "personalizable",
      opciones: [
        { id: "nombre", tipo: "texto", etiqueta: "Nombre o texto", ayuda: "Tal como quieres que se lea.", obligatoria: false, max: 12, recargo: null },
        { id: "cambios", tipo: "modificacion", etiqueta: "Cambios que quieres", ayuda: "Por ejemplo, otra forma de orejas.", obligatoria: false, max: 300 },
        { id: "referencia", tipo: "referencias", etiqueta: "Foto o boceto", ayuda: "Lo adjuntas en el siguiente paso.", obligatoria: false },
      ],
      orden: 2,
    },
    {
      ...demo,
      id: "ejemplo-maceta",
      nombre: "Maceta espiral",
      resumen: "Pared ondulada que gira a medida que sube cada capa.",
      descripcion: "Una maceta de pared ondulada: cada capa gira un poco sobre la anterior y forma la espiral.",
      categorias: ["hogar", "arte"],
      imagenes: angulos("maceta", "Maceta espiral"),
      modelo: "maceta",
      modalidad: "bajo_pedido",
      orden: 3,
    },
    {
      ...demo,
      id: "ejemplo-soporte",
      nombre: "Soporte para servo",
      resumen: "Base atornillable con dos apoyos, pensada para robótica.",
      descripcion: "Base atornillable con dos apoyos. Un soporte real se ajusta al modelo del servo y al espacio disponible, por eso se cotiza.",
      categorias: ["robotica"],
      imagenes: angulos("soporte", "Soporte para servo"),
      modelo: "soporte",
      modalidad: "cotizacion",
      opciones: [
        { id: "servo", tipo: "texto", etiqueta: "Modelo del servo", ayuda: "Si lo sabes, lo revisamos con su plano.", obligatoria: false, max: 40, recargo: null },
        { id: "referencia", tipo: "referencias", etiqueta: "Fotos o plano", ayuda: "Lo adjuntas en el siguiente paso.", obligatoria: false },
      ],
      orden: 4,
    },
    {
      ...demo,
      id: "ejemplo-engranaje",
      nombre: "Engranaje",
      resumen: "18 dientes, cubo central y agujeros para aligerarlo.",
      descripcion: "Un engranaje de 18 dientes. Los repuestos se hacen a la medida de la pieza original, por eso se cotizan.",
      categorias: ["repuestos", "robotica"],
      imagenes: angulos("engranaje", "Engranaje"),
      modelo: "engranaje",
      modalidad: "cotizacion",
      opciones: [
        { id: "maquina", tipo: "texto", etiqueta: "Dónde va la pieza", ayuda: "Marca y modelo del equipo, si los tienes.", obligatoria: false, max: 80, recargo: null },
        { id: "referencia", tipo: "referencias", etiqueta: "Fotos de la pieza original", ayuda: "Lo adjuntas en el siguiente paso.", obligatoria: false },
      ],
      orden: 5,
    },
    {
      ...demo,
      id: "ejemplo-tecla",
      nombre: "Tecla Ctrl de escritorio",
      resumen: "La tecla de CtrlHack como objeto, con letras en relieve.",
      descripcion: "La tecla de CtrlHack convertida en un objeto de escritorio, con las letras en relieve.",
      categorias: ["escritorio", "tecnologia"],
      imagenes: angulos("tecla", "Tecla Ctrl de escritorio"),
      modelo: "tecla",
      modalidad: "fijo",
      orden: 6,
    },
  ],
};
