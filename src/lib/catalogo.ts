import { useEffect, useState } from "react";
import { CATALOGO_VACIO, type Catalogo } from "../../shared/catalogo";

export type FaseCatalogo = "cargando" | "listo" | "fallo";

async function pedir(): Promise<Catalogo> {
  const r = await fetch("/api/catalogo", { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`catálogo: ${r.status}`);
  const c = (await r.json()) as Catalogo;
  if (!Array.isArray(c.productos)) throw new Error("catálogo: respuesta inesperada");
  return c;
}

export function useCatalogo() {
  const [catalogo, setCatalogo] = useState<Catalogo>(CATALOGO_VACIO);
  const [fase, setFase] = useState<FaseCatalogo>("cargando");
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vigente = true;
    pedir().then(
      (c) => {
        if (!vigente) return;
        setCatalogo(c);
        setFase("listo");
      },
      (e) => {
        console.warn(e);
        if (vigente) setFase("fallo");
      },
    );
    return () => {
      vigente = false;
    };
  }, [intento]);
  const reintentar = () => {
    setFase("cargando");
    setIntento((n) => n + 1);
  };
  return { catalogo, fase, reintentar };
}
