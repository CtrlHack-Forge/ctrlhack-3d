import { useEffect, useRef, useState } from "react";
import { WEB_PRINCIPAL } from "../config";
import { socials } from "../data/socials";
import { leerGuardadas } from "../lib/api";
import { useNegocio } from "../lib/negocio";
import { BotonWhatsApp } from "./WhatsApp";

const ENLACES = [
  ["/#servicios", "Servicios"],
  ["/#catalogo", "Catálogo"],
  ["/#trabajos", "Trabajos"],
  ["/#proceso", "Proceso"],
];

export function Marca() {
  return (
    <a className="marca" href="/" aria-label="CtrlHack 3D, inicio">
      <img src="/brand/isotipo.svg" alt="" width="88" height="44" />
      <span>
        Ctrl<span className="marca-hack">Hack</span> <b>3D</b>
      </span>
    </a>
  );
}

export function Cabecera() {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const [propias] = useState(() => leerGuardadas().length > 0);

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

  return (
    <header className="cabecera">
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <div className="ancho">
        <Marca />
        <button
          ref={boton}
          type="button"
          className="menu-boton"
          aria-expanded={abierto}
          aria-controls="menu"
          onClick={() => setAbierto((v) => !v)}
        >
          {abierto ? "Cerrar" : "Menú"}
        </button>
        <nav id="menu" className={abierto ? "menu abierto" : "menu"} aria-label="Principal" onClick={() => setAbierto(false)}>
          {ENLACES.map(([href, texto]) => (
            <a key={href} href={href}>
              {texto}
            </a>
          ))}
          {propias && <a href="/cotizacion">Mis cotizaciones</a>}
          <a className="btn" href="/#cotizar">
            Cotizar
          </a>
        </nav>
      </div>
    </header>
  );
}

export function Pie() {
  const { correo, ubicacion, horario, redes } = useNegocio();
  return (
    <footer className="pie">
      <div className="ancho">
        <div className="pie-marca">
          <Marca />
          <p>Diseño, modelado e impresión 3D.</p>
        </div>
        <div className="pie-contacto">
          <BotonWhatsApp mensaje="Hola, CtrlHack 3D. Tengo una consulta.">Consultar por WhatsApp</BotonWhatsApp>
          {correo && <a href={`mailto:${correo}`}>{correo}</a>}
          {ubicacion && <span>{ubicacion}</span>}
          {horario && <span>{horario}</span>}
        </div>
        <div className="pie-familia">
          <p>
            Una rama de <a href={WEB_PRINCIPAL}>CtrlHack</a>: desarrollo web, aplicaciones y sistemas.
          </p>
          <ul aria-label="Redes de CtrlHack">
            {socials.map((s) => (
              <li key={s.id}>
                <a href={redes[s.id as keyof typeof redes] || s.url} target="_blank" rel="noopener noreferrer" aria-label={`${s.name} de CtrlHack`}>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                    <path d={s.icon} />
                  </svg>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
