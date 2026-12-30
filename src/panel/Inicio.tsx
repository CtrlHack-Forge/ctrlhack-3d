import { ESTADOS, type Estado } from "../../shared/cotizacion";
import type { Avisos, Resumen } from "../../shared/panel";
import { pedir, useAccion, useDatos } from "./api";
import { enlace } from "./ruta";
import { Avisos as Notas, Espera, Titulo, Vacio, dia, fechaHora } from "./ui";

const rutaDe = (x: { entidad: string; entidad_id: string }) => `/panel/${x.entidad === "cotizacion" ? "cotizaciones" : "productos"}/${x.entidad_id}`;
const ACCIONES: Record<string, string> = { crear: "creado", editar: "editado", quitar: "eliminado" };

export function Inicio() {
  const r = useDatos<Resumen>("resumen");
  const d = r.datos;
  const cot = (e: Estado) => d?.cotizaciones[e] ?? 0;
  const respondidas = cot("cotizada") + cot("aceptada") + cot("rechazada") + cot("vencida");
  return (
    <>
      <Titulo>Inicio</Titulo>
      <Espera de={r}>
        {d && (
          <>
            <section className="cifras" aria-label="Cotizaciones">
              <Cifra n={cot("recibida")} texto="Pendientes" href="/panel/cotizaciones?estado=recibida" resaltar />
              <Cifra n={cot("en_revision")} texto="En revisión" href="/panel/cotizaciones?estado=en_revision" />
              <Cifra n={cot("requiere_info")} texto="Esperan al cliente" href="/panel/cotizaciones?estado=requiere_info" />
              <Cifra n={respondidas} texto="Respondidas" href="/panel/cotizaciones" />
            </section>
            <section className="cifras cifras-menores" aria-label="Productos">
              <Cifra n={d.publicados} texto="Productos publicados" href="/panel/productos" />
              <Cifra n={d.productos.bajo_pedido ?? 0} texto="Bajo pedido" href="/panel/productos?ver=bajo_pedido" />
              <Cifra n={d.productos.agotado ?? 0} texto="Agotados" href="/panel/productos?ver=agotado" />
              <Cifra n={d.productos.borrador ?? 0} texto="Borradores" href="/panel/productos?ver=borrador" />
            </section>
            {d.porVencer.length > 0 && (
              <section className="bloque">
                <h2>Vencen pronto</h2>
                <ul className="renglones">
                  {d.porVencer.map((c) => (
                    <li key={c.id}>
                      <a {...enlace(`/panel/cotizaciones/${c.id}`)}>{c.codigo}</a>
                      <span>Vale hasta el {dia(c.vence)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="bloque">
              <h2>Actividad reciente</h2>
              {d.actividad.length ? (
                <ul className="renglones">
                  {d.actividad.map((a, i) => (
                    <li key={i}>
                      <span>
                        <a {...enlace(rutaDe(a))}>{a.nombre}</a> {a.entidad === "cotizacion" ? ESTADOS[a.accion as Estado]?.toLowerCase() : ACCIONES[a.accion]}
                      </span>
                      <span>
                        {a.actor}, {fechaHora(a.en)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Vacio>
                  <p>Todavía no hay movimientos. Aquí verás las solicitudes nuevas y los cambios del equipo.</p>
                  <a className="btn-linea" {...enlace("/panel/productos/nuevo")}>
                    Crear el primer producto
                  </a>
                </Vacio>
              )}
            </section>
          </>
        )}
      </Espera>
    </>
  );
}

const Cifra = ({ n, texto, href, resaltar }: { n: number; texto: string; href: string; resaltar?: boolean }) => (
  <a {...enlace(href)} className={resaltar && n > 0 ? "resaltada" : ""}>
    <strong>{n}</strong>
    <span>{texto}</span>
  </a>
);

export function Novedades({ avisos, releer }: { avisos: Avisos | null; releer: () => Promise<void> }) {
  const a = useAccion();
  return (
    <>
      <Titulo
        acciones={
          !!avisos?.sinLeer && (
            <button type="button" className="btn-linea" aria-disabled={a.ocupado} onClick={() => a.correr(async () => (await pedir("leer-avisos", { hasta: avisos.lista[0].id }), await releer()))}>
              Marcar todo como leído
            </button>
          )
        }
      >
        Avisos
      </Titulo>
      <Notas error={a.error} hecho="" />
      {!avisos ? (
        <p className="vacio" role="status">Cargando…</p>
      ) : avisos.lista.length ? (
        <ul className="renglones bloque">
          {avisos.lista.map((x) => (
            <li key={x.id} className={x.leida ? "" : "sin-leer"}>
              <a {...enlace(rutaDe(x))}>{x.texto}</a>
              <span>{fechaHora(x.en)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <Vacio>
          <p>Sin avisos. Llegarán aquí las solicitudes nuevas, las respuestas de clientes y las propuestas por vencer.</p>
        </Vacio>
      )}
    </>
  );
}

