import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ESTADOS, type Estado } from "../../shared/cotizacion";

export const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-BO", { day: "numeric", month: "short", year: "numeric" });
export const fechaHora = (iso: string) => new Date(iso).toLocaleString("es-BO", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** AAAA-MM-DD, sin que la zona horaria lo corra un día. */
export const dia = (f: string) => fecha(`${f}T12:00:00`);
export const hoyMas = (dias: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz" }).format(Date.now() + dias * 86400_000);
export const peso = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toLocaleString("es-BO", { maximumFractionDigits: 1 })} MB`);

interface Aria {
  id: string;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
}
export function Campo(p: { etiqueta: string; error?: string; ayuda?: string; opcional?: boolean; ancho?: boolean; children: (a: Aria) => ReactNode }) {
  const id = useId();
  const pie = p.error ?? p.ayuda;
  return (
    <div className={`campo${p.ancho ? " todo" : ""}`}>
      <label htmlFor={id} className="campo-etiqueta">
        {p.etiqueta} {p.opcional && <i>opcional</i>}
      </label>
      {p.children({ id, "aria-invalid": !!p.error, "aria-describedby": pie ? `${id}-pie` : undefined })}
      {pie && (
        <span id={`${id}-pie`} className={p.error ? "campo-error" : "campo-ayuda"}>
          {pie}
        </span>
      )}
    </div>
  );
}

type Basico = { etiqueta: string; error?: string; ayuda?: string; opcional?: boolean; ancho?: boolean };
export const Texto = ({ valor, alCambiar, lineas, tipo = "text", max, autoComplete = "off", ...p }: Basico & { valor: string; alCambiar: (v: string) => void; lineas?: number; tipo?: string; max?: number; autoComplete?: string }) => (
  <Campo {...p}>
    {(a) =>
      lineas ? (
        <textarea {...a} rows={lineas} maxLength={max} value={valor} onChange={(e) => alCambiar(e.target.value)} />
      ) : (
        <input {...a} type={tipo} maxLength={max} autoComplete={autoComplete} value={valor} onChange={(e) => alCambiar(e.target.value)} />
      )
    }
  </Campo>
);

/** null = sin definir. Un texto que no es número llega como NaN y la validación lo rechaza. */
export function EntradaNumero({ valor, alCambiar, ...resto }: { valor: number | null; alCambiar: (v: number | null) => void } & Record<string, unknown>) {
  const [texto, setTexto] = useState(valor == null ? "" : String(valor));
  const propio = useRef(valor);
  useEffect(() => {
    if (Object.is(propio.current, valor)) return;
    propio.current = valor;
    setTexto(valor == null || Number.isNaN(valor) ? "" : String(valor));
  }, [valor]);
  return (
    <input
      {...resto}
      inputMode="decimal"
      autoComplete="off"
      value={texto}
      onChange={(e) => {
        setTexto(e.target.value);
        const t = e.target.value.trim().replace(",", ".");
        propio.current = t === "" ? null : Number(t);
        alCambiar(propio.current);
      }}
    />
  );
}
export const Numero = ({ valor, alCambiar, ...p }: Basico & { valor: number | null; alCambiar: (v: number | null) => void }) => <Campo {...p}>{(a) => <EntradaNumero {...a} valor={valor} alCambiar={alCambiar} />}</Campo>;

export const Lista = <T extends string>({ valor, alCambiar, opciones, ...p }: Basico & { valor: T; alCambiar: (v: T) => void; opciones: readonly (readonly [T, string])[] }) => (
  <Campo {...p}>
    {(a) => (
      <select {...a} value={valor} onChange={(e) => alCambiar(e.target.value as T)}>
        {opciones.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    )}
  </Campo>
);
export const Casilla = ({ valor, alCambiar, children, disabled }: { valor: boolean; alCambiar: (v: boolean) => void; children: ReactNode; disabled?: boolean }) => (
  <label className="casilla">
    <input type="checkbox" checked={valor} disabled={disabled} onChange={(e) => alCambiar(e.target.checked)} /> <span>{children}</span>
  </label>
);

export const Chip = ({ tono, children }: { tono: "atencion" | "bien" | "mal" | "neutro"; children: ReactNode }) => <span className={`chip chip-${tono}`}>{children}</span>;
const TONOS: Record<Estado, Parameters<typeof Chip>[0]["tono"]> = {
  recibida: "atencion", en_revision: "atencion", requiere_info: "neutro", cotizada: "neutro", aceptada: "bien", rechazada: "mal", vencida: "mal", cancelada: "mal",
};
export const ChipEstado = ({ de }: { de: Estado }) => <Chip tono={TONOS[de]}>{ESTADOS[de]}</Chip>;

export function Avisos({ error, hecho }: { error: string; hecho: string }) {
  return (
    <>
      {error && (
        <p className="nota nota-error" role="alert">
          {error}
        </p>
      )}
      <p className={hecho ? "nota nota-bien" : "solo-lector"} role="status">
        {hecho}
      </p>
    </>
  );
}

/** Estado de carga, error con reintento o el contenido. */
export function Espera({ de, children }: { de: { datos: unknown; error: string; recargar: () => void }; children: ReactNode }) {
  if (de.error && !de.datos)
    return (
      <div className="vacio" role="alert">
        <p>{de.error}</p>
        <button type="button" className="btn-linea" onClick={de.recargar}>
          Volver a intentar
        </button>
      </div>
    );
  if (!de.datos)
    return (
      <p className="vacio" role="status">
        Cargando…
      </p>
    );
  return (
    <>
      {de.error && (
        <p className="nota nota-error" role="alert">
          Lo que ves puede no estar al día. {de.error}
        </p>
      )}
      {children}
    </>
  );
}
export const Vacio = ({ children }: { children: ReactNode }) => <div className="vacio">{children}</div>;

export function Titulo({ children, volver, acciones }: { children: ReactNode; volver?: ReactNode; acciones?: ReactNode }) {
  return (
    <header className="panel-titulo">
      <div>
        {volver}
        <h1 tabIndex={-1}>{children}</h1>
      </div>
      {acciones && <div className="acciones">{acciones}</div>}
    </header>
  );
}

/** Ventana con un formulario. Escape la cierra y el foco vuelve a donde estaba. */
export function Ventana({ titulo, alCerrar, alEnviar, boton, ocupado, error, peligro, children }: { titulo: string; alCerrar: () => void; alEnviar?: () => void; boton?: string; ocupado?: boolean; error?: string; peligro?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => ref.current?.showModal(), []);
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!ocupado) alEnviar?.();
  };
  return (
    <dialog ref={ref} className="ventana" aria-labelledby={id} onClose={alCerrar}>
      <form onSubmit={enviar} noValidate>
        <h2 id={id}>{titulo}</h2>
        {children}
        {error && (
          <p className="nota nota-error" role="alert">
            {error}
          </p>
        )}
        <div className="acciones">
          <button type="button" className="btn-linea" onClick={() => ref.current?.close()}>
            {boton ? "Volver" : "Cerrar"}
          </button>
          {boton && (
            <button className={peligro ? "btn-linea peligro" : "btn"} aria-disabled={ocupado}>
              {ocupado ? "Guardando…" : boton}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

export function CopiarEnlace({ valor }: { valor: string }) {
  const [copiado, setCopiado] = useState("");
  return (
    <div className="copiar">
      <input readOnly aria-label="Enlace" value={valor} onFocus={(e) => e.target.select()} />
      <button type="button" className="btn-linea" onClick={() => navigator.clipboard.writeText(valor).then(() => setCopiado("Copiado"), () => setCopiado("Cópialo a mano"))}>
        {copiado || "Copiar"}
      </button>
    </div>
  );
}
