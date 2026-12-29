// Almacén en disco SOLO para desarrollo: .data/cotizaciones/<código>/.
// Para simular una respuesta del equipo, edita estado, oferta_monto y
// oferta_mensaje en cotizacion.json y recarga la página de seguimiento.
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ARCHIVOS } from "../../shared/cotizacion.js";
import type { Almacen, Fila } from "../cotizaciones.js";

export function almacenLocal(raiz: string) {
  const leer = async (codigo: string): Promise<Fila | null> => {
    try {
      return JSON.parse(await readFile(path.join(raiz, codigo, "cotizacion.json"), "utf8"));
    } catch {
      return null;
    }
  };

  const almacen: Almacen = {
    async crear(fila) {
      await mkdir(path.join(raiz, fila.codigo), { recursive: true });
      await writeFile(path.join(raiz, fila.codigo, "cotizacion.json"), JSON.stringify(fila, null, 2));
    },
    async subidas(fila) {
      return fila.archivos.map((a) => ({ nombre: a.nombre, url: `/api/archivos/${a.ruta}` }));
    },
    async buscar(tokenHash) {
      const codigos = await readdir(raiz).catch(() => [] as string[]);
      for (const c of codigos) {
        const fila = await leer(c);
        if (fila?.token_hash === tokenHash) return fila;
      }
      return null;
    },
  };

  /** Recibe un archivo; solo acepta rutas declaradas al crear la solicitud. */
  async function recibirArchivo(ruta: string, req: Request): Promise<Response> {
    const codigo = /^(CH3D-[A-Z0-9]{6})\//.exec(ruta)?.[1];
    const fila = codigo ? await leer(codigo) : null;
    if (req.method !== "PUT" || !fila?.archivos.some((a) => a.ruta === ruta)) return new Response(null, { status: 404 });
    const datos = Buffer.from(await req.arrayBuffer());
    if (datos.length > ARCHIVOS.maxMB * 1024 * 1024) return new Response(null, { status: 413 });
    await writeFile(path.join(raiz, ruta), datos);
    return new Response(null, { status: 200 });
  }

  return { almacen, recibirArchivo };
}
