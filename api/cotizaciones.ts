// Función de Vercel. Sin las variables de Supabase responde 503 y la página
// avisa al cliente de que su solicitud NO se envió.
import { manejarCotizaciones } from "../server/cotizaciones.js";
import { almacenSupabase } from "../server/stores/supabase.js";

const manejar = (req: Request) => manejarCotizaciones(req, almacenSupabase(process.env));

export const GET = manejar;
export const POST = manejar;
