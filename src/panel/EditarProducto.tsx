import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { DISPONIBILIDADES, MODALIDADES, publico, type Dimensiones, type Disponibilidad, type Modalidad, type Opcion } from "../../shared/catalogo";
import { validarProducto, type ProductoPanel, type Recursos } from "../../shared/panel";
import { Ficha } from "../components/Ficha";
import { ErrorPanel, pedir, subir, useAccion, useDatos } from "./api";
import { ChipProducto } from "./Productos";
import { enlace, ir, useAvisoAlLlegar, useSinGuardar } from "./ruta";
import { useAdmin } from "./sesion";
import { Avisos, Campo, Casilla, EntradaNumero, Espera, Lista, Numero, Texto, Titulo, Ventana } from "./ui";

const VACIO: ProductoPanel = {
  id: "", nombre: "", resumen: "", descripcion: "", categorias: [], imagenes: [], modelo: null, modelo3d: null, dimensiones: null, materiales: [], colores: [], variantes: [], opciones: [],
  modalidad: "cotizacion", disponibilidad: "borrador", precio: null, fabricacion: null, cuidados: [], limitaciones: [], relacionados: [], orden: 0, ejemplo: false,
  archivado: false, modeloArchivo: null, modeloNombre: null, modeloAutorizado: false, version: "",
};
const SIN_MEDIDAS = { x: null, y: null, z: null };

export function EditarProducto({ id }: { id: string }) {
  const lista = useDatos<ProductoPanel[]>("productos");
  const recursos = useDatos<Recursos>("recursos");
  const p = id === "nuevo" ? VACIO : lista.datos?.find((x) => x.id === id);
  const de = !lista.datos ? lista : recursos;
  return (
    <Espera de={de}>
      {p && recursos.datos && lista.datos ? (
        <Editor inicial={p} recursos={recursos.datos} todos={lista.datos} />
      ) : (
        <div className="vacio">
          <p>Este producto no existe.</p>
          <a {...enlace("/panel/productos")}>Volver a productos</a>
        </div>
      )}
    </Espera>
  );
}

