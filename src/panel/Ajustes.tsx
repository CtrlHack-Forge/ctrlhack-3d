import { useEffect, useState, type FormEvent } from "react";
import { CLAVE_MIN, REDES, ROLES, errorDeClave, validarConfigurable, type Configurable, type Miembro, type Registro as Fila, type Rol } from "../../shared/panel";
import { ErrorPanel, mensaje, pedir, useAccion, useDatos } from "./api";
import { useSinGuardar } from "./ruta";
import { useAdmin, useYo } from "./sesion";
import { Avisos, Campo, Casilla, Chip, CopiarEnlace, Espera, Lista, Numero, Texto, Titulo, Vacio, Ventana, fechaHora, peso } from "./ui";

const NOMBRE_RED = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", x: "X" };

export function Negocio() {
  const r = useDatos<Configurable>("configuracion");
  return (
    <>
      <Titulo>Negocio</Titulo>
      <Espera de={r}>{r.datos && <FormaNegocio inicial={r.datos} />}</Espera>
      {useAdmin() && <Huerfanos />}
    </>
  );
}

function FormaNegocio({ inicial }: { inicial: Configurable }) {
  const admin = useAdmin();
  const [base, setBase] = useState(inicial);
  const [d, setD] = useState(inicial);
  const a = useAccion();
  const cambiado = JSON.stringify(d) !== JSON.stringify(base);
  useSinGuardar(cambiado);
  const poner = (c: Partial<Configurable>) => setD((x) => ({ ...x, ...c }));
  const e = a.errores;
  const guardar = (ev: FormEvent) => {
    ev.preventDefault();
    void a.correr(async () => {
      const r = validarConfigurable(d);
      if (!r.ok) throw new ErrorPanel("validacion", r.errores);
      await pedir("guardar-configuracion", { valor: d });
      const listo = { ...d, ...r.valor };
      setBase(listo);
      setD(listo);
    }, "Guardado. Puede tardar un minuto en verse en la página.");
  };
  return (
    <form onSubmit={guardar} noValidate>
      <fieldset disabled={!admin}>
        {!admin && <p className="nota">Solo un administrador puede cambiar estos datos.</p>}
        <section className="bloque">
          <h2>Contacto</h2>
          <p className="campo-ayuda">Lo que dejes vacío no se muestra en la página.</p>
          <div className="rejilla">
            <Texto etiqueta="Nombre comercial" max={60} valor={d.nombre} alCambiar={(nombre) => poner({ nombre })} error={e.nombre} />
            <Texto etiqueta="WhatsApp oficial" opcional tipo="tel" max={30} valor={d.whatsapp} alCambiar={(whatsapp) => poner({ whatsapp })} error={e.whatsapp} ayuda="Con código de país. Sin número, los botones quedan desactivados." />
            <Texto etiqueta="Correo" opcional tipo="email" max={200} valor={d.correo} alCambiar={(correo) => poner({ correo })} error={e.correo} />
            <Texto etiqueta="Ubicación" opcional max={200} valor={d.ubicacion} alCambiar={(ubicacion) => poner({ ubicacion })} error={e.ubicacion} />
            <Texto etiqueta="Horario" opcional max={200} valor={d.horario} alCambiar={(horario) => poner({ horario })} error={e.horario} />
          </div>
        </section>
        <section className="bloque">
          <h2>Cotizaciones</h2>
          <div className="rejilla">
            <Numero etiqueta="Vigencia habitual (días)" opcional valor={d.vigencia_dias} alCambiar={(vigencia_dias) => poner({ vigencia_dias })} error={e.vigencia_dias} ayuda="Se propone al preparar cada precio; se puede cambiar." />
            <Campo etiqueta="Moneda" ayuda="Es la única por ahora.">{(x) => <input {...x} disabled value="Boliviano (BOB)" />}</Campo>
            <Texto ancho etiqueta="Cómo continuar la compra" opcional lineas={3} max={600} valor={d.instrucciones} alCambiar={(instrucciones) => poner({ instrucciones })} error={e.instrucciones} ayuda="El cliente lo lee junto al precio, en su seguimiento." />
          </div>
        </section>
        <section className="bloque">
          <h2>Redes</h2>
          <p className="campo-ayuda">Si dejas una vacía, la página usa la de CtrlHack.</p>
          <div className="rejilla">
            {REDES.map((x) => (
              <Texto key={x} etiqueta={NOMBRE_RED[x]} opcional tipo="url" max={300} valor={d.redes[x] ?? ""} alCambiar={(v) => poner({ redes: { ...d.redes, [x]: v } })} error={e[`redes.${x}`]} />
            ))}
          </div>
        </section>
      </fieldset>
      <Avisos error={a.error} hecho={cambiado ? "" : a.hecho} />
      {admin && (
        <button className="btn" aria-disabled={a.ocupado}>
          {a.ocupado ? "Guardando…" : "Guardar cambios"}
        </button>
      )}
    </form>
  );
}

