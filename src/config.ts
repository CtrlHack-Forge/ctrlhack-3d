// Datos de contacto. Salen de .env.local / variables de Vercel; nunca se inventan.
const numero = (import.meta.env.VITE_WHATSAPP ?? "").replace(/\D/g, "");

export const WHATSAPP: string | null = numero.length >= 8 && numero.length <= 15 ? numero : null;
export const CORREO: string | null = import.meta.env.VITE_CORREO?.trim() || null;
export const WEB_PRINCIPAL = "https://ctrlhack-lac.vercel.app";

export const enlaceWhatsApp = (mensaje: string) =>
  WHATSAPP ? `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}` : null;
