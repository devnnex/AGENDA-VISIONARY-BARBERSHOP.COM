/* Bump VERSION whenever shell assets change. Never cache API requests or private agenda data. */
const VERSION = "visionary-shell-v6";
const STATE = "visionary-push-state";
const SHELL = [
  "./",
  "./index.html",
  "./admin.html",
  "./style.css",
  "./admin.css",
  "./config.js",
  "./shared.js",
  "./app.js",
  "./admin.js",
  "./notifications.js",
  "./pwa.js",
  "./manifest.webmanifest",
  "./images/visionary-logo.webp",
  "./images/portada-barber.webp",
  "./images/red-flames.webp",
  "./images/icon.svg",
  "./images/icon-192.png",
  "./images/icon-512.png",
  "./images/icon-maskable-512.png",
  "./images/badge-96.png",
  "./images/service-manicure.webp",
  "./images/service-spa.webp",
  "./images/service-pedicure.webp",
  "./images/service-nails.webp",
  "./images/service-color.webp",
  "./images/service-hair.webp",
  "./images/service-treatment.webp",
  "./images/service-makeup.webp",
];
const scopeURL = (path) => new URL(path, self.registration.scope).href;
self.addEventListener("install", (event) =>
  event.waitUntil(caches.open(VERSION).then((cache) =>
    cache.addAll(SHELL.map((asset) => new Request(scopeURL(asset), { cache: "reload" }))),
  )),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("visionary-shell-") && name !== VERSION)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    !url.href.startsWith(self.registration.scope)
  )
    return;
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cached = await caches.match(
          url.pathname.endsWith("/admin.html")
            ? scopeURL("admin.html")
            : scopeURL("index.html"),
        );
        return cached || fetch(request);
      })(),
    );
    return;
  }
  if (!SHELL.map(scopeURL).includes(url.href)) return;
  if (url.pathname.endsWith("/config.js")) {
    event.respondWith(fetch(request).catch(() => caches.match(request)));
    return;
  }
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request)),
  );
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "SET_NOTIFICATION_USER")
    event.waitUntil(
      (async () => {
        const cache = await caches.open(STATE);
        await cache.put(
          scopeURL("__push_user"),
          new Response(JSON.stringify({ userId: event.data.userId || null })),
        );
        if (!event.data.userId) {
          for (const n of await self.registration.getNotifications())
            if (n.data?.userId) n.close();
        }
      })(),
    );
});
self.addEventListener("push", (event) =>
  event.waitUntil(
    (async () => {
      let payload;
      try {
        payload = event.data.json();
      } catch {
        return;
      }
      const data = payload.data || payload;
      if (!data.userId || !data.eventId) return;
      const cache = await caches.open(STATE),
        identity = await cache.match(scopeURL("__push_user"));
      if (!identity) return;
      const { userId } = await identity.json();
      if (userId !== data.userId) return;
      const marker = scopeURL(
        "__push_seen/" + encodeURIComponent(data.eventId),
      );
      if (await cache.match(marker)) return;
      await cache.put(marker, new Response(String(Date.now())));
      const keys = (await cache.keys()).filter((k) =>
        k.url.includes("__push_seen/"),
      );
      for (const key of keys.slice(0, Math.max(0, keys.length - 100)))
        await cache.delete(key);
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      let foreground = false;
      for (const client of windows) {
        if (new URL(client.url).pathname.endsWith("/admin.html")) {
          client.postMessage({ ...data, type: "VISIONARY_PUSH" });
          if (client.focused && client.visibilityState === "visible")
            foreground = true;
        }
      }
      if (!foreground)
        await self.registration.showNotification(
          data.title || "Visionary Barberstudio",
          {
            body: data.body || "Tienes novedades en tu agenda.",
            icon: scopeURL("images/icon-192.png"),
            badge: scopeURL("images/badge-96.png"),
            tag: data.eventId,
            renotify: false,
            silent: false,
            vibrate: [180, 90, 180],
            data: { url: scopeURL("admin.html"), userId: data.userId },
          },
        );
    })(),
  ),
);
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const target = scopeURL("admin.html"),
        windows = await self.clients.matchAll({
          type: "window",
          includeUncontrolled: true,
        });
      for (const client of windows)
        if (new URL(client.url).pathname === new URL(target).pathname) {
          await client.focus();
          return;
        }
      await self.clients.openWindow(target);
    })(),
  );
});
