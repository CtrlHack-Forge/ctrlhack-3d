// GET /api/catalogo: el catálogo público. Lo sirven un archivo o Supabase con la
// misma forma, así la página no sabe (ni le importa) de dónde sale.
import { publico, type Catalogo } from "../shared/catalogo.js";
import { CATALOGO } from "./datos/catalogo.js";

export interface FuenteCatalogo {
  /** Completo, con borradores: nunca se responde sin pasar por `publico`. */
  leer(): Promise<Catalogo>;
}
export const catalogoFijo = (c: Catalogo = CATALOGO): FuenteCatalogo => ({ leer: async () => c });

export async function manejarCatalogo(req: Request, fuente: FuenteCatalogo): Promise<Response> {
  if (req.method !== "GET") return Response.json({ error: "metodo" }, { status: 405 });
  try {
    // un minuto en la red de Vercel; si se vence, sirve la anterior mientras renueva
    return Response.json(publico(await fuente.leer()), { headers: { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600" } });
  } catch (e) {
    console.error("[catalogo]", e);
    return Response.json({ error: "interno" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
