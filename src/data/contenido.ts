import type { ServicioId } from "../../shared/catalogo";
import type { PiezaId } from "../../shared/modelos";

export type LineaId = "propios" | "personalizadas" | "funcionales" | "impresion" | "modelado";

export interface Linea {
  id: LineaId;
  titulo: string;
  texto: string;
  accion: string;
  /** Servicio que se preselecciona en el formulario; null = ir al catálogo. */
  cotizar: ServicioId | null;
}

export const LINEAS: Linea[] = [
  { id: "propios", titulo: "Productos propios", texto: "Objetos diseñados por nosotros. Tú solo eliges.", accion: "Ver catálogo", cotizar: null },
  { id: "personalizadas", titulo: "Piezas personalizadas", texto: "Trae una idea, un boceto o una foto. Te llevas una pieza única.", accion: "Cotizar pieza", cotizar: "personalizada" },
  { id: "funcionales", titulo: "Funcionales y prototipos", texto: "Soportes, engranajes y carcasas que encajan, mueven o sostienen.", accion: "Cotizar prototipo", cotizar: "funcional" },
  { id: "impresion", titulo: "Impresión de tu modelo", texto: "Envía tu STL, 3MF, OBJ o STEP. Lo revisamos antes de imprimirlo.", accion: "Cotizar impresión", cotizar: "impresion" },
  { id: "modelado", titulo: "Diseño y modelado", texto: "De una idea o un plano al archivo 3D. Tú decides si también lo imprimimos.", accion: "Cotizar diseño", cotizar: "modelado" },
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

export const ETAPAS = [
  { titulo: "Elige o cuéntanos tu idea", texto: "Escoge un producto del catálogo o descríbenos lo que imaginas." },
  { titulo: "Diseñamos o revisamos el modelo", texto: "Lo modelamos desde cero o comprobamos que tu archivo se pueda imprimir." },
  { titulo: "Recibes tu cotización", texto: "El precio aparece en tu página de seguimiento, con un código solo tuyo." },
  { titulo: "Coordinamos por WhatsApp", texto: "Si te convence, acordamos ahí la compra y la entrega." },
  { titulo: "Fabricamos y entregamos", texto: "Imprimimos la pieza, la revisamos y llega a tus manos." },
];

export const TIPOS_PRECIO = [
  { titulo: "Precio fijo", texto: "En productos del catálogo con valor definido." },
  { titulo: "Estimado", texto: "Un rango aproximado para piezas sencillas. Siempre lo revisamos antes de confirmarlo." },
  { titulo: "Cotización personalizada", texto: "Para trabajos complejos o cuando faltan datos." },
];
