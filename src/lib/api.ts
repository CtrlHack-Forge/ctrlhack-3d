import type { Errores, RespuestaCreada, Seguimiento } from "../../shared/cotizacion";

export type Fallo = "no_configurado" | "red" | "servidor" | "no_encontrada" | "demasiadas" | "ya_respondida";
export class ErrorApi extends Error {
  constructor(
    public tipo: Fallo,
    public errores?: Errores,
  ) {
    super(tipo);
  }
}

async function pedir(init: RequestInit): Promise<Record<string, unknown>> {
  let r: Response;
  let datos: Record<string, unknown>;
  try {
    r = await fetch("/api/cotizaciones", init);
  } catch {
    throw new ErrorApi("red");
  }
  try {
    datos = await r.json();
  } catch {
    // un hosting sin API devuelve HTML: eso no es una solicitud guardada
    throw new ErrorApi("no_configurado");
  }
  if (r.ok) return datos;
  if (datos.error === "no_configurado") throw new ErrorApi("no_configurado");
  if (datos.error === "no_encontrada" || datos.error === "demasiadas" || datos.error === "ya_respondida") throw new ErrorApi(datos.error);
  throw new ErrorApi("servidor", datos.errores as Errores | undefined);
}

export async function crearCotizacion(cuerpo: unknown): Promise<RespuestaCreada> {
  const d = await pedir({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
  // Solo se da por guardada con un código y un token del servidor.
  if (typeof d.codigo !== "string" || typeof d.token !== "string") throw new ErrorApi("servidor");
  return d as unknown as RespuestaCreada;
}

export async function consultarCotizacion(token: string) {
  return (await pedir({ headers: { Authorization: `Bearer ${token}` } })) as unknown as Seguimiento;
}

const parchar = (token: string, cuerpo: object) =>
  pedir({ method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });

/** Avisa de que terminó la subida para que el servidor revise el contenido. */
export async function confirmarArchivos(token: string): Promise<number> {
  try {
    return Number((await parchar(token, { archivos: true })).rechazados) || 0;
  } catch {
    return 0; // el panel los revisa igual al abrir la solicitud
  }
}
export const responderCotizacion = async (token: string, respuesta: string) => (await parchar(token, { respuesta })) as unknown as Seguimiento;

export async function subirArchivo(url: string | null, archivo: File): Promise<boolean> {
  if (!url) return false;
  try {
    const r = await fetch(url, {
      method: "PUT",
      headers: { "Content-Type": archivo.type || "application/octet-stream" },
      body: archivo,
    });
    return r.ok;
  } catch {
    return false;
  }
}

// Las solicitudes hechas en este dispositivo, para volver a encontrarlas.
export interface Guardada {
  codigo: string;
  token: string;
  fecha: string;
}
const CLAVE = "ctrlhack3d-cotizaciones";
export function leerGuardadas(): Guardada[] {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export function guardar(g: Guardada) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify([g, ...leerGuardadas()].slice(0, 20)));
  } catch {
    /* sin almacenamiento: el enlace que se muestra sigue sirviendo */
  }
}
