const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
function worker(windows = []) {
  const handlers = {},
    stores = new Map(),
    notifications = [];
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const map = stores.get(name);
      return {
        match: async (key) =>
          map.get(typeof key === "string" ? key : key.url)?.clone(),
        put: async (key, value) =>
          map.set(typeof key === "string" ? key : key.url, value),
        keys: async () => [...map.keys()].map((url) => ({ url })),
        delete: async (key) =>
          map.delete(typeof key === "string" ? key : key.url),
      };
    },
  };
  const context = vm.createContext({
    URL,
    Response,
    Date,
    console,
    caches,
    self: {
      location: { origin: "https://example.test" },
      registration: {
        scope: "https://example.test/app/",
        getNotifications: async () => [],
        showNotification: async (title, options) =>
          notifications.push({ title, options }),
      },
      clients: { matchAll: async () => windows, claim: async () => {} },
      addEventListener: (name, fn) => (handlers[name] = fn),
    },
  });
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "../sw.js"), "utf8"),
    context,
  );
  async function dispatch(name, data) {
    let promise;
    handlers[name]({ ...data, waitUntil: (p) => (promise = p) });
    await promise;
  }
  return { notifications, dispatch };
}
test("worker displays one notification per event and drops another professional’s event", async () => {
  const w = worker();
  await w.dispatch("message", {
    data: { type: "SET_NOTIFICATION_USER", userId: "u1" },
  });
  const payload = {
    data: {
      userId: "u1",
      eventId: "booking:new:device",
      title: "Nueva reserva",
      body: "Agenda actualizada",
      url: "https://untrusted.test",
    },
  };
  await w.dispatch("push", { data: { json: () => payload } });
  await w.dispatch("push", { data: { json: () => payload } });
  assert.equal(w.notifications.length, 1);
  assert.equal(
    w.notifications[0].options.data.url,
    "https://example.test/app/admin.html",
  );
  await w.dispatch("push", {
    data: {
      json: () => ({
        data: { ...payload.data, userId: "u2", eventId: "other" },
      }),
    },
  });
  assert.equal(w.notifications.length, 1);
});
test("logout clears worker identity and suppresses later notifications", async () => {
  const w = worker();
  await w.dispatch("message", {
    data: { type: "SET_NOTIFICATION_USER", userId: null },
  });
  await w.dispatch("push", {
    data: { json: () => ({ data: { userId: "u1", eventId: "after-logout" } }) },
  });
  assert.equal(w.notifications.length, 0);
});
test("the open agenda receives a refresh message even when the payload names the event type", async () => {
  const messages = [];
  const w = worker([{
    url: "https://example.test/app/admin.html",
    focused: true,
    visibilityState: "visible",
    postMessage: (message) => messages.push(message),
  }]);
  await w.dispatch("message", {
    data: { type: "SET_NOTIFICATION_USER", userId: "u1" },
  });
  await w.dispatch("push", {
    data: { json: () => ({ data: { userId: "u1", eventId: "new-1", type: "new" } }) },
  });
  assert.equal(messages[0].type, "VISIONARY_PUSH");
  assert.equal(w.notifications.length, 0);
});
