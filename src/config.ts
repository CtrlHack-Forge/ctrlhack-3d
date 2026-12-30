// Contacto por defecto: .env.local / variables de Vercel; nunca se inventa. Lo que
// el equipo guarde en el panel tiene prioridad (ver src/lib/negocio.ts).
const numero = (import.meta.env.VITE_WHATSAPP ?? "").replace(/\D/g, "");

export const WHATSAPP = numero.length >= 8 && numero.length <= 15 ? numero : "";
export const CORREO: string = import.meta.env.VITE_CORREO?.trim() || "";
export const WEB_PRINCIPAL = "https://ctrlhack-lac.vercel.app";