function Huerfanos() {
  const r = useDatos<{ id: string; nombre: string; bytes: number }[]>("huerfanos");
  const [abierta, setAbierta] = useState(false);
  const a = useAccion();
  const total = r.datos?.reduce((s, x) => s + x.bytes, 0) ?? 0;
  return (
    <section className="bloque separado">
      <h2>Archivos sin usar</h2>
      <Espera de={r}>
        {r.datos?.length ? (
          <>
            <p>
              {r.datos.length} {r.datos.length === 1 ? "archivo" : "archivos"}, {peso(total)}. Son subidas que no terminaron o que ya no usa ningún producto.
            </p>
            <button type="button" className="btn-linea" onClick={() => setAbierta(true)}>
              Revisar y borrar
            </button>
          </>
        ) : (
          <p className="campo-ayuda">No hay nada que limpiar.</p>
        )}
      </Espera>
      <Avisos error="" hecho={a.hecho} />
      {abierta && (
        <Ventana
          titulo="¿Borrar estos archivos?"
          boton="Borrar"
          peligro
          ocupado={a.ocupado}
          error={a.error}
          alCerrar={() => setAbierta(false)}
          alEnviar={async () => {
            if (!(await a.correr(async () => (await pedir("limpiar-huerfanos"), await r.recargar()), "Archivos borrados."))) return;
            setAbierta(false);
          }}
        >
          <p>No se pueden recuperar. Los de cotizaciones guardadas no se tocan.</p>
          <ul className="renglones">
            {r.datos?.map((x) => (
              <li key={x.id}>
                <span>{x.nombre}</span>
                <span>{peso(x.bytes)}</span>
              </li>
            ))}
          </ul>
        </Ventana>
      )}
    </section>
  );
}

