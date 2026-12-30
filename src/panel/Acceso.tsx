import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CLAVE_MIN, errorDeClave, type Yo } from "../../shared/panel";
import { Marca } from "../components/Marco";
import { pedir, useAccion } from "./api";
import { enlace } from "./ruta";
import { Avisos, Texto } from "./ui";

function Puerta({ titulo, children }: { titulo: string; children: ReactNode }) {
  useEffect(() => void (document.title = `${titulo} | Panel CtrlHack 3D`), [titulo]);
  return (
    <main className="puerta">
      <Marca />
      <h1>{titulo}</h1>
      {children}
    </main>
  );
}

export function Entrar({ alEntrar, aviso }: { alEntrar: (y: Yo) => void; aviso: string }) {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const a = useAccion();
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void a.correr(async () => alEntrar(await pedir<Yo>("entrar", { correo, clave })));
  };
  return (
    <Puerta titulo="Panel del equipo">
      <form onSubmit={enviar} noValidate>
        {aviso && !a.error && <p className="nota">{aviso}</p>}
        <Texto etiqueta="Correo" tipo="email" autoComplete="username" valor={correo} alCambiar={setCorreo} />
        <Texto etiqueta="Contraseña" tipo="password" autoComplete="current-password" valor={clave} alCambiar={setClave} />
        <Avisos error={a.error} hecho="" />
        <button className="btn" aria-disabled={a.ocupado}>
          {a.ocupado ? "Entrando…" : "Entrar"}
        </button>
        <a {...enlace("/panel/recuperar")}>Olvidé mi contraseña</a>
      </form>
    </Puerta>
  );
}

export function Recuperar() {
  const [correo, setCorreo] = useState("");
  const a = useAccion();
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void a.correr(() => pedir("recuperar", { correo }), "Si ese correo tiene acceso, le llegará un enlace. Si no llega, un administrador puede generarlo desde «Equipo».");
  };
  return (
    <Puerta titulo="Recuperar el acceso">
      <form onSubmit={enviar} noValidate>
        <Texto etiqueta="Correo con el que entras" tipo="email" autoComplete="username" valor={correo} alCambiar={setCorreo} />
        <Avisos error={a.error} hecho={a.hecho} />
        <button className="btn" aria-disabled={a.ocupado}>
          {a.ocupado ? "Enviando…" : "Enviar enlace"}
        </button>
        <a {...enlace("/panel")}>Volver a entrar</a>
      </form>
    </Puerta>
  );
}

/** Llega desde una invitación o recuperación. El secreto va tras «#» y se borra de la barra. */
export function DefinirClave({ alEntrar }: { alEntrar: (y: Yo) => void }) {
  const [datos] = useState(() => {
    const h = new URLSearchParams(location.hash.slice(1));
    return { tipo: h.get("tipo") ?? "", token: h.get("token") ?? "", acceso: h.get("access_token") ?? "" };
  });
  const borrada = useRef(false);
  useEffect(() => {
    if (borrada.current) return;
    borrada.current = true;
    history.replaceState(null, "", "/panel/clave");
  }, []);
  const [clave, setClave] = useState("");
  const [otra, setOtra] = useState("");
  const a = useAccion();
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const error = errorDeClave(clave);
    if (error) return a.setErrores({ clave: error });
    if (clave !== otra) return a.setErrores({ otra: "Las dos contraseñas no coinciden." });
    void a.correr(async () => alEntrar(await pedir<Yo>("definir-clave", { ...datos, clave })));
  };
  if (!datos.token && !datos.acceso)
    return (
      <Puerta titulo="Falta el enlace">
        <p>Abre el enlace completo que te enviaron. Si ya lo usaste, pide uno nuevo.</p>
        <a {...enlace("/panel")}>Ir a la entrada</a>
      </Puerta>
    );
  return (
    <Puerta titulo="Crea tu contraseña">
      <form onSubmit={enviar} noValidate>
        <Texto etiqueta="Contraseña nueva" tipo="password" autoComplete="new-password" valor={clave} alCambiar={setClave} error={a.errores.clave} ayuda={`Al menos ${CLAVE_MIN} caracteres. Una frase larga sirve.`} />
        <Texto etiqueta="Repítela" tipo="password" autoComplete="new-password" valor={otra} alCambiar={setOtra} error={a.errores.otra} />
        <Avisos error={a.errores.clave ? "" : a.error} hecho="" />
        <button className="btn" aria-disabled={a.ocupado}>
          {a.ocupado ? "Guardando…" : "Guardar y entrar"}
        </button>
      </form>
    </Puerta>
  );
}
