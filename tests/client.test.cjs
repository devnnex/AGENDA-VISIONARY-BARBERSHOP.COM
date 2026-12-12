const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../shared.js"), "utf8");
function client(version) {
  const calls = [];
  const context = vm.createContext({
    window: { VISIONARY_CONFIG: { apiUrl: "https://example.test/exec" } },
    navigator: { onLine: true },
    Intl,
    Date,
    URL,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (url, options) => {
      calls.push(options?.method || "GET");
      return { ok: true, json: async () => ({ ok: true, version }) };
    },
  });
  vm.runInContext(source, context);
  return { api: context.window.Visionary.api, calls };
}
test("legacy backend is detected without any POST that could create a blank appointment", async () => {
  const c = client(undefined);
  await assert.rejects(c.api("catalog"), /mantenimiento/);
  assert.deepEqual(c.calls, ["GET"]);
});
test("v2 backend health is checked once before authenticated requests", async () => {
  const c = client(2);
  await c.api("catalog");
  await c.api("appointments", { token: "session" });
  assert.deepEqual(c.calls, ["GET", "POST", "POST"]);
});
