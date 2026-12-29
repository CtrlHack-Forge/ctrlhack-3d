import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PRODUCTOS, SERVICIOS, buscarProducto, nombreServicio, type ServicioId } from "../../shared/catalogo";
import { ARCHIVOS, errorDeArchivo, validar, type Campo, type Errores } from "../../shared/cotizacion";
import { calcularPrecio } from "../../shared/precios";
import { CORREO } from "../config";
import { ErrorApi, crearCotizacion, guardar, subirArchivo } from "../lib/api";
import { ResumenPrecio } from "./Precio";
import { BotonWhatsApp } from "./WhatsApp";

export interface Seleccion {
  servicio: ServicioId;
  productoId: string;
}

const VACIO = {
  descripcion: "",
  cantidad: "1",
  x: "",
  y: "",
  z: "",
  material: "",
  plazo: "",
  enlace: "",
  nombre: "",
  telefono: "",
  correo: "",
  sitio: "",
};
type Datos = typeof VACIO;

const AYUDA: Record<ServicioId, string> = {
  personalizada: "Qué es, para qué la quieres y cómo te la imaginas.",
  funcional: "Qué debe sostener, mover o encajar, y con qué otras piezas trabaja.",
  impresion: "Para qué usarás la pieza y si algo debe quedar exacto.",
  modelado: "Qué hay que modelar y si después quieres imprimirlo.",
  producto: "Color, cambios o dudas sobre el producto (opcional).",
};

type Estado =
  | { fase: "editando" }
  | { fase: "enviando"; texto: string }
  | { fase: "fallo"; tipo: "no_configurado" | "red" | "servidor" }
  | { fase: "listo"; codigo: string; token: string; sinSubir: string[] };

const aMedidas = (d: Datos) => (d.x || d.y || d.z ? { x: Number(d.x), y: Number(d.y), z: Number(d.z) } : null);

