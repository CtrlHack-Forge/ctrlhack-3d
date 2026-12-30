import type { ReactNode } from "react";
import { enlaceWhatsApp, useNegocio } from "../lib/negocio";

interface Props {
  mensaje: string;
  children: ReactNode;
  className?: string;
  /** Si devuelve false, no se abre: falta algo por completar. */
  alAbrir?: () => boolean;
}

/** Sin número configurado se muestra desactivado, en vez de abrir un chat falso. */
export function BotonWhatsApp({ mensaje, children, className = "btn-linea", alAbrir }: Props) {
  const href = enlaceWhatsApp(useNegocio().whatsapp, mensaje);
  if (!href)
    return (
      <span className="wa-pendiente">
        <button type="button" className={className} disabled>
          {children}
        </button>
        <small>WhatsApp disponible pronto</small>
      </span>
    );
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => alAbrir && !alAbrir() && e.preventDefault()}>
      {children}
    </a>
  );
}