const ROL = Object.entries(ROLES) as [Rol, string][];
export function Equipo() {
  const yo = useYo();
  const r = useDatos<Miembro[]>("equipo");
  const [invitado, setInvitado] = useState<{ nombre: string; correo: string; rol: Rol } | null>(null);
  const [miembro, setMiembro] = useState<Miembro | null>(null);
  const [acceso, setAcceso] = useState("");
  const a = useAccion();
  const cerrar = () => {
    setInvitado(null);
    setMiembro(null);
    setAcceso("");
  };
  const abrir = (f: () => void) => {
    a.limpiar();
    a.setErrores({});
    f();
  };
  return (
    <>
      <Titulo
        acciones={
          <button type="button" className="btn" onClick={() => abrir(() => setInvitado({ nombre: "", correo: "", rol: "operador" }))}>
            Invitar
          </button>
        }
      >
        Equipo
      </Titulo>
      <p className="panel-nota">Un operador atiende cotizaciones y prepara borradores. Un administrador, además, publica, define precios y materiales, y gestiona el equipo.</p>
      <Espera de={r}>
        <table className="tabla">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Rol</th>
              <th>Acceso</th>
            </tr>
          </thead>
          <tbody>
            {r.datos?.map((m) => (
              <tr key={m.user_id}>
                <td data-label="Nombre">
                  <button type="button" className="fila-abrir" onClick={() => abrir(() => setMiembro(m))}>
                    {m.nombre}
                    {m.user_id === yo.id && " (tú)"}
                  </button>
                </td>
                <td data-label="Correo">{m.correo}</td>
                <td data-label="Rol">{ROLES[m.rol]}</td>
                <td data-label="Acceso">
                  <Chip tono={m.activo ? "bien" : "mal"}>{m.activo ? "Activo" : "Sin acceso"}</Chip>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Espera>
      {invitado && (
        <Ventana
          titulo={acceso ? "Invitación lista" : "Invitar al equipo"}
          boton={acceso ? undefined : "Crear invitación"}
          ocupado={a.ocupado}
          error={a.error}
          alCerrar={cerrar}
          alEnviar={() => a.correr(async () => (setAcceso((await pedir<{ enlace: string }>("invitar", invitado)).enlace), await r.recargar()))}
        >
          {acceso ? (
            <>
              <p>Pásale este enlace a {invitado.nombre} por un medio seguro. Sirve una sola vez para crear su contraseña. No se envió ningún correo.</p>
              <CopiarEnlace valor={acceso} />
            </>
          ) : (
            <>
              <Texto etiqueta="Nombre" max={80} valor={invitado.nombre} alCambiar={(nombre) => setInvitado({ ...invitado, nombre })} error={a.errores.nombre} />
              <Texto etiqueta="Correo" tipo="email" max={200} valor={invitado.correo} alCambiar={(correo) => setInvitado({ ...invitado, correo })} error={a.errores.correo} />
              <Lista etiqueta="Rol" valor={invitado.rol} alCambiar={(rol) => setInvitado({ ...invitado, rol })} opciones={ROL} />
            </>
          )}
        </Ventana>
      )}
      {miembro && (
        <Ventana
          titulo={miembro.nombre}
          boton={acceso ? undefined : "Guardar"}
          ocupado={a.ocupado}
          error={a.error}
          alCerrar={cerrar}
          alEnviar={async () => {
            if (await a.correr(async () => (await pedir("cambiar-miembro", { id: miembro.user_id, rol: miembro.rol, activo: miembro.activo }), await r.recargar()))) cerrar();
          }}
        >
          {acceso ? (
            <>
              <p>Con este enlace puede crear una contraseña nueva. Sirve una sola vez.</p>
              <CopiarEnlace valor={acceso} />
            </>
          ) : (
            <>
              <Lista etiqueta="Rol" valor={miembro.rol} alCambiar={(rol) => setMiembro({ ...miembro, rol })} opciones={ROL} />
              <Casilla valor={miembro.activo} alCambiar={(activo) => setMiembro({ ...miembro, activo })}>
                Puede entrar al panel
              </Casilla>
              {r.datos?.find((m) => m.user_id === miembro.user_id)?.activo && (
                <button type="button" className="btn-linea" aria-disabled={a.ocupado} onClick={() => a.correr(async () => setAcceso((await pedir<{ enlace: string }>("enlace-clave", { id: miembro.user_id })).enlace))}>
                  Crear enlace para cambiar su contraseña
                </button>
              )}
            </>
          )}
        </Ventana>
      )}
    </>
  );
}

export function Cuenta() {
  const yo = useYo();
  const [d, setD] = useState({ actual: "", nueva: "", otra: "" });
  const a = useAccion();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const error = errorDeClave(d.nueva);
    if (error) return a.setErrores({ nueva: error });
    if (d.nueva !== d.otra) return a.setErrores({ otra: "Las dos contraseñas no coinciden." });
    if (await a.correr(() => pedir("cambiar-clave", { actual: d.actual, nueva: d.nueva }), "Contraseña cambiada. Se cerraron tus otras sesiones.")) setD({ actual: "", nueva: "", otra: "" });
  };
  return (
    <>
      <Titulo>Tu cuenta</Titulo>
      <p className="panel-nota">
        {yo.correo}, {ROLES[yo.rol].toLowerCase()}.
      </p>
      <form className="bloque angosto" onSubmit={enviar} noValidate>
        <h2>Cambiar contraseña</h2>
        <input type="hidden" autoComplete="username" value={yo.correo} readOnly />
        <Texto etiqueta="Contraseña actual" tipo="password" autoComplete="current-password" valor={d.actual} alCambiar={(actual) => setD({ ...d, actual })} error={a.errores.actual} />
        <Texto etiqueta="Contraseña nueva" tipo="password" autoComplete="new-password" valor={d.nueva} alCambiar={(nueva) => setD({ ...d, nueva })} error={a.errores.nueva} ayuda={`Al menos ${CLAVE_MIN} caracteres.`} />
        <Texto etiqueta="Repítela" tipo="password" autoComplete="new-password" valor={d.otra} alCambiar={(otra) => setD({ ...d, otra })} error={a.errores.otra} />
        <Avisos error={Object.keys(a.errores).length ? "" : a.error} hecho={a.hecho} />
        <button className="btn" aria-disabled={a.ocupado}>
          {a.ocupado ? "Guardando…" : "Cambiar contraseña"}
        </button>
      </form>
    </>
  );
}

const VERBOS: Record<string, string> = { crear: "Creó", editar: "Cambió", quitar: "Quitó", descargar: "Descargó", limpiar: "Limpió" };
const COSAS: Record<string, string> = {
  productos: "producto", categorias: "categoría", materiales: "material", colores: "color", variantes: "variante", equipo: "integrante", configuracion: "datos del negocio", archivos: "archivo de cliente",
  producto_categorias: "categoría de producto", producto_materiales: "material de producto", producto_colores: "color de producto", color_materiales: "materiales de un color", costos_material: "costo de material",
};
const corto = (v: unknown) => {
  const t = v == null ? "vacío" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return t.length > 80 ? `${t.slice(0, 80)}…` : t || "vacío";
};
const cambios = (c: Fila["cambios"]) =>
  Object.entries(c).map(([k, v]) => [k, v && typeof v === "object" && "despues" in v ? `${corto((v as { antes?: unknown }).antes)} → ${corto((v as { despues: unknown }).despues)}` : corto(v)]);

export function Registro() {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [fin, setFin] = useState(false);
  const [error, setError] = useState("");
  const traer = async (antes?: number) => {
    try {
      const d = await pedir<Fila[]>("auditoria", { antes });
      setFilas((f) => (antes ? [...(f ?? []), ...d] : d));
      setFin(d.length < 50);
      setError("");
    } catch (e) {
      setError(mensaje(e));
    }
  };
  useEffect(() => void traer(), []);
  return (
    <>
      <Titulo>Registro</Titulo>
      <p className="panel-nota">Quién cambió qué y cuándo. No se puede editar ni borrar desde el panel.</p>
      <Espera de={{ datos: filas, error, recargar: () => void traer() }}>
        {filas?.length ? (
          <>
            <ul className="registro">
              {filas.map((f) => (
                <li key={f.id}>
                  <details>
                    <summary>
                      <span>
                        <b>{f.actor_nombre}</b> {(VERBOS[f.accion] ?? f.accion).toLowerCase()} {COSAS[f.entidad] ?? f.entidad} {f.entidad_id && f.entidad !== "configuracion" && f.entidad !== "archivos" && f.entidad !== "equipo" && <code>{f.entidad_id}</code>}
                      </span>
                      <span>{fechaHora(f.en)}</span>
                    </summary>
                    <dl>
                      {cambios(f.cambios).map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </li>
              ))}
            </ul>
            {!fin && (
              <button type="button" className="btn-linea" onClick={() => traer(filas.at(-1)!.id)}>
                Ver más antiguos
              </button>
            )}
          </>
        ) : (
          <Vacio>
            <p>Todavía no hay cambios registrados.</p>
          </Vacio>
        )}
      </Espera>
    </>
  );
}
