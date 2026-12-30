import { useMemo, useState } from "react";
import { DISPONIBILIDADES, formatoPrecio, type Disponibilidad } from "../../shared/catalogo";
import { normalizar } from "../../shared/busqueda";
import type { ProductoPanel } from "../../shared/panel";
import { desdePrecio } from "../../shared/precios";
import { useDatos } from "./api";
import { enlace, ir, useRuta } from "./ruta";
import { Chip, Espera, Titulo, Vacio } from "./ui";

type Ver = "todos" | "archivado" | Disponibilidad;
const VER: [Ver, string][] = [["todos", "Todos"], ...(Object.entries(DISPONIBILIDADES).map(([id, d]) => [id, d.nombre]) as [Ver, string][]), ["archivado", "Archivados"]];

export const ChipProducto = ({ p }: { p: Pick<ProductoPanel, "archivado" | "disponibilidad"> }) => (
  <Chip tono={p.archivado || p.disponibilidad === "borrador" ? "neutro" : p.disponibilidad === "disponible" || p.disponibilidad === "bajo_pedido" ? "bien" : "mal"}>
    {p.archivado ? "Archivado" : DISPONIBILIDADES[p.disponibilidad].nombre}
  </Chip>
);

export function Productos() {
  const r = useDatos<ProductoPanel[]>("productos");
  const ruta = useRuta();
  const [texto, setTexto] = useState("");
  const pedido = new URLSearchParams(ruta.split("?")[1]).get("ver") as Ver | null;
  const ver = VER.some(([v]) => v === pedido) ? pedido! : "todos";
  const lista = useMemo(() => {
    const t = normalizar(texto);
    return (r.datos ?? []).filter((p) => (ver === "archivado" ? p.archivado : !p.archivado && (ver === "todos" || p.disponibilidad === ver)) && normalizar(`${p.nombre} ${p.resumen}`).includes(t));
  }, [r.datos, texto, ver]);
  return (
    <>
      <Titulo
        acciones={
          <a className="btn" {...enlace("/panel/productos/nuevo")}>
            Nuevo producto
          </a>
        }
      >
        Productos
      </Titulo>
      <Espera de={r}>
        {r.datos?.length ? (
          <>
            <div className="filtrar">
              <input type="search" aria-label="Buscar productos" placeholder="Buscar por nombre" value={texto} onChange={(e) => setTexto(e.target.value)} />
              <select aria-label="Mostrar" value={ver} onChange={(e) => ir(`/panel/productos${e.target.value === "todos" ? "" : `?ver=${e.target.value}`}`, { reemplazar: true })}>
                {VER.map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            {lista.length ? (
              <table className="tabla">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Estado</th>
                    <th>Precio base</th>
                    <th>Variantes</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((p) => {
                    const desde = desdePrecio(p);
                    return (
                      <tr key={p.id}>
                        <td data-label="Producto">
                          <a className="fila-producto" {...enlace(`/panel/productos/${p.id}`)}>
                            {p.imagenes[0] ? <img src={p.imagenes[0].src} alt="" width="56" height="42" loading="lazy" /> : <i aria-hidden="true" />}
                            <span>{p.nombre}</span>
                          </a>
                        </td>
                        <td data-label="Estado">
                          <ChipProducto p={p} />
                        </td>
                        <td data-label="Precio base">{desde ? `${desde.varia ? "Desde " : ""}${formatoPrecio(desde.monto)}` : "Sin definir"}</td>
                        <td data-label="Variantes">{p.variantes.length || "Ninguna"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <Vacio>
                <p>Ningún producto coincide.</p>
              </Vacio>
            )}
          </>
        ) : (
          <Vacio>
            <p>Todavía no hay productos. Mientras no publiques el primero, la página muestra las demostraciones.</p>
            <a className="btn" {...enlace("/panel/productos/nuevo")}>
              Crear el primer producto
            </a>
          </Vacio>
        )}
      </Espera>
    </>
  );
}
