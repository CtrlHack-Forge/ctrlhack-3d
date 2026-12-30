import type { ReactNode } from "react";
import type { Campo } from "../../shared/cotizacion";

export interface PropsControl {
  id: string;
  name: string;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
}

/** Etiqueta, control y ayuda o error, enlazados para lectores de pantalla. */
export function Control(p: {
  nombre: Campo;
  etiqueta: string;
  error?: string;
  ayuda?: string;
  clase?: string;
  opcional?: boolean;
  /** Distingue los id cuando el mismo campo está dos veces en la página. */
  prefijo?: string;
  children: (c: PropsControl) => ReactNode;
}) {
  const id = `${p.prefijo ?? "c"}-${p.nombre.replace(".", "-")}`;
  const pie = p.error ?? p.ayuda;
  return (
    <div className={`campo ${p.clase ?? ""}`}>
      <label htmlFor={id} className="campo-etiqueta">
        {p.etiqueta} {p.opcional && <i>opcional</i>}
      </label>
      {p.children({ id, name: p.nombre, "aria-invalid": !!p.error, "aria-describedby": pie ? `${id}-pie` : undefined })}
      {pie && (
        <span id={`${id}-pie`} className={p.error ? "campo-error" : "campo-ayuda"}>
          {pie}
        </span>
      )}
    </div>
  );
}
