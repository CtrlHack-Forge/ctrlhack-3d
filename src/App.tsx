import { useEffect, useState } from "react";
import { Cotizador, type Seleccion } from "./components/Cotizador";
import { Cabecera, Pie } from "./components/Marco";
import { Catalogo, Portada, Proceso, Servicios, Trabajos } from "./components/Secciones";
import { Seguimiento } from "./components/Seguimiento";
import { PRODUCTOS } from "../shared/catalogo";

function Inicio() {
  const [seleccion, setSeleccion] = useState<Seleccion>({ servicio: "personalizada", productoId: PRODUCTOS[0]?.id ?? "" });
  // Al llegar con /#seccion desde otra página, el ancla aún no existía cuando
  // el navegador intentó saltar.
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  const cotizar = (servicio: Seleccion["servicio"], productoId?: string) =>
    setSeleccion((s) => ({ servicio, productoId: productoId ?? s.productoId }));
  return (
    <>
      <Portada />
      <Servicios alCotizar={cotizar} />
      <Catalogo alCotizar={cotizar} />
      <Trabajos />
      <Proceso />
      <Cotizador seleccion={seleccion} alElegir={setSeleccion} />
    </>
  );
}

export function App() {
  const ruta = location.pathname.replace(/\/+$/, "") || "/";
  return (
    <>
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
