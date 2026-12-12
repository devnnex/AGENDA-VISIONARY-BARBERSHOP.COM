window.Visionary = (() => {
  const services = [
    {
      id: "s1",
      title: "Manicura tradicional",
      desc: "Limpieza, limado y esmaltado clásico para manos perfectas.",
      price: 25000,
      time: 40,
      category: "servicio_clasico",
      popular: true,
      image: "images/service-manicure.webp",
    },
    {
      id: "s2",
      title: "Spa de manos y pies",
      desc: "Exfoliación, hidratación y masaje relajante con productos naturales.",
      price: 35000,
      time: 50,
      category: "premium",
      popular: true,
      image: "images/service-spa.webp",
    },
    {
      id: "s3",
      title: "Pedicura profesional",
      desc: "Corte, limpieza y esmaltado con acabado duradero.",
      price: 30000,
      time: 45,
      category: "servicio_clasico",
      image: "images/service-pedicure.webp",
    },
    {
      id: "s4",
      title: "Uñas acrílicas",
      desc: "Aplicación completa con forma y largo personalizado.",
      price: 60000,
      time: 90,
      category: "premium",
      image: "images/service-nails.webp",
    },
    {
      id: "s5",
      title: "Color y brillo",
      desc: "Tintura completa, matizante y peinado final.",
      price: 70000,
      time: 75,
      category: "premium",
      image: "images/service-color.webp",
    },
    {
      id: "s6",
      title: "Cepillado express",
      desc: "Cepillado rápido con acabado natural.",
      price: 25000,
      time: 25,
      category: "servicio_clasico",
      image: "images/service-hair.webp",
    },
    {
      id: "s7",
      title: "Tratamiento capilar",
      desc: "Hidratación y reparación profunda del cabello.",
      price: 38000,
      time: 40,
      category: "premium",
      image: "images/service-treatment.webp",
    },
    {
      id: "s8",
      title: "Maquillaje profesional",
      desc: "Maquillaje completo para eventos o sesiones fotográficas.",
      price: 80000,
      time: 60,
      category: "premium",
      image: "images/service-makeup.webp",
    },
  ];
  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (x) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[x],
    );
  const money = (n) => "$ " + Number(n || 0).toLocaleString("es-CO");
  const today = () =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  const dateLabel = (d) =>
    new Date(d + "T12:00:00-05:00").toLocaleDateString("es-CO", {
      weekday: "long",
      day: "numeric",
      month: "long",
    });
  const timeLabel = (time) =>
    new Date("2000-01-01T" + time + ":00-05:00").toLocaleTimeString("es-CO", {
      timeZone: "America/Bogota",
      hour: "numeric",
      minute: "2-digit",
    });
  const storage = {
    get(k, fallback = null) {
      try {
        return JSON.parse(localStorage.getItem("visionary:" + k)) ?? fallback;
      } catch {
        return fallback;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem("visionary:" + k, JSON.stringify(v));
      } catch {}
    },
    remove(k) {
      try {
        localStorage.removeItem("visionary:" + k);
      } catch {}
    },
  };
  let toastTimer;
  function toast(message) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("visible"), 3600);
  }
  let healthPromise;
  async function verifyServer(signal) {
    if (!healthPromise)
      healthPromise = (async () => {
        const url = new URL(window.VISIONARY_CONFIG.apiUrl);
        url.searchParams.set("action", "health");
        const response = await fetch(url, {
          signal,
          cache: "no-store",
          redirect: "follow",
        });
        if (!response.ok)
          throw new Error(
            "No fue posible conectar con el estudio. Intenta de nuevo.",
          );
        const result = await response.json();
        if (result.version !== 2)
          throw new Error(
            "El sistema de reservas está en mantenimiento. Contacta al estudio o vuelve a intentarlo más tarde.",
          );
        return true;
      })().catch((e) => {
        healthPromise = null;
        throw e;
      });
    return healthPromise;
  }
  async function api(action, data = {}) {
    if (!navigator.onLine)
      throw new Error(
        "No tienes conexión. Intenta de nuevo cuando tengas internet.",
      );
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      // Verify v2 before any POST: the previous Apps Script treated every POST as a booking.
      await verifyServer(controller.signal);
      const response = await fetch(window.VISIONARY_CONFIG.apiUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action, ...data }),
        signal: controller.signal,
        redirect: "follow",
        cache: "no-store",
      });
      if (!response.ok)
        throw new Error("El servidor no respondió. Intenta de nuevo.");
      const result = await response.json();
      if (result.version !== 2)
        throw new Error(
          "El sistema de reservas está en mantenimiento. Contacta al estudio o vuelve a intentarlo más tarde.",
        );
      if (!result.ok) {
        const error = new Error(
          result.error || "No fue posible completar la solicitud.",
        );
        error.code = result.code;
        throw error;
      }
      return result;
    } catch (error) {
      if (error.name === "AbortError")
        throw new Error(
          "La conexión tardó demasiado. Puedes volver a intentar sin duplicar tu reserva.",
        );
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    services,
    escape,
    money,
    today,
    dateLabel,
    timeLabel,
    storage,
    toast,
    api,
  };
})();
