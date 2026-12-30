// GET /api/catalogo: el catálogo público. Lo sirven un archivo o Supabase con la
// misma forma, así la página no sabe (ni le importa) de dónde sale.
import { publico, type Catalogo } from "../shared/catalogo.js";
import { CATALOGO } from "./datos/catalogo.js";
import type { Base } from "./supabase.js";

export interface FuenteCatalogo {
  /** Completo, con borradores: nunca se responde sin pasar por `publico`. */
  leer(): Promise<Catalogo>;
}
export const catalogoFijo = (c: Catalogo = CATALOGO): FuenteCatalogo => ({ leer: async () => c });

/**
 * Los productos de demostración viven solo en el código. Se muestran mientras el
 * equipo no publique el primero real, y nunca se mezclan con los reales.
 */
export const catalogoDe = (base: Base | null, demo: Catalogo = CATALOGO): FuenteCatalogo =>
  base
    ? {
        async leer() {
          const c = await base.web<Catalogo>("web_catalogo");
          return c.productos.length ? c : demo;
        },
      }
    : catalogoFijo(demo);

const SIN_GUARDAR = { "Cache-Control": "no-store" };
// un minuto en la red de Vercel; si se vence, sirve la anterior mientras renueva
const UN_MINUTO = { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600" };

export async function manejarCatalogo(req: Request, fuente: FuenteCatalogo, base: Base | null = null): Promise<Response> {
  if (req.method !== "GET") return Response.json({ error: "metodo" }, { status: 405 });
  try {
    const modelo = new URL(req.url).searchParams.get("modelo");
    if (modelo !== null) {
      // la base solo devuelve la ruta si el producto está publicado y su modelo, autorizado
      const ruta = base && /^[a-z0-9-]{1,80}$/.test(modelo) ? await base.web<string | null>("web_modelo", { p_producto: modelo }) : null;
      if (!ruta) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_GUARDAR });
      return new Response(null, { status: 302, headers: { ...SIN_GUARDAR, Location: await base!.archivos.bajada("modelos-3d", ruta, 300) } });
    }
    return Response.json(publico(await fuente.leer()), { headers: UN_MINUTO });
  } catch (e) {
    console.error("[catalogo]", e);
    return Response.json({ error: "interno" }, { status: 500, headers: SIN_GUARDAR });
  }
}

/** GET /api/negocio: contacto y redes que el equipo configuró. Sin Supabase, vacío. */
export async function manejarNegocio(req: Request, base: Base | null): Promise<Response> {
  if (req.method !== "GET") return Response.json({ error: "metodo" }, { status: 405 });
  try {
    return Response.json(base ? await base.web("web_negocio") : {}, { headers: UN_MINUTO });
  } catch (e) {
    console.error("[negocio]", e);
    return Response.json({ error: "interno" }, { status: 500, headers: SIN_GUARDAR });
  }
}