export function Cotizador({ seleccion, alElegir }: { seleccion: Seleccion; alElegir: (s: Seleccion) => void }) {
  const [datos, setDatos] = useState<Datos>(VACIO);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [errores, setErrores] = useState<Errores>({});
  const [estado, setEstado] = useState<Estado>({ fase: "editando" });
  const [copiado, setCopiado] = useState<"" | "si" | "no">("");
  const [intentos, setIntentos] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  const { servicio, productoId } = seleccion;
  const enviando = estado.fase === "enviando";

  useEffect(() => {
    if (estado.fase === "fallo" || estado.fase === "listo") aviso.current?.focus();
  }, [estado.fase]);

  // Tras un envío con errores, el foco va al primer campo por corregir.
  useEffect(() => {
    if (intentos) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [intentos]);

  const cambiar = (campo: keyof Datos, ...limpia: Campo[]) => (e: { target: { value: string } }) => {
    setDatos((d) => ({ ...d, [campo]: e.target.value }));
    setErrores((prev) => {
      const sig = { ...prev };
      for (const c of [campo as Campo, ...limpia]) delete sig[c];
      return sig;
    });
  };

  const solicitud = () => ({
    servicio,
    productoId: servicio === "producto" ? productoId : null,
    descripcion: datos.descripcion,
    cantidad: Number(datos.cantidad),
    medidas: aMedidas(datos),
    material: datos.material,
    plazo: datos.plazo,
    enlace: datos.enlace,
    nombre: datos.nombre,
    telefono: datos.telefono,
    correo: datos.correo,
    sitio: datos.sitio,
    archivos: archivos.map((a) => ({ nombre: a.name, bytes: a.size })),
  });

  const medidas = aMedidas(datos);
  const precio = calcularPrecio({
    servicio,
    productoId,
    cantidad: Math.max(1, Math.trunc(Number(datos.cantidad)) || 1),
    medidas: medidas && medidas.x > 0 && medidas.y > 0 && medidas.z > 0 ? medidas : null,
    material: datos.material,
  });

  const mostrarErrores = (e: Errores) => {
    setErrores(e);
    setEstado({ fase: "editando" });
    setIntentos((n) => n + 1);
  };

  const elegirArchivos = (lista: FileList | null) => {
    const nuevos = Array.from(lista ?? []);
    const malo = nuevos.map((a) => errorDeArchivo({ nombre: a.name, bytes: a.size })).find(Boolean);
    const buenos = nuevos.filter((a) => !errorDeArchivo({ nombre: a.name, bytes: a.size }));
    const unidos = [...archivos, ...buenos.filter((n) => !archivos.some((a) => a.name === n.name && a.size === n.size))];
    setArchivos(unidos.slice(0, ARCHIVOS.maxCantidad));
    setErrores((p) => ({
      ...p,
      archivos: malo ?? (unidos.length > ARCHIVOS.maxCantidad ? `Adjunta hasta ${ARCHIVOS.maxCantidad} archivos.` : undefined),
    }));
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const cuerpo = solicitud();
    const r = validar(cuerpo);
    if (!r.ok) return mostrarErrores(r.errores);
    setErrores({});
    setEstado({ fase: "enviando", texto: "Enviando…" });
    try {
      const { codigo, token, subidas } = await crearCotizacion(cuerpo);
      guardar({ codigo, token, fecha: new Date().toISOString() });
      const sinSubir: string[] = [];
      for (const [i, archivo] of archivos.entries()) {
        setEstado({ fase: "enviando", texto: `Subiendo archivo ${i + 1} de ${archivos.length}…` });
        if (!(await subirArchivo(subidas[i]?.url ?? null, archivo))) sinSubir.push(archivo.name);
      }
      setEstado({ fase: "listo", codigo, token, sinSubir });
    } catch (err) {
      if (err instanceof ErrorApi && err.errores) return mostrarErrores(err.errores);
      const tipo = err instanceof ErrorApi && err.tipo !== "no_encontrada" ? err.tipo : "servidor";
      setEstado({ fase: "fallo", tipo });
    }
  }

  const resumen = () =>
    [
      `Servicio: ${nombreServicio(servicio)}`,
      servicio === "producto" && `Producto: ${buscarProducto(productoId)?.nombre ?? ""}`,
      datos.descripcion && `Descripción: ${datos.descripcion}`,
      `Cantidad: ${datos.cantidad}`,
      (datos.x || datos.y || datos.z) && `Medidas (mm): ${datos.x} × ${datos.y} × ${datos.z}`,
      datos.material && `Material o color: ${datos.material}`,
      datos.plazo && `Para cuándo: ${datos.plazo}`,
      datos.enlace && `Referencia: ${datos.enlace}`,
      `Nombre: ${datos.nombre}`,
    ]
      .filter(Boolean)
      .join("\n");

  if (estado.fase === "listo") {
    const enlace = `/cotizacion#${estado.token}`;
    return (
      <section id="cotizar" className="cotizar">
        <div className="ancho recibo" ref={aviso} tabIndex={-1} role="status">
          <h2>Solicitud recibida</h2>
          <p className="recibo-codigo">{estado.codigo}</p>
          <p>La revisaremos y verás el precio en tu página de seguimiento. Guarda el enlace: es privado y solo tú lo tienes.</p>
          {estado.sinSubir.length > 0 && (
            <p className="aviso">
              Tu solicitud se guardó, pero no pudimos subir: {estado.sinSubir.join(", ")}. Menciona el código cuando nos los envíes.
            </p>
          )}
          <div className="acciones">
            <a className="btn" href={enlace}>
              Ver mi cotización
            </a>
            <BotonWhatsApp mensaje={`Hola, CtrlHack 3D. Mi solicitud es la ${estado.codigo}.`}>Consultar por WhatsApp</BotonWhatsApp>
            <button
              type="button"
              className="btn-linea"
              onClick={() => {
                // conserva los datos de contacto para pedir otra pieza
                setDatos((d) => ({ ...VACIO, nombre: d.nombre, telefono: d.telefono, correo: d.correo }));
                setArchivos([]);
                setEstado({ fase: "editando" });
              }}
            >
              Cotizar otra pieza
            </button>
          </div>
        </div>
      </section>
    );
  }

  const campo = (nombre: Campo, etiqueta: string, control: (p: PropsControl) => ReactNode, extra: { ayuda?: string; clase?: string } = {}) => (
    <Control nombre={nombre} etiqueta={etiqueta} error={errores[nombre]} {...extra}>
      {control}
    </Control>
  );
  const errorContacto = errores.contacto;

  return (
    <section id="cotizar" className="cotizar">
      <div className="ancho">
        <div className="titulo">
          <h2>Cotiza tu pieza</h2>
          <p>Cuéntanos lo que tengas. Lo que no sepas, déjalo vacío.</p>
        </div>
        <form ref={form} onSubmit={enviar} noValidate>
          <div className="form-campos">
            <fieldset disabled={enviando}>
              <legend>¿Qué necesitas?</legend>
              <div className="opciones">
                {SERVICIOS.map((s) => (
                  <label key={s.id}>
                    <input
                      type="radio"
                      name="servicio"
                      value={s.id}
                      checked={servicio === s.id}
                      onChange={() => {
                        setErrores({});
                        alElegir({ servicio: s.id, productoId: productoId || PRODUCTOS[0]?.id || "" });
                      }}
                    />
                    <span>{s.nombre}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset disabled={enviando}>
              <legend>La pieza</legend>
              <div className="rejilla">
                {servicio === "producto" &&
                  campo(
                    "productoId",
                    "Producto",
                    (p) => (
                      <select {...p} value={productoId} onChange={(e) => alElegir({ servicio, productoId: e.target.value })}>
                        {PRODUCTOS.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.nombre}
                            {x.ejemplo ? " (ejemplo)" : ""}
                          </option>
                        ))}
                      </select>
                    ),
                    { clase: "todo" },
                  )}
                {campo(
                  "descripcion",
                  servicio === "producto" ? "Detalles" : "Cuéntanos tu idea",
                  (p) => <textarea {...p} rows={5} value={datos.descripcion} onChange={cambiar("descripcion")} />,
                  { ayuda: AYUDA[servicio], clase: "todo" },
                )}
                {campo("cantidad", "Cantidad", (p) => (
                  <input {...p} type="number" inputMode="numeric" min={1} step={1} value={datos.cantidad} onChange={cambiar("cantidad")} />
                ))}
                {servicio !== "producto" && (
                  <>
                    <div className="campo" role="group" aria-labelledby="medidas-t">
                      <span id="medidas-t" className="campo-etiqueta">
                        Medidas en mm <i>opcional</i>
                      </span>
                      <div className="medidas">
                        {(["x", "y", "z"] as const).map((eje) => (
                          <input
                            key={eje}
                            type="number"
                            inputMode="decimal"
                            min={0}
                            step="any"
                            placeholder={{ x: "Largo", y: "Ancho", z: "Alto" }[eje]}
                            aria-label={{ x: "Largo en mm", y: "Ancho en mm", z: "Alto en mm" }[eje]}
                            aria-invalid={!!errores.medidas}
                            aria-describedby={errores.medidas ? "e-medidas" : undefined}
                            value={datos[eje]}
                            onChange={cambiar(eje, "medidas")}
                          />
                        ))}
                      </div>
                      {errores.medidas && (
                        <span id="e-medidas" className="campo-error">
                          {errores.medidas}
                        </span>
                      )}
                    </div>
                    {campo("material", "Material o color", (p) => <input {...p} value={datos.material} onChange={cambiar("material")} />, {
                      ayuda: "Si no sabes cuál, dinos si irá al sol, al calor o cargará peso.",
                    })}
                  </>
                )}
                {campo("plazo", "¿Para cuándo?", (p) => <input {...p} value={datos.plazo} onChange={cambiar("plazo")} />, {
                  ayuda: "Una fecha o «sin apuro».",
                })}
              </div>
            </fieldset>

            <fieldset disabled={enviando}>
              <legend>Referencias, si tienes</legend>
              <div className="rejilla">
                <div className="campo todo">
                  <label className="adjuntar">
                    <input
                      type="file"
                      multiple
                      accept={ARCHIVOS.extensiones.map((x) => `.${x}`).join(",")}
                      aria-invalid={!!errores.archivos}
                      aria-describedby="a-archivos"
                      onChange={(e) => {
                        elegirArchivos(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <span>Adjuntar modelos o fotos</span>
                  </label>
                  <span id="a-archivos" className={errores.archivos ? "campo-error" : "campo-ayuda"}>
                    {errores.archivos ?? `STL, 3MF, OBJ, STEP, imágenes o PDF. Hasta ${ARCHIVOS.maxCantidad} archivos de ${ARCHIVOS.maxMB} MB.`}
                  </span>
                  {archivos.length > 0 && (
                    <ul className="adjuntos">
                      {archivos.map((a) => (
                        <li key={a.name + a.size}>
                          <span>{a.name}</span>
                          <span>{(a.size / 1024 / 1024).toLocaleString("es-BO", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} MB</span>
                          <button type="button" aria-label={`Quitar ${a.name}`} onClick={() => setArchivos((l) => l.filter((x) => x !== a))}>
                            Quitar
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {campo(
                  "enlace",
                  "Enlace de referencia",
                  (p) => <input {...p} type="url" inputMode="url" placeholder="https://" value={datos.enlace} onChange={cambiar("enlace")} />,
                  { clase: "todo" },
                )}
              </div>
            </fieldset>

            <fieldset disabled={enviando}>
              <legend>Tus datos</legend>
              <div className="rejilla">
                {campo(
                  "nombre",
                  "Nombre",
                  (p) => <input {...p} autoComplete="name" value={datos.nombre} onChange={cambiar("nombre")} />,
                  { clase: "todo" },
                )}
                <Control nombre="telefono" etiqueta="WhatsApp" error={errores.telefono ?? errorContacto}>
                  {(p) => <input {...p} type="tel" autoComplete="tel" value={datos.telefono} onChange={cambiar("telefono", "contacto")} />}
                </Control>
                <Control nombre="correo" etiqueta="Correo" error={errores.correo} ayuda="Con uno de los dos basta.">
                  {(p) => <input {...p} type="email" autoComplete="email" value={datos.correo} onChange={cambiar("correo", "contacto")} />}
                </Control>
              </div>
              <div className="trampa" aria-hidden="true">
                <label>
                  No completar
                  <input tabIndex={-1} autoComplete="off" value={datos.sitio} onChange={cambiar("sitio")} />
                </label>
              </div>
            </fieldset>
          </div>

          <aside className="ticket" aria-label="Resumen de tu cotización">
            <p className="ticket-servicio">
              {servicio === "producto" ? (buscarProducto(productoId)?.nombre ?? "Producto") : nombreServicio(servicio)}
              <span> × {datos.cantidad || "–"}</span>
            </p>
            <div className="ticket-precio" aria-live="polite">
              <ResumenPrecio precio={precio} />
            </div>
            {estado.fase === "fallo" && (
              <div className="aviso" ref={aviso} tabIndex={-1} role="alert">
                <strong>Tu solicitud no se envió.</strong>{" "}
                {estado.tipo === "red"
                  ? "Revisa tu conexión y vuelve a intentarlo. Tus datos siguen aquí."
                  : estado.tipo === "no_configurado"
                    ? "Todavía no estamos recibiendo solicitudes desde la página."
                    : "Hubo un problema de nuestro lado. Inténtalo en unos minutos; tus datos siguen aquí."}
                {CORREO && (
                  <>
                    {" "}
                    También puedes escribir a <a href={`mailto:${CORREO}`}>{CORREO}</a>.
                  </>
                )}
                <button
                  type="button"
                  className="btn-linea"
                  onClick={() =>
                    navigator.clipboard.writeText(resumen()).then(
                      () => setCopiado("si"),
                      () => setCopiado("no"),
                    )
                  }
                >
                  {copiado === "si" ? "Resumen copiado" : copiado === "no" ? "No se pudo copiar" : "Copiar resumen"}
                </button>
              </div>
            )}
            <button type="submit" className="btn" aria-disabled={enviando}>
              {enviando ? estado.texto : "Pedir cotización"}
            </button>
            <p className="ticket-nota">Pedir una cotización no te compromete a comprar. Usamos tus datos solo para responderte.</p>
          </aside>
        </form>
      </div>
    </section>
  );
}

interface PropsControl {
  id: string;
  name: string;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
}

const OPCIONALES: Campo[] = ["material", "plazo", "enlace"];

function Control(p: {
  nombre: Campo;
  etiqueta: string;
  error?: string;
  ayuda?: string;
  clase?: string;
  children: (c: PropsControl) => ReactNode;
}) {
  const id = `c-${p.nombre}`;
  const pie = p.error ?? p.ayuda;
  return (
    <div className={`campo ${p.clase ?? ""}`}>
      <label htmlFor={id} className="campo-etiqueta">
        {p.etiqueta} {OPCIONALES.includes(p.nombre) && <i>opcional</i>}
      </label>
      {p.children({ id, name: p.nombre, "aria-invalid": !!p.error, "aria-describedby": pie ? `${id}-pie` : undefined })}
      {pie && (
        <span id={`${id}-pie`} className={p.error ? "campo-error" : "campo-ayuda"}>
          {pie}
        </span>
      )}
    </div>
  );
}
