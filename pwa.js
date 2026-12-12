(() => {
  const updateConnection = () => {
    const el = document.getElementById("connection-status");
    if (el) el.hidden = navigator.onLine;
    document.body.classList.toggle("is-offline", !navigator.onLine);
    document.body.style.setProperty(
      "--connection-height",
      el && !navigator.onLine ? el.offsetHeight + "px" : "0px",
    );
  };
  window.addEventListener("online", updateConnection);
  window.addEventListener("offline", updateConnection);
  window.addEventListener("resize", updateConnection);
  updateConnection();
  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js", { scope: "./", updateViaCache: "none" })
        .then((registration) => {
          registration.addEventListener("updatefound", () => {
            const worker = registration.installing;
            worker?.addEventListener("statechange", () => {
              if (
                worker.state === "installed" &&
                navigator.serviceWorker.controller
              )
                window.Visionary?.toast(
                  "Hay una actualización. Se aplicará al cerrar y abrir la app.",
                );
            });
          });
        })
        .catch(() =>
          window.Visionary?.toast(
            "No se pudo preparar el modo sin conexión. Intenta recargar.",
          ),
        );
    });
  }
  let installPrompt;
  const button = document.getElementById("install-app");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installPrompt = e;
    if (button) button.hidden = false;
  });
  if (button)
    button.onclick = async () => {
      if (installPrompt) {
        await installPrompt.prompt();
        await installPrompt.userChoice;
        installPrompt = null;
        button.hidden = true;
      } else
        window.Visionary?.toast(
          "En Safari: Compartir → Añadir a pantalla de inicio.",
        );
    };
  window.addEventListener("appinstalled", () => {
    if (button) button.hidden = true;
    installPrompt = null;
  });
  const standalone =
    matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (button && !standalone && /iPad|iPhone|iPod/.test(navigator.userAgent))
    button.hidden = false;
})();
