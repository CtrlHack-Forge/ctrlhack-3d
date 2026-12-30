// Función de Vercel. Sin las variables de Supabase responde 503 y la página
// avisa al cliente de que su solicitud NO se envió.
import { catalogoFijo } from "../server/catalogo.js";
import { manejarCotizaciones } from "../server/cotizaciones.js";
import { catalogoSupabase } from "../server/stores/catalogo-supabase.js";
import { almacenSupabase } from "../server/stores/supabase.js";

const manejar = (req: Request) => manejarCotizaciones(req, almacenSupabase(process.env), catalogoSupabase(process.env) ?? catalogoFijo());

export const GET = manejar;
export const POST = manejar;
