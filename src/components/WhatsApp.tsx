import type { ReactNode } from "react";
import { enlaceWhatsApp } from "../config";

interface Props {
  mensaje: string;
  children: ReactNode;
  className?: string;
}

/** Sin número configurado se muestra desactivado, en vez de abrir un chat falso. */
export function BotonWhatsApp({ mensaje, children, className = "btn-linea" }: Props) {
  const href = enlaceWhatsApp(mensaje);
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
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
