// Función de Vercel. Con Supabase configurado lee de ahí; si no, del archivo.
import { catalogoDe, manejarCatalogo } from "../server/catalogo.js";
import { conectar } from "../server/supabase.js";

export const GET = (req: Request) => {
  const base = conectar(process.env);
  return manejarCatalogo(req, catalogoDe(base), base);
};
