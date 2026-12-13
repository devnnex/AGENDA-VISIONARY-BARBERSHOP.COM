const test = require("node:test"),
  assert = require("node:assert/strict"),
  vm = require("node:vm"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const source = fs.readFileSync(
  require("node:path").join(__dirname, "../backend/Code.gs"),
  "utf8",
);
function environment() {
  let now = Date.parse("2026-12-14T10:00:00-05:00");
  let fcmStatus = 200,
    heldLocks = 0;
  class Clock extends Date {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
    static now() {
      return now;
    }
  }
  class Sheet {
    constructor(rows = []) {
      this.rows = rows;
    }
    getDataRange() {
      return {
        getValues: () =>
          this.rows.map((r) =>
            Array.from({ length: this.getLastColumn() }, (_, i) => r[i] ?? ""),
          ),
      };
    }
    getLastRow() {
      return this.rows.length;
    }
    getLastColumn() {
      return Math.max(0, ...this.rows.map((r) => r.length));
    }
    getRange(row, col, height = 1, width = 1) {
      return {
        getValues: () =>
          Array.from({ length: height }, (_, i) =>
            Array.from(
              { length: width },
              (_, j) => this.rows[row - 1 + i]?.[col - 1 + j] ?? "",
            ),
          ),
        setValue: (value) => {
          while (this.rows.length < row) this.rows.push([]);
          this.rows[row - 1][col - 1] = value;
          return this;
        },
      };
    }
    appendRow(row) {
      this.rows.push(row);
    }
    deleteRow(row) {
      this.rows.splice(row - 1, 1);
    }
    setFrozenRows() {}
  }
  const sheets = new Map([
    [
      "Citas",
      new Sheet([
        [
          "ID",
          "NOMBRE",
          "TELEFONO",
          "SERVICIO",
          "FECHA",
          "HORA",
          "BARBERO",
          "CREADO_AT",
        ],
        [
          "legacy",
          "Cliente anterior",
          "573001112233",
          "Corte",
          "2026-12-13",
          "09:00",
          "Camilo",
          new Clock("2026-12-12T10:00:00-05:00"),
        ],
      ]),
    ],
    [
      "disponibilidad",
      new Sheet([
        ["Nombre", "Días", "Horario", "D", "E", "WhatsApp"],
        [
          "Lady Barber",
          "lunes,martes,miércoles,jueves,viernes,sábado",
          "08:00 - 20:00",
          "",
          "",
          "3001112233",
        ],
        [
          "Camilo",
          "lunes,martes,miércoles,jueves,viernes,sábado",
          "08:00 - 20:00",
          "",
          "",
          "3002223344",
        ],
        [
          "Juan",
          "lunes,martes,miércoles,jueves,viernes,sábado",
          "08:00 - 20:00",
          "",
          "",
          "3003334455",
        ],
      ]),
    ],
  ]);
  const properties = new Map([
      ["INIT_ADMIN_USER", "admin@visionary"],
      ["INIT_ADMIN_PASSWORD", "Test-password-2026"],
    ]),
    cache = new Map(),
    requests = [];
  const propertyService = {
    getProperty: (k) => properties.get(k) || null,
    setProperty(k, v) {
      properties.set(k, v);
      return this;
    },
    deleteProperty: (k) => properties.delete(k),
  };
  const cacheService = {
    get(k) {
      const item = cache.get(k);
      return item && item.expires > now ? item.value : null;
    },
    put(k, value, seconds) {
      cache.set(k, { value, expires: now + seconds * 1000 });
    },
    remove: (k) => cache.delete(k),
  };
  const base64 = (b) =>
    Buffer.from(typeof b === "string" ? b : b).toString("base64");
  const formatDate = (d, tz, format) => {
    const date = new Date(d);
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(date)
        .map((p) => [p.type, p.value]),
    );
    return format === "HH:mm"
      ? parts.hour + ":" + parts.minute
      : parts.year + "-" + parts.month + "-" + parts.day;
  };
  const context = vm.createContext({
    Date: Clock,
    console: { log() {}, error() {} },
    SpreadsheetApp: {
      flush() {},
      openById: () => ({
        getSheetByName: (n) => sheets.get(n),
        insertSheet: (n) => {
          const s = new Sheet();
          sheets.set(n, s);
          return s;
        },
        setSpreadsheetTimeZone() {},
      }),
    },
    PropertiesService: { getScriptProperties: () => propertyService },
    CacheService: { getScriptCache: () => cacheService },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          assert.equal(heldLocks, 0, "Nested lock");
          heldLocks++;
          return true;
        },
        releaseLock() {
          heldLocks--;
        },
      }),
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text) => ({
        text,
        setMimeType() {
          return this;
        },
      }),
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({
        timeBased() {
          return this;
        },
        everyMinutes() {
          return this;
        },
        create() {},
      }),
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      formatDate,
      DigestAlgorithm: { SHA_256: "sha256" },
      computeDigest: (_, s) => crypto.createHash("sha256").update(s).digest(),
      computeHmacSha256Signature: (s, key) =>
        crypto.createHmac("sha256", key).update(s).digest(),
      base64Encode: base64,
      base64EncodeWebSafe: (b) =>
        base64(b).replace(/\+/g, "-").replace(/\//g, "_"),
    },
    UrlFetchApp: {
      fetchAll: (batch) =>
        batch.map((options) => {
          assert.equal(heldLocks, 0, "FCM must not block booking writes");
          requests.push({ url: options.url, options });
          return {
            getResponseCode: () => fcmStatus,
            getContentText: () => JSON.stringify({ name: "sent" }),
          };
        }),
      fetch: (url, options) => {
        assert.equal(heldLocks, 0, "OAuth must not block booking writes");
        requests.push({ url, options });
        return {
          getResponseCode: () => 200,
          getContentText: () => JSON.stringify({ name: "sent" }),
        };
      },
    },
  });
  vm.runInContext(source, context);
  context.setupVisionary();
  const invoke = (data) =>
    JSON.parse(
      context.doPost({ postData: { contents: JSON.stringify(data) } }).text,
    );
  const admin = () =>
    invoke({
      action: "login",
      username: "admin@visionary",
      password: "Test-password-2026",
    }).token;
  const book = (overrides = {}) =>
    invoke({
      action: "book",
      requestId: crypto.randomUUID(),
      name: "Cliente Visionary",
      phone: "3001234567",
      date: "2026-12-14",
      time: "12:00",
      professionalId: "c2",
      items: [{ id: "s1", qty: 1 }],
      ...overrides,
    });
  const records = (name) => JSON.parse(JSON.stringify(context.records_(name)));
  const createProfessional = (overrides = {}) => {
    const result = invoke({
      action: "saveProfessional",
      token: admin(),
      name: "Profesional nuevo",
      username: "professional",
      password: "Secure-password-123",
      start: "08:00",
      end: "20:00",
      days: [1, 2, 3, 4, 5, 6],
      active: true,
      ...overrides,
    });
    assert.equal(result.ok, true, result.error);
    return result.id;
  };
  return {
    context,
    sheets,
    properties,
    cache,
    invoke,
    admin,
    book,
    records,
    createProfessional,
    advance: (ms) => (now += ms),
    setFcmStatus: (status) => (fcmStatus = status),
    requests,
  };
}
test("a transient notification failure preserves the booking and retries after the backoff", () => {
  const e = environment();
  e.properties.set(
    "FIREBASE_SERVICE_ACCOUNT",
    JSON.stringify({ project_id: "test" }),
  );
  e.properties.set("APP_URL", "https://example.com");
  e.cache.set("fcm-oauth", { value: "fake-access", expires: Infinity });
  e.invoke({
    action: "registerDevice",
    token: e.admin(),
    deviceToken: "retry-device-token-".repeat(4),
  });
  e.setFcmStatus(503);
  const result = e.book();
  assert.equal(result.ok, true);
  assert.equal(e.records("Notificaciones")[0].ESTADO, "pending");
  assert.equal(e.requests.length, 1);
  e.advance(60000);
  e.context.processNotifications();
  assert.equal(e.requests.length, 1);
  e.advance(60001);
  e.setFcmStatus(200);
  e.context.processNotifications();
  assert.equal(e.records("Notificaciones")[0].ESTADO, "sent");
  assert.equal(e.requests.length, 2);
});
test("owner recovery resets the admin password and invalidates previous sessions", () => {
  const e = environment(),
    token = e.admin();
  e.properties.set("INIT_ADMIN_PASSWORD", "Recovered-password-2026");
  e.context.resetAdminPassword();
  assert.equal(e.invoke({ action: "session", token }).code, "AUTH");
  assert.equal(
    e.invoke({
      action: "login",
      username: "admin@visionary",
      password: "Recovered-password-2026",
    }).ok,
    true,
  );
  assert.equal(e.properties.has("INIT_ADMIN_PASSWORD"), false);
});
test("owner recovery creates the first chief and requires an exact username afterward", () => {
  const e = environment();
  e.sheets.get("Usuarios").deleteRow(2);
  e.properties.set("INIT_ADMIN_USER", "admin");
  e.properties.set("INIT_ADMIN_PASSWORD", "First-chief-2026");
  e.context.resetAdminPassword();
  assert.equal(e.records("Usuarios").length, 1);
  assert.equal(e.properties.has("INIT_ADMIN_PASSWORD"), false);
  const login = e.invoke({
    action: "login",
    username: "admin",
    password: "First-chief-2026",
  });
  assert.equal(login.user.role, "admin");
  e.properties.set("INIT_ADMIN_USER", "otro");
  e.properties.set("INIT_ADMIN_PASSWORD", "First-chief-updated");
  assert.throws(() => e.context.resetAdminPassword(), /hoja Usuarios/);
  assert.equal(e.records("Usuarios").length, 1);
  assert.equal(e.invoke({ action: "session", token: login.token }).ok, true);
});
test("chiefs can create and manage other chiefs without reviving revoked sessions", () => {
  const e = environment(),
    token = e.admin(),
    first = e.invoke({ action: "admins", token }).admins[0],
    save = (fields) => e.invoke({
      action: "saveAdmin",
      token,
      name: "Jefe nuevo",
      username: "jefe.nuevo",
      ...fields,
    });
  assert.equal(save({ id: first.id, username: first.username, active: false }).code, "LAST_ADMIN");
  assert.equal(save({ password: "1234" }).code, "INVALID");
  const password = "New-chief-password";
  const created = save({ password });
  assert.equal(created.ok, true);
  const second = created.admins.find((a) => a.id === created.id);
  assert.equal(second.role, "admin");
  assert.equal(second.active, true);
  assert.equal("HASH" in second || "SALT" in second || "password" in second, false);
  assert.equal(save({ password }).ok, false);
  const secondToken = e.invoke({
    action: "login",
    username: second.username,
    password,
  }).token;
  assert.equal(e.invoke({ action: "appointments", token: secondToken }).ok, true);
  e.properties.set("FIREBASE_SERVICE_ACCOUNT", "{}");
  e.properties.set("APP_URL", "https://example.com");
  assert.equal(e.invoke({
    action: "registerDevice",
    token: secondToken,
    deviceToken: "second-chief-device-".repeat(4),
  }).ok, true);
  assert.equal(save({ id: second.id, active: false }).ok, true);
  assert.equal(e.records("Dispositivos").length, 0);
  assert.equal(e.invoke({ action: "session", token: secondToken }).code, "AUTH");
  assert.equal(save({ id: second.id, active: true }).ok, true);
  assert.equal(e.invoke({ action: "session", token: secondToken }).code, "AUTH");
  assert.equal(e.invoke({ action: "login", username: second.username, password }).ok, true);
});
test("migration preserves old appointments and availability and never stores plaintext credentials", () => {
  const e = environment();
  assert.equal(e.records("Citas")[0].ID, "legacy");
  assert.equal(e.records("Citas")[0].PROFESIONAL_ID, "c2");
  assert.equal(e.records("Citas")[0].DURACION, 60);
  assert.equal(e.records("Profesionales").length, 3);
  assert.ok(
    !JSON.stringify(e.records("Usuarios")).includes("Test-password-2026"),
  );
  assert.equal(e.properties.has("INIT_ADMIN_PASSWORD"), false);
  e.context.setupVisionary();
  assert.equal(e.records("Usuarios").length, 1);
  assert.equal(e.records("Citas").length, 1);
});
test("unauthenticated callers cannot list or delete private data", () => {
  const e = environment();
  for (const action of [
    "appointments",
    "saveAppointment",
    "deleteAppointment",
    "deletePast",
    "team",
    "admins",
    "saveAdmin",
    "saveProfessional",
  ])
    assert.equal(e.invoke({ action }).code, "AUTH");
  const get = JSON.parse(
    e.context.doGet({ parameter: { action: "deletePast" } }).text,
  );
  assert.equal(get.privateData, false);
  assert.equal(e.records("Citas").length, 1);
});
test("duplicate retry returns the saved booking exactly once", () => {
  const e = environment(),
    requestId = crypto.randomUUID(),
    first = e.book({ requestId }),
    second = e.book({ requestId });
  assert.equal(first.ok, true);
  assert.deepEqual(second.booking, first.booking);
  assert.equal(e.records("Citas").length, 2);
  assert.equal(e.book({ requestId, name: "Changed" }).ok, false);
});
test("agenda changes return the saved row, protect existing slots, and support retry", () => {
  const e = environment(), token = e.admin();
  const draft = {
    action: "saveAppointment",
    token,
    requestId: crypto.randomUUID(),
    name: "Cliente nuevo",
    phone: "3001234567",
    services: "Corte",
    professionalId: "c2",
    date: "2026-12-14",
    time: "12:00",
    duration: 45,
    total: 25000,
  };
  const saved = e.invoke(draft);
  assert.equal(saved.ok, true, saved.error);
  assert.equal(e.invoke(draft).appointment.id, saved.appointment.id);
  assert.equal(e.records("Citas").length, 2);
  assert.equal(e.book({ time: "12:15" }).code, "SLOT_TAKEN");
  const edited = e.invoke({ ...draft, id: saved.appointment.id, name: "Nombre actualizado", time: "13:00" });
  assert.equal(edited.ok, true, edited.error);
  assert.equal(edited.appointment.name, "Nombre actualizado");
  assert.equal(edited.appointment.time, "13:00");
  const list = e.invoke({ action: "appointments", token });
  assert.equal(list.canSaveAppointments, true);
  assert.equal(list.revision, edited.revision);
  assert.equal(list.appointments.length, 2);
  const deleted = e.invoke({ action: "deleteAppointment", token, id: saved.appointment.id });
  assert.equal(deleted.ok, true);
  assert.notEqual(deleted.revision, edited.revision);
});
test("duration blocks overlapping reservations; adjacent reservations remain available", () => {
  const e = environment();
  assert.equal(e.book({ items: [{ id: "s4", qty: 1 }] }).ok, true);
  assert.equal(e.book({ time: "12:30" }).code, "SLOT_TAKEN");
  assert.equal(e.book({ time: "13:15" }).code, "SLOT_TAKEN");
  assert.equal(e.book({ time: "13:30" }).ok, true);
  assert.equal(e.book({ professionalId: "c3", time: "12:30" }).ok, true);
  const result = e.invoke({
    action: "availability",
    professionalId: "c2",
    date: "2026-12-14",
    items: [{ id: "s1", qty: 1 }],
  });
  assert.ok(!result.slots.includes("12:00"));
  assert.ok(!result.slots.includes("13:15"));
  assert.ok(result.slots.includes("14:15"));
});
test("server calculates price and duration and prevents formula injection", () => {
  const e = environment();
  assert.equal(
    e.book({
      name: '=IMPORTXML("url")',
      total: 1,
      duration: 1,
      items: [{ id: "s1", qty: 2 }],
    }).ok,
    true,
  );
  const b = e.records("Citas").at(-1);
  assert.equal(b.TOTAL, 50000);
  assert.equal(b.DURACION, 80);
  assert.ok(b.NOMBRE.startsWith("'="));
  assert.equal(e.book({ items: [{ id: "s1", qty: -1 }] }).ok, false);
  assert.equal(e.book({ items: [{ id: "unknown", qty: 1 }] }).ok, false);
});
test("past dates, invalid dates, days off, and end-of-day overflow are rejected", () => {
  const e = environment();
  for (const data of [
    { date: "2026-12-13" },
    { date: "2026-02-30" },
    { date: "2026-12-20" },
    { time: "19:45" },
    { time: "09:00" },
  ])
    assert.equal(e.book(data).code, "SLOT_TAKEN");
});
test("professional only sees own appointments and cannot administer others", () => {
  const e = environment(),
    id = e.createProfessional();
  const own = e.book({ professionalId: id }),
    other = e.book({ professionalId: "c2" });
  const login = e.invoke({
    action: "login",
    username: "professional",
    password: "Secure-password-123",
  });
  assert.equal(login.ok, true);
  const result = e.invoke({ action: "appointments", token: login.token });
  assert.equal(result.appointments.length, 1);
  assert.equal(result.appointments[0].id, own.booking.id);
  for (const action of ["team", "admins", "saveAdmin"])
    assert.equal(e.invoke({ action, token: login.token }).code, "FORBIDDEN");
  assert.equal(
    e.invoke({
      action: "deleteAppointment",
      token: login.token,
      id: other.booking.id,
    }).code,
    "FORBIDDEN",
  );
  assert.equal(
    e.invoke({
      action: "deleteAppointment",
      token: login.token,
      id: own.booking.id,
    }).ok,
    true,
  );
});
test("password change revokes old sessions and disabling a professional removes access", () => {
  const e = environment(),
    id = e.createProfessional();
  const token = e.invoke({
    action: "login",
    username: "professional",
    password: "Secure-password-123",
  }).token;
  e.createProfessional({ id, password: "Updated-password-123" });
  assert.equal(e.invoke({ action: "session", token }).code, "AUTH");
  const next = e.invoke({
    action: "login",
    username: "professional",
    password: "Updated-password-123",
  }).token;
  e.createProfessional({ id, password: "", active: false });
  assert.equal(e.invoke({ action: "session", token: next }).code, "AUTH");
});
test("login rate limits and sessions expire or are revoked on logout", () => {
  const e = environment();
  for (let i = 0; i < 6; i++)
    assert.equal(
      e.invoke({ action: "login", username: "bad", password: "bad" }).code,
      "CREDENTIALS",
    );
  assert.equal(
    e.invoke({ action: "login", username: "bad", password: "bad" }).code,
    "RATE_LIMIT",
  );
  const token = e.admin();
  assert.equal(e.invoke({ action: "logout", token }).ok, true);
  assert.equal(e.invoke({ action: "appointments", token }).code, "AUTH");
  const second = e.admin();
  e.advance(21601000);
  assert.equal(e.invoke({ action: "session", token: second }).code, "AUTH");
});
test("push is routed to administrators and the selected professional, with one reminder", () => {
  const e = environment(),
    id = e.createProfessional();
  const adminToken = e.admin(),
    proToken = e.invoke({
      action: "login",
      username: "professional",
      password: "Secure-password-123",
    }).token;
  e.properties.set(
    "FIREBASE_SERVICE_ACCOUNT",
    JSON.stringify({ project_id: "test" }),
  );
  e.properties.set("APP_URL", "https://example.com/visionary");
  e.cache.set("fcm-oauth", { value: "fake-access", expires: Infinity });
  e.invoke({
    action: "registerDevice",
    token: adminToken,
    deviceToken: "admin-device-token-".repeat(4),
  });
  e.invoke({
    action: "registerDevice",
    token: proToken,
    deviceToken: "professional-device-token-".repeat(4),
  });
  e.book({ professionalId: "c2" });
  assert.equal(
    e.records("Notificaciones").filter((n) => n.TIPO === "new").length,
    1,
  );
  const own = e.book({ professionalId: id });
  assert.equal(
    e
      .records("Notificaciones")
      .filter((n) => n.CITA_ID === own.booking.id && n.TIPO === "new").length,
    2,
  );
  e.advance(90 * 60000);
  e.context.processNotifications();
  e.context.processNotifications();
  assert.equal(
    e
      .records("Notificaciones")
      .filter((n) => n.CITA_ID === own.booking.id && n.TIPO === "reminder")
      .length,
    2,
  );
  assert.equal(e.requests.length, 6);
});
test("logging a device out removes its subscription and pending alerts are cancelled", () => {
  const e = environment();
  e.properties.set(
    "FIREBASE_SERVICE_ACCOUNT",
    JSON.stringify({ project_id: "test" }),
  );
  e.properties.set("APP_URL", "https://example.com");
  e.cache.set("fcm-oauth", { value: "fake-access", expires: Infinity });
  const token = e.admin(),
    deviceToken = "test-device-token-".repeat(4);
  assert.equal(
    e.invoke({ action: "registerDevice", token, deviceToken }).ok,
    true,
  );
  assert.equal(e.invoke({ action: "logout", token, deviceToken }).ok, true);
  assert.equal(e.records("Dispositivos").length, 0);
  e.book();
  assert.equal(e.records("Notificaciones").length, 0);
});
