import { useEffect, useState } from "react";
import { Catalogo } from "./components/Catalogo";
import { Cotizador, opcionesDe } from "./components/Cotizador";
import { Cabecera, Pie } from "./components/Marco";
import { Proceso } from "./components/Proceso";
import { Portada, Trabajos } from "./components/Secciones";
import { Seguimiento } from "./components/Seguimiento";
import { Servicios } from "./components/Servicios";
import type { Seleccion } from "./lib/pasos";
import { PRODUCTOS } from "../shared/catalogo";

function Inicio() {
  const [seleccion, setSeleccion] = useState<Seleccion>(() => ({ servicio: "personalizada", ...opcionesDe(PRODUCTOS[0]) }));
  // Cambia cada vez que se pulsa «Cotizar» fuera del formulario: lo lleva al paso 2.
  const [llegada, setLlegada] = useState(0);
  // Al llegar con /#seccion desde otra página, el ancla aún no existía cuando
  // el navegador intentó saltar.
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  const cotizar = (cambio: Partial<Seleccion>) => {
    setSeleccion((s) => ({ ...s, ...cambio }));
    setLlegada((n) => n + 1);
  };
  return (
    <>
      <Portada />
      <Servicios alCotizar={(servicio) => cotizar({ servicio })} />
      <Catalogo alCotizar={(p, o) => cotizar({ servicio: "producto", productoId: p.id, ...o })} />
      <Trabajos />
      <Proceso />
      <Cotizador seleccion={seleccion} alElegir={setSeleccion} llegada={llegada} />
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
