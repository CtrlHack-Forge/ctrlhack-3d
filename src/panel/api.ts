import { useCallback, useEffect, useRef, useState } from "react";
import type { ErroresPanel } from "../../shared/panel";

export class ErrorPanel extends Error {
  constructor(
    public tipo: string,
    public errores: ErroresPanel = {},
  ) {
    super(MENSAJES[tipo] ?? MENSAJES.interno);
  }
}

const MENSAJES: Record<string, string> = {
  red: "No hubo respuesta del servidor. Revisa tu conexión y comprueba si el cambio se guardó antes de repetirlo.",
  interno: "El servidor tuvo un problema y no confirmó la operación. Inténtalo en unos minutos.",
  no_configurado: "El panel todavía no está conectado a su base de datos. Falta configurar Supabase.",
  validacion: "Revisa los campos marcados. No se guardó nada.",
  credenciales: "El correo o la contraseña no son correctos.",
  sin_sesion: "Tu sesión terminó. Vuelve a entrar.",
  sin_acceso: "Esta cuenta no tiene acceso al panel. Pídeselo a un administrador.",
  permiso: "Tu rol no permite este cambio. No se guardó nada.",
  demasiadas: "Demasiados intentos seguidos. Espera unos minutos.",
  version: "Otra persona cambió este producto mientras lo editabas. Recarga la página para ver su versión; lo tuyo no se guardó.",
  transicion: "La cotización ya no está en ese estado. Recarga la página para ver cómo quedó.",
  sin_propuesta: "Hace falta una propuesta vigente para ese paso.",
  incompleto: "Para publicarlo, el producto necesita al menos una categoría.",
  modelo: "Ese modelo 3D ya no está disponible. Súbelo de nuevo.",
  repetido: "Ya existe uno con ese nombre.",
  en_uso: "Está en uso en otro lugar, así que no se puede quitar.",
  no_existe: "Ya no existe o cambió de lugar.",
  ultimo_admin: "Siempre tiene que quedar un administrador activo.",
  enlace_vencido: "Este enlace ya se usó o venció. Pide uno nuevo.",
  subida: "El archivo no se pudo subir. Inténtalo de nuevo.",
  origen: "El navegador bloqueó la operación por seguridad. Recarga la página.",
};

/** Lo llama el panel para volver a la pantalla de acceso. */
export const alPerderSesion = { hacer: () => {} };

export async function pedir<T>(op: string, datos: object = {}): Promise<T> {
  let r: Response;
  let d: { error?: string; errores?: ErroresPanel };
  try {
    r = await fetch("/api/admin", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, ...datos }), signal: AbortSignal.timeout(45_000) });
    d = await r.json();
  } catch {
    throw new ErrorPanel("red");
  }
  if (r.ok) return d as T;
  if (r.status === 401 && d.error === "sin_sesion") alPerderSesion.hacer();
  throw new ErrorPanel(d.error ?? "interno", d.errores);
}

export const mensaje = (e: unknown) => (e instanceof ErrorPanel ? Object.values(e.errores)[0] && e.tipo !== "validacion" ? Object.values(e.errores)[0] : e.message : MENSAJES.interno);

/** Carga al entrar y cuando cambian los datos pedidos. Conserva lo anterior mientras llega lo nuevo. */
export function useDatos<T>(op: string | null, args: object = {}) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const clave = JSON.stringify(args);
  const turno = useRef(0);
  const cargar = useCallback(async () => {
    if (!op) return;
    const este = ++turno.current;
    setCargando(true);
    try {
      const d = await pedir<T>(op, JSON.parse(clave));
      if (este !== turno.current) return;
      setDatos(d);
      setError("");
    } catch (e) {
      if (este === turno.current) setError(mensaje(e));
    } finally {
      if (este === turno.current) setCargando(false);
    }
  }, [op, clave]);
  useEffect(() => {
    void cargar();
    return () => void turno.current++;
  }, [cargar]);
  return { datos, error, cargando, recargar: cargar, poner: setDatos };
}

/** Ejecuta una operación con su estado: ocupado, error por campo y aviso final. */
export function useAccion() {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [errores, setErrores] = useState<ErroresPanel>({});
  const [hecho, setHecho] = useState("");
  const en = useRef(false);
  const correr = async (tarea: () => Promise<unknown>, alTerminar = "") => {
    if (en.current) return false; // evita el doble clic
    en.current = true;
    setOcupado(true);
    setError("");
    setHecho("");
    setErrores({});
    try {
      await tarea();
      setHecho(alTerminar);
      return true;
    } catch (e) {
      setError(mensaje(e));
      if (e instanceof ErrorPanel) setErrores(e.errores);
      return false;
    } finally {
      en.current = false;
      setOcupado(false);
    }
  };
  const limpiar = () => {
    setHecho("");
    setError("");
  };
  return { ocupado, error, errores, hecho, correr, limpiar, setErrores };
}

/** Reserva, sube directo a Storage y espera la revisión del contenido. */
export async function subir(destino: "imagen" | "modelo" | "interno", archivo: File, cotizacion?: string) {
  const p = await pedir<{ id: string; url: string }>("preparar-archivo", { destino, nombre: archivo.name, bytes: archivo.size, cotizacion });
  const tipo = archivo.type || (/\.webp$/i.test(archivo.name) ? "image/webp" : "application/octet-stream");
  const r = await fetch(p.url, { method: "PUT", headers: { "Content-Type": tipo }, body: archivo }).catch(() => null);
  if (!r?.ok) throw new ErrorPanel("subida");
  return pedir<{ id: string; src: string | null }>("confirmar-archivo", { id: p.id });
}

export async function descargar(id: string) {
  const { url } = await pedir<{ url: string }>("bajar-archivo", { id });
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  a.click();
}
