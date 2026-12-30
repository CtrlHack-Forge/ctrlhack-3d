import { useDeferredValue, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { formatoDias, formatoMedidas, formatoPrecio, nombreServicio } from "../../shared/catalogo";
import { ESTADOS, TRANSICIONES, type Estado } from "../../shared/cotizacion";
import { validarPropuesta, type Configurable, type CotizacionPanel, type FilaCotizacion } from "../../shared/panel";
import { ResumenPrecio } from "../components/Precio";
import { ErrorPanel, descargar, mensaje, pedir, subir, useAccion, useDatos } from "./api";
import { Subir } from "./EditarProducto";
import { enlace, ir, useRuta, useSinGuardar } from "./ruta";
import { Avisos, Casilla, ChipEstado, Espera, Numero, Texto, Titulo, Vacio, Ventana, dia, fecha, fechaHora, hoyMas, peso } from "./ui";

export function Cotizaciones() {
  const ruta = useRuta();
  const pedido = new URLSearchParams(ruta.split("?")[1]).get("estado") ?? "";
  const estado = Object.hasOwn(ESTADOS, pedido) ? pedido : "";
  const [texto, setTexto] = useState("");
  const [desde, setDesde] = useState(0);
  const buscado = useDeferredValue(useRetraso(texto));
  useEffect(() => setDesde(0), [estado, buscado]);
  const r = useDatos<{ total: number; filas: FilaCotizacion[] }>("cotizaciones", { texto: buscado, estado, desde });
  const d = r.datos;
  return (
    <>
      <Titulo>Cotizaciones</Titulo>
      <div className="filtrar">
        <input type="search" aria-label="Buscar cotizaciones" placeholder="Código, nombre, contacto o pieza" maxLength={100} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <select aria-label="Estado" value={estado} onChange={(e) => ir(`/panel/cotizaciones${e.target.value ? `?estado=${e.target.value}` : ""}`, { reemplazar: true })}>
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <Espera de={r}>
        {d?.filas.length ? (
          <>
            <table className="tabla">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Cliente</th>
                  <th>Pieza</th>
                  <th>Estado</th>
                  <th>Precio</th>
                  <th>Recibida</th>
                </tr>
              </thead>
              <tbody>
                {d.filas.map((q) => (
                  <tr key={q.id}>
                    <td data-label="Código">
                      <a className="fila-abrir" {...enlace(`/panel/cotizaciones/${q.id}`)}>
                        {q.codigo}
                      </a>
                    </td>
                    <td data-label="Cliente">{q.nombre}</td>
                    <td data-label="Pieza">
                      {q.producto_nombre || nombreServicio(q.servicio)} × {q.cantidad}
                    </td>
                    <td data-label="Estado">
                      <ChipEstado de={q.estado} />
                      {q.vence && <small>hasta el {dia(q.vence)}</small>}
                    </td>
                    <td data-label="Precio">{q.monto != null ? formatoPrecio(q.monto) : "Sin propuesta"}</td>
                    <td data-label="Recibida">{fecha(q.creado_en)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.total > 25 && (
              <div className="paginas">
                <button type="button" className="btn-linea" disabled={!desde} onClick={() => setDesde(desde - 25)}>
                  Anteriores
                </button>
                <span role="status">
                  {desde + 1} a {desde + d.filas.length} de {d.total}
                </span>
                <button type="button" className="btn-linea" disabled={desde + 25 >= d.total} onClick={() => setDesde(desde + 25)}>
                  Siguientes
                </button>
              </div>
            )}
          </>
        ) : (
          <Vacio>
            <p>{texto || estado ? "Ninguna cotización coincide." : "Todavía no hay solicitudes. Las que lleguen desde la página aparecerán aquí."}</p>
          </Vacio>
        )}
      </Espera>
    </>
  );
}

/** Espera a que se deje de escribir para no consultar en cada tecla. */
function useRetraso(v: string) {
  const [listo, setListo] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setListo(v), 300);
    return () => clearTimeout(t);
  }, [v]);
  return listo;
}

/** Número para abrir el chat. A un celular boliviano sin código de país se le añade. */
const paraWhatsApp = (tel: string) => {
  const n = tel.replace(/\D/g, "");
  return /^[67]\d{7}$/.test(n) ? `591${n}` : n.length >= 10 ? n : "";
};

const PASOS: Partial<Record<Estado, { texto: string; detalle: string; peligro?: boolean }>> = {
  en_revision: { texto: "Pasar a revisión", detalle: "El cliente verá que la estás revisando." },
  aceptada: { texto: "Marcar aceptada", detalle: "Hazlo cuando el cliente haya confirmado." },
  rechazada: { texto: "Marcar rechazada", detalle: "El cliente decidió no continuar." },
  cancelada: { texto: "Cancelar solicitud", detalle: "Se cierra y no se puede volver a abrir.", peligro: true },
};

export function Cotizacion({ id }: { id: string }) {
  const r = useDatos<CotizacionPanel>("cotizacion", { id });
  const q = r.datos;
  return (
    <Espera de={r}>
      {q && <Detalle q={q} recargar={r.recargar} />}
    </Espera>
  );
}

function Detalle({ q, recargar }: { q: CotizacionPanel; recargar: () => Promise<void> }) {
  const [paso, setPaso] = useState<Estado | null>(null);
  const [motivo, setMotivo] = useState("");
  const [forma, setForma] = useState<"" | "propuesta" | "info">("");
  const a = useAccion();
  const puede = TRANSICIONES[q.estado];
  const cotizable = puede.includes("cotizada") || q.estado === "cotizada";
  const tel = paraWhatsApp(q.telefono);
  const ultima = q.propuestas[0];
  const mover = async () => {
    const ok = await a.correr(async () => {
      await pedir("mover", { id: q.id, estado: paso, motivo });
      await recargar();
    }, "Estado actualizado. El cliente ya lo ve en su seguimiento.");
    if (ok) {
      setPaso(null);
      setMotivo("");
    }
  };
  const abrir = (e: Estado) => {
    a.limpiar();
    setPaso(e);
  };
  const saludo = `Hola, ${q.nombre}. Te escribimos de CtrlHack 3D por tu solicitud ${q.codigo}.${q.estado === "cotizada" ? " Ya tiene precio: puedes verlo en tu enlace de seguimiento." : ""}`;

  return (
    <>
      <Titulo volver={<a {...enlace("/panel/cotizaciones")}>Cotizaciones</a>} acciones={<ChipEstado de={q.estado} />}>
        {q.codigo}
      </Titulo>
      {!paso && <Avisos error={a.error} hecho={a.hecho} />}
      <div className="detalle">
        <div>
          <section className="bloque">
            <h2>Qué pide</h2>
            {q.descripcion && <blockquote>{q.descripcion}</blockquote>}
            <Datos
              filas={[
                ["Servicio", nombreServicio(q.servicio)],
                ["Producto", q.producto_nombre && (q.producto_id ? <a {...enlace(`/panel/productos/${q.producto_id}`)}>{q.producto_nombre}</a> : q.producto_nombre)],
                ...q.detalle.map((d): [string, ReactNode] => [d.etiqueta, d.valor]),
                ["Cantidad", q.cantidad],
                ["Medidas", q.medidas && formatoMedidas(q.medidas)],
                ["Material o color", q.material],
                ["Para cuándo", q.plazo],
                ["Enlace", q.enlace && <a href={q.enlace} target="_blank" rel="noopener noreferrer nofollow">{q.enlace}</a>],
                ["Recibida", fechaHora(q.creado_en)],
              ]}
            />
          </section>
          <Archivos q={q} recargar={recargar} />
          <Conversacion q={q} recargar={recargar} />
          <section className="bloque">
            <h2>Historial</h2>
            <ul className="renglones">
              {q.historial.map((h) => (
                <li key={h.id}>
                  <span>
                    <strong>{ESTADOS[h.a]}</strong>
                    {h.motivo && `: ${h.motivo}`}
                  </span>
                  <span>
                    {h.actor_nombre}, {fechaHora(h.en)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div>
          <section className="bloque">
            <h2>Siguiente paso</h2>
            <div className="pasos-panel">
              {puede.includes("en_revision") && q.estado === "recibida" && (
                <button type="button" className="btn" aria-disabled={a.ocupado} onClick={() => a.correr(async () => (await pedir("mover", { id: q.id, estado: "en_revision" }), await recargar()), "En revisión. El cliente ya lo ve en su seguimiento.")}>
                  Empezar a revisar
                </button>
              )}
              {cotizable && (
                <button type="button" className={q.estado === "cotizada" ? "btn-linea" : "btn"} onClick={() => setForma("propuesta")}>
                  {ultima ? "Enviar otra propuesta" : "Preparar propuesta"}
                </button>
              )}
              {puede.includes("aceptada") && (
                <button type="button" className="btn" onClick={() => abrir("aceptada")}>
                  Marcar aceptada
                </button>
              )}
              {puede.includes("requiere_info") && (
                <button type="button" className="btn-linea" onClick={() => setForma("info")}>
                  Pedir información
                </button>
              )}
              {puede.filter((e) => PASOS[e] && e !== "aceptada" && !(e === "en_revision" && q.estado === "recibida")).map((e) => (
                <button key={e} type="button" className={PASOS[e]!.peligro ? "btn-linea peligro" : "btn-linea"} onClick={() => abrir(e)}>
                  {PASOS[e]!.texto}
                </button>
              ))}
              {!puede.length && <p>Esta solicitud está cerrada.</p>}
            </div>
          </section>
          <section className="bloque">
            <h2>Precio</h2>
            {ultima ? (
              <>
                <p className="precio-monto">{formatoPrecio(ultima.monto)}</p>
                <p>
                  Vale hasta el {dia(ultima.vigente_hasta)}.{ultima.dias_min && ` Fabricación en unos ${formatoDias({ min: ultima.dias_min, max: ultima.dias_max! })}.`}
                </p>
                {ultima.mensaje && <blockquote>{ultima.mensaje}</blockquote>}
                <p className="campo-ayuda">
                  {ultima.autor}, {fechaHora(ultima.creada_en)}
                </p>
                {q.propuestas.length > 1 && (
                  <details>
                    <summary>Propuestas anteriores ({q.propuestas.length - 1})</summary>
                    <ul className="renglones">
                      {q.propuestas.slice(1).map((x) => (
                        <li key={x.id}>
                          <span>{formatoPrecio(x.monto)}</span>
                          <span>
                            {x.autor}, {fecha(x.creada_en)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            ) : (
              <div className="precio-inicial">
                <p className="campo-ayuda">Lo que vio el cliente al pedir:</p>
                <ResumenPrecio precio={q.precio_calculado} />
              </div>
            )}
          </section>
          <section className="bloque">
            <h2>Cliente</h2>
            <Datos
              filas={[
                ["Nombre", q.nombre],
                ["Teléfono", q.telefono],
                ["Correo", q.correo && <a href={`mailto:${q.correo}?subject=${encodeURIComponent(`Tu cotización ${q.codigo}`)}`}>{q.correo}</a>],
              ]}
            />
            {tel && (
              <a className="btn-linea" href={`https://wa.me/${tel}?text=${encodeURIComponent(saludo)}`} target="_blank" rel="noopener noreferrer">
                Escribir por WhatsApp
              </a>
            )}
          </section>
        </div>
      </div>

      {paso && (
        <Ventana titulo={PASOS[paso]!.texto} boton="Confirmar" peligro={PASOS[paso]!.peligro} ocupado={a.ocupado} error={a.error} alCerrar={() => setPaso(null)} alEnviar={mover}>
          <p>{PASOS[paso]!.detalle}</p>
          <Texto etiqueta="Motivo" opcional max={500} lineas={2} valor={motivo} alCambiar={setMotivo} ayuda="Queda en el historial interno." />
        </Ventana>
      )}
      {forma === "propuesta" && <Propuesta q={q} alCerrar={() => setForma("")} recargar={recargar} />}
      {forma === "info" && <PedirInfo q={q} alCerrar={() => setForma("")} recargar={recargar} />}
    </>
  );
}

function Datos({ filas }: { filas: [string, ReactNode][] }) {
  return (
    <dl className="ficha-tecnica">
      {filas.map(
        ([k, v], i) =>
          v != null &&
          v !== "" && (
            <div key={k + i}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

function Archivos({ q, recargar }: { q: CotizacionPanel; recargar: () => Promise<void> }) {
  const a = useAccion();
  const estado = { pendiente: "No terminó de subir", rechazado: "Descartado: contenido no válido", subido: "" };
  return (
    <section className="bloque">
      <h2>Archivos</h2>
      {q.archivos.length ? (
        <ul className="renglones">
          {q.archivos.map((x) => (
            <li key={x.id}>
              <span>
                {x.estado === "subido" ? (
                  <button type="button" className="fila-abrir" onClick={() => a.correr(() => descargar(x.id))}>
                    {x.nombre}
                  </button>
                ) : (
                  x.nombre
                )}
              </span>
              <span>{estado[x.estado] || `${x.interno ? "Interno, " : "Del cliente, "}${peso(x.bytes)}`}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="campo-ayuda">El cliente no adjuntó archivos.</p>
      )}
      <Subir texto={a.ocupado ? "Un momento…" : "Añadir archivo interno"} acepta=".stl,.3mf,.obj,.step,.stp,.glb,.jpg,.jpeg,.png,.webp,.pdf" ocupado={a.ocupado} alElegir={([f]) => a.correr(async () => (await subir("interno", f, q.id), await recargar()), "Archivo guardado. Solo lo ve el equipo.")} />
      <Avisos error={a.errores.archivo ?? a.error} hecho={a.hecho} />
      <p className="campo-ayuda">Los archivos de clientes son privados y vienen de fuera: ábrelos con cuidado.</p>
    </section>
  );
}

function Conversacion({ q, recargar }: { q: CotizacionPanel; recargar: () => Promise<void> }) {
  const [texto, setTexto] = useState("");
  const [visible, setVisible] = useState(false);
  const a = useAccion();
  useSinGuardar(!!texto.trim());
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await a.correr(async () => {
      await pedir("nota", { id: q.id, texto, visible });
      await recargar();
    }, visible ? "El cliente ya puede leerlo en su seguimiento." : "Nota interna guardada.");
    if (ok) {
      setTexto("");
      setVisible(false);
    }
  };
  return (
    <section className="bloque">
      <h2>Notas y mensajes</h2>
      <ul className="notas">
        {q.notas.map((n) => (
          <li key={n.id} className={n.de_cliente ? "de-cliente" : n.visible ? "al-cliente" : "interna"}>
            <span>
              <b>{n.de_cliente ? "Respuesta del cliente" : n.visible ? "Visible para el cliente" : "Nota interna"}</b> {n.de_cliente ? "" : `${n.autor}, `}
              {fechaHora(n.en)}
            </span>
            <p>{n.texto}</p>
          </li>
        ))}
      </ul>
      <form onSubmit={enviar} noValidate>
        <Texto etiqueta={visible ? "Mensaje para el cliente" : "Nota interna"} lineas={3} max={3000} valor={texto} alCambiar={setTexto} error={a.errores.texto} />
        <Casilla valor={visible} alCambiar={setVisible}>
          Mostrársela al cliente en su seguimiento
        </Casilla>
        <Avisos error={a.errores.texto ? "" : a.error} hecho={a.hecho} />
        <button className={visible ? "btn" : "btn-linea"} aria-disabled={a.ocupado}>
          {a.ocupado ? "Guardando…" : visible ? "Publicar mensaje" : "Guardar nota"}
        </button>
      </form>
    </section>
  );
}

function Propuesta({ q, alCerrar, recargar }: { q: CotizacionPanel; alCerrar: () => void; recargar: () => Promise<void> }) {
  const previa = q.propuestas[0];
  const [d, setD] = useState<{ monto: number | null; hasta: string; min: number | null; max: number | null; mensaje: string }>({ monto: previa?.monto ?? (q.precio_calculado.tipo === "fijo" ? q.precio_calculado.total : null), hasta: "", min: previa?.dias_min ?? null, max: previa?.dias_max ?? null, mensaje: "" });
  const poner = (c: Partial<typeof d>) => setD((x) => ({ ...x, ...c }));
  const a = useAccion();
  const [dias, setDias] = useState<number | null>(null);
  useEffect(() => {
    // la vigencia habitual la define el equipo en «Negocio»; si no, se elige aquí
    pedir<Configurable>("configuracion").then(
      (c) => {
        if (!c.vigencia_dias) return;
        setDias(c.vigencia_dias);
        setD((x) => (x.hasta ? x : { ...x, hasta: hoyMas(c.vigencia_dias!) }));
      },
      (e) => console.warn(mensaje(e)),
    );
  }, []);
  const enviar = async () => {
    const ok = await a.correr(async () => {
      const r = validarPropuesta(d, hoyMas(0));
      if (!r.ok) throw new ErrorPanel("validacion", r.errores);
      await pedir("proponer", { id: q.id, ...d });
      await recargar();
    });
    if (ok) alCerrar();
  };
  return (
    <Ventana titulo="Propuesta para el cliente" boton="Publicar propuesta" ocupado={a.ocupado} error={a.error} alCerrar={alCerrar} alEnviar={enviar}>
      <Numero etiqueta="Precio total (Bs)" valor={d.monto} alCambiar={(monto) => poner({ monto })} error={a.errores.monto} ayuda={`Por ${q.cantidad} ${q.cantidad === 1 ? "unidad" : "unidades"}.`} />
      <Texto etiqueta="Vale hasta" tipo="date" valor={d.hasta} alCambiar={(hasta) => poner({ hasta })} error={a.errores.hasta} ayuda={dias ? `Vigencia habitual: ${dias} días.` : undefined} />
      <div className="dos">
        <Numero etiqueta="Listo desde (días)" opcional valor={d.min} alCambiar={(min) => poner({ min })} error={a.errores.min} />
        <Numero etiqueta="Listo hasta (días)" opcional valor={d.max} alCambiar={(max) => poner({ max })} error={a.errores.max} />
      </div>
      <Texto etiqueta="Mensaje" opcional lineas={4} max={2000} valor={d.mensaje} alCambiar={(m) => poner({ mensaje: m })} ayuda="Qué incluye, condiciones o detalles. Lo lee el cliente." />
      <p className="campo-ayuda">Aparecerá en su página de seguimiento. No se envía ningún mensaje: avísale tú por WhatsApp o correo.</p>
    </Ventana>
  );
}

function PedirInfo({ q, alCerrar, recargar }: { q: CotizacionPanel; alCerrar: () => void; recargar: () => Promise<void> }) {
  const [texto, setTexto] = useState("");
  const a = useAccion();
  const enviar = async () => {
    const ok = await a.correr(async () => {
      await pedir("pedir-info", { id: q.id, texto });
      await recargar();
    });
    if (ok) alCerrar();
  };
  return (
    <Ventana titulo="Pedir información" boton="Publicar pregunta" ocupado={a.ocupado} error={a.errores.texto ? "" : a.error} alCerrar={alCerrar} alEnviar={enviar}>
      <Texto etiqueta="Qué necesitas saber" lineas={4} max={3000} valor={texto} alCambiar={setTexto} error={a.errores.texto} />
      <p className="campo-ayuda">El cliente podrá responder desde su página de seguimiento.</p>
    </Ventana>
  );
}
