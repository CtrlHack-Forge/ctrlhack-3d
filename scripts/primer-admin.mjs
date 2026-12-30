// Crea el primer administrador e imprime un enlace de un solo uso para que elija
// su contraseña. No envía correos ni fija ninguna contraseña.
//   npm run primer-admin -- correo@dominio "Nombre" https://la-pagina
const [correo, nombre, pagina] = process.argv.slice(2);
const { SUPABASE_URL, SUPABASE_SECRET_KEY: clave } = process.env;
const salir = (t) => {
  console.error(t);
  process.exit(1);
};
if (!correo?.includes("@") || !nombre || !/^https?:\/\//.test(pagina ?? "")) salir('Uso: npm run primer-admin -- correo@dominio "Nombre" https://la-pagina');
if (!SUPABASE_URL || !clave) salir("Faltan SUPABASE_URL y SUPABASE_SECRET_KEY en .env.local.");

const pedir = async (ruta, cuerpo) => {
  const headers = { apikey: clave, "Content-Type": "application/json", ...(clave.startsWith("eyJ") && { Authorization: `Bearer ${clave}` }) };
  const r = await fetch(SUPABASE_URL.replace(/\/+$/, "") + ruta, { method: "POST", headers, body: JSON.stringify(cuerpo) });
  const t = await r.text();
  return { ok: r.ok, d: t ? JSON.parse(t) : null };
};

let tipo = "invite";
let r = await pedir("/auth/v1/admin/generate_link", { type: tipo, email: correo });
if (r.d?.error_code === "email_exists") r = await pedir("/auth/v1/admin/generate_link", { type: (tipo = "recovery"), email: correo });
if (!r.ok) salir(`Supabase no creó la cuenta: ${r.d?.msg ?? r.d?.error_code ?? "error desconocido"}`);
const alta = await pedir("/rest/v1/rpc/web_primer_admin", { p_user: r.d.id, p_nombre: nombre, p_correo: correo.toLowerCase() });
if (!alta.ok) salir(alta.d?.message === "ya_hay_admin" ? "Ya hay un administrador. Pídele una invitación desde «Equipo»." : `No se pudo dar el rol: ${alta.d?.message}`);
console.log(`Abre este enlace para crear la contraseña. Sirve una sola vez; no lo compartas:\n${pagina.replace(/\/+$/, "")}/panel/clave#tipo=${tipo}&token=${r.d.hashed_token}`);
