import type { ServicioId } from "../../shared/catalogo";
import type { PiezaId } from "../three/piezas";

export interface Servicio {
  titulo: string;
  texto: string;
  traes: string;
  recibes: string;
  accion: string;
  /** Servicio que se preselecciona en el formulario; null = ir al catálogo. */
  cotizar: ServicioId | null;
}

export const LINEAS: Servicio[] = [
  {
    titulo: "Productos propios",
    texto: "Objetos diseñados por nosotros, listos para pedir.",
    traes: "Solo tu elección",
    recibes: "El producto impreso",
    accion: "Ver catálogo",
    cotizar: null,
  },
  {
    titulo: "Piezas personalizadas",
    texto: "Partimos de tu idea, un boceto o una foto de referencia.",
    traes: "Una idea o referencia",
    recibes: "Una pieza única",
    accion: "Cotizar pieza",
    cotizar: "personalizada",
  },
  {
    titulo: "Funcionales y prototipos",
    texto: "Soportes, engranajes y carcasas para robótica o para probar un diseño.",
    traes: "Medidas y uso",
    recibes: "Una pieza para probar",
    accion: "Cotizar prototipo",
    cotizar: "funcional",
  },
  {
    titulo: "Impresión de tu modelo",
    texto: "Revisamos tu archivo antes de imprimirlo y te avisamos si algo debe ajustarse.",
    traes: "Un STL, 3MF, OBJ o STEP",
    recibes: "Tu modelo impreso",
    accion: "Cotizar impresión",
    cotizar: "impresion",
  },
  {
    titulo: "Diseño y modelado",
    texto: "Creamos el modelo digital. Tú decides si también lo imprimimos.",
    traes: "Una idea o un plano",
    recibes: "El archivo 3D",
    accion: "Cotizar diseño",
    cotizar: "modelado",
  },
];

/** Trabajos REALES. Mientras esté vacío, la sección muestra modelos de demostración. */
export interface Trabajo {
  titulo: string;
  texto: string;
  imagen: string;
}
export const TRABAJOS: Trabajo[] = [];

/** Modelos generados por la propia página: no son encargos ni productos. */
export const DEMOS: { id: PiezaId; nombre: string; texto: string }[] = [
  { id: "engranaje", nombre: "Engranaje", texto: "18 dientes, cubo central y agujeros para aligerarlo." },
  { id: "soporte", nombre: "Soporte para servo", texto: "Base atornillable y dos apoyos, pensada para robótica." },
  { id: "maceta", nombre: "Maceta espiral", texto: "Cada capa gira un poco sobre la anterior." },
  { id: "organizador", nombre: "Organizador", texto: "Siete celdas que comparten paredes para gastar menos material." },
];

export const PASOS = [
  { titulo: "Elige o cuéntanos", texto: "Escoge un producto del catálogo o describe tu idea en el formulario." },
  { titulo: "Recibe tu cotización", texto: "Revisamos el pedido y publicamos el precio en tu página de seguimiento." },
  { titulo: "Coordina por WhatsApp", texto: "Si te convence, acordamos ahí el pago y la entrega." },
];

export const TIPOS_PRECIO = [
  { titulo: "Precio fijo", texto: "En productos del catálogo con valor definido." },
  { titulo: "Estimado", texto: "Un rango aproximado para piezas sencillas. Siempre lo revisamos antes de confirmarlo." },
  { titulo: "Cotización personalizada", texto: "Para trabajos complejos o cuando faltan datos." },
];
