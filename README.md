# CtrlHack 3D

Página de la rama de diseño, modelado e impresión 3D de CtrlHack. React, TypeScript y Vite, con un visor en Three.js, un API propio y un panel privado para el equipo en `/panel`.

## Probarla

```
npm install
npm run dev
```

Abre http://localhost:3003. Sin Supabase configurado se usa una base local completa en `.data/base`, con los archivos adjuntos incluidos.

La primera vez, la terminal imprime un enlace para crear la contraseña del panel local. Con él pruebas todo: catálogo, cotizaciones, equipo y configuración. Para empezar de cero, borra `.data/base`.

| Comando | Qué hace |
|---|---|
| `npm run dev:prueba` | Igual que `dev`, con un catálogo **ficticio** (precios, materiales y estados inventados) para probar compras. Los datos se pierden al cerrar |
| `npm test` | Prueba precios, validación, permisos, panel y API contra las migraciones reales |
| `npm run build` | Revisa tipos y compila en `dist/` |
| `npm run preview` | Sirve lo compilado en http://localhost:3004 |
| `npm run primer-admin` | Da de alta al primer administrador (ver `docs/puesta-en-marcha.md`) |
| `npm run piezas` | Regenera las imágenes de `public/piezas` (usa Chrome). Con `-- --entorno` rehace también los reflejos |

## Dónde se cambia cada cosa

| Qué | Archivo |
|---|---|
| WhatsApp, correo, redes, productos, materiales y precios | El panel, en `/panel` |
| Piezas de demostración | `server/datos/catalogo.ts` |
| Pantallas del panel | `src/panel/` |
| Operaciones y permisos del panel | `server/admin.ts` y `supabase/migrations/` |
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

La página pide los datos a `/api/catalogo`. Mientras no haya productos publicados en la base, muestra las demostraciones de `server/datos/catalogo.ts`, identificadas como tales. Al publicar el primero desde el panel, dejan de verse.

Lo que falte se deja vacío y la página muestra «Por definir». Los campos de un producto:

- `modalidad`: cómo se vende (`fijo`, `personalizable`, `bajo_pedido`, `cotizacion`).
- `disponibilidad`: si se puede pedir. Solo `disponible` y `bajo_pedido` aceptan pedidos; `borrador` no sale del servidor; `descontinuado` solo aparece al buscarlo.
- `variantes`: tamaños, con precio y medidas propios si hace falta.
- `opciones`: lo que ese producto deja personalizar: `texto` (nombres, grabados), `lista`, `modificacion` y `referencias` (archivos).
- `recargo` en materiales, colores y opciones: `0` va incluido, un número se suma por unidad y `null` significa «sin precio»: esa elección pasa a cotización. Una `modificacion` siempre se cotiza.

Con precio para todo lo elegido se muestra el total y se compra por WhatsApp o desde la página. Si no, sigue en el cotizador con lo ya elegido. El servidor vuelve a validar y calcular al guardar.

Desde el panel se sube un modelo GLB o STL. Las demostraciones usan piezas hechas en código: crea la pieza en `src/three/piezas.ts`, añade su id en `shared/modelos.ts`, inclúyela en `scripts/render-piezas.mjs` y ejecuta `npm run piezas`.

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

Sigue `docs/puesta-en-marcha.md`. Sin las variables de Supabase el API responde 503, el panel no abre y la página avisa que la solicitud **no** se envió. Cuando el catálogo sea real, quita la etiqueta `noindex` de `index.html`.

## Más documentación

- [Base de datos, permisos y archivos](docs/base-de-datos.md)
- [Informe de seguridad](docs/seguridad.md)
- [Puesta en marcha](docs/puesta-en-marcha.md)
- [Pendientes para F05](docs/pendientes-f05.md)
