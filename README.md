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
| `npm test` | Prueba precios, validación, API y almacenes |
| `npm run build` | Revisa tipos y compila en `dist/` |
| `npm run preview` | Sirve lo compilado en http://localhost:3004 |
| `npm run piezas` | Regenera las imágenes de `public/piezas` (usa Chrome). Con `-- --entorno` rehace también los reflejos |

## Dónde se cambia cada cosa

| Qué | Archivo |
|---|---|
| WhatsApp y correo | `.env.local` (ver `.env.example`) |
| Productos, precios fijos y moneda | `shared/catalogo.ts` |
| Reglas del estimado automático | `shared/precios.ts` → `REGLAS` |
| Textos de servicios y etapas, trabajos reales | `src/data/contenido.ts` |
| Qué pide el formulario en cada servicio | `src/lib/pasos.ts` → `CAMPOS` |
| Figuras de Servicios y de Proceso | `src/components/Servicios.tsx` y `Proceso.tsx` |
| Formatos y límites de archivos | `shared/cotizacion.ts` → `ARCHIVOS` (el límite por archivo también está en el bucket) |
| Colores y tipografía | `src/styles/tokens.css` |
| Piezas 3D | `src/three/piezas.ts` (y su id en `shared/modelos.ts`) |
| Cama, cabezal, luces y reflejos | `src/three/maquina.ts` y `tools/entorno.ts` |

### Añadir un producto

Agrégalo a la lista de `shared/catalogo.ts`. Las categorías, la ficha y el formulario lo recogen solos. Mientras falten datos, déjalos en `null` o vacíos: la página muestra «Por definir». Con precio se vende a precio fijo; sin precio, se cotiza. Las variantes pueden tener su propio precio.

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

1. Crea un proyecto en Supabase y ejecuta `supabase/migrations/0001_cotizaciones_3d.sql`.
2. En Vercel, define `SUPABASE_URL`, `SUPABASE_SECRET_KEY` y `VITE_WHATSAPP`. La clave secreta nunca lleva el prefijo `VITE_`.
3. Limita la frecuencia de `POST /api/cotizaciones` en el firewall de Vercel.
4. Cuando el catálogo sea real, quita la etiqueta `noindex` de `index.html`.

Sin las variables de Supabase el API responde 503 y la página avisa que la solicitud **no** se envió.

Para responder una cotización, edita la fila en Supabase: `oferta_monto`, `oferta_mensaje` y `estado = 'cotizada'`. El cliente lo ve en su enlace privado.
