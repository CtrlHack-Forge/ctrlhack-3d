// Función de Vercel. Con Supabase configurado lee de ahí; si no, del archivo.
import { catalogoFijo, manejarCatalogo } from "../server/catalogo.js";
import { catalogoSupabase } from "../server/stores/catalogo-supabase.js";

export const GET = (req: Request) => manejarCatalogo(req, catalogoSupabase(process.env) ?? catalogoFijo());
