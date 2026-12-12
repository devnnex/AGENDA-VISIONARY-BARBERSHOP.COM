# Visionary Barberstudio

Aplicación de reservas móvil con estilo Visionary rojo, negro y marfil. Frontend estático sin dependencias de ejecución; Google Sheets como base de datos y Apps Script como API. Incluye panel de profesionales, PWA instalable, catálogo sin conexión, confeti al confirmar y notificaciones por Firebase Cloud Messaging.

## Estado de entrega

El código de la PWA y del backend está preparado. **Hay que instalar y desplegar `backend/Code.gs` para habilitar las reservas y los accesos nuevos. Las notificaciones remotas necesitan además la configuración de Firebase.** El frontend comprueba que la API sea v2 antes de enviar cualquier POST, para evitar que el Apps Script anterior interprete acciones nuevas como citas vacías.

No se han modificado las hojas reales desde este entorno ni se han creado cuentas o claves en servicios externos. Las pruebas de navegador usan una API simulada; las pruebas del backend usan implementaciones locales de los servicios de Apps Script. El envío real a teléfonos se debe validar después de configurar Firebase.

## Instalar el backend en el Apps Script actual

1. Abre el proyecto Apps Script que utiliza tu hoja actual. Conserva una copia de su código anterior y una copia de seguridad de la hoja antes de migrar.
2. Sustituye el código del proyecto por **`backend/Code.gs`**. Elimina las definiciones anteriores de `doGet`, `doPost` y sus helpers para evitar funciones duplicadas. No pegues ambas versiones juntas.
3. En Configuración del proyecto, activa la vista de `appsscript.json` y usa el contenido de **`backend/appsscript.json`**. La zona horaria debe ser `America/Bogota`.
4. En **Propiedades del script**, crea:

   | Propiedad             | Valor                                                                                                         |
   | --------------------- | ------------------------------------------------------------------------------------------------------------- |
   | `SPREADSHEET_ID`      | ID de la hoja existente; si se omite se usa el ID del código original                                         |
   | `INIT_ADMIN_USER`     | Tu nuevo usuario de administrador                                                                             |
   | `INIT_ADMIN_PASSWORD` | Una contraseña nueva de al menos 10 caracteres                                                                |
   | `APP_URL`             | URL HTTPS del frontend, incluyendo la ruta del repositorio si está alojado en GitHub Pages, sin `/admin.html` |

5. Ejecuta **`setupVisionary()`** desde el editor y autoriza Sheets, solicitudes externas y activadores. Esta función crea las tablas nuevas, añade columnas a `Citas`, migra profesionales desde `disponibilidad`, crea el administrador y programa el activador de recordatorios cada minuto. No elimina citas ni la hoja `disponibilidad`. La contraseña inicial se elimina de las propiedades después de guardarse como hash en `Usuarios`.
6. En **Implementar → Administrar implementaciones**, edita la aplicación web existente y selecciona una **nueva versión**. Ejecutar como: **tu cuenta propietaria**. Acceso: **Cualquier persona**. El acceso público al endpoint permite reservar; las acciones privadas requieren sesión y rol en el servidor.
7. Si la URL `/exec` cambia, actualiza `apiUrl` en **`config.js`**. Si editas la implementación existente la URL puede conservarse.
8. Abre `/exec?action=health`. Debe devolver `version: 2` y `service: "Visionary API"`.
9. Inicia sesión en `admin.html` con las credenciales creadas. En **Profesionales**, configura el usuario y la contraseña de cada profesional migrado; sus nombres, horarios y WhatsApp se conservan. Puedes crear nuevos profesionales, ajustar días y horas, desactivarlos o cambiar sus contraseñas.

Las credenciales antiguas embebidas en el HTML ya no se usan. No existen contraseñas predeterminadas nuevas. Cambiar una contraseña invalida las sesiones anteriores de esa cuenta. Para recuperar un administrador, define de nuevo `INIT_ADMIN_PASSWORD` en las propiedades y ejecuta `resetAdminPassword()` desde el editor del propietario.

## Configurar notificaciones reales

1. Crea o selecciona tu proyecto Firebase, registra una aplicación web y habilita **Firebase Cloud Messaging API v1**. Para este sistema no hace falta activar Firebase Authentication ni crear una base de datos Firebase.
2. En Cloud Messaging → Configuración web, genera el certificado **Web Push VAPID**. Copia únicamente su clave pública.
3. En **`config.js`**, sustituye `firebase: null` por el objeto público de configuración de tu app (`apiKey`, `authDomain`, `projectId`, `messagingSenderId`, `appId`, etc.) y rellena `vapidKey` con la clave pública Web Push. Esos valores identifican la app; no son una cuenta de servicio.
4. Crea una cuenta de servicio con permiso para enviar mensajes FCM en ese proyecto (`Firebase Cloud Messaging API Admin`). Guarda su JSON **solo** en la propiedad del script **`FIREBASE_SERVICE_ACCOUNT`**. Nunca lo pongas en Git, en `config.js`, en la hoja o en el navegador.
5. Comprueba `APP_URL` y ejecuta de nuevo `setupVisionary()` si aún no existe el activador `processNotifications`.
6. En el móvil, inicia sesión como administrador o profesional y toca **Activar notificaciones**. Acepta el permiso y utiliza **Probar sonido**. El administrador recibe todas las nuevas reservas; cada profesional recibe solo las suyas. Al salir se desregistra ese dispositivo.
7. Prueba una reserva y luego una cita que comience dentro de aproximadamente 30 minutos. Revisa **Ejecuciones** en Apps Script y la tabla **Notificaciones**. Los estados `sent`, `pending`, `failed`, `invalid` y `cancelled` permiten diagnosticar la entrega.

Las alertas se envían desde el servidor aunque la página esté cerrada. Los recordatorios se revisan cada minuto: el momento real depende del activador de Google, la red, Firebase y el sistema operativo. En primer plano el tono se genera localmente después de una interacción del usuario; en segundo plano el navegador usa el sonido y la vibración permitidos por el sistema. Una PWA web no puede forzar un tono personalizado ni ignorar silencio o No molestar. En iPhone/iPad se debe añadir la PWA a inicio desde Safari y abrirla desde ese icono para permitir Web Push en versiones compatibles.

Documentación oficial: [Web Push y FCM](https://firebase.google.com/docs/cloud-messaging/web/get-started), [recepción web](https://firebase.google.com/docs/cloud-messaging/web/receive-messages), [HTTP v1](https://firebase.google.com/docs/cloud-messaging/send/v1-api).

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