function Editor({ inicial, recursos, todos }: { inicial: ProductoPanel; recursos: Recursos; todos: ProductoPanel[] }) {
  const admin = useAdmin();
  const [base, setBase] = useState(inicial);
  const [p, setP] = useState(inicial);
  const [previa, setPrevia] = useState(false);
  const [confirmar, setConfirmar] = useState<"" | "archivar">("");
  const a = useAccion();
  const llegada = useAvisoAlLlegar();
  const nuevo = !p.version;
  const bloqueado = p.archivado || (!admin && base.disponibilidad !== "borrador");
  const cambiado = useMemo(() => JSON.stringify(p) !== JSON.stringify(base), [p, base]);
  useSinGuardar(cambiado);
  const poner = (c: Partial<ProductoPanel>) => setP((x) => ({ ...x, ...c }));
  const e = a.errores;

  // Al volver con errores, el foco va al primero.
  useEffect(() => {
    if (Object.keys(e).length) document.querySelector<HTMLElement>('.editor [aria-invalid="true"]')?.focus();
  }, [e]);

  const guardar = (ev: FormEvent) => {
    ev.preventDefault();
    if (bloqueado) return;
    const publica = base.disponibilidad === "borrador" && p.disponibilidad !== "borrador";
    void a.correr(
      async () => {
        const r = validarProducto(p, ["/piezas/", "https://", "http://"]);
        if (!r.ok) throw new ErrorPanel("validacion", r.errores);
        const d = await pedir<ProductoPanel>("guardar-producto", { producto: p, version: p.version });
        setBase(d);
        setP(d);
        if (nuevo) ir(`/panel/productos/${d.id}`, { reemplazar: true, forzar: true, aviso: "Guardado." });
      },
      publica ? "Publicado. Puede tardar un minuto en verse en la página." : "Guardado.",
    );
  };
  const duplicar = () => a.correr(async () => ir(`/panel/productos/${(await pedir<ProductoPanel>("duplicar-producto", { id: p.id })).id}`, { aviso: "Copia creada como borrador." }));
  const archivar = async () => {
    const ok = await a.correr(async () => {
      await pedir("archivar-producto", { id: p.id, archivado: !p.archivado });
      const d = (await pedir<ProductoPanel[]>("productos")).find((x) => x.id === p.id)!;
      setBase(d);
      setP(d);
    }, p.archivado ? "Restaurado como borrador. Publícalo cuando esté listo." : "Archivado. Ya no aparece en la página.");
    if (ok) setConfirmar("");
  };

  const materiales = recursos.materiales.filter((m) => m.estado !== "agotado" || p.materiales.some((x) => x.id === m.id));
  const nombreDe = (lista: { id: string; nombre: string }[], id: string) => lista.find((x) => x.id === id)?.nombre ?? id;
  const elegibles = (de: { id: string }[], lista: { id: string; nombre: string }[]): [string, string][] => [["", "Cualquiera"], ...de.map((x): [string, string] => [x.id, nombreDe(lista, x.id)])];
  const sinConfirmar = [...p.materiales.filter((x) => recursos.materiales.find((m) => m.id === x.id)?.estado !== "disponible"), ...p.colores.filter((x) => recursos.colores.find((m) => m.id === x.id)?.estado !== "disponible")].map((x) => nombreDe([...recursos.materiales, ...recursos.colores], x.id));

  return (
    <form className="editor" onSubmit={guardar} noValidate>
      <Titulo
        volver={<a {...enlace("/panel/productos")}>Productos</a>}
        acciones={
          <>
            <button type="button" className="btn-linea" onClick={() => setPrevia(true)}>
              Vista previa
            </button>
            {!nuevo && (
              <button type="button" className="btn-linea" aria-disabled={a.ocupado} onClick={duplicar}>
                Duplicar
              </button>
            )}
            {!nuevo && admin && (
              <button type="button" className="btn-linea" onClick={() => (p.archivado ? void archivar() : setConfirmar("archivar"))}>
                {p.archivado ? "Restaurar" : "Archivar"}
              </button>
            )}
          </>
        }
      >
        {base.nombre || "Nuevo producto"}
      </Titulo>
      {bloqueado && <p className="nota">{p.archivado ? "Está archivado: restáuralo para editarlo." : "Está publicado. Solo un administrador puede cambiarlo; puedes duplicarlo y trabajar en la copia."}</p>}

      <fieldset disabled={bloqueado} className="editor-campos">
        <Bloque titulo="Lo esencial">
          <Texto ancho etiqueta="Nombre" max={100} valor={p.nombre} alCambiar={(nombre) => poner({ nombre })} error={e.nombre} />
          <Texto ancho etiqueta="Resumen" max={160} valor={p.resumen} alCambiar={(resumen) => poner({ resumen })} error={e.resumen} ayuda="Una frase para la tarjeta del catálogo." />
          <Texto ancho etiqueta="Descripción" lineas={5} max={3000} valor={p.descripcion} alCambiar={(descripcion) => poner({ descripcion })} error={e.descripcion} />
          <fieldset className="todo marcas" aria-invalid={!!e.categorias} tabIndex={e.categorias ? -1 : undefined}>
            <legend className="campo-etiqueta">Categorías</legend>
            {recursos.categorias.length ? (
              recursos.categorias.map((c) => (
                <Casilla key={c.id} valor={p.categorias.includes(c.id)} alCambiar={(v) => poner({ categorias: v ? [...p.categorias, c.id] : p.categorias.filter((x) => x !== c.id) })}>
                  {c.nombre}
                  {!c.activa && " (inactiva)"}
                </Casilla>
              ))
            ) : (
              <span className="campo-ayuda">Primero crea una en «Categorías».</span>
            )}
            {e.categorias && <span className="campo-error">{e.categorias}</span>}
          </fieldset>
        </Bloque>

        <Bloque titulo="Imágenes">
          <Imagenes p={p} poner={poner} error={e.imagenes} />
        </Bloque>

        <Bloque titulo="Modelo 3D" nota="Opcional. Se verá girando en la ficha.">
          <Modelo p={p} poner={poner} admin={admin} />
        </Bloque>

        <Bloque titulo="Precio y fabricación">
          <Lista etiqueta="Cómo se vende" valor={p.modalidad} alCambiar={(modalidad: Modalidad) => poner({ modalidad })} opciones={Object.entries(MODALIDADES) as [Modalidad, string][]} />
          <Numero etiqueta="Precio base (Bs)" opcional={p.modalidad === "cotizacion"} valor={p.precio} alCambiar={(precio) => poner({ precio })} error={e.precio} ayuda="Vacío = por definir. No se muestra ningún precio." />
          <Medidas valor={p.dimensiones} alCambiar={(dimensiones) => poner({ dimensiones })} error={e.dimensiones} />
          <Campo etiqueta="Fabricación en días" opcional error={e.fabricacion} ayuda="Desde y hasta.">
            {(x) => (
              <div className="dos">
                <EntradaNumero {...x} placeholder="Desde" valor={p.fabricacion?.min ?? null} alCambiar={(min) => poner({ fabricacion: rango(min, p.fabricacion?.max ?? null) })} />
                <EntradaNumero aria-label="Hasta, en días" aria-invalid={!!e.fabricacion} placeholder="Hasta" valor={p.fabricacion?.max ?? null} alCambiar={(max) => poner({ fabricacion: rango(p.fabricacion?.min ?? null, max) })} />
              </div>
            )}
          </Campo>
        </Bloque>

        <Bloque titulo="Materiales y colores" nota="Marca solo lo que el cliente puede elegir. El recargo se suma al precio base; vacío significa que se cotiza.">
          <Recargos titulo="Materiales" lista={materiales} valor={p.materiales} error={e.materiales} alCambiar={(m) => poner({ materiales: m })} />
          <Recargos titulo="Colores" lista={recursos.colores} valor={p.colores} error={e.colores} alCambiar={(c) => poner({ colores: c })} />
          {sinConfirmar.length > 0 && <p className="nota todo">Aún no se muestran al cliente, porque no figuran como disponibles: {sinConfirmar.join(", ")}.</p>}
        </Bloque>

        <Bloque titulo="Tamaños y variantes" nota="Cada una puede tener su precio y medidas, y limitarse a un material o color.">
          <div className="todo repetidos">
            {p.variantes.map((v, i) => {
              const cambiar = (c: Partial<typeof v>) => poner({ variantes: p.variantes.map((x, j) => (j === i ? { ...x, ...c } : x)) });
              return (
                <fieldset key={i} className="repetido rejilla">
                  <legend className="solo-lector">Variante {i + 1}</legend>
                  <Texto etiqueta="Nombre" max={60} valor={v.nombre} alCambiar={(nombre) => cambiar({ nombre })} error={e[`variantes.${i}.nombre`]} />
                  <Numero etiqueta="Precio (Bs)" opcional valor={v.precio} alCambiar={(precio) => cambiar({ precio })} error={e[`variantes.${i}.precio`]} ayuda="Vacío = usa el precio base." />
                  <Medidas valor={v.dimensiones} alCambiar={(dimensiones) => cambiar({ dimensiones })} error={e[`variantes.${i}.dimensiones`]} />
                  <Lista etiqueta="Solo en material" valor={v.materialId ?? ""} alCambiar={(x) => cambiar({ materialId: x || null })} opciones={elegibles(p.materiales, recursos.materiales)} error={e[`variantes.${i}.materialId`]} />
                  <Lista etiqueta="Solo en color" valor={v.colorId ?? ""} alCambiar={(x) => cambiar({ colorId: x || null })} opciones={elegibles(p.colores, recursos.colores)} error={e[`variantes.${i}.colorId`]} />
                  <div className="repetido-pie">
                    <Casilla valor={v.disponible !== false} alCambiar={(disponible) => cambiar({ disponible })}>
                      Se ofrece ahora
                    </Casilla>
                    <button type="button" className="quitar" onClick={() => poner({ variantes: p.variantes.filter((_, j) => j !== i) })}>
                      Quitar
                    </button>
                  </div>
                </fieldset>
              );
            })}
            <button type="button" className="btn-linea" onClick={() => poner({ variantes: [...p.variantes, { id: "", nombre: "", precio: null, dimensiones: null, materialId: null, colorId: null, disponible: true }] })}>
              Añadir variante
            </button>
          </div>
        </Bloque>

        <Bloque titulo="Personalización" nota="Lo que se le pregunta al cliente antes de pedir.">
          <Opciones valor={p.opciones} alCambiar={(opciones) => poner({ opciones })} errores={e} />
        </Bloque>

        <Bloque titulo="Cuidados y límites">
          <Frases etiqueta="Cuidados" valor={p.cuidados} alCambiar={(cuidados) => poner({ cuidados })} />
          <Frases etiqueta="Limitaciones" valor={p.limitaciones} alCambiar={(limitaciones) => poner({ limitaciones })} />
          <fieldset className="todo marcas">
            <legend className="campo-etiqueta">
              Productos relacionados <i>opcional, hasta 6</i>
            </legend>
            {todos.filter((x) => x.id !== p.id && !x.archivado).map((x) => (
              <Casilla key={x.id} valor={p.relacionados.includes(x.id)} disabled={!p.relacionados.includes(x.id) && p.relacionados.length >= 6} alCambiar={(v) => poner({ relacionados: v ? [...p.relacionados, x.id] : p.relacionados.filter((y) => y !== x.id) })}>
                {x.nombre}
              </Casilla>
            ))}
            {todos.filter((x) => x.id !== p.id && !x.archivado).length === 0 && <span className="campo-ayuda">Cuando haya más productos podrás relacionarlos.</span>}
          </fieldset>
          <Numero etiqueta="Posición en el catálogo" valor={p.orden} alCambiar={(orden) => poner({ orden: orden ?? 0 })} error={e.orden} ayuda="Los números menores salen primero." />
        </Bloque>
      </fieldset>

      <div className="editor-pie">
        <div>
          <Avisos error={a.error} hecho={cambiado ? "" : a.hecho || (a.error ? "" : llegada)} />
        </div>
        {!bloqueado && (
          <>
            {nuevo || !admin ? (
              <p className="campo-ayuda">{nuevo ? "Se guarda como borrador: nadie lo ve hasta publicarlo." : "Un administrador lo publica cuando esté listo."}</p>
            ) : (
              <label>
                <span>Estado</span>
                <select value={p.disponibilidad} onChange={(x) => poner({ disponibilidad: x.target.value as Disponibilidad })}>
                  {Object.entries(DISPONIBILIDADES).map(([v, d]) => (
                    <option key={v} value={v}>
                      {d.nombre}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button className="btn" aria-disabled={a.ocupado}>
              {a.ocupado ? "Guardando…" : nuevo ? "Guardar borrador" : base.disponibilidad === "borrador" && p.disponibilidad !== "borrador" ? "Guardar y publicar" : "Guardar cambios"}
            </button>
          </>
        )}
        {!nuevo && <ChipProducto p={base} />}
      </div>

      {previa && <Previa p={p} recursos={recursos} todos={todos} alCerrar={() => setPrevia(false)} />}
      {confirmar && (
        <Ventana titulo="¿Archivar este producto?" boton="Archivar" ocupado={a.ocupado} error={a.error} alCerrar={() => setConfirmar("")} alEnviar={archivar}>
          <p>Saldrá del catálogo. Las cotizaciones que ya lo mencionan no cambian, y puedes restaurarlo después.</p>
          {cambiado && <p>Los cambios sin guardar se perderán.</p>}
        </Ventana>
      )}
    </form>
  );
}

const rango = (min: number | null, max: number | null) => (min == null && max == null ? null : ({ min, max } as { min: number; max: number }));

function Bloque({ titulo, nota, children }: { titulo: string; nota?: string; children: ReactNode }) {
  return (
    <section className="bloque">
      <h2>{titulo}</h2>
      {nota && <p className="campo-ayuda">{nota}</p>}
      <div className="rejilla">{children}</div>
    </section>
  );
}

function Medidas({ valor, alCambiar, error }: { valor: Dimensiones | null; alCambiar: (d: Dimensiones | null) => void; error?: string }) {
  const v = (valor ?? SIN_MEDIDAS) as Record<"x" | "y" | "z", number | null>;
  const cambiar = (eje: "x" | "y" | "z", n: number | null) => {
    const d = { ...v, [eje]: n };
    alCambiar(d.x == null && d.y == null && d.z == null ? null : (d as Dimensiones));
  };
  return (
    <Campo etiqueta="Medidas en mm" opcional error={error}>
      {(a) => (
        <div className="medidas">
          <EntradaNumero {...a} aria-label="Largo en mm" placeholder="Largo" valor={v.x} alCambiar={(n) => cambiar("x", n)} />
          <EntradaNumero aria-label="Ancho en mm" aria-invalid={!!error} placeholder="Ancho" valor={v.y} alCambiar={(n) => cambiar("y", n)} />
          <EntradaNumero aria-label="Alto en mm" aria-invalid={!!error} placeholder="Alto" valor={v.z} alCambiar={(n) => cambiar("z", n)} />
        </div>
      )}
    </Campo>
  );
}

function Recargos({ titulo, lista, valor, alCambiar, error }: { titulo: string; lista: { id: string; nombre: string }[]; valor: ProductoPanel["materiales"]; alCambiar: (v: ProductoPanel["materiales"]) => void; error?: string }) {
  return (
    <fieldset className="recargos">
      <legend className="campo-etiqueta">{titulo}</legend>
      {lista.map((x) => {
        const puesto = valor.find((v) => v.id === x.id);
        return (
          <div key={x.id}>
            <Casilla valor={!!puesto} alCambiar={(v) => alCambiar(v ? [...valor, { id: x.id, recargo: 0 }] : valor.filter((y) => y.id !== x.id))}>
              {x.nombre}
            </Casilla>
            {puesto && <EntradaNumero aria-label={`Recargo de ${x.nombre} en bolivianos`} aria-invalid={!!error} placeholder="Se cotiza" valor={puesto.recargo} alCambiar={(n) => alCambiar(valor.map((y) => (y.id === x.id ? { ...y, recargo: n } : y)))} />}
          </div>
        );
      })}
      {!lista.length && <span className="campo-ayuda">Primero regístralos en «Materiales y colores».</span>}
      {error && <span className="campo-error">{error}</span>}
    </fieldset>
  );
}

const Frases = ({ etiqueta, valor, alCambiar }: { etiqueta: string; valor: string[]; alCambiar: (v: string[]) => void }) => (
  <Texto etiqueta={etiqueta} opcional lineas={4} valor={valor.join("\n")} alCambiar={(t) => alCambiar(t ? t.split("\n") : [])} ayuda="Una por línea." />
);

function Imagenes({ p, poner, error }: { p: ProductoPanel; poner: (c: Partial<ProductoPanel>) => void; error?: string }) {
  const a = useAccion();
  const elegir = (archivos: File[]) =>
    a.correr(async () => {
      let lista = p.imagenes;
      for (const f of archivos.slice(0, 12 - lista.length)) {
        const { src } = await subir("imagen", f);
        lista = [...lista, { src: src!, alt: "" }];
        poner({ imagenes: lista });
      }
    });
  const mover = (i: number, a: number) => {
    const l = [...p.imagenes];
    [l[i], l[a]] = [l[a], l[i]];
    poner({ imagenes: l });
  };
  return (
    <div className="todo">
      {p.imagenes.length > 0 && (
        <ul className="galeria">
          {p.imagenes.map((im, i) => (
            <li key={im.src}>
              <img src={im.src} alt="" width="160" height="120" />
              <input aria-label={`Descripción de la imagen ${i + 1}`} placeholder="Describe la imagen" maxLength={200} value={im.alt} onChange={(x) => poner({ imagenes: p.imagenes.map((y, j) => (j === i ? { ...y, alt: x.target.value } : y)) })} />
              <div>
                {i === 0 ? <span>Principal</span> : <button type="button" onClick={() => mover(i, i - 1)}>Adelantar</button>}
                <button type="button" className="quitar" aria-label={`Quitar imagen ${i + 1}`} onClick={() => poner({ imagenes: p.imagenes.filter((_, j) => j !== i) })}>
                  Quitar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Subir texto={a.ocupado ? "Subiendo…" : "Subir imágenes"} acepta=".webp,.jpg,.jpeg,.png" varios invalido={!!error} ocupado={a.ocupado} alElegir={elegir} />
      <span className={a.error || error ? "campo-error" : "campo-ayuda"} role={a.error ? "alert" : undefined}>
        {a.error ? (a.errores.archivo ?? a.error) : (error ?? "JPG, PNG o WebP de hasta 5 MB. La primera es la principal.")}
      </span>
    </div>
  );
}

export function Subir({ texto, acepta, varios, ocupado, invalido, alElegir }: { texto: string; acepta: string; varios?: boolean; ocupado?: boolean; invalido?: boolean; alElegir: (f: File[]) => void }) {
  return (
    <label className="adjuntar">
      <input
        type="file"
        accept={acepta}
        multiple={varios}
        disabled={ocupado}
        aria-invalid={invalido}
        onChange={(e) => {
          const f = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (f.length) alElegir(f);
        }}
      />
      <span>{texto}</span>
    </label>
  );
}

function Modelo({ p, poner, admin }: { p: ProductoPanel; poner: (c: Partial<ProductoPanel>) => void; admin: boolean }) {
  const a = useAccion();
  const elegir = ([f]: File[]) =>
    a.correr(async () => {
      const { id } = await subir("modelo", f);
      // un archivo nuevo necesita su propia autorización
      poner({ modeloArchivo: id, modeloNombre: f.name, modeloAutorizado: false, modelo3d: /\.stl$/i.test(f.name) ? "stl" : "glb" });
    });
  return (
    <div className="todo modelo-3d">
      {p.modeloArchivo && (
        <>
          <p>
            <strong>{p.modeloNombre}</strong>{" "}
            <button type="button" className="quitar" onClick={() => poner({ modeloArchivo: null, modeloNombre: null, modeloAutorizado: false, modelo3d: null })}>
              Quitar
            </button>
          </p>
          <Casilla valor={p.modeloAutorizado} disabled={!admin} alCambiar={(modeloAutorizado) => poner({ modeloAutorizado })}>
            Autorizo mostrarlo en la página. Quien lo vea podría copiar el archivo.
          </Casilla>
          {!admin && <span className="campo-ayuda">Lo autoriza un administrador.</span>}
        </>
      )}
      <Subir texto={a.ocupado ? "Subiendo…" : p.modeloArchivo ? "Cambiar modelo" : "Subir modelo"} acepta=".glb,.stl" ocupado={a.ocupado} alElegir={elegir} />
      <span className={a.error ? "campo-error" : "campo-ayuda"} role={a.error ? "alert" : undefined}>
        {a.error ? (a.errores.archivo ?? a.error) : "GLB o STL de hasta 15 MB. Usa una versión ligera, no el archivo de impresión."}
      </span>
    </div>
  );
}

const TIPOS: [Opcion["tipo"], string][] = [["texto", "Texto corto"], ["lista", "Elegir de una lista"], ["modificacion", "Pedir un cambio (se cotiza)"], ["referencias", "Adjuntar referencias"]];
function Opciones({ valor, alCambiar, errores }: { valor: Opcion[]; alCambiar: (v: Opcion[]) => void; errores: Record<string, string> }) {
  const cambiar = (i: number, c: object) => alCambiar(valor.map((x, j) => (j === i ? ({ ...x, ...c } as Opcion) : x)));
  return (
    <div className="todo repetidos">
      {valor.map((o, i) => (
        <fieldset key={i} className="repetido rejilla">
          <legend className="solo-lector">Opción {i + 1}</legend>
          <Texto etiqueta="Qué se pide" max={60} valor={o.etiqueta} alCambiar={(etiqueta) => cambiar(i, { etiqueta })} error={errores[`opciones.${i}.etiqueta`]} />
          <Lista etiqueta="Tipo" valor={o.tipo} opciones={TIPOS} alCambiar={(tipo) => cambiar(i, tipo === "lista" ? { tipo, valores: [{ id: "", nombre: "", recargo: 0 }] } : { tipo, max: 60, recargo: tipo === "texto" ? 0 : undefined })} />
          <Texto ancho etiqueta="Ayuda" opcional max={160} valor={o.ayuda ?? ""} alCambiar={(ayuda) => cambiar(i, { ayuda })} />
          {(o.tipo === "texto" || o.tipo === "modificacion") && <Numero etiqueta="Largo máximo" valor={o.max} alCambiar={(max) => cambiar(i, { max })} error={errores[`opciones.${i}.max`]} />}
          {o.tipo === "texto" && <Numero etiqueta="Recargo (Bs)" valor={o.recargo} alCambiar={(recargo) => cambiar(i, { recargo })} error={errores[`opciones.${i}.recargo`]} ayuda="Vacío = se cotiza." />}
          {o.tipo === "lista" && (
            <div className="todo valores">
              {o.valores.map((v, j) => {
                const err = errores[`opciones.${i}.valores.${j}`];
                const valorNuevo = (c: object) => cambiar(i, { valores: o.valores.map((x, k) => (k === j ? { ...x, ...c } : x)) });
                return (
                  <div key={j}>
                    <input aria-label={`Valor ${j + 1}`} aria-invalid={!!err} placeholder="Valor" maxLength={60} value={v.nombre} onChange={(x) => valorNuevo({ nombre: x.target.value })} />
                    <EntradaNumero aria-label={`Recargo del valor ${j + 1} en bolivianos`} aria-invalid={!!err} placeholder="Se cotiza" valor={v.recargo} alCambiar={(recargo) => valorNuevo({ recargo })} />
                    <button type="button" className="quitar" aria-label={`Quitar valor ${j + 1}`} onClick={() => cambiar(i, { valores: o.valores.filter((_, k) => k !== j) })}>
                      Quitar
                    </button>
                    {err && <span className="campo-error">{err}</span>}
                  </div>
                );
              })}
              <button type="button" className="btn-linea" onClick={() => cambiar(i, { valores: [...o.valores, { id: "", nombre: "", recargo: 0 }] })}>
                Añadir valor
              </button>
              {errores[`opciones.${i}.valores`] && <span className="campo-error">{errores[`opciones.${i}.valores`]}</span>}
            </div>
          )}
          <div className="repetido-pie">
            {o.tipo !== "referencias" ? (
              <Casilla valor={!!o.obligatoria} alCambiar={(obligatoria) => cambiar(i, { obligatoria })}>
                Es obligatorio
              </Casilla>
            ) : (
              <span />
            )}
            <button type="button" className="quitar" onClick={() => alCambiar(valor.filter((_, j) => j !== i))}>
              Quitar
            </button>
          </div>
        </fieldset>
      ))}
      <button type="button" className="btn-linea" onClick={() => alCambiar([...valor, { id: "", tipo: "texto", etiqueta: "", ayuda: "", max: 30, recargo: 0, obligatoria: false }])}>
        Añadir opción
      </button>
    </div>
  );
}

/** La misma ficha de la página, con lo que hay en pantalla aunque no esté guardado. */
function Previa({ p, recursos, todos, alCerrar }: { p: ProductoPanel; recursos: Recursos; todos: ProductoPanel[]; alCerrar: () => void }) {
  const catalogo = useMemo(() => {
    const visto = { ...p, id: p.id || "nuevo", nombre: p.nombre || "Sin nombre", modelo3d: p.modeloAutorizado ? p.modelo3d : null, disponibilidad: p.disponibilidad === "borrador" ? ("bajo_pedido" as const) : p.disponibilidad };
    return publico({
      categorias: recursos.categorias.filter((c) => c.activa),
      materiales: recursos.materiales.filter((m) => m.estado === "disponible"),
      colores: recursos.colores.filter((c) => c.estado === "disponible"),
      productos: [visto, ...todos.filter((x) => x.id !== p.id && !x.archivado)],
    });
  }, [p, recursos, todos]);
  return (
    <Ficha
      producto={catalogo.productos[0]}
      catalogo={catalogo}
      alAbrir={() => {}}
      alCotizar={() => {}}
      alCerrar={alCerrar}
      previa={{ modelo: async () => (await pedir<{ url: string }>("bajar-archivo", { id: p.modeloArchivo, ver: true })).url }}
    />
  );
}
