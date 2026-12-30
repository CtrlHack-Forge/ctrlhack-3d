// Freno a los abusos: cuenta usos por origen en la base, porque cada función de
// Vercel puede correr en una máquina distinta. No se guarda la IP, solo su huella.
import { createHmac } from "node:crypto";
import type { Base, Entorno } from "./supabase.js";

const REGLAS = {
  cotizar: [8, 3600],
  seguir: [240, 3600],
  responder: [10, 3600],
  entrar: [10, 900],
  recuperar: [4, 3600],
} as const;

/** En Vercel la pone la plataforma: quien llama no puede falsearla. */
const origen = (req: Request) => req.headers.get("x-real-ip") ?? "local";

export function permitido(base: Base, env: Entorno, que: keyof typeof REGLAS, req: Request, extra = "") {
  const [p_max, p_segundos] = REGLAS[que];
  const huella = createHmac("sha256", env.SUPABASE_SECRET_KEY ?? "").update(`${origen(req)}|${extra.toLowerCase()}`).digest("base64url");
  return base.web<boolean>("web_limite", { p_clave: `${que}:${huella}`, p_max, p_segundos });
}
