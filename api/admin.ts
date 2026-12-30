// Función de Vercel del panel privado. Todo entra por POST con { op, … }.
import { manejarAdmin } from "../server/admin.js";
import { conectar } from "../server/supabase.js";

export const POST = (req: Request) => manejarAdmin(req, conectar(process.env), process.env);
