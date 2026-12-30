// Función de Vercel. Sin las variables de Supabase responde 503 y la página
// avisa al cliente de que su solicitud NO se envió.
import { catalogoDe } from "../server/catalogo.js";
import { manejarCotizaciones } from "../server/cotizaciones.js";
import { conectar } from "../server/supabase.js";

const manejar = (req: Request) => {
  const base = conectar(process.env);
  return manejarCotizaciones(req, { base, fuente: catalogoDe(base), env: process.env });
};

export const GET = manejar;
export const POST = manejar;
export const PATCH = manejar;
