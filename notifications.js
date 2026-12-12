/* Firebase is loaded only after an explicit opt-in. SW displays data-only FCM pushes. */
window.VisionaryNotifications = (() => {
  const V = window.Visionary,
    $ = (id) => document.getElementById(id);
  let current = null,
    request = null,
    refresh = null,
    audio = null,
    messaging = null,
    deviceToken = null;
  const status = (message) => {
    if ($("notification-status"))
      $("notification-status").textContent = message;
  };
  function sound() {
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      audio.resume();
      [660, 880, 1100].forEach((frequency, i) => {
        const oscillator = audio.createOscillator(),
          gain = audio.createGain(),
          start = audio.currentTime + i * 0.14;
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.12, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        oscillator.connect(gain);
        gain.connect(audio.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.25);
      });
    } catch {
      V.toast("Este navegador no permite reproducir el sonido.");
    }
  }
  async function workerIdentity(userId) {
    if (!("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.ready;
    registration.active?.postMessage({ type: "SET_NOTIFICATION_USER", userId });
  }
  async function firebaseMessaging() {
    if (messaging) return messaging;
    const config = window.VISIONARY_CONFIG;
    if (!config.firebase || !config.vapidKey)
      throw new Error(
        "Las alertas con la app cerrada necesitan la configuración de Firebase. El administrador debe completar la instalación.",
      );
    const app =
        await import("https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js"),
      sdk =
        await import("https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging.js");
    if (!(await sdk.isSupported()))
      throw new Error(
        "Este navegador no admite notificaciones push. En iPhone instala la app desde Safari y ábrela desde la pantalla de inicio.",
      );
    const instance = app.initializeApp(config.firebase);
    messaging = { sdk, instance: sdk.getMessaging(instance) };
    return messaging;
  }
  async function enable() {
    if (!current) return;
    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      status(
        "Este navegador no admite notificaciones. En iPhone, añade la app a inicio desde Safari y ábrela desde allí.",
      );
      return;
    }
    if (
      !window.VISIONARY_CONFIG.firebase ||
      !window.VISIONARY_CONFIG.vapidKey
    ) {
      status(
        "Para activar las alertas falta configurar Firebase. Puedes probar el sonido mientras se completa la instalación.",
      );
      return;
    }
    $("enable-notifications").disabled = true;
    try {
      // Permission and AudioContext must be requested directly from the user's tap.
      sound();
      const permission = await Notification.requestPermission();
      if (permission !== "granted")
        throw new Error(
          "Las notificaciones están bloqueadas. Permítelas en los ajustes del navegador y vuelve a intentarlo.",
        );
      const { sdk, instance } = await firebaseMessaging(),
        registration = await navigator.serviceWorker.ready;
      const token = await sdk.getToken(instance, {
        vapidKey: window.VISIONARY_CONFIG.vapidKey,
        serviceWorkerRegistration: registration,
      });
      if (!token)
        throw new Error(
          "No fue posible registrar este dispositivo. Intenta nuevamente.",
        );
      await request("registerDevice", { deviceToken: token });
      deviceToken = token;
      V.storage.set("push-token", token);
      V.storage.set("push-user", current.user.id);
      await workerIdentity(current.user.id);
      $("enable-notifications").textContent = "Desactivar alertas";
      status(
        "Alertas activas: nuevas reservas y recordatorios 30 minutos antes. El sonido en segundo plano depende de los ajustes del teléfono.",
      );
    } catch (e) {
      status(e.message);
    } finally {
      $("enable-notifications").disabled = false;
    }
  }
  async function disable() {
    if (deviceToken) {
      await request("unregisterDevice", { deviceToken });
      deviceToken = null;
    }
    V.storage.remove("push-token");
    V.storage.remove("push-user");
    await workerIdentity(null);
    $("enable-notifications").textContent = "Activar notificaciones";
    status("Notificaciones desactivadas en este dispositivo.");
  }
  function attach(session, api, onRefresh) {
    current = session;
    request = api;
    refresh = onRefresh;
    const owner = V.storage.get("push-user");
    deviceToken =
      owner === session.user.id ? V.storage.get("push-token") : null;
    workerIdentity(deviceToken ? session.user.id : null).catch(() => {});
    if (deviceToken) {
      $("enable-notifications").textContent = "Desactivar alertas";
      status(
        "Alertas activas en este dispositivo. Toca Probar sonido para habilitar el audio en esta sesión.",
      );
      // Renew tokens on a later visit without asking permission again.
      renewSubscription(session).catch((e) => status(e.message));
    } else {
      $("enable-notifications").textContent = "Activar notificaciones";
      status(
        "Activa las alertas para nuevas reservas y recordatorios 30 minutos antes.",
      );
    }
    $("enable-notifications").onclick = async () => {
      if (deviceToken) {
        try {
          await disable();
        } catch (e) {
          status(e.message);
        }
      } else await enable();
    };
    $("test-sound").onclick = sound;
  }
  async function renewSubscription(session) {
    if (!("Notification" in window) || Notification.permission !== "granted") {
      status(
        "El permiso de notificaciones cambió. Revísalo en los ajustes del navegador.",
      );
      return;
    }
    const { sdk, instance } = await firebaseMessaging();
    const registration = await navigator.serviceWorker.ready;
    const token = await sdk.getToken(instance, {
      vapidKey: window.VISIONARY_CONFIG.vapidKey,
      serviceWorkerRegistration: registration,
    });
    if (!token || current !== session) return;
    if (deviceToken && deviceToken !== token)
      await request("unregisterDevice", { deviceToken });
    await request("registerDevice", { deviceToken: token });
    if (current !== session) return;
    deviceToken = token;
    V.storage.set("push-token", token);
    V.storage.set("push-user", session.user.id);
    await workerIdentity(session.user.id);
  }
  async function logout() {
    try {
      await disable();
      if (messaging) {
        try {
          await messaging.sdk.deleteToken(messaging.instance);
        } catch {}
      }
    } finally {
      deviceToken = null;
      V.storage.remove("push-token");
      V.storage.remove("push-user");
      await workerIdentity(null);
    }
  }
  function detach() {
    current = null;
    request = null;
    refresh = null;
    workerIdentity(null).catch(() => {});
    audio?.suspend();
  }
  if ("serviceWorker" in navigator)
    navigator.serviceWorker.addEventListener("message", (event) => {
      const data = event.data;
      if (
        data?.type === "VISIONARY_PUSH" &&
        current &&
        data.userId === current.user.id
      ) {
        if (document.visibilityState === "visible" && document.hasFocus()) {
          V.toast(data.title);
          sound();
        }
        refresh?.();
      }
    });
  return { attach, detach, logout };
})();
