// Única puerta a Supabase. La clave secreta solo existe en el servidor y solo se
// usa en `web_*`, Storage y altas de equipo; el panel entra con la sesión de
// cada persona y la clave publicable, para que RLS decida.
export type Entorno = Record<string, string | undefined>;

export class ErrorBase extends Error {
  constructor(
    /** SQLSTATE de Postgres o código de Auth. */
    public codigo: string,
    /** Motivo que da la función SQL: «version», «transicion», «permiso»… */
    public motivo: string,
    public estado: number,
  ) {
    super(`Supabase ${estado} ${codigo}: ${motivo}`);
  }
}

export interface Sesion {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string };
}
export type Bucket = "productos-3d" | "modelos-3d" | "referencias-3d" | "internos-3d";

export type Base = ReturnType<typeof crear>;

export function conectar(env: Entorno): Base | null {
  const base = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const { SUPABASE_SECRET_KEY: secreta, SUPABASE_PUBLISHABLE_KEY: publicable } = env;
  return base && secreta && publicable ? crear(base, secreta, publicable) : null;
}

function crear(base: string, secreta: string, publicable: string) {
  async function pedir(ruta: string, init: RequestInit, clave: string, token?: string) {
    // Las claves sb_… no son JWT: solo van en `apikey`. Las antiguas (eyJ…) también en Authorization.
    const portador = token ?? (clave.startsWith("eyJ") ? clave : undefined);
    const r = await fetch(base + ruta, {
      ...init,
      signal: AbortSignal.timeout(10_000),
      headers: { apikey: clave, "Content-Type": "application/json", ...(portador && { Authorization: `Bearer ${portador}` }), ...init.headers },
    });
    if (r.ok) return r;
    const d = (await r.json().catch(() => ({}))) as Record<string, string>;
    throw new ErrorBase(String(d.error_code ?? d.code ?? r.status), String(d.message ?? d.msg ?? d.error ?? "").slice(0, 300), r.status);
  }
  const mandar = (cuerpo: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(cuerpo) });
  const rpc = async <T>(fn: string, args: object, clave: string, token?: string) => {
    const t = await (await pedir(`/rest/v1/rpc/${fn}`, mandar(args), clave, token)).text();
    return (t ? JSON.parse(t) : null) as T;
  };
  const objeto = (bucket: Bucket, ruta: string) => `${bucket}/${ruta.split("/").map(encodeURIComponent).join("/")}`;

  return {
    web: <T = null>(fn: `web_${string}`, args: object = {}) => rpc<T>(fn, args, secreta),
    panel: <T = null>(token: string, fn: `panel_${string}`, args: object = {}) => rpc<T>(fn, args, publicable, token),
    imagenPublica: `${base}/storage/v1/object/public/productos-3d/`,

    auth: {
      entrar: async (email: string, password: string) => (await (await pedir("/auth/v1/token?grant_type=password", mandar({ email, password }), publicable)).json()) as Sesion,
      renovar: async (refresh_token: string) => (await (await pedir("/auth/v1/token?grant_type=refresh_token", mandar({ refresh_token }), publicable)).json()) as Sesion,
      canjear: async (type: string, token_hash: string) => (await (await pedir("/auth/v1/verify", mandar({ type, token_hash }), publicable)).json()) as Sesion,
      salir: (token: string, alcance = "local") => pedir(`/auth/v1/logout?scope=${alcance}`, { method: "POST" }, publicable, token),
      cambiarClave: (token: string, password: string) => pedir("/auth/v1/user", mandar({ password }, "PUT"), publicable, token),
      recuperar: (email: string, destino: string) => pedir(`/auth/v1/recover?redirect_to=${encodeURIComponent(destino)}`, mandar({ email }), publicable),
      /** Crea la cuenta (invite) o permite otra contraseña (recovery) sin enviar ningún correo. */
      enlace: async (type: "invite" | "recovery", email: string) => {
        const d = (await (await pedir("/auth/v1/admin/generate_link", mandar({ type, email }), secreta)).json()) as { id: string; hashed_token: string };
        return { id: d.id, token: d.hashed_token };
      },
    },

    archivos: {
      /** Dirección para que el navegador suba UN archivo, directo a Storage. */
      async subida(bucket: Bucket, ruta: string) {
        const r = await pedir(`/storage/v1/object/upload/sign/${objeto(bucket, ruta)}`, mandar({}), secreta);
        return `${base}/storage/v1${((await r.json()) as { url: string }).url}`;
      },
      /** Dirección de lectura que caduca. Con `nombre`, el navegador descarga en vez de abrir. */
      async bajada(bucket: Bucket, ruta: string, segundos: number, nombre?: string) {
        const r = await pedir(`/storage/v1/object/sign/${objeto(bucket, ruta)}`, mandar({ expiresIn: segundos }), secreta);
        const url = `${base}/storage/v1${((await r.json()) as { signedURL: string }).signedURL}`;
        return nombre === undefined ? url : `${url}&download=${encodeURIComponent(nombre)}`;
      },
      /** Tamaño real y primeros bytes, o null si nunca se subió. */
      async inicio(bucket: Bucket, ruta: string) {
        let r: Response;
        try {
          r = await pedir(`/storage/v1/object/${objeto(bucket, ruta)}`, { headers: { Range: "bytes=0-511" } }, secreta);
        } catch (e) {
          if (e instanceof ErrorBase && (e.estado === 404 || e.estado === 400)) return null;
          throw e;
        }
        const total = Number(r.headers.get("content-range")?.split("/")[1] ?? r.headers.get("content-length") ?? 0);
        const lector = r.body!.getReader();
        const { value = new Uint8Array() } = await lector.read();
        await lector.cancel();
        return { total: total || value.length, bytes: value.subarray(0, 512) };
      },
      borrar: (bucket: Bucket, rutas: string[]) => pedir(`/storage/v1/object/${bucket}`, mandar({ prefixes: rutas }, "DELETE"), secreta),
    },
  };
}
