// Lee el catálogo de las tablas de 0002_catalogo_3d.sql y lo devuelve con la
// forma de shared/catalogo.ts.
import type { Catalogo, Producto } from "../../shared/catalogo.js";
import type { FuenteCatalogo } from "../catalogo.js";
import { restSupabase } from "./supabase.js";

type Enlace = { categoria_id: string };
type ConRecargo = { recargo: number | null; orden: number };
type FilaProducto = Omit<Producto, "categorias" | "materiales" | "colores" | "variantes"> & {
  categorias: Enlace[];
  materiales: (ConRecargo & { material_id: string })[];
  colores: (ConRecargo & { color_id: string })[];
  variantes: (Producto["variantes"][number] & { orden: number })[];
};
const ordenar = <T extends { orden: number }>(l: T[]) => [...l].sort((a, b) => a.orden - b.orden);

const CAMPOS =
  "id,nombre,resumen,descripcion,imagenes,modelo,dimensiones,opciones,modalidad,disponibilidad,precio,fabricacion,cuidados,limitaciones,relacionados,orden,ejemplo," +
  "categorias:producto_categorias_3d(categoria_id),materiales:producto_materiales_3d(material_id,recargo,orden),colores:producto_colores_3d(color_id,recargo,orden),variantes:variantes_3d(id,nombre,precio,dimensiones,orden)";

export function catalogoSupabase(env: Record<string, string | undefined>): FuenteCatalogo | null {
  const pedir = restSupabase(env);
  if (!pedir) return null;
  const leer = async <T>(ruta: string) => (await (await pedir(`/rest/v1/${ruta}`)).json()) as T;
  return {
    async leer(): Promise<Catalogo> {
      const [categorias, materiales, colores, filas] = await Promise.all([
        leer<Catalogo["categorias"]>("categorias_3d?select=id,nombre,orden&activa=is.true"),
        leer<Catalogo["materiales"]>("materiales_3d?select=id,nombre,nota&activo=is.true&order=orden"),
        leer<Catalogo["colores"]>("colores_3d?select=id,nombre,hex&activo=is.true&order=orden"),
        leer<FilaProducto[]>(`productos_3d?select=${CAMPOS}&disponibilidad=neq.borrador`),
      ]);
      return {
        categorias,
        materiales,
        colores,
        productos: filas.map((f) => ({
          ...f,
          categorias: f.categorias.map((c) => c.categoria_id),
          materiales: ordenar(f.materiales).map((m) => ({ id: m.material_id, recargo: m.recargo })),
          colores: ordenar(f.colores).map((c) => ({ id: c.color_id, recargo: c.recargo })),
          variantes: ordenar(f.variantes).map(({ orden: _, ...v }) => v),
        })),
      };
    },
  };
}
