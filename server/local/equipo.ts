// Primer acceso en la base local: un enlace de un solo uso, nunca una contraseña fija.
import { conectar } from "../supabase.js";
import type { SupabaseLocal } from "./supabase.js";

export async function crearMiembroLocal(local: SupabaseLocal, correo: string, nombre: string, rol: "admin" | "operador") {
  const e = await conectar(local.env)!.auth.enlace("invite", correo);
  await local.db.query("insert into public.equipo_3d (user_id, nombre, correo, rol) values ($1, $2, $3, $4) on conflict do nothing", [e.id, nombre, correo, rol]);
  return e;
}

export async function anunciarPrimerAcceso(local: SupabaseLocal, origen: string, decir: (t: string) => void) {
  const { rows } = await local.db.query("select 1 from auth.users where clave is not null limit 1");
  if (rows.length) return;
  const e = await crearMiembroLocal(local, "admin@local.test", "Administrador local", "admin");
  decir(`\n  Panel local, primer acceso (crea tu contraseña):\n  ${origen}/panel/clave#tipo=invite&token=${e.token}\n`);
}
