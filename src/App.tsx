import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Catalogo } from "./components/Catalogo";
import { Cotizador } from "./components/Cotizador";
import { FondoCubos } from "./components/FondoCubos";
import { Cabecera, Pie } from "./components/Marco";
import { Proceso } from "./components/Proceso";
import { Portada, Trabajos } from "./components/Secciones";
import { Seguimiento } from "./components/Seguimiento";
import { Servicios } from "./components/Servicios";
import { useCatalogo } from "./lib/catalogo";
import { elegir, type Seleccion } from "./lib/pasos";
import { solicitable } from "../shared/catalogo";

function Inicio() {
  const { catalogo, fase, reintentar } = useCatalogo();
  const [seleccion, setSeleccion] = useState<Seleccion>({ servicio: "personalizada", ...elegir() });
  const [cantidad, setCantidad] = useState("1");
  // Cambia cada vez que se pulsa «Cotizar» fuera del formulario: lo lleva al paso 2.
  const [llegada, setLlegada] = useState(0);
  // Al llegar con /#seccion desde otra página, el ancla aún no existía cuando
  // el navegador intentó saltar. Se repite con el catálogo, que cambia de alto.
  const movida = useRef(false);
  useEffect(() => {
    if (location.hash && !movida.current) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    const mover = () => void (movida.current = true);
    const gestos = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    for (const g of gestos) addEventListener(g, mover, { once: true, passive: true });
    return () => gestos.forEach((g) => removeEventListener(g, mover));
  }, [fase]);
  // Un producto propuesto desde el principio, por si se elige ese servicio.
  useEffect(() => {
    setSeleccion((s) => (s.productoId ? s : { ...s, ...elegir(catalogo.productos.find(solicitable), catalogo.colores) }));
  }, [catalogo]);
  const cotizar = (cambio: Partial<Seleccion>) => {
    setSeleccion((s) => ({ ...s, ...cambio }));
    setLlegada((n) => n + 1);
  };
  return (
    <>
      <Portada />
      <Servicios alCotizar={(servicio) => cotizar({ servicio })} />
      <Catalogo
        catalogo={catalogo}
        fase={fase}
        reintentar={reintentar}
        alCotizar={(p, configuracion, cuantas) => {
          setCantidad(cuantas);
          cotizar({ servicio: "producto", productoId: p.id, configuracion });
        }}
      />
      <Trabajos />
      <Proceso />
      <Cotizador catalogo={catalogo} fase={fase} reintentar={reintentar} cantidad={cantidad} seleccion={seleccion} alElegir={setSeleccion} llegada={llegada} />
    </>
  );
}

// Se descarga solo al entrar en /panel: el público no recibe este código.
const Panel = lazy(() => import("./panel/Panel"));

export function App() {
  const ruta = location.pathname.replace(/\/+$/, "") || "/";
  if (ruta === "/panel" || ruta.startsWith("/panel/"))
    return (
      <Suspense fallback={<p className="cargando-panel">Abriendo el panel…</p>}>
        <Panel />
      </Suspense>
    );
  return (
    <>
      <FondoCubos />
      <Cabecera />
      <main id="contenido">
        {ruta === "/" ? (
          <Inicio />
        ) : ruta === "/cotizacion" ? (
          <Seguimiento />
        ) : (
          <section className="ancho seguimiento">
            <h1>Esta página no existe</h1>
            <p>
              Vuelve al <a href="/">inicio</a> o <a href="/#cotizar">cotiza tu pieza</a>.
            </p>
          </section>
        )}
      </main>
      <Pie />
    </>
  );
}
