// Sirve /api dentro de `npm run dev` y `npm run preview`, sin otro proceso.
// Con las claves de Supabase en .env.local usa ese proyecto; si no, una base
// local en .data/base con las mismas migraciones.
import path from "node:path";
import { loadEnv, type Connect, type Plugin } from "vite";
import { manejarAdmin } from "./admin.js";
import { catalogoDe, manejarCatalogo, manejarNegocio } from "./catalogo.js";
import { manejarCotizaciones } from "./cotizaciones.js";
import { CATALOGO_PRUEBA } from "./datos/prueba.js";
import { aRequest, responder } from "./local/puente.js";
import { conectar } from "./supabase.js";

export function apiLocal(): Plugin {
  let middleware: Connect.NextHandleFunction;
  return {
    name: "ctrlhack3d-api-local",
    configResolved(config) {
      // `--mode prueba`: catálogo ficticio y base en memoria, nunca la real
      const prueba = config.mode === "prueba";
      const real = prueba ? {} : loadEnv(config.mode, config.root, "SUPABASE_");
      const abrir = async (origen: string) => {
        const base = conectar(real);
        if (base) return { base, env: real };
        const { abrirSupabaseLocal } = await import("./local/supabase.js");
        const local = await abrirSupabaseLocal({
          raiz: config.root,
          datos: prueba ? undefined : path.join(config.root, ".data", "base"),
          alEnviar: (para, enlace) => config.logger.info(`\n  Correo que se enviaría a ${para}:\n  ${enlace}\n`),
        });
        await (await import("./local/equipo.js")).anunciarPrimerAcceso(local, origen, config.logger.info);
        return { base: conectar(local.env)!, env: local.env };
      };
      let listo: ReturnType<typeof abrir> | undefined;
      config.logger.info(`  Datos → ${conectar(real) ? "tu proyecto de Supabase" : prueba ? "memoria, ficticios" : ".data/base (solo en este equipo)"}`);
      middleware = async (req, res, next) => {
        const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
        if (!url.pathname.startsWith("/api/")) return next();
        try {
          const pedido = await aRequest(req, url);
          const { base, env } = await (listo ??= abrir(url.origin));
          const fuente = catalogoDe(base, prueba ? CATALOGO_PRUEBA : undefined);
          let r = new Response(null, { status: 404 });
          if (url.pathname === "/api/cotizaciones") r = await manejarCotizaciones(pedido, { base, fuente, env });
          else if (url.pathname === "/api/catalogo") r = await manejarCatalogo(pedido, fuente, base);
          else if (url.pathname === "/api/negocio") r = await manejarNegocio(pedido, base);
          else if (url.pathname === "/api/admin") r = await manejarAdmin(pedido, base, env);
          await responder(res, r);
        } catch (e) {
          next(e);
        }
      };
    },
    configureServer(s) {
      s.middlewares.use((q, r, n) => middleware(q, r, n));
    },
    configurePreviewServer: (s) => void s.middlewares.use((q, r, n) => middleware(q, r, n)),
  };
}
