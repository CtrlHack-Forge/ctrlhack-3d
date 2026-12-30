import { useEffect, useRef, useState } from "react";
import { relacionados } from "../../shared/busqueda";
import { DISPONIBILIDADES, MODALIDADES, formatoDias, formatoMedidas, formatoPrecio, nombreEn, solicitable, type Catalogo, type Producto } from "../../shared/catalogo";
import { configuracionInicial, detallar, personalizado, validarConfiguracion } from "../../shared/configuracion";
import type { Errores } from "../../shared/cotizacion";
import { desdePrecio, precioProducto } from "../../shared/precios";
import { useNegocio } from "../lib/negocio";
import { Control } from "./Campo";
import { Estado, type AlCotizar } from "./Catalogo";
import { Configurador } from "./Configurador";
import { Icono } from "./Icono";
import { Desglose } from "./Precio";
import { Visor } from "./Visor";
import { VisorModelo } from "./VisorModelo";
import { BotonWhatsApp } from "./WhatsApp";

interface Props {
  producto: Producto;
  catalogo: Catalogo;
  alAbrir: (p: Producto) => void;
  alCerrar: () => void;
  alCotizar: AlCotizar;
  /** En el panel: muestra la ficha sin dejar comprar y toma el modelo de otra dirección. */
  previa?: { modelo: () => Promise<string> };
}

export function Ficha({ producto, alCerrar, ...resto }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  useEffect(() => dialogo.current?.showModal(), []);
  const cerrar = () => dialogo.current?.close();
  return (
    <dialog ref={dialogo} className="ficha" aria-labelledby="ficha-titulo" onClose={alCerrar} onClick={(e) => e.target === e.currentTarget && cerrar()}>
      <button type="button" className="ficha-cerrar" aria-label="Cerrar" onClick={cerrar}>
        <Icono tipo="cerrar" />
      </button>
      {/* la clave reinicia las opciones al pasar a un producto relacionado */}
      <Cuerpo key={producto.id} producto={producto} cerrar={cerrar} {...resto} />
    </dialog>
  );
}

