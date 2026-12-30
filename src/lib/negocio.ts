import { useSyncExternalStore } from "react";
import type { Negocio } from "../../shared/panel";
import { CORREO, WHATSAPP } from "../config";

type Contacto = Pick<Negocio, "whatsapp" | "correo" | "ubicacion" | "horario" | "redes">;
let actual: Contacto = { whatsapp: WHATSAPP, correo: CORREO, ubicacion: "", horario: "", redes: {} };
const oyentes = new Set<() => void>();
let pedido = false;

/** Si falla, se quedan los datos por defecto: la página nunca muestra un error por esto. */
async function pedir() {
  try {
    const r = await fetch("/api/negocio", { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return;
    const n = (await r.json()) as Partial<Negocio>;
    actual = { whatsapp: n.whatsapp || WHATSAPP, correo: n.correo || CORREO, ubicacion: n.ubicacion ?? "", horario: n.horario ?? "", redes: n.redes ?? {} };
    oyentes.forEach((f) => f());
  } catch (e) {
    console.warn("negocio", e);
  }
}
const suscribir = (f: () => void) => {
  oyentes.add(f);
  if (!pedido) {
    pedido = true;
    void pedir();
  }
  return () => void oyentes.delete(f);
};

/** Contacto y redes del negocio. Se piden una vez por visita. */
export const useNegocio = () => useSyncExternalStore(suscribir, () => actual);

export const enlaceWhatsApp = (numero: string, mensaje: string) => (numero ? `https://wa.me/${numero}?text=${encodeURIComponent(mensaje)}` : null);
