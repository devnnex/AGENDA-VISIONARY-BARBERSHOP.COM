/* Connect the agenda to the PWA's existing notification worker. */
window.VisionaryNotifications = (() => {
  let current = null,
    refresh = null;
  async function syncWorker() {
    if (!("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.ready;
    registration.active?.postMessage({
      type: "SET_NOTIFICATION_USER",
      userId: current?.user.id || null,
    });
  }
  function attach(session, onRefresh) {
    current = session;
    refresh = onRefresh;
    syncWorker().catch(() => {});
  }
  function detach() {
    current = null;
    refresh = null;
    syncWorker().catch(() => {});
  }
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (current) syncWorker().catch(() => {});
    });
    navigator.serviceWorker.addEventListener("message", (event) => {
      const data = event.data;
      if (data?.type !== "VISIONARY_PUSH" || !current || data.userId !== current.user.id) return;
      if (document.visibilityState === "visible" && document.hasFocus())
        window.Visionary.toast(data.title || "Tienes novedades en tu agenda.");
      refresh?.();
    });
  }
  return { attach, detach };
})();
