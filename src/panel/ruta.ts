import { useEffect, useState, useSyncExternalStore, type MouseEvent } from "react";

const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());
/** Hay cambios sin guardar en pantalla. */
let sucio = false;
const PREGUNTA = "Hay cambios sin guardar. ¿Salir y perderlos?";

export function ir(destino: string, op: { reemplazar?: boolean; forzar?: boolean; aviso?: string } = {}) {
  if (sucio && !op.forzar && !confirm(PREGUNTA)) return;
  sucio = false;
  history[op.reemplazar ? "replaceState" : "pushState"](op.aviso ? { aviso: op.aviso } : null, "", destino);
  avisar();
  scrollTo(0, 0);
}
/** Mensaje que dejó la pantalla anterior, por ejemplo «Guardado». Se muestra una vez. */
export function useAvisoAlLlegar() {
  const [aviso] = useState(() => (history.state as { aviso?: string } | null)?.aviso ?? "");
  useEffect(() => {
    if (aviso) history.replaceState(null, "", location.href);
  }, [aviso]);
  return aviso;
}
let anterior = location.href;
const alVolver = () => {
  if (sucio && location.href !== anterior) {
    if (!confirm(PREGUNTA)) return history.pushState(null, "", anterior);
    sucio = false;
  }
  avisar();
};
export const useRuta = () =>
  useSyncExternalStore(
    (f) => {
      if (!oyentes.size) addEventListener("popstate", alVolver);
      oyentes.add(f);
      return () => {
        oyentes.delete(f);
        if (!oyentes.size) removeEventListener("popstate", alVolver);
      };
    },
    () => {
      if (!sucio) anterior = location.href;
      return location.pathname.replace(/\/+$/, "") + location.search;
    },
  );

/** Avisa antes de cerrar o cambiar de pantalla con cambios pendientes. */
export function useSinGuardar(hay: boolean) {
  useEffect(() => {
    sucio = hay;
    if (!hay) return;
    const parar = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", parar);
    return () => {
      sucio = false;
      removeEventListener("beforeunload", parar);
    };
  }, [hay]);
}

/** Para <a>: navega sin recargar, y respeta «abrir en otra pestaña». */
export const enlace = (href: string) => ({
  href,
  onClick: (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    ir(href);
  },
});
