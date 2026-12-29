import { formatoPrecio } from "../../shared/catalogo";
import type { Precio } from "../../shared/precios";

const NOMBRES = { medidas: "las medidas", material: "el material" };

export function ResumenPrecio({ precio }: { precio: Precio }) {
  if (precio.tipo === "fijo")
    return (
      <>
        <p className="precio-tipo">Precio fijo</p>
        <p className="precio-monto">{formatoPrecio(precio.total)}</p>
        <p>{formatoPrecio(precio.unitario)} por unidad. La entrega se coordina aparte.</p>
      </>
    );
  if (precio.tipo === "estimado")
    return (
      <>
        <p className="precio-tipo">Estimado aproximado</p>
        <p className="precio-monto">
          {formatoPrecio(precio.min)} a {formatoPrecio(precio.max)}
        </p>
        <p>Es una referencia sujeta a revisión. El precio final puede cambiar.</p>
      </>
    );
  return (
    <>
      <p className="precio-tipo">Cotización personalizada</p>
      <p>
        {precio.faltan.length
          ? `Añade ${precio.faltan.map((f) => NOMBRES[f]).join(" y ")} para ver un estimado, o envíala así y la calculamos nosotros.`
          : "Revisamos los detalles y te damos el precio."}
      </p>
    </>
  );
}
