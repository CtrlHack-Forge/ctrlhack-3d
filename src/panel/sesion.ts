import { createContext, useContext } from "react";
import type { Yo } from "../../shared/panel";

export const Sesion = createContext<Yo | null>(null);
/** Quien usa el panel. Oculta lo que su rol no permite; quien decide es la base de datos. */
export const useYo = () => useContext(Sesion)!;
export const useAdmin = () => useYo().rol === "admin";
