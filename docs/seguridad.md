# Informe de seguridad (F04)

Probado con `npm test` contra las migraciones reales, en un PostgreSQL temporal y con Auth y Storage **simulados**. Falta repetirlo en el proyecto de Supabase cuando exista.

## Qué protege cada cosa

| Riesgo | Protección | Probado |
|---|---|---|
| Entrar sin permiso | Cada operación comprueba sesión, integrante activo y rol dentro de la base, no solo en pantalla | Sí |
| Ver la cotización de otra persona | Código al azar de un solo enlace; en la base se guarda su huella | Sí |
| Robo de sesión | Cookies que JavaScript no puede leer, limitadas a `/api/admin` | Sí |
| Que otra web actúe por ti (CSRF) | Cookies `SameSite=Strict` y comprobación del origen | Sí |
| Inyección SQL | Todo pasa por funciones con parámetros | Sí, en búsquedas |
| Código malicioso en textos (XSS) | React escapa todo; el panel solo acepta scripts propios (CSP) | CSP, en Chrome |
| Precio alterado en el navegador | El servidor lo recalcula | Sí |
| Archivos disfrazados | Tipo, tamaño y contenido revisados; nombres saneados | Sí |
| Adivinar contraseñas o saturar formularios | Límites por origen: 10 intentos de acceso cada 15 min, 8 solicitudes por hora | Sí |
| Averiguar qué correos tienen cuenta | Mismo mensaje exista o no | Sí |
| Dos personas editan a la vez | La segunda recibe un aviso y no pisa el cambio | Sí |
| Borradores o costos a la vista del público | La consulta pública no los devuelve | Sí |
| Claves filtradas | Solo en variables del servidor; no están en el repositorio ni en lo compilado | Sí |

`npm audit` no encontró vulnerabilidades en las dependencias de producción (30 de diciembre de 2026).

## Límites conocidos

- **Verificación en dos pasos:** el servidor ya la exige a quien la tenga activada, pero falta la pantalla para activarla.
- **Antivirus:** se comprueba que un archivo sea del tipo que dice, no que sea inofensivo. STL y OBJ no tienen una firma fiable. Abran los archivos de clientes con cuidado.
- **Modelos 3D publicados:** quien los ve puede copiarlos. Por eso hace falta autorizarlos uno por uno.
- **Límites de uso:** frenan abusos corrientes, no un ataque masivo. Para eso está el firewall de Vercel.
- **Quitar el acceso** a una persona es inmediato, porque su estado se consulta en cada operación.
