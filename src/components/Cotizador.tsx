import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { SERVICIOS, buscarProducto, nombreServicio, solicitable, type Catalogo } from "../../shared/catalogo";
import { detallar } from "../../shared/configuracion";
import { ARCHIVOS, errorDeArchivo, validar, type Campo, type Errores } from "../../shared/cotizacion";
import { calcularPrecio } from "../../shared/precios";
import { ErrorApi, confirmarArchivos, crearCotizacion, guardar, subirArchivo } from "../lib/api";
import { useNegocio } from "../lib/negocio";
import { CAMPOS, TITULOS, VACIO, armarSolicitud, elegir, erroresDe, pasoConError, pasosDe, type Datos, type PasoId, type Seleccion } from "../lib/pasos";
import type { FaseCatalogo } from "../lib/catalogo";
import { Control, type PropsControl } from "./Campo";
import { Configurador } from "./Configurador";
import { Icono } from "./Icono";
import { ResumenPrecio } from "./Precio";
import { BotonWhatsApp } from "./WhatsApp";

const DETALLE: Record<Seleccion["servicio"], string> = {
  personalizada: "Tengo una idea, un boceto o una foto",
  funcional: "Debe encajar, mover o sostener algo",
  impresion: "Ya tengo el archivo listo",
  modelado: "Necesito el archivo 3D",
  producto: "Quiero uno de sus diseños",
};

const AYUDA: Record<Seleccion["servicio"], string> = {
  personalizada: "Qué es, para qué la quieres y cómo te la imaginas.",
  funcional: "Qué debe sostener, mover o encajar, y con qué otras piezas trabaja.",
  impresion: "Para qué la usarás o si algo debe quedar exacto.",
  modelado: "Qué hay que modelar y si después quieres imprimirlo.",
  producto: "Cambios o dudas sobre el producto.",
};

type Estado =
  | { fase: "editando" }
  | { fase: "enviando"; texto: string }
  | { fase: "fallo"; tipo: "no_configurado" | "red" | "servidor" | "demasiadas" }
  | { fase: "listo"; codigo: string; token: string; sinSubir: string[]; rechazados: number };

interface Props {
  catalogo: Catalogo;
  fase: FaseCatalogo;
  reintentar: () => void;
  /** Cantidad elegida en la ficha; se copia al llegar desde ella. */
  cantidad: string;
  seleccion: Seleccion;
  alElegir: (s: Seleccion) => void;
  /** Aumenta cuando se llega desde un servicio o producto ya elegido. */
  llegada: number;
}

