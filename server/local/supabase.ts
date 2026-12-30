// Supabase de bolsillo para desarrollar y probar SIN proyecto real: PostgreSQL
// embebido con las migraciones de verdad y las pocas rutas HTTP que usamos.
// No sustituye probar contra Supabase, y nunca se despliega.
import { PGlite } from "@electric-sql/pglite";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { aRequest, responder } from "./puente.js";

const PUBLICA = "sb_publishable_local";

export interface SupabaseLocal {
  env: { SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string; SUPABASE_SECRET_KEY: string };
  db: PGlite;
  /** Correos que un proyecto real habría enviado. */
  correos: { para: string; enlace: string }[];
  cerrar(): Promise<void>;
}

const responde = (cuerpo: unknown, status = 200) => Response.json(cuerpo, { status });
const huella = (s: string) => createHash("sha256").update(s).digest("hex");

export async function abrirSupabaseLocal(op: { raiz: string; datos?: string; alEnviar?: (para: string, enlace: string) => void }): Promise<SupabaseLocal> {
  if (op.datos) await mkdir(op.datos, { recursive: true });
  const db = new PGlite(op.datos ? path.join(op.datos, "pg") : undefined);
  if (!(await db.query("select 1 from pg_namespace where nspname = 'local'")).rows.length) await db.exec(await readFile(path.join(op.raiz, "server/local/base.sql"), "utf8"));
  const carpeta = path.join(op.raiz, "supabase/migrations");
  for (const nombre of (await readdir(carpeta)).sort()) {
    const sql = await readFile(path.join(carpeta, nombre), "utf8");
    const [hecha] = (await db.query<{ huella: string }>("select huella from local.migraciones where nombre = $1", [nombre])).rows;
    if (hecha && hecha.huella !== huella(sql)) throw new Error(`La migración ${nombre} cambió después de aplicarse en tu base local. Borra ${op.datos} para empezar de nuevo.`);
    if (hecha) continue;
    await db.transaction(async (t) => {
      await t.exec(sql);
      await t.query("insert into local.migraciones values ($1, $2)", [nombre, huella(sql)]);
    });
  }

  // las claves cambian en cada arranque: no hay ninguna fija que se pueda filtrar
  const secreta = `sb_secret_${randomBytes(18).toString("hex")}`;
  const firma = (t: string) => createHmac("sha256", secreta).update(t).digest("base64url");
  const sellar = (d: object) => ((t) => `${t}.${firma(t)}`)(Buffer.from(JSON.stringify(d)).toString("base64url"));
  const abrir = (t: string): Record<string, string | number> | null => {
    const [cuerpo, sello = ""] = t.split(".");
    const buena = Buffer.from(firma(cuerpo));
    if (buena.length !== sello.length || !timingSafeEqual(buena, Buffer.from(sello))) return null;
    const d = JSON.parse(Buffer.from(cuerpo, "base64url").toString());
    return d.exp > Date.now() / 1000 ? d : null;
  };
  const en = (segundos: number) => Math.floor(Date.now() / 1000) + segundos;
  const revocadas = new Set<string>();
  const enlaces = new Map<string, { id: string; tipo: string }>();
  const memoria = new Map<string, Buffer>();
  const correos: SupabaseLocal["correos"] = [];

  const sesion = (id: string, familia = randomBytes(8).toString("hex")) => ({
    access_token: sellar({ sub: id, role: "authenticated", aal: "aal1", familia, exp: en(3600) }),
    refresh_token: sellar({ sub: id, familia, tipo: "refresh", exp: en(7 * 86400) }),
    expires_in: 3600,
    user: { id },
  });
  const claveCifrada = (clave: string, sal = randomBytes(8).toString("hex")) => `${sal}:${scryptSync(clave, sal, 32).toString("hex")}`;
  const claveBuena = (clave: string, guardada: string | null) => !!guardada && claveCifrada(clave, guardada.split(":")[0]) === guardada;
  const usuario = async (email: string) => (await db.query<{ id: string; clave: string | null }>("select id, clave from auth.users where email = $1", [email.toLowerCase()])).rows[0];

  const disco = (ruta: string) => path.join(op.datos!, "archivos", ruta);
  const archivos = {
    leer: async (r: string) => (op.datos ? await readFile(disco(r)).catch(() => null) : (memoria.get(r) ?? null)),
    async guardar(r: string, d: Buffer) {
      if (!op.datos) return void memoria.set(r, d);
      await mkdir(path.dirname(disco(r)), { recursive: true });
      await writeFile(disco(r), d);
    },
    borrar: async (r: string) => (op.datos ? await rm(disco(r), { force: true }) : void memoria.delete(r)),
  };

  async function auth(ruta: string, url: URL, req: Request, cuerpo: Record<string, string>, bearer: string, conSecreta: boolean) {
    if (ruta === "token") {
      if (url.searchParams.get("grant_type") === "password") {
        const u = await usuario(cuerpo.email ?? "");
        return u && claveBuena(cuerpo.password ?? "", u.clave) ? responde(sesion(u.id)) : responde({ error_code: "invalid_credentials" }, 400);
      }
      const d = abrir(cuerpo.refresh_token ?? "");
      if (!d || d.tipo !== "refresh" || revocadas.has(String(d.familia))) return responde({ error_code: "refresh_token_not_found" }, 400);
      return responde(sesion(String(d.sub), String(d.familia)));
    }
    if (ruta === "verify") {
      const e = enlaces.get(cuerpo.token_hash ?? "");
      if (!e || e.tipo !== cuerpo.type) return responde({ error_code: "otp_expired" }, 403);
      enlaces.delete(cuerpo.token_hash); // de un solo uso
      return responde(sesion(e.id));
    }
    if (ruta === "recover") {
      const u = await usuario(cuerpo.email ?? "");
      if (u) {
        const s = sesion(u.id);
        const destino = url.searchParams.get("redirect_to") ?? "";
        const enlace = `${destino}#access_token=${s.access_token}&refresh_token=${s.refresh_token}&type=recovery`;
        correos.push({ para: cuerpo.email, enlace });
        op.alEnviar?.(cuerpo.email, enlace);
      }
      return responde({});
    }
    if (ruta === "admin/generate_link") {
      if (!conSecreta) return responde({ error_code: "no_authorization" }, 401);
      let u = await usuario(cuerpo.email);
      if (cuerpo.type === "invite") {
        if (u?.clave) return responde({ error_code: "email_exists" }, 422);
        u ??= (await db.query<{ id: string; clave: null }>("insert into auth.users (email) values ($1) returning id, clave", [cuerpo.email.toLowerCase()])).rows[0];
      } else if (!u) return responde({ error_code: "user_not_found" }, 404);
      const token = randomBytes(28).toString("hex");
      enlaces.set(token, { id: u.id, tipo: cuerpo.type });
      return responde({ id: u.id, email: cuerpo.email, hashed_token: token, verification_type: cuerpo.type });
    }
    const d = abrir(bearer);
    if (!d || d.role !== "authenticated" || revocadas.has(String(d.familia))) return responde({ error_code: "bad_jwt" }, 403);
    if (ruta === "logout") {
      revocadas.add(String(d.familia));
      return new Response(null, { status: 204 });
    }
    if (ruta === "user" && req.method === "PUT") {
      if ((cuerpo.password ?? "").length < 6) return responde({ error_code: "weak_password" }, 422);
      await db.query("update auth.users set clave = $1 where id = $2", [claveCifrada(cuerpo.password), d.sub]);
      return responde({ id: d.sub });
    }
    return responde({ error_code: "not_found" }, 404);
  }

  async function rpc(fn: string, cuerpo: Record<string, unknown>, bearer: string, conSecreta: boolean) {
    if (!/^\w+$/.test(fn)) return responde({ code: "PGRST202" }, 404);
    const d = bearer ? abrir(bearer) : null;
    if (bearer && !d) return responde({ code: "PGRST301", message: "JWT expired" }, 401);
    const rol = d ? "authenticated" : conSecreta ? "service_role" : "anon";
    const nombres = Object.keys(cuerpo);
    if (nombres.some((n) => !/^\w+$/.test(n))) return responde({ code: "PGRST202" }, 404);
    const valores = nombres.map((n) => (cuerpo[n] !== null && typeof cuerpo[n] === "object" && !Array.isArray(cuerpo[n]) ? JSON.stringify(cuerpo[n]) : cuerpo[n]));
    try {
      const r = await db.transaction(async (t) => {
        await t.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(d ?? { role: rol })]);
        await t.exec(`set local role ${rol}`);
        const tipos = (await t.query<{ n: string; t: string }>(
          "select unnest(proargnames) as n, format_type(unnest(proargtypes::oid[]), null) as t from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace", [fn])).rows;
        const marca = (n: string, i: number) => `${n} => $${i + 1}::${tipos.find((x) => x.n === n)?.t ?? "text"}`;
        const listos = valores.map((v, i) => (Array.isArray(v) && tipos.find((x) => x.n === nombres[i])?.t === "jsonb" ? JSON.stringify(v) : v));
        return await t.query<{ r: unknown }>(`select public.${fn}(${nombres.map(marca).join(", ")}) as r`, listos);
      });
      return responde(r.rows[0]?.r ?? null);
    } catch (e) {
      const { code = "XX000", message } = e as { code?: string; message: string };
      const status = code === "42501" ? 403 : code === "23505" || code === "23503" ? 409 : code === "42883" ? 404 : /^(P0001|22|23)/.test(code) ? 400 : 500;
      return responde({ code, message }, status);
    }
  }

  async function storage(ruta: string, url: URL, req: Request, conSecreta: boolean) {
    const m = /^object\/(upload\/sign|sign|public)?\/?([\w-]+)(?:\/(.+))?$/.exec(ruta);
    if (!m) return new Response(null, { status: 404 });
    const [, tipo, bucket, resto = ""] = m;
    const lugar = `${bucket}/${decodeURIComponent(resto)}`;
    if (lugar.includes("..")) return new Response(null, { status: 400 });
    const [b] = (await db.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] | null }>("select * from storage.buckets where id = $1", [bucket])).rows;
    if (!b) return new Response(null, { status: 404 });
    const vale = (para: string) => ((d) => d?.para === para && d.lugar === lugar)(abrir(url.searchParams.get("token") ?? ""));
    const entregar = async () => {
      const datos = await archivos.leer(lugar);
      if (!datos) return new Response(null, { status: 404 });
      const ext = path.extname(lugar).slice(1);
      const headers: Record<string, string> = { "Content-Type": ({ webp: "image/webp", png: "image/png", jpg: "image/jpeg" } as Record<string, string>)[ext] ?? "application/octet-stream", "Access-Control-Allow-Origin": "*" };
      const nombre = url.searchParams.get("download");
      if (nombre !== null) headers["Content-Disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(nombre)}`;
      const rango = /^bytes=0-(\d+)$/.exec(req.headers.get("range") ?? "");
      if (!rango) return new Response(new Uint8Array(datos), { headers });
      const trozo = datos.subarray(0, Number(rango[1]) + 1);
      return new Response(new Uint8Array(trozo), { status: 206, headers: { ...headers, "Content-Range": `bytes 0-${trozo.length - 1}/${datos.length}` } });
    };
    if (tipo === "upload/sign" && req.method === "PUT") {
      if (!vale("subir")) return responde({ error: "InvalidSignature" }, 400);
      const datos = Buffer.from(await req.arrayBuffer());
      if (datos.length > Number(b.file_size_limit)) return responde({ error: "Payload too large" }, 413);
      if (b.allowed_mime_types && !b.allowed_mime_types.includes(req.headers.get("content-type") ?? "")) return responde({ error: "invalid_mime_type" }, 415);
      if (await archivos.leer(lugar)) return responde({ error: "Duplicate" }, 409);
      await archivos.guardar(lugar, datos);
      return responde({ Key: lugar });
    }
    if (tipo === "sign" && req.method === "GET") return vale("bajar") ? entregar() : responde({ error: "InvalidJWT" }, 400);
    if (tipo === "public") return b.public ? entregar() : new Response(null, { status: 400 });
    if (!conSecreta) return new Response(null, { status: 400 });
    if (tipo === "upload/sign") return responde({ url: `/object/upload/sign/${lugar}?token=${sellar({ para: "subir", lugar, exp: en(7200) })}` });
    if (tipo === "sign") return responde({ signedURL: `/object/sign/${lugar}?token=${sellar({ para: "bajar", lugar, exp: en(((await req.json()) as { expiresIn: number }).expiresIn) })}` });
    if (req.method === "DELETE") {
      for (const r of ((await req.json()) as { prefixes: string[] }).prefixes) await archivos.borrar(`${bucket}/${r}`);
      return responde([]);
    }
    return entregar();
  }

  async function atender(req: Request, url: URL): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, PUT, POST", "Access-Control-Allow-Headers": "content-type" } });
    const clave = req.headers.get("apikey");
    const conSecreta = clave === secreta;
    const bearer = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
    if (url.pathname.startsWith("/storage/v1/")) {
      const r = await storage(url.pathname.slice(12), url, req, conSecreta);
      r.headers.set("Access-Control-Allow-Origin", "*");
      return r;
    }
    if (!conSecreta && clave !== PUBLICA) return responde({ message: "No API key found" }, 401);
    const cuerpo = JSON.parse((await req.text()) || "{}");
    if (url.pathname.startsWith("/auth/v1/")) return auth(url.pathname.slice(9), url, req, cuerpo, bearer, conSecreta);
    if (url.pathname.startsWith("/rest/v1/rpc/")) return rpc(url.pathname.slice(13), cuerpo, bearer, conSecreta);
    return responde({}, 404);
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      await responder(res, await atender(await aRequest(req, url), url));
    } catch (e) {
      console.error("[supabase local]", e);
      res.writeHead(500).end();
    }
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return {
    env: { SUPABASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, SUPABASE_PUBLISHABLE_KEY: PUBLICA, SUPABASE_SECRET_KEY: secreta },
    db,
    correos,
    async cerrar() {
      server.closeAllConnections();
      await new Promise((ok) => server.close(ok));
      await db.close();
    },
  };
}
