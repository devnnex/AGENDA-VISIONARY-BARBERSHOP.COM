# Visionary Barberstudio

Aplicación de reservas móvil con frontend estático, Google Sheets y Apps Script. Incluye panel de agenda, PWA instalable, catálogo sin conexión y confirmación de reservas.

## Estado de entrega

Despliega `backend/Code.gs` para habilitar la creación y edición de citas desde la agenda y la gestión de accesos de jefes. El frontend comprueba que la API sea v2 antes de enviar cualquier POST.

Las pruebas de navegador usan una API simulada. Las pruebas del backend usan implementaciones locales de los servicios de Apps Script.

## Instalar el backend en el Apps Script actual

1. Abre el proyecto Apps Script que utiliza tu hoja actual. Conserva una copia de su código anterior y una copia de seguridad de la hoja antes de migrar.
2. Actualiza los manejadores de la agenda con **`backend/Code.gs`** en el proyecto actual. Conserva las funciones y activadores propios de tu integración de notificaciones. El proyecto debe tener una sola definición de `doGet` y otra de `doPost`.
3. En Configuración del proyecto, activa la vista de `appsscript.json` y usa el contenido de **`backend/appsscript.json`**. La zona horaria debe ser `America/Bogota`.
4. En **Propiedades del script**, crea:

   | Propiedad             | Valor                                                                                                         |
   | --------------------- | ------------------------------------------------------------------------------------------------------------- |
   | `SPREADSHEET_ID`      | ID de la hoja existente; si se omite se usa el ID del código original                                         |
   | `INIT_ADMIN_USER`     | Tu nuevo usuario de administrador                                                                             |
   | `INIT_ADMIN_PASSWORD` | Una contraseña nueva de 10 a 128 caracteres                                                                   |
   | `APP_URL`             | URL HTTPS del frontend, incluyendo la ruta del repositorio si está alojado en GitHub Pages, sin `/admin.html` |

5. Ejecuta **`setupVisionary()`** desde el editor y autoriza Sheets, solicitudes externas y activadores. Esta función crea las tablas nuevas, añade columnas a `Citas`, migra profesionales desde `disponibilidad`, crea el administrador y programa el activador de recordatorios cada minuto. No elimina citas ni la hoja `disponibilidad`. La contraseña inicial se elimina de las propiedades después de guardarse como hash en `Usuarios`.
6. En **Implementar → Administrar implementaciones**, edita la aplicación web existente y selecciona una **nueva versión**. Ejecutar como: **tu cuenta propietaria**. Acceso: **Cualquier persona**. El acceso público al endpoint permite reservar; las acciones privadas requieren sesión y rol en el servidor.
7. Si la URL `/exec` cambia, actualiza `apiUrl` en **`config.js`**. Si editas la implementación existente la URL puede conservarse.
8. Abre `/exec?action=health`. Debe devolver `version: 2` y `service: "Visionary API"`.
9. Inicia sesión en `admin.html` con las credenciales creadas. En **Jefes**, puedes crear otros administradores, cambiar su usuario o contraseña y activar o desactivar su acceso. Los jefes ven toda la agenda y gestionan accesos. En **Profesionales**, puedes crear cuentas con acceso a la agenda de cada profesional y ajustar sus horarios.

Para crear el primer jefe en un backend ya configurado, define `INIT_ADMIN_USER` y `INIT_ADMIN_PASSWORD` en las propiedades y ejecuta `resetAdminPassword()` desde el editor del propietario. Si ya existe un jefe, usa su usuario exacto de la hoja **Usuarios** en `INIT_ADMIN_USER` y ejecuta esa misma función para restablecer su contraseña. Cambiar una contraseña invalida las sesiones anteriores. Debe quedar al menos un jefe activo.

Al actualizar un despliegue existente, ejecuta `setupVisionary()` para añadir la columna de control de sesiones a **Usuarios** y publica una nueva versión en la implementación web actual.

## Notificaciones de la PWA

El panel recibe las alertas que entrega el worker de la PWA y actualiza la agenda abierta. La suscripción de los dispositivos se gestiona desde la integración de Apps Script que envía las alertas. El worker conserva el icono de Visionary.

## Datos y funcionamiento

