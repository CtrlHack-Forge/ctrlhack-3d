import { useState } from "react";
import { EXISTENCIAS, validarCategoria, validarColor, validarMaterial, type CategoriaPanel, type ColorPanel, type Existencia, type MaterialPanel, type Recursos } from "../../shared/panel";
import { ErrorPanel, pedir, subir, useAccion, useDatos } from "./api";
import { Subir } from "./EditarProducto";
import { enlace } from "./ruta";
import { useAdmin } from "./sesion";
import { Casilla, Chip, Espera, Lista, Numero, Texto, Titulo, Vacio, Ventana } from "./ui";

const EXISTE = Object.entries(EXISTENCIAS) as [Existencia, string][];
const ChipExistencia = ({ de }: { de: Existencia }) => <Chip tono={de === "disponible" ? "bien" : de === "agotado" ? "mal" : "atencion"}>{EXISTENCIAS[de]}</Chip>;
const usados = (n: number) => (n ? `${n} ${n === 1 ? "producto" : "productos"}` : "Sin usar");

/** Abre, valida y guarda en una ventana. El servidor vuelve a validar. */
function useEdicion<T extends { id: string }>(op: string, validar: (v: unknown) => { ok: true; valor: unknown } | { ok: false; errores: Record<string, string> }, recargar: () => Promise<void>) {
  const [v, setV] = useState<T | null>(null);
  const [nueva, setNueva] = useState(false);
  const a = useAccion();
  return {
    v: v as T,
    abierta: !!v,
    nueva,
    a,
    abrir(x: T, esNueva = false) {
      a.limpiar();
      a.setErrores({});
      setNueva(esNueva);
      setV(x);
    },
    cerrar: () => setV(null),
    poner: (c: Partial<T>) => setV((x) => x && { ...x, ...c }),
    guardar: async () => {
      const ok = await a.correr(async () => {
        const r = validar(v);
        if (!r.ok) throw new ErrorPanel("validacion", r.errores);
        await pedir(op, { nueva, valor: v });
      });
      if (!ok) return;
      setV(null);
      await recargar();
    },
  };
}

export function Categorias() {
  const admin = useAdmin();
  const r = useDatos<Recursos>("recursos");
  const e = useEdicion<CategoriaPanel>("guardar-categoria", (v) => validarCategoria(v, ["/piezas/", "http"]), r.recargar);
  const lista = r.datos?.categorias ?? [];
  const foto = useAccion();
  const nueva = () => e.abrir({ id: "", nombre: "", descripcion: "", imagen: "", orden: lista.length + 1, activa: true, usos: 0 }, true);
  return (
    <>
      <Titulo
        acciones={
          admin && (
            <button type="button" className="btn" onClick={nueva}>
              Nueva categoría
            </button>
          )
        }
      >
        Categorías
      </Titulo>
      <Espera de={r}>
        {lista.length ? (
          <table className="tabla">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Orden</th>
                <th>Productos</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id}>
                  <td data-label="Nombre">{admin ? <button type="button" className="fila-abrir" onClick={() => e.abrir(c)}>{c.nombre}</button> : c.nombre}</td>
                  <td data-label="Orden">{c.orden}</td>
                  <td data-label="Productos">{usados(c.usos)}</td>
                  <td data-label="Estado">
                    <Chip tono={c.activa ? "bien" : "neutro"}>{c.activa ? "Activa" : "Inactiva"}</Chip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Vacio>
            <p>Todavía no hay categorías. Sirven para agrupar y filtrar el catálogo.</p>
          </Vacio>
        )}
      </Espera>
      {e.abierta && (
        <Ventana titulo={e.nueva ? "Nueva categoría" : "Editar categoría"} boton="Guardar" ocupado={e.a.ocupado || foto.ocupado} error={e.a.error} alCerrar={e.cerrar} alEnviar={e.guardar}>
          <Texto etiqueta="Nombre" max={60} valor={e.v.nombre} alCambiar={(nombre) => e.poner({ nombre })} error={e.a.errores.nombre} />
          <Texto etiqueta="Descripción" opcional lineas={2} max={300} valor={e.v.descripcion} alCambiar={(descripcion) => e.poner({ descripcion })} error={e.a.errores.descripcion} ayuda="Se muestra al filtrar por esta categoría." />
          <div className="campo">
            <span className="campo-etiqueta">
              Imagen representativa <i>opcional</i>
            </span>
            {e.v.imagen && <img className="miniatura" src={e.v.imagen} alt="" width="160" height="120" />}
            <Subir
              texto={foto.ocupado ? "Subiendo…" : e.v.imagen ? "Cambiar imagen" : "Subir imagen"}
              acepta=".webp,.jpg,.jpeg,.png"
              ocupado={foto.ocupado}
              alElegir={([f]) => foto.correr(async () => e.poner({ imagen: (await subir("imagen", f)).src! }))}
            />
            {(foto.error || e.a.errores.imagen) && <span className="campo-error" role="alert">{foto.errores.archivo ?? (foto.error || e.a.errores.imagen)}</span>}
          </div>
          <Numero etiqueta="Orden" valor={e.v.orden} alCambiar={(orden) => e.poner({ orden: orden ?? 0 })} error={e.a.errores.orden} />
          <Casilla valor={e.v.activa} alCambiar={(activa) => e.poner({ activa })}>
            Visible en la página
          </Casilla>
          {!e.nueva && <Relacionados categoria={e.v.id} />}
          {!e.v.activa && e.v.usos > 0 && <p className="nota">{e.v.usos === 1 ? "Su producto seguirá publicado" : `Sus ${e.v.usos} productos seguirán publicados`}, sin esta categoría a la vista.</p>}
        </Ventana>
      )}
    </>
  );
}

