import type { ReactNode } from "react";
import { formatoPrecio, type Catalogo, type Producto, type Recargo } from "../../shared/catalogo";
import { ajustar, compatibles, type CampoConfiguracion, type Configuracion } from "../../shared/configuracion";
import type { Errores } from "../../shared/cotizacion";
import { Control } from "./Campo";

interface Props {
  producto: Producto;
  catalogo: Catalogo;
  valor: Configuracion;
  errores: Errores;
  alCambiar: (c: Configuracion, campo: CampoConfiguracion) => void;
  prefijo: string;
}

/** Solo tiene sentido hablar de recargos si el producto tiene un precio al que sumarlos. */
const conPrecio = (p: Producto) => p.modalidad !== "cotizacion" && (p.precio != null || p.variantes.some((v) => v.precio != null));

/** Lo que este producto permite elegir, y nada más. Se usa en la ficha y en el cotizador. */
export function Configurador({ producto: p, catalogo, valor, errores, alCambiar, prefijo }: Props) {
  const muestraRecargo = conPrecio(p);
  const nota = (r: Recargo) => (!muestraRecargo || r === 0 ? "" : r == null ? "se cotiza" : `+ ${formatoPrecio(r)}`);
  const cambiar = (campo: "varianteId" | "materialId" | "colorId", id: string) => alCambiar(ajustar(p, catalogo.colores, { ...valor, [campo]: id }), campo);
  const posibles = compatibles(p, catalogo.colores, valor.varianteId, valor.materialId);
  const opcion = (id: string, v: string) => alCambiar({ ...valor, opciones: { ...valor.opciones, [id]: v } }, `opcion.${id}`);
  const ficha = (lista: { id: string }[], id: string) => lista.find((x) => x.id === id);

  const colores = posibles.colores.flatMap((c) => {
    const base = catalogo.colores.find((x) => x.id === c.id);
    return base ? [{ ...base, nota: nota(c.recargo) }] : [];
  });
  const materiales = posibles.materiales.flatMap((m) => {
    const base = catalogo.materiales.find((x) => x.id === m.id);
    return base ? [{ ...base, uso: base.nota, nota: nota(m.recargo) }] : [];
  });
  const grupo = (campo: CampoConfiguracion, titulo: string, elegido: string, lista: { id: string; nombre: string; nota: string; muestra?: string }[], alElegir: (id: string) => void, ayuda = "", opcional = false) => (
    <Grupo key={campo} id={`${prefijo}-${campo.replace(".", "-")}`} titulo={titulo} error={errores[campo]} ayuda={ayuda} opcional={opcional}>
      {(aria) =>
        lista.map((x) => (
          <label key={x.id}>
            <input type="radio" name={`${prefijo}-${campo}`} value={x.id} checked={elegido === x.id} onChange={() => alElegir(x.id)} {...aria} />
            <span>
              {x.muestra && <i className="muestra" style={{ background: x.muestra }} />} {x.nombre} {x.nota && <small>{x.nota}</small>}
            </span>
          </label>
        ))
      }
    </Grupo>
  );

  return (
    <>
      {p.variantes.length > 0 &&
        grupo(
          "varianteId",
          "Tamaño",
          valor.varianteId,
          p.variantes.map((v) => ({ id: v.id, nombre: v.nombre, nota: muestraRecargo ? ((m) => (m == null ? "se cotiza" : formatoPrecio(m)))(v.precio ?? p.precio) : "" })),
          (id) => cambiar("varianteId", id),
        )}
      {materiales.length > 0 &&
        grupo("materialId", "Material", valor.materialId, materiales, (id) => cambiar("materialId", id), (ficha(materiales, valor.materialId) as (typeof materiales)[number] | undefined)?.uso)}
      {colores.length > 0 &&
        grupo(
          "colorId",
          "Color",
          valor.colorId,
          colores.map((c) => ({ ...c, muestra: c.hex })),
          (id) => cambiar("colorId", id),
        )}
      {p.opciones.map((o) => {
        if (o.tipo === "referencias")
          return (
            <p key={o.id} className="campo-ayuda todo">
              <strong>{o.etiqueta}.</strong> {o.ayuda || "Lo adjuntas al cotizar."}
            </p>
          );
        if (o.tipo === "lista")
          return grupo(
            `opcion.${o.id}`,
            o.etiqueta,
            valor.opciones[o.id] ?? "",
            [...(o.obligatoria ? [] : [{ id: "", nombre: "No, gracias", nota: "" }]), ...o.valores.map((v) => ({ id: v.id, nombre: v.nombre, nota: nota(v.recargo) }))],
            (id) => opcion(o.id, id),
            o.ayuda,
            !o.obligatoria,
          );
        const recargo = o.tipo === "texto" ? nota(o.recargo) : muestraRecargo ? "se cotiza" : "";
        const props = { value: valor.opciones[o.id] ?? "", maxLength: o.max, onChange: (e: { target: { value: string } }) => opcion(o.id, e.target.value) };
        return (
          <Control
            key={o.id}
            prefijo={prefijo}
            nombre={`opcion.${o.id}`}
            etiqueta={o.etiqueta + (recargo ? ` (${recargo})` : "")}
            ayuda={[o.ayuda, `Hasta ${o.max} caracteres.`].filter(Boolean).join(" ")}
            error={errores[`opcion.${o.id}`]}
            opcional={!o.obligatoria}
            clase="todo"
          >
            {(c) => (o.tipo === "texto" ? <input {...c} {...props} /> : <textarea {...c} {...props} rows={3} />)}
          </Control>
        );
      })}
    </>
  );
}

function Grupo(p: { id: string; titulo: string; error?: string; ayuda?: string; opcional?: boolean; children: (aria: { "aria-invalid"?: true }) => ReactNode }) {
  const pie = p.error ?? p.ayuda;
  return (
    <fieldset className="grupo todo" aria-describedby={pie ? `${p.id}-pie` : undefined}>
      <legend className="campo-etiqueta">
        {p.titulo} {p.opcional && <i>opcional</i>}
      </legend>
      <div className="opciones">{p.children(p.error ? { "aria-invalid": true } : {})}</div>
      {pie && (
        <span id={`${p.id}-pie`} className={p.error ? "campo-error" : "campo-ayuda"}>
          {pie}
        </span>
      )}
    </fieldset>
  );
}
