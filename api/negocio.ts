import { manejarNegocio } from "../server/catalogo.js";
import { conectar } from "../server/supabase.js";

export const GET = (req: Request) => manejarNegocio(req, conectar(process.env));
