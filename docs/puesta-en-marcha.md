# Poner en marcha el panel

Estado actual: el proyecto de Supabase **no está creado**. La página publicada no cambia hasta completar estos pasos.

## 1. Crear el proyecto en Supabase

Propuesta: nombre `ctrlhack-3d`, región São Paulo (`sa-east-1`), plan gratuito, sin reutilizar otra base de CtrlHack.

Límites del plan gratuito: 2 proyectos activos por cuenta, 500 MB de base, 1 GB de archivos, 50 MB por archivo, 5 GB de descarga al mes y pausa tras unos 7 días sin actividad. No incluye copias de seguridad automáticas.

Si la cuenta ya llegó a su límite de proyectos, hay que pausar uno, usar otra cuenta o contratar el plan de pago.

## 2. Preparar la base

Ejecuta en orden los seis archivos de `supabase/migrations` (SQL Editor, o `supabase link` y `supabase db push`).

## 3. Ajustar el acceso (Authentication)

- **Sign In / Providers:** desactiva «Allow new users to sign up». Así nadie puede registrarse por su cuenta.
- **Email:** contraseña mínima de 12 caracteres.
- **URL Configuration:** en «Site URL», la dirección de la página; en «Redirect URLs», esa dirección más `/panel/clave`.
- **Correos:** el envío incluido solo llega a miembros de la organización de Supabase y a pocos por hora. Para «Olvidé mi contraseña» hará falta un servicio SMTP. Mientras tanto, un administrador puede crear el enlace desde «Equipo».

## 4. Variables

En Vercel, para Preview y Production, y en `.env.local` para el paso 5:

| Variable | Valor |
|---|---|
| `SUPABASE_URL` | URL del proyecto |
| `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` (nunca con prefijo `VITE_`) |

Si Preview y Production usan el mismo proyecto, comparten datos: las pruebas en Preview quedan guardadas de verdad.

## 5. Primer administrador

```
npm run primer-admin -- correo@dominio "Nombre" https://direccion-de-la-pagina
```

Imprime un enlace de un solo uso para elegir la contraseña. Solo funciona mientras no haya administradores; al resto se le invita desde «Equipo».

## 6. Comprobar en Preview antes de publicar

- [ ] Entrar, salir, recuperar la contraseña e invitar a una persona como operador
- [ ] Subir una imagen y un modelo 3D; publicar un producto y verlo en la página
- [ ] Enviar una cotización con archivo, responderla y verla desde el enlace del cliente
- [ ] Revisar «Security Advisor» en Supabase
- [ ] En Vercel, activar un límite de frecuencia para `/api/*`

## Datos existentes

- Las piezas de demostración siguen en el código, no en la base. Se muestran, identificadas, hasta que se publique el primer producto real.
- Las solicitudes locales de fases anteriores se guardaban en `.data/cotizaciones`. Esa carpeta estaba vacía, así que no hay nada que migrar.
- Las migraciones solo añaden y ajustan estructuras: no borran solicitudes. Antes de aplicar otras sobre datos reales, haz una copia con `supabase db dump`.