function Relacionados({ categoria }: { categoria: string }) {
  const r = useDatos<{ id: string; nombre: string; categorias: string[] }[]>("productos");
  const suyos = r.datos?.filter((p) => p.categorias.includes(categoria)) ?? [];
  if (!suyos.length) return null;
  return (
    <div className="campo">
      <span className="campo-etiqueta">Productos en esta categoría</span>
      <ul className="renglones">
        {suyos.map((p) => (
          <li key={p.id}>
            <a {...enlace(`/panel/productos/${p.id}`)}>{p.nombre}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Materiales() {
  const admin = useAdmin();
  const r = useDatos<Recursos>("recursos");
  const m = useEdicion<MaterialPanel>("guardar-material", validarMaterial, r.recargar);
  const c = useEdicion<ColorPanel>("guardar-color", validarColor, r.recargar);
  const d = r.datos;
  const costo = m.v?.costo ?? { costo_kg: null, densidad: null, notas: "" };
  return (
    <>
      <Titulo>Materiales y colores</Titulo>
      <p className="panel-nota">Solo lo marcado como «Disponible» se le ofrece al cliente. Deja en «Por confirmar» lo que todavía no hayan comprobado.</p>
      <Espera de={r}>
        {d && (
          <>
            <section className="bloque">
              <div className="bloque-titulo">
                <h2>Materiales</h2>
                {admin && (
                  <button type="button" className="btn-linea" onClick={() => m.abrir({ id: "", nombre: "", tipo: "", nota: "", descripcion: "", caracteristicas: [], observaciones: "", orden: d.materiales.length + 1, estado: "por_confirmar", usos: 0, costo: null }, true)}>
                    Nuevo material
                  </button>
                )}
              </div>
              {d.materiales.length ? (
                <table className="tabla">
                  <thead>
                    <tr>
                      <th>Material</th>
                      <th>Tipo</th>
                      <th>Se usa en</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.materiales.map((x) => (
                      <tr key={x.id}>
                        <td data-label="Material">{admin ? <button type="button" className="fila-abrir" onClick={() => m.abrir(x)}>{x.nombre}</button> : x.nombre}</td>
                        <td data-label="Tipo">{x.tipo || "Sin definir"}</td>
                        <td data-label="Se usa en">{usados(x.usos)}</td>
                        <td data-label="Estado"><ChipExistencia de={x.estado} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Vacio>
                  <p>Aún no hay materiales. Registra los que realmente usan.</p>
                </Vacio>
              )}
            </section>
            <section className="bloque">
              <div className="bloque-titulo">
                <h2>Colores</h2>
                {admin && (
                  <button type="button" className="btn-linea" onClick={() => c.abrir({ id: "", nombre: "", hex: "#b87333", orden: d.colores.length + 1, estado: "por_confirmar", materiales: [], usos: 0 }, true)}>
                    Nuevo color
                  </button>
                )}
              </div>
              {d.colores.length ? (
                <table className="tabla">
                  <thead>
                    <tr>
                      <th>Color</th>
                      <th>Materiales</th>
                      <th>Se usa en</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.colores.map((x) => (
                      <tr key={x.id}>
                        <td data-label="Color">
                          <span className="con-muestra">
                            <i className="muestra" style={{ background: x.hex }} aria-hidden="true" />
                            {admin ? <button type="button" className="fila-abrir" onClick={() => c.abrir(x)}>{x.nombre}</button> : x.nombre}
                          </span>
                        </td>
                        <td data-label="Materiales">{x.materiales.length ? x.materiales.map((id) => d.materiales.find((y) => y.id === id)?.nombre ?? id).join(", ") : "Todos"}</td>
                        <td data-label="Se usa en">{usados(x.usos)}</td>
                        <td data-label="Estado"><ChipExistencia de={x.estado} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Vacio>
                  <p>Aún no hay colores registrados.</p>
                </Vacio>
              )}
            </section>
          </>
        )}
      </Espera>
      {m.abierta && (
        <Ventana titulo={m.nueva ? "Nuevo material" : "Editar material"} boton="Guardar" ocupado={m.a.ocupado} error={m.a.error} alCerrar={m.cerrar} alEnviar={m.guardar}>
          <Texto etiqueta="Nombre" max={60} valor={m.v.nombre} alCambiar={(nombre) => m.poner({ nombre })} error={m.a.errores.nombre} />
          <Texto etiqueta="Tipo" opcional max={60} valor={m.v.tipo} alCambiar={(tipo) => m.poner({ tipo })} ayuda="Por ejemplo, filamento o resina." />
          <Lista etiqueta="Disponibilidad" valor={m.v.estado} alCambiar={(estado) => m.poner({ estado })} opciones={EXISTE} />
          <Texto etiqueta="Nota para el cliente" opcional max={160} valor={m.v.nota} alCambiar={(nota) => m.poner({ nota })} ayuda="La lee al elegir este material." />
          <Texto etiqueta="Descripción" opcional lineas={3} max={1000} valor={m.v.descripcion} alCambiar={(descripcion) => m.poner({ descripcion })} />
          <Texto etiqueta="Características" opcional lineas={3} valor={m.v.caracteristicas.join("\n")} alCambiar={(t) => m.poner({ caracteristicas: t ? t.split("\n") : [] })} ayuda="Una por línea." />
          <Texto etiqueta="Observaciones internas" opcional lineas={2} max={1000} valor={m.v.observaciones} alCambiar={(observaciones) => m.poner({ observaciones })} ayuda="Solo las ve el equipo." />
          <details>
            <summary>Costos (solo administradores)</summary>
            <p className="campo-ayuda">Se guardan para el cálculo automático de la siguiente fase. Hoy no cambian ningún precio.</p>
            <Numero etiqueta="Costo por kg (Bs)" opcional valor={costo.costo_kg} alCambiar={(costo_kg) => m.poner({ costo: { ...costo, costo_kg } })} error={m.a.errores["costo.costo_kg"]} />
            <Numero etiqueta="Densidad (g/cm³)" opcional valor={costo.densidad} alCambiar={(densidad) => m.poner({ costo: { ...costo, densidad } })} error={m.a.errores["costo.densidad"]} />
            <Texto etiqueta="Notas de costo" opcional max={500} valor={costo.notas} alCambiar={(notas) => m.poner({ costo: { ...costo, notas } })} />
          </details>
          <Numero etiqueta="Orden" valor={m.v.orden} alCambiar={(orden) => m.poner({ orden: orden ?? 0 })} error={m.a.errores.orden} />
        </Ventana>
      )}
      {c.abierta && d && (
        <Ventana titulo={c.nueva ? "Nuevo color" : "Editar color"} boton="Guardar" ocupado={c.a.ocupado} error={c.a.error} alCerrar={c.cerrar} alEnviar={c.guardar}>
          <Texto etiqueta="Nombre" max={60} valor={c.v.nombre} alCambiar={(nombre) => c.poner({ nombre })} error={c.a.errores.nombre} />
          <Texto etiqueta="Referencia visual" tipo="color" valor={c.v.hex} alCambiar={(hex) => c.poner({ hex })} error={c.a.errores.hex} ayuda="Aproximada: el tono real depende del material." />
          <Lista etiqueta="Disponibilidad" valor={c.v.estado} alCambiar={(estado) => c.poner({ estado })} opciones={EXISTE} />
          <fieldset className="marcas">
            <legend className="campo-etiqueta">Existe en estos materiales</legend>
            {d.materiales.map((x) => (
              <Casilla key={x.id} valor={c.v.materiales.includes(x.id)} alCambiar={(v) => c.poner({ materiales: v ? [...c.v.materiales, x.id] : c.v.materiales.filter((y) => y !== x.id) })}>
                {x.nombre}
              </Casilla>
            ))}
            <span className="campo-ayuda">Sin marcar ninguno, sirve con todos.</span>
          </fieldset>
          <Numero etiqueta="Orden" valor={c.v.orden} alCambiar={(orden) => c.poner({ orden: orden ?? 0 })} error={c.a.errores.orden} />
        </Ventana>
      )}
    </>
  );
}
