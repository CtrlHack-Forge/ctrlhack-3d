// De node:http a Request/Response estándar, y al revés.
import type { IncomingMessage, ServerResponse } from "node:http";

export async function aRequest(req: IncomingMessage, url: URL) {
  const trozos: Buffer[] = [];
  for await (const t of req) trozos.push(t as Buffer);
  const conCuerpo = req.method !== "GET" && req.method !== "HEAD";
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  return new Request(url, { method: req.method, headers, body: conCuerpo ? new Uint8Array(Buffer.concat(trozos)) : undefined });
}

export async function responder(res: ServerResponse, r: Response) {
  res.statusCode = r.status;
  r.headers.forEach((v, k) => k !== "set-cookie" && res.setHeader(k, v));
  const galletas = r.headers.getSetCookie();
  if (galletas.length) res.setHeader("set-cookie", galletas);
  res.end(Buffer.from(await r.arrayBuffer()));
}
