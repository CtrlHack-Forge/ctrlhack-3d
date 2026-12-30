import { useEffect, useState } from "react";
import { formatoPrecio } from "../../shared/catalogo";
import { ESTADOS, type Seguimiento as Datos } from "../../shared/cotizacion";
import { ErrorApi, consultarCotizacion, leerGuardadas, type Fallo } from "../lib/api";
import { ResumenPrecio } from "./Precio";
import { BotonWhatsApp } from "./WhatsApp";

const FALLOS: Record<Fallo, string> = {
  no_encontrada: "No encontramos esta cotización. Revisa que el enlace esté completo.",
  no_configurado: "El seguimiento todavía no está activo en esta página.",
  red: "No pudimos conectarnos. Revisa tu conexión y recarga la página.",
  servidor: "Hubo un problema de nuestro lado. Inténtalo en unos minutos.",
};

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-BO", { day: "numeric", month: "long", year: "numeric" });

export function Seguimiento() {
  // El token va tras «#»: los navegadores no lo envían en la dirección al servidor.
  const [token, setToken] = useState(() => location.hash.slice(1));
  const [datos, setDatos] = useState<Datos | null>(null);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [guardadas] = useState(leerGuardadas);

  useEffect(() => {
    document.title = "Tu cotización | CtrlHack 3D";
    const cambio = () => setToken(location.hash.slice(1));
    window.addEventListener("hashchange", cambio);
    return () => window.removeEventListener("hashchange", cambio);
  }, []);

  useEffect(() => {
    let vigente = true;
    setDatos(null);
    setFallo(null);
    if (!token) return;
    consultarCotizacion(token).then(
      (d) => vigente && setDatos(d),
      (e) => vigente && setFallo(e instanceof ErrorApi ? e.tipo : "servidor"),
    );
    return () => {
      vigente = false;
    };
  }, [token]);

  if (!token)
    return (
      <section className="ancho seguimiento">
        <h1>Mis cotizaciones</h1>
        {guardadas.length ? (
          <>
            <p>Las que pediste desde este dispositivo.</p>
            <ul className="guardadas">
              {guardadas.map((g) => (
                <li key={g.codigo}>
                  <a href={`#${g.token}`}>
                    <strong>{g.codigo}</strong>
                    <span>{fecha(g.fecha)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>
            Aquí verás las cotizaciones que pidas desde este dispositivo. <a href="/#cotizar">Pide la primera</a>.
          </p>
        )}
      </section>
    );

  if (fallo)
    return (
      <section className="ancho seguimiento" role="alert">
        <h1>No pudimos abrirla</h1>
        <p>{FALLOS[fallo]}</p>
      </section>
    );
  if (!datos)
    return (
      <section className="ancho seguimiento" role="status">
        <p>Buscando tu cotización…</p>
      </section>
    );

  const { oferta } = datos;
  return (
    <section className="ancho seguimiento">
      <p className="recibo-codigo">{datos.codigo}</p>
      <h1>{ESTADOS[datos.estado] ?? datos.estado}</h1>
      <p>
        {datos.producto || datos.servicio}, {datos.cantidad} {datos.cantidad === 1 ? "unidad" : "unidades"}. Pedida el {fecha(datos.creado)}.
      </p>
      {datos.detalle.length > 0 && (
        <dl className="ficha-tecnica">
          {datos.detalle.map((d) => (
            <div key={d.etiqueta}>
              <dt>{d.etiqueta}</dt>
              <dd>{d.valor}</dd>
            </div>
          ))}
        </dl>
      )}
      {datos.descripcion && <blockquote>{datos.descripcion}</blockquote>}
      <div className="ticket">
        {oferta ? (
          <>
            <p className="precio-tipo">Nuestra cotización</p>
            {oferta.monto != null && <p className="precio-monto">{formatoPrecio(oferta.monto)}</p>}
            {oferta.mensaje && <p>{oferta.mensaje}</p>}
          </>
        ) : (
          <ResumenPrecio precio={datos.precio} />
        )}
        <BotonWhatsApp
          className="btn"
          mensaje={
            oferta?.monto != null
              ? `Hola, CtrlHack 3D. Quiero continuar con la cotización ${datos.codigo} (${formatoPrecio(oferta.monto)}).`
              : `Hola, CtrlHack 3D. Tengo una consulta sobre la solicitud ${datos.codigo}.`
          }
        >
          {oferta?.monto != null ? "Coordinar la compra por WhatsApp" : "Consultar por WhatsApp"}
        </BotonWhatsApp>
      </div>
    </section>
  );
}
