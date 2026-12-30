# Base de datos

Seis migraciones en `supabase/migrations`, que se ejecutan en orden:

| Archivo | Qué crea |
|---|---|
| `0001_cotizaciones_3d` | Solicitudes y el espacio privado `referencias-3d` |
| `0002_catalogo_3d` | Productos, categorías, materiales, colores y variantes |
| `0003_equipo_3d` | Integrantes y roles, registro de cambios, límites de uso |
| `0004_catalogo_panel_3d` | Archivos, compatibilidades, costos, archivado y permisos del catálogo |
| `0005_cotizaciones_panel_3d` | Propuestas, notas, historial, avisos, configuración y cambios de estado |
| `0006_funciones_3d` | Las funciones que usan el servidor y el panel |

```mermaid
erDiagram
  auth_users ||--o| equipo_3d : "es"
  equipo_3d ||--o{ notificaciones_leidas_3d : "lee"
  notificaciones_3d ||--o{ notificaciones_leidas_3d : ""

  cotizaciones_3d ||--o{ propuestas_3d : "precio y vigencia"
  cotizaciones_3d ||--o{ notas_3d : "internas o visibles"
  cotizaciones_3d ||--o{ historial_3d : "cada cambio de estado"
  cotizaciones_3d ||--o{ archivos_3d : "del cliente o internos"

  productos_3d ||--o{ variantes_3d : ""
  productos_3d ||--o{ producto_categorias_3d : ""
  categorias_3d ||--o{ producto_categorias_3d : ""
  productos_3d ||--o{ producto_materiales_3d : "con recargo"
  materiales_3d ||--o{ producto_materiales_3d : ""
  productos_3d ||--o{ producto_colores_3d : "con recargo"
  colores_3d ||--o{ producto_colores_3d : ""
  colores_3d ||--o{ color_materiales_3d : "compatible con"
  materiales_3d ||--o{ color_materiales_3d : ""
  materiales_3d ||--o| costos_material_3d : "solo administradores"
  archivos_3d |o--o{ productos_3d : "modelo 3D"
  materiales_3d |o--o{ variantes_3d : "limitada a"
  colores_3d |o--o{ variantes_3d : "limitada a"

  auditoria_3d
  limites_3d
  configuracion_3d
```

`auditoria_3d`, `limites_3d` y `configuracion_3d` no dependen de otras tablas. Una cotización guarda el nombre y el precio del producto tal como estaban al pedir, así que editar o archivar el producto no la cambia.

## Estados de una cotización

```mermaid
stateDiagram-v2
  [*] --> recibida
  recibida --> en_revision
  en_revision --> requiere_info
  requiere_info --> en_revision : responde el cliente
  en_revision --> cotizada : propuesta publicada
  cotizada --> aceptada
  cotizada --> rechazada
  cotizada --> vencida : pasa la fecha
  vencida --> cotizada : propuesta nueva
```

El diagrama muestra el recorrido habitual. La lista completa, con las cancelaciones, está en `TRANSICIONES` (`shared/cotizacion.ts`). La base aplica la misma lista con un disparador y una prueba comprueba que las dos coincidan.

## Quién puede qué

Todas las tablas tienen RLS. El público (`anon`) no puede leer ni ejecutar nada en la base: la página pasa siempre por el servidor.

| Datos | Operador | Administrador |
|---|---|---|
| Cotizaciones, propuestas, notas | Ver y gestionar | Ver y gestionar |
| Historial y avisos | Ver | Ver |
| Productos | Ver; crear y editar borradores | Todo |
| Categorías, materiales, colores | Ver | Crear y editar |
| Costos de materiales | Nada | Todo |
| Archivos | Ver y añadir | También quitar los que no se usan |
| Configuración del negocio | Ver | Editar |
| Equipo | Ver | Invitar, cambiar rol y quitar acceso |
| Registro de cambios | Nada | Ver |

Nadie puede borrar una cotización, su historial ni el registro desde el panel. La base impide quedarse sin ningún administrador activo.

## Archivos

| Espacio | Contenido | Acceso | Máximo |
|---|---|---|---|
| `productos-3d` | Imágenes del catálogo | Público | 5 MB |
| `modelos-3d` | Modelos 3D de productos | Enlace firmado, solo si un administrador lo autorizó y el producto está publicado | 15 MB |
| `referencias-3d` | Archivos de clientes | Enlace firmado, solo para el equipo | 25 MB |
| `internos-3d` | Documentos del equipo | Enlace firmado, solo para el equipo | 25 MB |

El navegador sube directo a Storage con un permiso de un solo archivo. Después el servidor abre el archivo, comprueba que su contenido corresponda a la extensión y descarta lo que no.
