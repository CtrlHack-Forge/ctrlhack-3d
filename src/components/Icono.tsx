const TRAZOS = {
  imprimir: "M7 5v14l11-7z",
  pausar: "M8 5v14M16 5v14",
  repetir: "M5 12a7 7 0 1 0 2.2-5.1M5 4v4h4",
  izquierda: "M9 7 5 11l4 4M5 11h9a5 5 0 0 1 0 8h-3",
  derecha: "m15 7 4 4-4 4M19 11h-9a5 5 0 0 0 0 8h3",
  acercar: "M12 6v12M6 12h12",
  alejar: "M6 12h12",
  centrar: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M12 10v4M10 12h4",
  girar: "M4 12c0-2.2 3.6-4 8-4s8 1.8 8 4-3.6 4-8 4M12 16l-3-2.5M12 16l-3 2.5",
  cerrar: "M6 6l12 12M18 6 6 18",
  buscar: "M10.5 5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M15 15l4.5 4.5",
  listo: "m5 12.5 4.5 4.5L19 7.5",
} as const;

export function Icono({ tipo }: { tipo: keyof typeof TRAZOS }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill={tipo === "imprimir" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d={TRAZOS[tipo]} />
    </svg>
  );
}