function Cuerpo({ producto: p, catalogo, alAbrir, alCotizar, cerrar, previa }: Omit<Props, "alCerrar"> & { cerrar: () => void }) {
  const { whatsapp } = useNegocio();
  const [vista, setVista] = useState<number | "3d">(0);
  const [conf, setConf] = useState(() => configuracionInicial(p, catalogo.colores));
  const [cantidad, setCantidad] = useState("1");
  const [errores, setErrores] = useState<Errores>({});
  const [intentos, setIntentos] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  const datos = useRef<HTMLDivElement>(null);

  useEffect(() => {
    titulo.current?.closest("dialog")?.scrollTo(0, 0);
    titulo.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (intentos) datos.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [intentos]);

  const n = Number(cantidad);
  const cantidadValida = Number.isInteger(n) && n >= 1 && n <= 10000;
  const precio = precioProducto(p, conf, cantidadValida ? n : 1);
  const desde = desdePrecio(p);
  const pedible = solicitable(p);
  const comprable = precio != null && !p.ejemplo && pedible;
  const variante = p.variantes.find((v) => v.id === conf.varianteId);
  const medidas = variante?.dimensiones ?? p.dimensiones;
  const elegido = detallar(p, conf, catalogo);
  const parecidos = relacionados(catalogo, p);
  const imagen = p.imagenes[vista === "3d" ? 0 : vista];

  /** Para comprar por WhatsApp la configuración debe estar completa. */
  const revisar = () => {
    const e: Errores = { ...validarConfiguracion(p, conf, catalogo.colores).errores };
    if (!cantidadValida) e.cantidad = "Escribe un número entero, de 1 a 10000.";
    setErrores(e);
    if (!Object.keys(e).length) return true;
    setIntentos((x) => x + 1);
    return false;
  };
  const resumen = [...elegido.map((d) => `${d.etiqueta}: ${d.valor}`), `Cantidad: ${n}`].join("\n");
  const cotizar = (principal: boolean, texto: string) => (
    <a
      className={principal ? "btn" : "btn-linea"}
      href="#cotizar"
      onClick={() => {
        cerrar();
        alCotizar(p, conf, cantidad);
      }}
    >
      {texto}
    </a>
  );

  return (
    <div className="ficha-cuerpo">
      <div className="ficha-galeria">
        {vista === "3d" && p.modelo3d ? (
          <VisorModelo formato={p.modelo3d} nombre={p.nombre} url={previa?.modelo ?? (async () => `/api/catalogo?modelo=${p.id}`)} />
        ) : vista === "3d" && p.modelo ? (
          <Visor pieza={p.modelo} nombre={p.nombre} />
        ) : imagen ? (
          <img className="ficha-imagen" src={imagen.src} alt={imagen.alt} width="960" height="720" />
        ) : (
          <span className="sin-foto">Sin imagen</span>
        )}
        {(p.imagenes.length > 1 || p.modelo || p.modelo3d) && (
          <div className="ficha-vistas" role="group" aria-label="Vistas del producto">
            {p.imagenes.map((im, i) => (
              <button key={im.src} type="button" aria-pressed={vista === i} aria-label={im.alt} onClick={() => setVista(i)}>
                <img src={im.src} alt="" width="960" height="720" />
              </button>
            ))}
            {(p.modelo || p.modelo3d) && (
              <button type="button" className="ficha-3d" aria-pressed={vista === "3d"} onClick={() => setVista("3d")}>
                Ver en 3D
              </button>
            )}
          </div>
        )}
      </div>

      <div className="ficha-datos" ref={datos}>
        {p.ejemplo && <span className="etiqueta">Demostración</span>}
        <h2 id="ficha-titulo" ref={titulo} tabIndex={-1}>
          {p.nombre}
        </h2>
        <p>{p.descripcion || p.resumen}</p>
        <div>
          <Estado de={p.disponibilidad} />
          <p className="ficha-plazo">
            {DISPONIBILIDADES[p.disponibilidad].detalle}
            {p.fabricacion && pedible && `, en unos ${formatoDias(p.fabricacion)} de fabricación`}.
            {p.disponibilidad === "disponible" && personalizado(p, conf) && " Con tu personalización, esta unidad se fabrica a pedido."}
          </p>
        </div>

        {pedible && (
          <div className="ficha-opciones">
            <Configurador
              producto={p}
              catalogo={catalogo}
              valor={conf}
              errores={errores}
              prefijo="f"
              alCambiar={(c, campo) => {
                setConf(c);
                setErrores(({ [campo]: _, ...e }) => e);
              }}
            />
            <Control prefijo="f" nombre="cantidad" etiqueta="Cantidad" error={errores.cantidad}>
              {(c) => <input {...c} type="number" inputMode="numeric" min={1} step={1} value={cantidad} onChange={(e) => setCantidad(e.target.value)} />}
            </Control>
          </div>
        )}

        <div className="ficha-precio">
          {elegido.length > 0 && (
            <dl aria-label="Tu configuración">
              {elegido.map((d) => (
                <div key={d.etiqueta}>
                  <dt>{d.etiqueta}</dt>
                  <dd>{d.valor}</dd>
                </div>
              ))}
            </dl>
          )}
          <div aria-live="polite">
            {precio ? (
              <>
                <Desglose precio={precio} />
                <strong>{formatoPrecio(precio.total)}</strong>
                <span>{cantidadValida && n > 1 ? `${n} unidades a ${formatoPrecio(precio.unitario)} cada una` : "Precio por unidad"}</span>
              </>
            ) : p.ejemplo ? (
              <>
                <strong>{p.modalidad === "cotizacion" ? "Se cotiza" : "Precio por definir"}</strong>
                <span>Aún no está a la venta</span>
              </>
            ) : (
              <>
                <strong>{pedible ? "Se cotiza" : "Precio por definir"}</strong>
                <span>{desde ? `Precio base ${formatoPrecio(desde.monto)}. Lo que elegiste necesita una cotización.` : pedible ? "Te respondemos con el valor exacto" : "Aún no hay un precio publicado"}</span>
              </>
            )}
          </div>
        </div>

        <div className="acciones" inert={!!previa}>
          {comprable ? (
            <>
              {/* sin WhatsApp configurado, el pedido por la página es el camino principal */}
              {!whatsapp && cotizar(true, "Pedir en la página")}
              <BotonWhatsApp
                className={whatsapp ? "btn" : "btn-linea"}
                alAbrir={revisar}
                mensaje={`Hola, CtrlHack 3D. Quiero comprar «${p.nombre}».\n${resumen}\nTotal: ${formatoPrecio(precio.total)}`}
              >
                Comprar por WhatsApp
              </BotonWhatsApp>
              {whatsapp && cotizar(false, "Pedir en la página")}
            </>
          ) : (
            <>
              {pedible && cotizar(true, "Cotizar aquí")}
              <BotonWhatsApp mensaje={`Hola, CtrlHack 3D. Quiero consultar por «${p.nombre}».${pedible ? `\n${resumen}` : ""}`}>Consultar por WhatsApp</BotonWhatsApp>
            </>
          )}
        </div>

        <dl className="ficha-tecnica">
          <Dato nombre="Venta">{MODALIDADES[p.modalidad]}</Dato>
          <Dato nombre="Dimensiones">{medidas ? formatoMedidas(medidas) : "Por definir"}</Dato>
          {!p.materiales.length && <Dato nombre="Materiales">Por definir</Dato>}
          {!p.colores.length && <Dato nombre="Colores">Por definir</Dato>}
          {p.categorias.length > 0 && <Dato nombre={p.categorias.length > 1 ? "Categorías" : "Categoría"}>{p.categorias.map((id) => nombreEn(catalogo.categorias, id)).join(", ")}</Dato>}
        </dl>
        <Lista titulo="Cuidados" puntos={p.cuidados} />
        <Lista titulo="Ten en cuenta" puntos={p.limitaciones} />
      </div>

      {parecidos.length > 0 && (
        <div className="ficha-parecidos">
          <h3>También te puede servir</h3>
          <ul>
            {parecidos.map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => alAbrir(x)}>
                  {x.imagenes[0] && <img src={x.imagenes[0].src} alt="" width="960" height="720" loading="lazy" />}
                  <span>{x.nombre}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Dato({ nombre, children }: { nombre: string; children: string }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Lista({ titulo, puntos }: { titulo: string; puntos: string[] }) {
  if (!puntos.length) return null;
  return (
    <div className="ficha-lista">
      <h3>{titulo}</h3>
      <ul>
        {puntos.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}
