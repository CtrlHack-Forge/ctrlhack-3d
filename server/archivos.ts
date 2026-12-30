// Qué se puede subir y cómo se comprueba. La extensión la elige quien sube, así
// que después se miran los primeros bytes del archivo ya guardado.
import type { Base, Bucket } from "./supabase.js";

const MB = 1024 * 1024;
export const DESTINOS = {
  imagen: { bucket: "productos-3d", extensiones: ["webp", "jpg", "jpeg", "png"], maxMB: 5 },
  modelo: { bucket: "modelos-3d", extensiones: ["glb", "stl"], maxMB: 15 },
  interno: { bucket: "internos-3d", extensiones: ["stl", "3mf", "obj", "step", "stp", "glb", "jpg", "jpeg", "png", "webp", "pdf"], maxMB: 25 },
} as const satisfies Record<string, { bucket: Bucket; extensiones: string[]; maxMB: number }>;
export type Destino = keyof typeof DESTINOS;

export const extension = (nombre: string) => (nombre.includes(".") ? nombre.split(".").pop()!.toLowerCase() : "");

export function nombreSeguro(nombre: string) {
  const limpio = nombre.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/\.{2,}/g, ".").replace(/^[-.]+/, "");
  return limpio.slice(-80) || "archivo";
}

export function errorDeSubida(destino: Destino, nombre: string, bytes: number): string | null {
  const d = DESTINOS[destino];
  if (!(d.extensiones as readonly string[]).includes(extension(nombre))) return `Usa ${d.extensiones.join(", ")}.`;
  if (!(bytes > 0)) return "El archivo está vacío.";
  if (bytes > d.maxMB * MB) return `El archivo supera los ${d.maxMB} MB.`;
  return null;
}

/** ¿El contenido corresponde a la extensión? */
export function contenidoValido(ext: string, b: Uint8Array): boolean {
  const texto = new TextDecoder("latin1").decode(b);
  const empieza = (...v: number[]) => v.every((x, i) => b[i] === x);
  switch (ext) {
    case "png": return empieza(0x89, 0x50, 0x4e, 0x47);
    case "jpg": case "jpeg": return empieza(0xff, 0xd8, 0xff);
    case "webp": return texto.startsWith("RIFF") && texto.slice(8, 12) === "WEBP";
    case "pdf": return texto.slice(0, 64).includes("%PDF-");
    case "3mf": return empieza(0x50, 0x4b);
    case "glb": return texto.startsWith("glTF");
    case "step": case "stp": return texto.includes("ISO-10303");
    // STL binario y OBJ no tienen firma: se rechaza lo que claramente es otra cosa
    case "stl": case "obj": return b.length > 0 && !empieza(0x4d, 0x5a) && !empieza(0x50, 0x4b) && !empieza(0x7f, 0x45, 0x4c, 0x46) && !/<(!doctype|html|script|svg|\?xml|\?php)/i.test(texto) && !texto.startsWith("#!");
    default: return false;
  }
}

/** Revisa lo recién subido. Lo que no pasa se borra. */
export async function verificar(base: Base, a: { id: string; bucket: Bucket; ruta: string }, maxMB: number): Promise<"subido" | "rechazado" | "falta"> {
  const inicio = await base.archivos.inicio(a.bucket, a.ruta);
  if (!inicio) return "falta";
  const bueno = inicio.total <= maxMB * MB && contenidoValido(extension(a.ruta), inicio.bytes);
  if (!bueno) await base.archivos.borrar(a.bucket, [a.ruta]);
  await base.web("web_resolver_archivo", { p_id: a.id, p_estado: bueno ? "subido" : "rechazado", p_bytes: inicio.total });
  return bueno ? "subido" : "rechazado";
}
