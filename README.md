# CtrlHack 3D

Página de la rama de diseño, modelado e impresión 3D de CtrlHack. React, TypeScript y Vite, con un visor en Three.js y un API propio para las cotizaciones.

## Probarla

```
npm install
npm run dev
```

Abre http://localhost:3003. En tu equipo las solicitudes se guardan en `.data/cotizaciones/<código>/`, con sus archivos adjuntos.

Para simular la respuesta del equipo, edita `cotizacion.json` de una solicitud (`"estado": "cotizada"`, `"oferta_monto": 120`, `"oferta_mensaje": "…"`) y recarga su página de seguimiento.

| Comando | Qué hace |
|---|---|
| `npm run dev:prueba` | Igual que `dev`, con un catálogo **ficticio** (precios, materiales y estados inventados) para probar compras |
| `npm test` | Prueba precios, validación, API y almacenes |
| `npm run build` | Revisa tipos y compila en `dist/` |
| `npm run preview` | Sirve lo compilado en http://localhost:3004 |
| `npm run piezas` | Regenera las imágenes de `public/piezas` (usa Chrome). Con `-- --entorno` rehace también los reflejos |

## Dónde se cambia cada cosa

| Qué | Archivo |
|---|---|
| WhatsApp y correo | `.env.local` (ver `.env.example`) |
| Productos, categorías, materiales, colores y precios | `server/datos/catalogo.ts` (o Supabase, ver «Publicar») |
| Qué puede tener un producto, modalidades y estados | `shared/catalogo.ts` |
| Cuándo hay precio y cuándo se cotiza | `shared/precios.ts` → `precioProducto` |
| Búsqueda, orden y relacionados | `shared/busqueda.ts` |
| Reglas del estimado automático | `shared/precios.ts` → `REGLAS` |
| Textos de servicios y etapas, trabajos reales | `src/data/contenido.ts` |
| Qué pide el formulario en cada servicio | `src/lib/pasos.ts` → `CAMPOS` |
| Figuras de Servicios y de Proceso | `src/components/Servicios.tsx` y `Proceso.tsx` |
| Formatos y límites de archivos | `shared/cotizacion.ts` → `ARCHIVOS` (el límite por archivo también está en el bucket) |
| Colores y tipografía | `src/styles/tokens.css` |
| Piezas 3D | `src/three/piezas.ts` (y su id en `shared/modelos.ts`) |
| Cama, cabezal, luces y reflejos | `src/three/maquina.ts` y `tools/entorno.ts` |

### El catálogo

La página pide los datos a `/api/catalogo` y no sabe de dónde salen: hoy de `server/datos/catalogo.ts`; con Supabase configurado, de sus tablas. El servidor quita los borradores antes de responder.

Para añadir un producto, agrégalo a `server/datos/catalogo.ts`. Lo que falte se deja en `null` o vacío y la página muestra «Por definir».

- `modalidad`: cómo se vende (`fijo`, `personalizable`, `bajo_pedido`, `cotizacion`).
- `disponibilidad`: si se puede pedir. Solo `disponible` y `bajo_pedido` aceptan pedidos; `borrador` no sale del servidor; `descontinuado` solo aparece al buscarlo.
- `variantes`: tamaños, con precio y medidas propios si hace falta.
- `opciones`: lo que ese producto deja personalizar: `texto` (nombres, grabados), `lista`, `modificacion` y `referencias` (archivos).
- `recargo` en materiales, colores y opciones: `0` va incluido, un número se suma por unidad y `null` significa «sin precio»: esa elección pasa a cotización. Una `modificacion` siempre se cotiza.

Con precio para todo lo elegido se muestra el total y se compra por WhatsApp o desde la página. Si no, sigue en el cotizador con lo ya elegido. El servidor vuelve a validar y calcular al guardar.

Para que tenga vista 3D, crea la pieza en `src/three/piezas.ts`, añade su id en `shared/modelos.ts`, inclúyela en `scripts/render-piezas.mjs` y ejecuta `npm run piezas`.

### Añadir una regla de estimado

Los números son de ustedes; esta es solo la forma:

```ts
export const REGLAS: ReglaEstimado[] = [
  {
    id: "pieza-pequena",
    servicios: ["funcional", "personalizada"],
    requiere: ["medidas"],
    calcular: ({ medidas, cantidad }) => {
      // devuelve { min, max } en bolivianos, o null si la pieza no es sencilla
      return null;
    },
  },
];
```

El formulario empieza a mostrar el rango como aproximado y sujeto a revisión, y el servidor lo recalcula al guardar.

## Publicar

1. Crea un proyecto en Supabase y ejecuta en orden los archivos de `supabase/migrations`. El catálogo pasa a leerse de esas tablas, que empiezan solo con las categorías: carga los productos antes de configurar Vercel.
2. En Vercel, define `SUPABASE_URL`, `SUPABASE_SECRET_KEY` y `VITE_WHATSAPP`. La clave secreta nunca lleva el prefijo `VITE_`.
3. Limita la frecuencia de `POST /api/cotizaciones` en el firewall de Vercel.
4. Cuando el catálogo sea real, quita la etiqueta `noindex` de `index.html`.

Sin las variables de Supabase el API responde 503 y la página avisa que la solicitud **no** se envió.

Para responder una cotización, edita la fila en Supabase: `oferta_monto`, `oferta_mensaje` y `estado = 'cotizada'`. El cliente lo ve en su enlace privado.
