# Pendientes para F05

**Del equipo**
- Decidir dónde crear el proyecto de Supabase y completar `puesta-en-marcha.md`.
- WhatsApp, correo, horario y vigencia habitual reales, en «Negocio».
- Materiales y colores confirmados, con su costo por kg y densidad.
- Productos reales con foto y precio.
- Definir cómo se calcula un precio: material, tiempo de máquina, mano de obra, margen y mínimo.

**De desarrollo**
- Motor de cotización automática. `costos_material_3d` ya guarda costo y densidad, y `REGLAS` en `shared/precios.ts` es el punto de entrada.
- Leer volumen y medidas de los STL que suben los clientes.
- Pantalla para activar la verificación en dos pasos.
- Avisos por correo o WhatsApp. `notificaciones_3d` ya registra los eventos; falta elegir un servicio.
- Mostrar en la página la imagen de cada categoría. Hoy se guarda, pero no se ve.
- Vencer cotizaciones por horario. Hoy se actualizan al abrir el panel o el seguimiento.