- Se mantienen los ocho servicios, precios, categorías y duraciones originales. El nombre comercial pasa a Visionary. La dirección, teléfono y nombres de profesionales heredados se conservan porque no se proporcionaron reemplazos.
- Las reservas anteriores sin duración tienen un bloqueo conservador de 60 minutos. Puedes corregir `DURACION` en la hoja para reflejar su duración real. Las reservas nuevas calculan duración y total en el servidor desde los IDs de servicios; se ignoran precios enviados por clientes.
- La disponibilidad ofrece intervalos de 15 minutos, respeta días, horas, duración completa, citas existentes, hora de Colombia, anticipación mínima de 5 minutos y un horizonte de 180 días. `LockService` serializa la confirmación para evitar superposiciones entre usuarios simultáneos.
- Cada intento usa un ID de solicitud y una huella de sus datos. Si la conexión se corta después de guardar, repetir el mismo intento devuelve la misma cita. Modificar los datos genera un nuevo intento.
- Las sesiones duran como máximo seis horas, se guardan en `sessionStorage` y se verifican en el servidor. El caché de Google puede desalojarlas antes; en ese caso se solicita iniciar sesión otra vez. No se guarda la agenda en caché del navegador ni se aceptan acciones privadas por GET.
- Contraseñas: HMAC-SHA256 con salt individual y un secreto aleatorio del servidor (`AUTH_SECRET`), más limitación de intentos. Mantén `AUTH_SECRET` privado y estable. No es una integración con Firebase Authentication. Para despliegues de mayor escala, considera un proveedor de identidad y una base de datos transaccional.
- Al eliminar una cita se cancelan sus alertas pendientes. Desactivar un profesional impide nuevas reservas y bloquea su acceso; sus citas existentes permanecen. Eliminar citas pasadas está disponible solo para el administrador y requiere confirmar en la interfaz.
- `Notificaciones` es una cola con deduplicación por cita, evento y dispositivo; máximo cinco reintentos con espera progresiva. Los tokens invalidados por FCM se eliminan. Las notificaciones de bloqueo no incluyen teléfono ni nombre del cliente.
- La PWA necesita HTTPS (o localhost para pruebas). Sin internet se puede explorar el catálogo y preparar el carrito; confirmar reservas y consultar agendas requieren conexión. No se ponen reservas en una cola sin validación de disponibilidad.
- El worker espera que se cierren las ventanas anteriores antes de aplicar una nueva versión. Incrementa `VERSION` en `sw.js` cuando publiques cambios. Usa `Cache-Control: no-cache` para `sw.js` y `config.js` cuando tu hosting permita configurarlo.
- El catálogo está en `shared.js` y sus valores autorizados en `backend/Code.gs`; actualiza ambos al cambiar servicios. No hay dependencia de fuentes remotas, iconos externos, videos de fondo o bibliotecas de confeti.

## Desarrollo y validación

```sh
npm ci
npm start
npm test
npm run check
npx playwright install chromium
npm run test:browser
```

El servidor local abre `http://127.0.0.1:4173`. Las pruebas de navegador levantan y cierran su propio servidor en 4189; cubren reserva, búsquedas, favoritos, errores de acceso, cambios rápidos de profesional, panel, calendario, formulario de profesionales y caché sin conexión a 320, 390, 768 y 1440 px. `CHROME_PATH` permite usar un Chromium instalado. Las capturas quedan en `test-results/` (excluido de Git).

`npm run build:assets` regenera las imágenes optimizadas e iconos, con acceso a internet para las imágenes de muestra. Los archivos finales ya están incluidos; no se necesita Node para publicar la web. Puede alojarse la raíz del repositorio en GitHub Pages, Netlify, Cloudflare Pages o cualquier servidor HTTPS estático. Publicar el frontend no despliega automáticamente Apps Script.

## Recursos visuales

El logo proporcionado se conserva en `images/visionary-logo.png` y se sirve en WebP. El icono apilado VISIO / NARY es una recreación vectorial de la tercera referencia; los PNG incluyen versiones de 192, 512 y máscara adaptable. Si se dispone del archivo original cuadrado puede reemplazarse conservando esos tamaños.

El fondo `images/red-flames.png` fue generado con la herramienta integrada `imagegen` y se entrega optimizado como `images/red-flames.webp`. Prompt: “Wide cinematic close-up of real scarlet red flames and faint floating red embers rising from bottom edge on a nearly black background. Entire palette black and deep crimson/red, no blue, no purple, no yellow. Keep the central area very dark and calm for readable login card overlay. Rich natural fire texture, elegant low-key dramatic lighting, premium editorial photography. No text, no logo, no interface.” Se usa una imagen estática para reducir transferencia, batería y movimiento.

La fotografía del estudio proviene del proyecto original. Las tarjetas usan imágenes de muestra alojadas localmente: [manicura, Unsplash](https://unsplash.com/s/photos/nail-care), [uñas, Unsplash](https://images.unsplash.com/photo-1604654894610-df63bc536371), [cabello, Unsplash](https://images.unsplash.com/photo-1562322140-8baeececf3df), [maquillaje, Unsplash](https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9), [spa, Jonathan Borba / Pexels](https://www.pexels.com/photo/a-woman-massaging-someones-foot-19695950/), [pedicura, José Antonio Otegui Auzmendi / Pexels](https://www.pexels.com/photo/close-up-of-professional-pedicure-session-34930127/). No se presentan como trabajos verificados del estudio.
