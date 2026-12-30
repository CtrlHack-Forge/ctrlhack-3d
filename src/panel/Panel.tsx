import { useCallback, useEffect, useRef, useState } from "react";
import { ROLES, type Avisos as DatosAvisos, type Yo } from "../../shared/panel";
import { Marca } from "../components/Marco";
import { DefinirClave, Entrar, Recuperar } from "./Acceso";
import { ErrorPanel, alPerderSesion, mensaje, pedir } from "./api";
import { Cuenta, Equipo, Negocio, Registro } from "./Ajustes";
import { Cotizacion, Cotizaciones } from "./Cotizaciones";
import { EditarProducto } from "./EditarProducto";
import { Inicio, Novedades } from "./Inicio";
import { Productos } from "./Productos";
import { Categorias, Materiales } from "./Recursos";
import { enlace, ir, useRuta } from "./ruta";
import { Sesion, useAdmin, useYo } from "./sesion";
import "./panel.css";

const SECCIONES: { href: string; nombre: string; admin?: true }[] = [
  { href: "/panel", nombre: "Inicio" },
  { href: "/panel/cotizaciones", nombre: "Cotizaciones" },
  { href: "/panel/productos", nombre: "Productos" },
  { href: "/panel/categorias", nombre: "Categorías" },
  { href: "/panel/materiales", nombre: "Materiales y colores" },
  { href: "/panel/negocio", nombre: "Negocio" },
  { href: "/panel/equipo", nombre: "Equipo", admin: true },
  { href: "/panel/registro", nombre: "Registro", admin: true },
];

export default function Panel() {
  const ruta = useRuta().split("?")[0];
  const [yo, setYo] = useState<Yo | null>(null);
  const [fase, setFase] = useState<"viendo" | "fuera" | "dentro" | "fallo">("viendo");
  const [aviso, setAviso] = useState("");
  const suelta = ruta === "/panel/clave" || ruta === "/panel/recuperar";

  const mirar = useCallback(async () => {
    setFase("viendo");
    try {
      setYo(await pedir<Yo>("sesion"));
      setFase("dentro");
    } catch (e) {
      const fuera = e instanceof ErrorPanel && (e.tipo === "sin_sesion" || e.tipo === "sin_acceso");
      setAviso(fuera && e.tipo === "sin_sesion" ? "" : mensaje(e));
      setFase(fuera ? "fuera" : "fallo");
    }
  }, []);
  useEffect(() => {
    alPerderSesion.hacer = () => {
      setAviso("Tu sesión terminó. Vuelve a entrar para continuar.");
      setFase("fuera");
    };
    if (!suelta) void mirar();
    return () => void (alPerderSesion.hacer = () => {});
    // solo al abrir: después, la sesión se pierde o se gana con una acción
    // eslint-disable-next-line
  }, []);

  const entrar = (y: Yo) => {
    setYo(y);
    setAviso("");
    setFase("dentro");
    if (suelta) ir("/panel", { reemplazar: true, forzar: true });
  };
  if (ruta === "/panel/clave" && fase !== "dentro") return <DefinirClave alEntrar={entrar} />;
  if (ruta === "/panel/recuperar" && fase !== "dentro") return <Recuperar />;
  if (fase === "viendo") return <p className="cargando-panel" role="status">Abriendo el panel…</p>;
  if (fase === "fallo")
    return (
      <main className="puerta">
        <Marca />
        <h1>No pudimos abrir el panel</h1>
        <p role="alert">{aviso}</p>
        <button type="button" className="btn" onClick={mirar}>
          Volver a intentar
        </button>
      </main>
    );
  if (fase === "fuera" || !yo) return <Entrar alEntrar={entrar} aviso={aviso} />;
  return (
    <Sesion value={yo}>
      <Marco
        ruta={ruta}
        alSalir={() => {
          setYo(null);
          setAviso("");
          setFase("fuera");
          ir("/panel", { reemplazar: true, forzar: true });
        }}
      />
    </Sesion>
  );
}

