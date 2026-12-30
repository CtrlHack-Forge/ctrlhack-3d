import { useEffect, useState, type FormEvent } from "react";
import { formatoDias, formatoPrecio } from "../../shared/catalogo";
import { ESTADOS, type Seguimiento as Datos } from "../../shared/cotizacion";
import { ErrorApi, consultarCotizacion, leerGuardadas, responderCotizacion, type Fallo } from "../lib/api";
import { ResumenPrecio } from "./Precio";
import { BotonWhatsApp } from "./WhatsApp";

const FALLOS: Record<Fallo, string> = {
  no_encontrada: "No encontramos esta cotización. Revisa que el enlace esté completo.",
  no_configurado: "El seguimiento todavía no está activo en esta página.",
  red: "No pudimos conectarnos. Revisa tu conexión y recarga la página.",
  demasiadas: "Hiciste muchas consultas seguidas. Espera un rato y recarga la página.",
  ya_respondida: "Ya recibimos una respuesta. Recarga la página para ver cómo va.",
  servidor: "Hubo un problema de nuestro lado. Inténtalo en unos minutos.",
};

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-BO", { day: "numeric", month: "long", year: "numeric" });

/** Fecha sin hora (AAAA-MM-DD): se lee como día local, no como medianoche UTC. */
const dia = (f: string) => fecha(`${f}T12:00:00`);

/** Qué significa cada estado para quien espera su pieza. */
const EXPLICA: Record<Datos["estado"], string> = {
  recibida: "Tenemos tu solicitud. Pronto empezamos a revisarla.",
  en_revision: "Estamos revisando los detalles para darte un precio.",
  requiere_info: "Necesitamos un dato más para continuar.",
  cotizada: "Ya tienes tu precio. Si te sirve, coordinemos.",
  aceptada: "Aceptaste la propuesta. Seguimos en contacto contigo.",
  rechazada: "Registramos que no vas a continuar. Puedes pedir otra cuando quieras.",
  vencida: "El plazo de la propuesta terminó. Escríbenos y la actualizamos.",
  cancelada: "Esta solicitud se cerró.",
};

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

  const { propuesta } = datos;
  const vigente = propuesta && (datos.estado === "cotizada" || datos.estado === "aceptada");
  return (
    <section className="ancho seguimiento">
      <p className="recibo-codigo">{datos.codigo}</p>
      <h1>{ESTADOS[datos.estado] ?? datos.estado}</h1>
      <p>{EXPLICA[datos.estado]}</p>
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
      {(datos.notas.length > 0 || datos.estado === "requiere_info") && (
        <div className="mensajes">
          <h2>Mensajes</h2>
          <ul>
            {datos.notas.map((n) => (
              <li key={n.en} className={n.deCliente ? "propio" : ""}>
                <span>
                  {n.deCliente ? "Tú" : "CtrlHack 3D"}, {fecha(n.en)}
                </span>
                <p>{n.texto}</p>
              </li>
            ))}
          </ul>
          {datos.estado === "requiere_info" && <Responder token={token} alResponder={setDatos} />}
        </div>
      )}
      <div className="ticket">
        {propuesta ? (
          <>
            <p className="precio-tipo">{vigente ? "Nuestra cotización" : "Propuesta anterior"}</p>
            <p className="precio-monto">{formatoPrecio(propuesta.monto)}</p>
            <p>
              {datos.estado === "vencida" ? "Venció el" : "Válida hasta el"} {dia(propuesta.vigenteHasta)}.{propuesta.dias && ` Fabricación en unos ${formatoDias(propuesta.dias)}.`}
            </p>
            {propuesta.mensaje && <p className="texto-libre">{propuesta.mensaje}</p>}
          </>
        ) : (
          <ResumenPrecio precio={datos.precio} />
        )}
        {vigente && datos.instrucciones && <p className="texto-libre">{datos.instrucciones}</p>}
        <BotonWhatsApp
          className="btn"
          mensaje={
            vigente
              ? `Hola, CtrlHack 3D. Quiero continuar con la cotización ${datos.codigo} (${formatoPrecio(propuesta.monto)}).`
              : `Hola, CtrlHack 3D. Tengo una consulta sobre la solicitud ${datos.codigo}.`
          }
        >
          {vigente ? "Coordinar la compra por WhatsApp" : "Consultar por WhatsApp"}
        </BotonWhatsApp>
      </div>
    </section>
  );
}

function Responder({ token, alResponder }: { token: string; alResponder: (d: Datos) => void }) {
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    if (!texto.trim()) return setError("Escribe tu respuesta.");
    setEnviando(true);
    setError("");
    try {
      alResponder(await responderCotizacion(token, texto));
    } catch (err) {
      const tipo = err instanceof ErrorApi ? err.tipo : "servidor";
      setError(tipo === "ya_respondida" ? FALLOS.ya_respondida : "Tu respuesta no se envió. Revisa tu conexión y vuelve a intentarlo; el texto sigue aquí.");
      setEnviando(false);
    }
  };
  return (
    <form onSubmit={enviar} noValidate>
      <div className="campo">
        <label className="campo-etiqueta" htmlFor="respuesta">
          Tu respuesta
        </label>
        <textarea id="respuesta" rows={4} maxLength={3000} value={texto} aria-invalid={!!error} aria-describedby={error ? "respuesta-error" : undefined} onChange={(e) => setTexto(e.target.value)} />
        {error && (
          <span id="respuesta-error" className="campo-error" role="alert">
            {error}
          </span>
        )}
      </div>
      <button className="btn" aria-disabled={enviando}>
        {enviando ? "Enviando…" : "Enviar respuesta"}
      </button>
    </form>
  );
}