export function Cotizador({ catalogo, fase, reintentar, cantidad: pedida, seleccion, alElegir, llegada }: Props) {
  const { correo } = useNegocio();
  const [paso, setPaso] = useState<PasoId>("servicio");
  const [visitados, setVisitados] = useState<PasoId[]>(["servicio"]);
  const [datos, setDatos] = useState<Datos>(VACIO);
  const [archivos, setArchivos] = useState<File[]>([]);
  const [errores, setErrores] = useState<Errores>({});
  const [estado, setEstado] = useState<Estado>({ fase: "editando" });
  const [copiado, setCopiado] = useState<"" | "si" | "no">("");
  const [intentos, setIntentos] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const aviso = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLLegendElement>(null);
  const moverFoco = useRef(false);
  const { servicio, productoId } = seleccion;
  const producto = servicio === "producto" ? buscarProducto(catalogo, productoId) : null;
  const pasos = pasosDe(servicio, producto);
  const indice = pasos.indexOf(paso);
  const enviando = estado.fase === "enviando";

  useEffect(() => {
    if (estado.fase === "fallo" || estado.fase === "listo") aviso.current?.focus();
  }, [estado.fase]);

  // Tras un envío con errores, el foco va al primer campo por corregir.
  useEffect(() => {
    if (intentos) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [intentos]);

  const irA = (p: PasoId) => {
    moverFoco.current = p !== paso;
    setPaso(p);
    setVisitados((v) => (v.includes(p) ? v : [...v, p]));
  };
  // Al cambiar de paso, el foco y la vista van a su título.
  useEffect(() => {
    if (!moverFoco.current) return;
    moverFoco.current = false;
    titulo.current?.focus({ preventScroll: true });
    const arriba = form.current?.getBoundingClientRect().top ?? 0;
    if (arriba < 70) form.current?.scrollIntoView();
  }, [paso]);

  useEffect(() => {
    if (!llegada) return;
    setErrores({});
    setEstado((e) => (e.fase === "enviando" ? e : { fase: "editando" }));
    if (servicio === "producto") setDatos((d) => ({ ...d, cantidad: pedida }));
    setPaso("pieza");
    setVisitados((v) => [...new Set<PasoId>([...v, "servicio", "pieza"])]);
  }, [llegada]);

  const cambiar = (campo: keyof Datos, ...limpia: Campo[]) => (e: { target: { value: string } }) => {
    setDatos((d) => ({ ...d, [campo]: e.target.value }));
    setErrores((prev) => {
      const sig = { ...prev };
      for (const c of [campo as Campo, ...limpia]) delete sig[c];
      return sig;
    });
  };

  const solicitud = () => armarSolicitud(seleccion, datos, archivos, producto);

  const { cantidad, medidas, material, descripcion, plazo, enlace } = solicitud();
  const precio = calcularPrecio({
    servicio,
    producto,
    configuracion: seleccion.configuracion,
    cantidad: Math.max(1, Math.trunc(cantidad) || 1),
    medidas: medidas && medidas.x > 0 && medidas.y > 0 && medidas.z > 0 ? medidas : null,
    material,
  });

  const mostrarErrores = (e: Errores) => {
    setErrores(e);
    setEstado({ fase: "editando" });
    const donde = pasoConError(servicio, e, producto);
    if (donde) {
      setPaso(donde);
      setVisitados((v) => (v.includes(donde) ? v : [...v, donde]));
    }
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
    const r = validar(cuerpo, catalogo.productos, catalogo.colores);
    if (paso !== "resumen") {
      const aqui = r.ok ? {} : erroresDe(paso, r.errores);
      if (Object.keys(aqui).length) return mostrarErrores(aqui);
      setErrores({});
      return irA(pasos[indice + 1]);
    }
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
      const rechazados = archivos.length > sinSubir.length ? await confirmarArchivos(token) : 0;
      setEstado({ fase: "listo", codigo, token, sinSubir, rechazados });
    } catch (err) {
      if (err instanceof ErrorApi && err.errores) return mostrarErrores(err.errores);
      const tipo = err instanceof ErrorApi && err.tipo !== "no_encontrada" && err.tipo !== "ya_respondida" ? err.tipo : "servidor";
      setEstado({ fase: "fallo", tipo });
    }
  }

  const pide = (c: (typeof CAMPOS)[typeof servicio][number]) => CAMPOS[servicio].includes(c);
  const conMedidas = datos.x || datos.y || datos.z;
  /** Lo que se va a enviar, agrupado por el paso donde se edita. */
  const filas: { paso: PasoId; datos: [string, string | false | undefined][] }[] = [
    {
      paso: "servicio",
      datos: [["Servicio", nombreServicio(servicio)]],
    },
    {
      paso: "pieza",
      datos: [
        ["Producto", producto?.nombre],
        ...(producto ? detallar(producto, seleccion.configuracion, catalogo).map((d): [string, string] => [d.etiqueta, d.valor]) : []),
        ["Descripción", descripcion],
        ["Cantidad", pide("cantidad") && datos.cantidad],
        ["Medidas (mm)", !!medidas && !!conMedidas && `${datos.x} × ${datos.y} × ${datos.z}`],
        ["Material o color", material],
        ["Para cuándo", plazo],
      ],
    },
    {
      paso: "referencias",
      datos: [
        ["Archivos", archivos.map((a) => a.name).join(", ")],
        ["Enlace", enlace],
      ],
    },
    {
      paso: "contacto",
      datos: [
        ["Nombre", datos.nombre],
        ["WhatsApp", datos.telefono],
        ["Correo", datos.correo],
      ],
    },
  ];
  const visibles = filas.filter((f) => pasos.includes(f.paso));
  const resumen = () => visibles.flatMap((f) => f.datos.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`)).join("\n");

  if (estado.fase === "listo") {
    const enlace = `/cotizacion#${estado.token}`;
    return (
      <section id="cotizar" className="cotizar">
        <div className="ancho recibo" ref={aviso} tabIndex={-1} role="status">
          <span className="recibo-sello">
            <Icono tipo="listo" />
          </span>
          <h2>Solicitud recibida</h2>
          <p className="recibo-codigo">{estado.codigo}</p>
          <p>La revisaremos y verás el precio en tu página de seguimiento. Guarda el enlace: es privado y solo tú lo tienes.</p>
          {estado.sinSubir.length > 0 && (
            <p className="aviso">
              Tu solicitud se guardó, pero no pudimos subir: {estado.sinSubir.join(", ")}. Menciona el código cuando nos los envíes.
            </p>
          )}
          {estado.rechazados > 0 && (
            <p className="aviso">
              Tu solicitud se guardó, pero {estado.rechazados === 1 ? "un archivo no se pudo leer y se descartó" : `${estado.rechazados} archivos no se pudieron leer y se descartaron`}: su contenido no corresponde al formato. Menciona el código cuando nos lo envíes de nuevo.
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
                setVisitados(["servicio"]);
                setPaso("servicio");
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

  const campo = (nombre: Campo, etiqueta: string, control: (p: PropsControl) => ReactNode, extra: { ayuda?: string; clase?: string; opcional?: boolean } = {}) => (
    <Control nombre={nombre} etiqueta={etiqueta} error={errores[nombre]} {...extra}>
      {control}
    </Control>
  );
  const CONTROLES: Record<(typeof CAMPOS)[typeof servicio][number], () => ReactNode> = {
    descripcion: () =>
      campo(
        "descripcion",
        servicio === "producto" || servicio === "impresion" ? "Detalles" : "Cuéntanos tu idea",
        (p) => <textarea {...p} rows={4} value={datos.descripcion} onChange={cambiar("descripcion")} />,
        { ayuda: AYUDA[servicio], clase: "todo", opcional: servicio === "producto" || servicio === "impresion" },
      ),
    cantidad: () =>
      campo("cantidad", "Cantidad", (p) => (
        <input {...p} type="number" inputMode="numeric" min={1} step={1} value={datos.cantidad} onChange={cambiar("cantidad")} />
      )),
    medidas: () => (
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
    ),
    material: () =>
      campo("material", "Material o color", (p) => <input {...p} value={datos.material} onChange={cambiar("material")} />, {
        ayuda: "Si no sabes cuál, dinos si irá al sol, al calor o cargará peso.",
        opcional: true,
      }),
    plazo: () =>
      campo("plazo", "¿Para cuándo?", (p) => <input {...p} value={datos.plazo} onChange={cambiar("plazo")} />, {
        ayuda: "Una fecha o «sin apuro».",
        opcional: true,
      }),
  };

  const PASOS: Record<PasoId, () => ReactNode> = {
    servicio: () => (
      <div className="servicios-lista">
        {SERVICIOS.map((s) => (
          <label key={s.id}>
            <input
              type="radio"
              name="servicio"
              value={s.id}
              checked={servicio === s.id}
              onChange={() => {
                setErrores({});
                alElegir({ ...seleccion, servicio: s.id });
              }}
            />
            <span>
              <strong>{s.nombre}</strong>
              {DETALLE[s.id]}
            </span>
          </label>
        ))}
      </div>
    ),
    pieza: () => (
      <div className="rejilla">
        {servicio === "producto" && !producto && (
          <div className="campo todo" role="status">
            {fase === "cargando" ? (
              "Cargando el catálogo…"
            ) : fase === "fallo" ? (
              <>
                <p>No pudimos cargar el catálogo.</p>
                <button type="button" className="btn-linea" onClick={reintentar}>
                  Volver a intentar
                </button>
              </>
            ) : (
              "Por ahora no hay productos para pedir. Elige otro servicio y cuéntanos qué necesitas."
            )}
          </div>
        )}
        {servicio === "producto" && producto && (
          <>
            {campo(
              "productoId",
              "Producto",
              (p) => (
                <select
                  {...p}
                  value={productoId}
                  onChange={(e) => {
                    setErrores({});
                    alElegir({ servicio, ...elegir(buscarProducto(catalogo, e.target.value), catalogo.colores) });
                  }}
                >
                  {catalogo.productos
                    .filter((x) => solicitable(x) || x.id === productoId)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nombre}
                        {x.ejemplo ? " (demostración)" : ""}
                      </option>
                    ))}
                </select>
              ),
              { clase: "todo" },
            )}
            <Configurador
              producto={producto}
              catalogo={catalogo}
              valor={seleccion.configuracion}
              errores={errores}
              prefijo="c"
              alCambiar={(configuracion, campo) => {
                alElegir({ ...seleccion, configuracion });
                setErrores(({ [campo]: _, ...e }) => e);
              }}
            />
          </>
        )}
        {CAMPOS[servicio].map((c) => (
          <Fragment key={c}>{CONTROLES[c]()}</Fragment>
        ))}
      </div>
    ),
    referencias: () => (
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
            <span>{servicio === "impresion" ? "Adjuntar mi modelo 3D" : "Adjuntar fotos, bocetos o modelos"}</span>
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
          servicio === "impresion" ? "O un enlace para descargarlo" : "Enlace de referencia",
          (p) => <input {...p} type="url" inputMode="url" placeholder="https://" value={datos.enlace} onChange={cambiar("enlace", "archivos")} />,
          { clase: "todo", opcional: true },
        )}
      </div>
    ),
    contacto: () => (
      <>
        <div className="rejilla">
          {campo("nombre", "Nombre", (p) => <input {...p} autoComplete="name" value={datos.nombre} onChange={cambiar("nombre")} />, { clase: "todo" })}
          <Control nombre="telefono" etiqueta="WhatsApp" error={errores.telefono ?? errores.contacto}>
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
      </>
    ),
    resumen: () => (
      <div className="revision">
        {visibles.map((f) => (
          <div key={f.paso}>
            <dl>
              {f.datos.some(([, v]) => v) ? (
                f.datos.map(
                  ([k, v]) =>
                    v && (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ),
                )
              ) : (
                <div>
                  <dt>{TITULOS[f.paso]}</dt>
                  <dd>Sin adjuntos</dd>
                </div>
              )}
            </dl>
            <button type="button" onClick={() => irA(f.paso)} aria-label={`Editar: ${TITULOS[f.paso]}`}>
              Editar
            </button>
          </div>
        ))}
      </div>
    ),
  };

  return (
    <section id="cotizar" className="cotizar">
      <div className="ancho">
        <div className="titulo">
          <h2>Cotiza tu pieza</h2>
          <p>Cuéntanos lo que tengas. Lo que no sepas, déjalo vacío.</p>
        </div>
        <form ref={form} onSubmit={enviar} noValidate>
          <ol className="pasos" aria-label="Pasos de la cotización">
            {pasos.map((p, i) => (
              <li key={p} className={i < indice ? "hecho" : i === indice ? "actual" : ""}>
                <button type="button" disabled={enviando || !visitados.includes(p) || (i > indice && i > 0 && !visitados.includes(pasos[i - 1]))} aria-current={i === indice ? "step" : undefined} onClick={() => irA(p)}>
                  <span>{i + 1}</span> {{ servicio: "Servicio", pieza: "Pieza", referencias: "Referencias", contacto: "Contacto", resumen: "Resumen" }[p]}
                </button>
              </li>
            ))}
          </ol>
          <div className="form-paso">
            <fieldset key={paso} disabled={enviando} className="entra">
              <legend ref={titulo} tabIndex={-1}>
                {TITULOS[paso]}
                <span className="solo-lector">
                  , paso {indice + 1} de {pasos.length}
                </span>
              </legend>
              {PASOS[paso]()}
            </fieldset>
            {estado.fase === "fallo" && (
              <div className="aviso" ref={aviso} tabIndex={-1} role="alert">
                <strong>Tu solicitud no se envió.</strong>{" "}
                {estado.tipo === "red"
                  ? "Revisa tu conexión y vuelve a intentarlo. Tus datos siguen aquí."
                  : estado.tipo === "no_configurado"
                    ? "Todavía no estamos recibiendo solicitudes desde la página."
                    : estado.tipo === "demasiadas"
                      ? "Recibimos muchas solicitudes seguidas desde tu conexión. Inténtalo en una hora; tus datos siguen aquí."
                      : "Hubo un problema de nuestro lado. Inténtalo en unos minutos; tus datos siguen aquí."}
                {correo && (
                  <>
                    {" "}
                    También puedes escribir a <a href={`mailto:${correo}`}>{correo}</a>.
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
            <div className="form-pie">
              {indice > 0 && (
                <button type="button" className="btn-linea" disabled={enviando} onClick={() => irA(pasos[indice - 1])}>
                  Atrás
                </button>
              )}
              <button type="submit" className="btn" aria-disabled={enviando}>
                {enviando ? estado.texto : paso === "resumen" ? (producto && precio.tipo === "fijo" ? "Enviar pedido" : "Pedir cotización") : "Continuar"}
              </button>
            </div>
          </div>

          <aside className="ticket" aria-label="Tu cotización hasta ahora">
            <p className="ticket-servicio">
              {producto?.nombre ?? nombreServicio(servicio)}
              {pide("cantidad") && <span> × {datos.cantidad || "–"}</span>}
            </p>
            <div className="ticket-precio" aria-live="polite">
              <ResumenPrecio precio={precio} />
            </div>
            <p className="ticket-nota">{precio.tipo === "fijo" ? "Enviar el pedido no es un pago: antes coordinamos contigo." : "Pedir una cotización no te compromete a comprar."} Usamos tus datos solo para responderte.</p>
          </aside>
        </form>
      </div>
    </section>
  );
}
