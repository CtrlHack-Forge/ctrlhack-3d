// Sirve /api dentro de `npm run dev` y `npm run preview`, sin otro proceso.
// Con SUPABASE_URL y SUPABASE_SECRET_KEY en .env.local usa Supabase; si no, disco.
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { loadEnv, type Connect, type Plugin } from "vite";
import { catalogoFijo, manejarCatalogo } from "./catalogo.js";
import { manejarCotizaciones } from "./cotizaciones.js";
import { CATALOGO_PRUEBA } from "./datos/prueba.js";
import { catalogoSupabase } from "./stores/catalogo-supabase.js";
import { almacenLocal } from "./stores/local.js";
import { almacenSupabase } from "./stores/supabase.js";

export function apiLocal(): Plugin {
  let middleware: Connect.NextHandleFunction;
  return {
    name: "ctrlhack3d-api-local",
    configResolved(config) {
      // `--mode prueba`: catálogo ficticio y disco, nunca la base real
      const prueba = config.mode === "prueba";
      const env = prueba ? {} : loadEnv(config.mode, config.root, "SUPABASE_");
      const supabase = almacenSupabase(env);
      const catalogo = catalogoSupabase(env) ?? catalogoFijo(prueba ? CATALOGO_PRUEBA : undefined);
      const local = almacenLocal(path.join(config.root, ".data", "cotizaciones"));
      config.logger.info(`  API de cotizaciones → ${supabase ? "Supabase" : ".data/cotizaciones (solo en este equipo)"}`);
      middleware = async (req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        if (!url.pathname.startsWith("/api/")) return next();
        try {
          const pedido = await aRequest(req, url);
          let r = new Response(null, { status: 404 });
          if (url.pathname === "/api/cotizaciones") r = await manejarCotizaciones(pedido, supabase ?? local.almacen, catalogo);
          else if (url.pathname === "/api/catalogo") r = await manejarCatalogo(pedido, catalogo);
          else if (!supabase && url.pathname.startsWith("/api/archivos/"))
            r = await local.recibirArchivo(decodeURIComponent(url.pathname.slice("/api/archivos/".length)), pedido);
          await responder(res, r);
        } catch (e) {
          next(e);
        }
      };
    },
    configureServer: (s) => void s.middlewares.use((q, r, n) => middleware(q, r, n)),
    configurePreviewServer: (s) => void s.middlewares.use((q, r, n) => middleware(q, r, n)),
  };
}

async function aRequest(req: IncomingMessage, url: URL) {
  const trozos: Buffer[] = [];
  for await (const t of req) trozos.push(t as Buffer);
  const conCuerpo = req.method !== "GET" && req.method !== "HEAD";
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  return new Request(url, { method: req.method, headers, body: conCuerpo ? new Uint8Array(Buffer.concat(trozos)) : undefined });
}

async function responder(res: ServerResponse, r: Response) {
  res.statusCode = r.status;
  r.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(Buffer.from(await r.arrayBuffer()));
}