function Marco({ ruta, alSalir }: { ruta: string; alSalir: () => void }) {
  const yo = useYo();
  const [abierto, setAbierto] = useState(false);
  const [avisos, setAvisos] = useState<DatosAvisos | null>(null);
  const [falloSalir, setFalloSalir] = useState("");
  const boton = useRef<HTMLButtonElement>(null);
  const contenido = useRef<HTMLElement>(null);
  const leer = useCallback(async () => {
    try {
      setAvisos(await pedir<DatosAvisos>("avisos"));
    } catch {
      /* se intenta de nuevo en la próxima vuelta */
    }
  }, []);
  useEffect(() => {
    void leer();
    const cada = setInterval(() => document.visibilityState === "visible" && void leer(), 30_000);
    const alVolver = () => document.visibilityState === "visible" && void leer();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(cada);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [leer]);

  const visibles = SECCIONES.filter((s) => !s.admin || yo.rol === "admin");
  const actual = visibles.find((s) => (s.href === "/panel" ? ruta === s.href : ruta.startsWith(s.href)));
  const primera = useRef(true);
  useEffect(() => {
    document.title = `${actual?.nombre ?? "Panel"} | Panel CtrlHack 3D`;
    setAbierto(false);
    if (primera.current) primera.current = false;
    else contenido.current?.focus({ preventScroll: true });
  }, [ruta]);
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAbierto(false);
      boton.current?.focus();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [abierto]);

  const salir = async () => {
    try {
      await pedir("salir");
      alSalir();
    } catch (e) {
      setFalloSalir(mensaje(e));
    }
  };
  return (
    <div className="panel">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <header className="panel-barra">
        <Marca />
        <button ref={boton} type="button" className="menu-boton" aria-expanded={abierto} aria-controls="panel-menu" onClick={() => setAbierto(!abierto)}>
          {abierto ? "Cerrar" : "Menú"}
          {!abierto && !!avisos?.sinLeer && <b className="contador">{avisos.sinLeer}</b>}
        </button>
        <nav id="panel-menu" className={abierto ? "abierto" : ""} aria-label="Panel">
          <ul>
            {visibles.map((s) => (
              <li key={s.href}>
                <a {...enlace(s.href)} aria-current={s === actual ? "page" : undefined}>
                  {s.nombre}
                </a>
              </li>
            ))}
            <li>
              <a {...enlace("/panel/novedades")} aria-current={ruta === "/panel/novedades" ? "page" : undefined}>
                Avisos {!!avisos?.sinLeer && <b className="contador" aria-label={`${avisos.sinLeer} sin leer`}>{avisos.sinLeer}</b>}
              </a>
            </li>
          </ul>
          <div className="panel-yo">
            <a {...enlace("/panel/cuenta")}>
              <strong>{yo.nombre}</strong>
              <span>{ROLES[yo.rol]}</span>
            </a>
            <a href="/" target="_blank" rel="noopener">
              Ver la página
            </a>
            <button type="button" onClick={salir}>
              Salir
            </button>
            {falloSalir && <p className="campo-error" role="alert">{falloSalir}</p>}
          </div>
        </nav>
      </header>
      <main id="contenido" ref={contenido} tabIndex={-1}>
        <Pantalla ruta={ruta} avisos={avisos} releer={leer} />
      </main>
    </div>
  );
}

function Pantalla({ ruta, avisos, releer }: { ruta: string; avisos: DatosAvisos | null; releer: () => Promise<void> }) {
  const [, , seccion = "", id] = ruta.split("/");
  const admin = useAdmin();
  switch (seccion) {
    case "": return <Inicio />;
    case "novedades": return <Novedades avisos={avisos} releer={releer} />;
    case "cotizaciones": return id ? <Cotizacion key={id} id={id} /> : <Cotizaciones />;
    case "productos": return id ? <EditarProducto key={id} id={id} /> : <Productos />;
    case "categorias": return <Categorias />;
    case "materiales": return <Materiales />;
    case "negocio": return <Negocio />;
    case "cuenta": return <Cuenta />;
    case "equipo": if (admin) return <Equipo />; break;
    case "registro": if (admin) return <Registro />; break;
  }
  return (
    <div className="vacio">
      <h1>Esta pantalla no existe</h1>
      <a {...enlace("/panel")}>Volver al inicio</a>
    </div>
  );
}
