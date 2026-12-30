// Guarda en Supabase por su API REST. La clave secreta solo existe en el servidor.
import type { Almacen, Fila } from "../cotizaciones.js";

const BUCKET = "referencias-3d";

type Entorno = Record<string, string | undefined>;
const direccion = (env: Entorno) => env.SUPABASE_URL?.replace(/\/+$/, "") ?? "";

/** Llamadas a la API REST, o null si falta configurar Supabase. */
export function restSupabase(env: Entorno) {
  const base = direccion(env);
  const clave = env.SUPABASE_SECRET_KEY;
  if (!base || !clave) return null;
  return async (ruta: string, init: RequestInit = {}) => {
    const r = await fetch(base + ruta, {
      ...init,
      signal: AbortSignal.timeout(10_000),
      headers: { apikey: clave, Authorization: `Bearer ${clave}`, "Content-Type": "application/json", ...init.headers },
    });
    if (!r.ok) throw new Error(`Supabase ${r.status} en ${ruta.split("?")[0]}: ${(await r.text()).slice(0, 300)}`);
    return r;
  };
}

export function almacenSupabase(env: Entorno): Almacen | null {
  const base = direccion(env);
  const pedir = restSupabase(env);
  if (!pedir) return null;

  return {
    async crear(fila) {
      await pedir("/rest/v1/cotizaciones_3d", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify(fila),
      });
    },
    subidas(fila) {
      return Promise.all(
        fila.archivos.map(async (a) => {
          const r = await pedir(`/storage/v1/object/upload/sign/${BUCKET}/${a.ruta}`, { method: "POST", body: "{}" });
          const { url } = (await r.json()) as { url: string };
          return { nombre: a.nombre, url: `${base}/storage/v1${url}` };
        }),
      );
    },
    async buscar(tokenHash) {
      const r = await pedir(`/rest/v1/cotizaciones_3d?token_hash=eq.${tokenHash}&limit=1`);
      return ((await r.json()) as Fila[])[0] ?? null;
    },
  };
}
