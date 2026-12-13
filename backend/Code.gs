/** Visionary v2 · Google Sheets + authenticated Apps Script + FCM HTTP v1.
 * Deploy as Web App: execute as owner; access Anyone. All private actions authenticate here.
 * Run setupVisionary() once after setting Script Properties described in README.md.
 */
const TZ = "America/Bogota";
const DEFAULT_SPREADSHEET_ID = "1q3LcQLUlCQgBe0WoOnZlRrLa8WOyRtgHFx0yqyOvxAU";
const CATALOG = [
  { id: "s1", title: "Manicura tradicional", price: 25000, time: 40 },
  { id: "s2", title: "Spa de manos y pies", price: 35000, time: 50 },
  { id: "s3", title: "Pedicura profesional", price: 30000, time: 45 },
  { id: "s4", title: "Uñas acrílicas", price: 60000, time: 90 },
  { id: "s5", title: "Color y brillo", price: 70000, time: 75 },
  { id: "s6", title: "Cepillado express", price: 25000, time: 25 },
  { id: "s7", title: "Tratamiento capilar", price: 38000, time: 40 },
  { id: "s8", title: "Maquillaje profesional", price: 80000, time: 60 },
];
const SCHEMA = {
  Citas: [
    "ID",
    "NOMBRE",
    "TELEFONO",
    "SERVICIO",
    "FECHA",
    "HORA",
    "BARBERO",
    "CREADO_AT",
    "PROFESIONAL_ID",
    "DURACION",
    "TOTAL",
    "REQUEST_ID",
    "FINGERPRINT",
    "REMINDER_QUEUED",
    "NEW_QUEUED",
  ],
  Profesionales: [
    "ID",
    "NOMBRE",
    "WHATSAPP",
    "DIAS",
    "INICIO",
    "FIN",
    "ACTIVO",
  ],
  Usuarios: [
    "ID",
    "USUARIO",
    "NOMBRE",
    "ROL",
    "PROFESIONAL_ID",
    "SALT",
    "HASH",
    "ACTIVO",
    "SESSION_VERSION",
  ],
  Dispositivos: ["TOKEN", "USUARIO_ID", "ACTUALIZADO_AT"],
  Notificaciones: [
    "ID",
    "TOKEN",
    "USUARIO_ID",
    "CITA_ID",
    "TIPO",
    "TITULO",
    "CUERPO",
    "ESTADO",
    "INTENTOS",
    "REINTENTAR_AT",
    "CREADO_AT",
  ],
};
function props_() {
  return PropertiesService.getScriptProperties();
}
let databaseInstance_;
function db_() {
  return (
    databaseInstance_ ||
    (databaseInstance_ = SpreadsheetApp.openById(
      props_().getProperty("SPREADSHEET_ID") || DEFAULT_SPREADSHEET_ID,
    ))
  );
}
function norm_(s) {
  return String(s == null ? "" : s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}
function key_(s) {
  return norm_(s).toUpperCase().replace(/\s+/g, "_");
}
function fail_(message, code) {
  const e = new Error(message);
  e.code = code || "INVALID";
  throw e;
}
function json_(o) {
  return ContentService.createTextOutput(
    JSON.stringify(Object.assign({ version: 2 }, o)),
  ).setMimeType(ContentService.MimeType.JSON);
}
function table_(name) {
  const s = db_().getSheetByName(name);
  if (!s) fail_("Ejecuta setupVisionary en Apps Script.", "SETUP");
  return s;
}
function records_(name) {
  const values = table_(name).getDataRange().getValues();
  const headers = values.shift().map(key_);
  return values
    .map((r, i) => {
      const o = { _row: i + 2 };
      headers.forEach((h, j) => (o[h] = r[j]));
      return o;
    })
    .filter((o) => headers.some((h) => o[h] !== "" && o[h] != null));
}
function append_(name, o) {
  const s = table_(name),
    headers = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0].map(key_);
  s.appendRow(headers.map((h) => (o[h] === undefined ? "" : o[h])));
}
function update_(name, row, o) {
  const s = table_(name),
    headers = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0].map(key_);
  Object.keys(o).forEach((k) => {
    const col = headers.indexOf(k);
    if (col >= 0) s.getRange(row, col + 1).setValue(o[k]);
  });
}
function locked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000))
    fail_(
      "El estudio está procesando otra solicitud. Intenta de nuevo.",
      "BUSY",
    );
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
function active_(value) {
  return (
    value === true ||
    String(value).toLowerCase() === "true" ||
    value === 1 ||
    value === "1"
  );
}
function date_(value) {
  if (value instanceof Date)
    return Utilities.formatDate(value, TZ, "yyyy-MM-dd");
  const s = String(value || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if (s.includes("T")) {
    const parsed = new Date(s);
    return isNaN(parsed) ? "" : Utilities.formatDate(parsed, TZ, "yyyy-MM-dd");
  }
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m
    ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0")
    : "";
}
function time_(value) {
  if (value instanceof Date) return Utilities.formatDate(value, TZ, "HH:mm");
  if (typeof value === "number") {
    const n = Math.round(value * 1440) % 1440;
    return (
      String(Math.floor(n / 60)).padStart(2, "0") +
      ":" +
      String(n % 60).padStart(2, "0")
    );
  }
  const m = String(value || "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\s/g, "")
    .match(/^(\d{1,2}):(\d{2})(?::([0-5]\d))?(am|pm)?$/);
  if (!m) return "";
  let h = Number(m[1]);
  if (m[4]) {
    if (h < 1 || h > 12) return "";
    h = (h % 12) + (m[4] === "pm" ? 12 : 0);
  }
  if (h > 23 || Number(m[2]) > 59) return "";
  return String(h).padStart(2, "0") + ":" + m[2];
}
function minutes_(t) {
  const p = t.split(":").map(Number);
  return p[0] * 60 + p[1];
}
function clock_(n) {
  return (
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
function nowDate_() {
  return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
}
function phone_(v) {
  let s = String(v || "").replace(/\D/g, "");
  if (s.length === 10 && s[0] === "3") s = "57" + s;
  return s;
}
// Prevent spreadsheet formulas from interpreting user-entered text.
function cell_(v) {
  const s = String(v || "").trim();
  return /^[=+@\-]/.test(s) ? "'" + s : s;
}
function text_(v, max) {
  const s = String(v || "").trim();
  if (s.length > max) fail_("Uno de los campos supera la longitud permitida.");
  return s;
}
function digest_(s) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s),
  ).replace(/=+$/, "");
}
function passwordHash_(password, salt) {
  const pepper = props_().getProperty("AUTH_SECRET");
  if (!pepper) fail_("Falta AUTH_SECRET en el servidor.", "SETUP");
  return Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(salt + "\n" + password, pepper),
  );
}
function equal_(a, b) {
  a = String(a);
  b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++)
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
function publicUser_(u) {
  return {
    id: String(u.ID),
    username: String(u.USUARIO),
    name: String(u.NOMBRE).replace(/^'/, ""),
    role: String(u.ROL),
    professionalId: String(u.PROFESIONAL_ID || ""),
  };
}
function sessionCredential_(u) {
  const hash = String(u.HASH);
  return digest_(u.SESSION_VERSION ? hash + "\n" + u.SESSION_VERSION : hash);
}
function professionals_() {
  return records_("Profesionales");
}
function publicProfessional_(p) {
  return {
    id: String(p.ID),
    name: String(p.NOMBRE).replace(/^'/, ""),
    whatsapp: phone_(p.WHATSAPP),
    days: String(p.DIAS)
      .split(",")
      .filter((x) => x !== "")
      .map(Number),
    start: time_(p.INICIO),
    end: time_(p.FIN),
    active: active_(p.ACTIVO),
  };
}
function auth_(token, admin) {
  if (!token || typeof token !== "string" || token.length > 200)
    fail_("Inicia sesión para continuar.", "AUTH");
  const raw = CacheService.getScriptCache().get("session:" + digest_(token));
  if (!raw) fail_("Tu sesión venció. Inicia sesión de nuevo.", "AUTH");
  const session = JSON.parse(raw);
  const u = records_("Usuarios").find(
    (x) => String(x.ID) === session.userId && active_(x.ACTIVO),
  );
  if (!u || session.credential !== sessionCredential_(u))
    fail_("Tu sesión venció o tu acceso cambió.", "AUTH");
  if (u.ROL !== "admin") {
    const p = professionals_().find(
      (x) => String(x.ID) === String(u.PROFESIONAL_ID) && active_(x.ACTIVO),
    );
    if (!p) fail_("Tu acceso está desactivado.", "AUTH");
  }
  if (admin && u.ROL !== "admin")
    fail_("Esta función requiere acceso de administrador.", "FORBIDDEN");
  return u;
}
function login_(data) {
  const username = norm_(text_(data.username, 80)),
    password = String(data.password || ""),
    cache = CacheService.getScriptCache(),
    key = "login:" + digest_(username),
    attempts = Number(cache.get(key) || 0);
  if (password.length > 128) fail_("Credenciales no válidas.", "CREDENTIALS");
  if (attempts >= 6)
    fail_("Demasiados intentos. Espera 15 minutos.", "RATE_LIMIT");
  cache.put(key, String(attempts + 1), 900);
  const u = records_("Usuarios").find(
    (x) => norm_(x.USUARIO) === username && active_(x.ACTIVO),
  );
  const hashed = passwordHash_(password, u ? String(u.SALT) : "invalid-user");
  if (!u || !equal_(u.HASH, hashed))
    fail_("Usuario o contraseña incorrectos.", "CREDENTIALS");
  if (
    u.ROL !== "admin" &&
    !professionals_().some(
      (p) => String(p.ID) === String(u.PROFESIONAL_ID) && active_(p.ACTIVO),
    )
  )
    fail_("Tu acceso está desactivado.", "CREDENTIALS");
  cache.remove(key);
  const token = Utilities.getUuid() + Utilities.getUuid();
  cache.put(
    "session:" + digest_(token),
    JSON.stringify({
      userId: String(u.ID),
      credential: sessionCredential_(u),
    }),
    21600,
  );
  return { token, user: publicUser_(u), expiresAt: Date.now() + 21600000 };
}
function parseItems_(items) {
  if (!Array.isArray(items) || !items.length || items.length > 8)
    fail_("Selecciona al menos un servicio.");
  const seen = {};
  let duration = 0,
    total = 0;
  const services = items.map((x) => {
    const s = CATALOG.find((s) => s.id === x.id);
    if (!s || !Number.isInteger(x.qty) || x.qty < 1 || x.qty > 10 || seen[x.id])
      fail_("La selección de servicios no es válida.");
    seen[x.id] = true;
    duration += s.time * x.qty;
    total += s.price * x.qty;
    return { id: s.id, title: s.title, qty: x.qty };
  });
  if (duration > 720)
    fail_(
      "La selección supera la duración de una jornada. Reduce la cantidad de servicios.",
    );
  return { services, duration, total };
}
function validDate_(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(date + "T12:00:00-05:00");
  return !isNaN(d) && Utilities.formatDate(d, TZ, "yyyy-MM-dd") === date;
}
function bookingProfessionalId_(b, professionals) {
  if (b.PROFESIONAL_ID) return String(b.PROFESIONAL_ID);
  const p = professionals.find((p) => norm_(p.NOMBRE) === norm_(b.BARBERO));
  return p ? String(p.ID) : "";
}
function slots_(p, date, duration, bookings, professionals) {
  if (
    !validDate_(date) ||
    date < nowDate_() ||
    new Date(date + "T00:00:00-05:00").getTime() > Date.now() + 180 * 86400000
  )
    return [];
  const day = new Date(date + "T12:00:00-05:00").getUTCDay();
  if (!String(p.DIAS).split(",").map(Number).includes(day)) return [];
  const start = minutes_(time_(p.INICIO)),
    end = minutes_(time_(p.FIN));
  const occupied = bookings
    .filter(
      (b) =>
        bookingProfessionalId_(b, professionals) === String(p.ID) &&
        date_(b.FECHA) === date,
    )
    .map((b) => {
      const t = time_(b.HORA);
      return {
        start: minutes_(t),
        end: minutes_(t) + (Number(b.DURACION) || 60),
      };
    });
  const slots = [];
  for (let m = start; m + duration <= end; m += 15) {
    if (
      new Date(date + "T" + clock_(m) + ":00-05:00").getTime() <=
      Date.now() + 5 * 60000
    )
      continue;
    if (!occupied.some((b) => m < b.end && m + duration > b.start))
      slots.push(clock_(m));
  }
  return slots;
}
function availability_(data) {
  const p = professionals_(),
    professional = p.find(
      (x) => String(x.ID) === String(data.professionalId) && active_(x.ACTIVO),
    );
  if (!professional) fail_("Selecciona un profesional disponible.");
  const items = parseItems_(data.items);
  return {
    slots: slots_(
      professional,
      String(data.date),
      items.duration,
      records_("Citas"),
      p,
    ),
  };
}
function book_(data) {
  const name = text_(data.name, 80),
    phone = phone_(data.phone),
    requestId = text_(data.requestId, 80),
    date = String(data.date || ""),
    time = String(data.time || ""),
    professionalId = String(data.professionalId || "");
  if (
    name.length < 2 ||
    phone.length < 10 ||
    phone.length > 15 ||
    !/^[a-zA-Z0-9-]{20,80}$/.test(requestId)
  )
    fail_("Revisa tu nombre, teléfono y servicios.");
  const selected = parseItems_(data.items),
    fingerprint = digest_(
      JSON.stringify({
        name,
        phone,
        date,
        time,
        professionalId,
        items: selected.services,
      }),
    );
  const result = locked_(() => {
    const bookings = records_("Citas"),
      professionals = professionals_(),
      p = professionals.find(
        (x) => String(x.ID) === professionalId && active_(x.ACTIVO),
      );
    if (!p) fail_("El profesional ya no está disponible.");
    const existing = bookings.find((b) => String(b.REQUEST_ID) === requestId);
    if (existing) {
      if (existing.FINGERPRINT !== fingerprint)
        fail_("La selección cambió. Vuelve a iniciar tu reserva.");
      return {
        booking: { id: String(existing.ID) },
        whatsapp: phone_(p.WHATSAPP),
      };
    }
    if (
      !slots_(p, date, selected.duration, bookings, professionals).includes(
        time,
      )
    )
      fail_("Este horario ya no está disponible. Elige otro.", "SLOT_TAKEN");
    const id = Utilities.getUuid().slice(0, 8).toUpperCase();
    append_("Citas", {
      ID: id,
      NOMBRE: cell_(name),
      TELEFONO: phone,
      SERVICIO: cell_(
        selected.services
          .map((s) => s.title + (s.qty > 1 ? " × " + s.qty : ""))
          .join(", "),
      ),
      FECHA: date,
      HORA: time,
      BARBERO: cell_(p.NOMBRE),
      CREADO_AT: new Date(),
      PROFESIONAL_ID: professionalId,
      DURACION: selected.duration,
      TOTAL: selected.total,
      REQUEST_ID: requestId,
      FINGERPRINT: fingerprint,
      REMINDER_QUEUED: false,
      NEW_QUEUED: false,
    });
    bump_();
    return { booking: { id }, whatsapp: phone_(p.WHATSAPP) };
  });
  // Delivery failure must never turn an already saved appointment into a failed booking.
  try {
    queueBookingEvents_();
    dispatchNotifications_(result.booking.id);
  } catch (e) {
    console.error("Push pendiente: " + e.message);
  }
  return result;
}
function bump_() {
  const revision = Utilities.getUuid();
  props_().setProperty("REVISION", revision);
  return revision;
}
function serializeBooking_(b, professionals) {
  return {
    id: String(b.ID),
    name: String(b.NOMBRE || "").replace(/^'/, ""),
    phone: String(b.TELEFONO || ""),
    services: String(b.SERVICIO || "").replace(/^'/, ""),
    date: date_(b.FECHA),
    time: time_(b.HORA),
    professionalId: bookingProfessionalId_(b, professionals),
    professional: String(b.BARBERO || "").replace(/^'/, ""),
    duration: Number(b.DURACION) || 60,
    total: Number(b.TOTAL) || 0,
    createdAt:
      b.CREADO_AT instanceof Date ? b.CREADO_AT.toISOString() : b.CREADO_AT,
  };
}
function appointments_(u, p) {
  return records_("Citas")
    .filter(
      (b) =>
        u.ROL === "admin" ||
        bookingProfessionalId_(b, p) === String(u.PROFESIONAL_ID),
    )
    .map((b) => serializeBooking_(b, p));
}
function team_(u) {
  if (u.ROL !== "admin") fail_("Acceso restringido.", "FORBIDDEN");
  const users = records_("Usuarios");
  return professionals_().map((p) => {
    const result = publicProfessional_(p),
      account = users.find(
        (x) =>
          String(x.PROFESIONAL_ID) === String(p.ID) && x.ROL === "professional",
      );
    result.username = account ? String(account.USUARIO) : "";
    result.hasAccount = !!account;
    return result;
  });
}
function adminAccounts_(users) {
  return users
    .filter((u) => u.ROL === "admin")
    .map((u) => Object.assign(publicUser_(u), { active: active_(u.ACTIVO) }));
}
function adminUsername_(value) {
  const username = norm_(text_(value, 80));
  if (!/^[a-z0-9@._-]{3,80}$/.test(username))
    fail_("Escribe un usuario válido de 3 a 80 caracteres.");
  return username;
}
function adminPasswordFields_(password) {
  if (password.length < 10 || password.length > 128)
    fail_("La contraseña debe tener entre 10 y 128 caracteres.");
  const salt = Utilities.getUuid();
  return { SALT: salt, HASH: passwordHash_(password, salt) };
}
function saveAdmin_(data) {
  return locked_(() => {
    auth_(data.token, true);
    const name = text_(data.name, 80),
      username = adminUsername_(data.username),
      password = String(data.password || ""),
      active = data.active !== false,
      users = records_("Usuarios"),
      id = data.id ? String(data.id) : Utilities.getUuid(),
      account = users.find((u) => u.ROL === "admin" && String(u.ID) === id);
    if (name.length < 2) fail_("Escribe el nombre del jefe.");
    if (data.id && !account) fail_("No se encontró ese jefe.");
    if (users.some((u) => norm_(u.USUARIO) === username && String(u.ID) !== id))
      fail_("Ese usuario ya existe.");
    if (
      !active &&
      !users.some(
        (u) => u.ROL === "admin" && active_(u.ACTIVO) && String(u.ID) !== id,
      )
    )
      fail_("Debe quedar al menos un jefe activo.", "LAST_ADMIN");
    const next = {
      ID: id,
      USUARIO: username,
      NOMBRE: cell_(name),
      ROL: "admin",
      PROFESIONAL_ID: "",
      ACTIVO: active,
    };
    if (!account || password) Object.assign(next, adminPasswordFields_(password));
    const accessChanged = account && active !== active_(account.ACTIVO);
    if (accessChanged) {
      if (!Object.prototype.hasOwnProperty.call(account, "SESSION_VERSION"))
        fail_(
          "Ejecuta setupVisionary para actualizar la hoja Usuarios.",
          "SETUP",
        );
      next.SESSION_VERSION = Utilities.getUuid();
      removeDevices_(id);
    }
    if (account) {
      update_("Usuarios", account._row, next);
      Object.assign(account, next);
    } else {
      append_("Usuarios", next);
      users.push(next);
    }
    SpreadsheetApp.flush();
    return { id, admins: adminAccounts_(users) };
  });
}
function saveProfessional_(data) {
  return locked_(() => {
    const name = text_(data.name, 80),
      username = norm_(text_(data.username, 80)),
      password = String(data.password || ""),
      phone = phone_(data.whatsapp),
      start = time_(data.start),
      end = time_(data.end),
      days = Array.isArray(data.days) ? [...new Set(data.days)] : [];
    if (
      name.length < 2 ||
      !/^[a-z0-9@._-]{3,80}$/.test(username) ||
      !start ||
      !end ||
      minutes_(start) >= minutes_(end) ||
      !days.length ||
      days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) ||
      (phone && (phone.length < 10 || phone.length > 15))
    )
      fail_("Revisa nombre, usuario, teléfono, días y horario.");
    const professionals = professionals_(),
      users = records_("Usuarios"),
      id = data.id ? String(data.id) : "p-" + Utilities.getUuid().slice(0, 12),
      p = professionals.find((x) => String(x.ID) === id),
      account = users.find(
        (u) => String(u.PROFESIONAL_ID) === id && u.ROL === "professional",
      );
    if (data.id && !p) fail_("No se encontró el profesional.");
    if (
      users.some(
        (u) =>
          norm_(u.USUARIO) === username &&
          (!account || String(u.ID) !== String(account.ID)),
      )
    )
      fail_("Ese usuario ya existe.");
    if (
      (!account || password) &&
      (password.length < 10 || password.length > 128)
    )
      fail_("La contraseña debe tener entre 10 y 128 caracteres.");
    const next = {
      ID: id,
      NOMBRE: cell_(name),
      WHATSAPP: phone,
      DIAS: days.sort().join(","),
      INICIO: start,
      FIN: end,
      ACTIVO: data.active !== false,
    };
    if (p) update_("Profesionales", p._row, next);
    else append_("Profesionales", next);
    const salt = Utilities.getUuid(),
      u = {
        USUARIO: username,
        NOMBRE: cell_(name),
        ROL: "professional",
        PROFESIONAL_ID: id,
        ACTIVO: next.ACTIVO,
      };
    if (password) {
      u.SALT = salt;
      u.HASH = passwordHash_(password, salt);
    }
    if (account) update_("Usuarios", account._row, u);
    else append_("Usuarios", Object.assign({ ID: Utilities.getUuid() }, u));
    bump_();
    return {
      id,
      professional: Object.assign(publicProfessional_(next), {
        username,
        hasAccount: true,
      }),
    };
  });
}
function saveAppointment_(data) {
  return locked_(() => {
    const user = auth_(data.token),
      admin = user.ROL === "admin",
      professionals = professionals_(),
      bookings = records_("Citas"),
      existing = data.id ? bookings.find((b) => String(b.ID) === String(data.id)) : null,
      professionalId = admin ? String(data.professionalId || "") : String(user.PROFESIONAL_ID),
      professional = professionals.find((p) => String(p.ID) === professionalId);
    if (data.id && !existing) fail_("La cita ya no existe.");
    if (existing && !admin && bookingProfessionalId_(existing, professionals) !== professionalId)
      fail_("No puedes editar esta cita.", "FORBIDDEN");
    const name = text_(data.name, 80),
      phone = phone_(data.phone),
      services = text_(data.services, 240),
      date = String(data.date || ""),
      time = time_(data.time),
      duration = Number(data.duration),
      total = Number(data.total),
      requestId = text_(data.requestId, 80);
    if (
      !professional || name.length < 2 || (phone && (phone.length < 10 || phone.length > 15)) ||
      !services || !validDate_(date) || !time ||
      !Number.isInteger(duration) || duration < 1 || duration > 720 ||
      !Number.isInteger(total) || total < 0 || total > 10000000 ||
      (!existing && !/^[a-zA-Z0-9-]{20,80}$/.test(requestId))
    )
      fail_("Revisa el cliente, servicio, horario y valor de la cita.");
    const fingerprint = digest_(JSON.stringify([user.ID, name, phone, services, date, time, duration, total, professionalId]));
    if (!existing) {
      const retry = bookings.find((b) => String(b.REQUEST_ID) === requestId);
      if (retry) {
        if (retry.FINGERPRINT !== fingerprint) fail_("La reserva cambió. Inicia una nueva cita.");
        return {
          appointment: serializeBooking_(retry, professionals),
          revision: props_().getProperty("REVISION") || "0",
        };
      }
    }
    const moved = !existing || date_(existing.FECHA) !== date ||
      time_(existing.HORA) !== time || bookingProfessionalId_(existing, professionals) !== professionalId;
    const start = new Date(date + "T" + time + ":00-05:00").getTime();
    const mustCheckSlot = moved || (start > Date.now() && duration !== (Number(existing.DURACION) || 60));
    if (
      mustCheckSlot &&
      (!active_(professional.ACTIVO) || !slots_(
        professional, date, duration, bookings.filter((b) => b !== existing), professionals,
      ).includes(time))
    )
      fail_("Ese horario no está disponible. Elige otro dentro de la jornada.", "SLOT_TAKEN");
    const details = {
      NOMBRE: cell_(name),
      TELEFONO: phone,
      SERVICIO: cell_(services),
      FECHA: date,
      HORA: time,
      BARBERO: cell_(publicProfessional_(professional).name),
      PROFESIONAL_ID: professionalId,
      DURACION: duration,
      TOTAL: total,
    };
    if (existing) {
      if (moved) {
        details.REMINDER_QUEUED = false;
        if (pushConfigured_()) {
          records_("Notificaciones")
            .filter((n) => String(n.CITA_ID) === String(existing.ID) &&
              (n.ESTADO === "pending" || n.ESTADO === "sending"))
            .forEach((n) => update_("Notificaciones", n._row, { ESTADO: "cancelled" }));
        }
      }
      update_("Citas", existing._row, details);
    } else {
      Object.assign(details, {
        ID: Utilities.getUuid().slice(0, 8).toUpperCase(),
        CREADO_AT: new Date(),
        REQUEST_ID: requestId,
        FINGERPRINT: fingerprint,
        REMINDER_QUEUED: false,
        NEW_QUEUED: false,
      });
      append_("Citas", details);
    }
    SpreadsheetApp.flush();
    return {
      appointment: serializeBooking_(Object.assign({}, existing, details), professionals),
      revision: bump_(),
    };
  });
}
function deleteAppointment_(u, id) {
  return locked_(() => {
    const p = professionals_(),
      b = records_("Citas").find((b) => String(b.ID) === String(id));
    if (!b) fail_("La cita ya fue eliminada.");
    if (
      u.ROL !== "admin" &&
      bookingProfessionalId_(b, p) !== String(u.PROFESIONAL_ID)
    )
      fail_("No puedes eliminar esta cita.", "FORBIDDEN");
    table_("Citas").deleteRow(b._row);
    SpreadsheetApp.flush();
    return { deleted: true, revision: bump_() };
  });
}
function deletePast_() {
  return locked_(() => {
    const rows = records_("Citas").filter(
      (b) => date_(b.FECHA) && date_(b.FECHA) < nowDate_(),
    );
    rows
      .sort((a, b) => b._row - a._row)
      .forEach((b) => table_("Citas").deleteRow(b._row));
    SpreadsheetApp.flush();
    return { deleted: rows.length, ids: rows.map((b) => String(b.ID)), revision: bump_() };
  });
}
function registerDevice_(u, token) {
  token = text_(token, 4096);
  if (token.length < 30) fail_("El dispositivo no devolvió un token válido.");
  if (!pushConfigured_())
    fail_("Falta configurar Firebase en el servidor.", "PUSH_SETUP");
  return locked_(() => {
    const devices = records_("Dispositivos"),
      d = devices.find((d) => String(d.TOKEN) === token),
      o = {
        TOKEN: token,
        USUARIO_ID: String(u.ID),
        ACTUALIZADO_AT: new Date(),
      };
    if (d) update_("Dispositivos", d._row, o);
    else append_("Dispositivos", o);
    return { registered: true };
  });
}
function removeDevices_(userId, token) {
  records_("Dispositivos")
    .filter(
      (d) =>
        String(d.USUARIO_ID) === userId &&
        (token === undefined || String(d.TOKEN) === String(token)),
    )
    .sort((a, b) => b._row - a._row)
    .forEach((d) => table_("Dispositivos").deleteRow(d._row));
}
function unregisterDevice_(u, token) {
  return locked_(() => {
    removeDevices_(String(u.ID), String(token));
    return { removed: true };
  });
}
function doGet() {
  return json_({ ok: true, service: "Visionary API", privateData: false });
}
function doPost(e) {
  try {
    if (!e || !e.postData || e.postData.contents.length > 20000)
      fail_("Solicitud no válida.");
    const data = JSON.parse(e.postData.contents),
      action = data.action;
    if (action === "catalog")
      return json_({
        ok: true,
        professionals: professionals_()
          .filter((p) => active_(p.ACTIVO))
          .map((p) => ({
            id: String(p.ID),
            name: String(p.NOMBRE).replace(/^'/, ""),
          })),
      });
    if (action === "availability")
      return json_(Object.assign({ ok: true }, availability_(data)));
    if (action === "book")
      return json_(Object.assign({ ok: true }, book_(data)));
    if (action === "login")
      return json_(
        Object.assign(
          { ok: true },
          locked_(() => login_(data)),
        ),
      );
    if (action === "saveAdmin")
      return json_(Object.assign({ ok: true }, saveAdmin_(data)));
    if (action === "saveAppointment")
      return json_(Object.assign({ ok: true }, saveAppointment_(data)));
    const u = auth_(
      data.token,
      ["saveProfessional", "deletePast", "team", "admins"].includes(action),
    );
    let result;
    switch (action) {
      case "session":
        result = { user: publicUser_(u), pushConfigured: pushConfigured_() };
        break;
      case "appointments": {
        const p = professionals_();
        result = {
          appointments: appointments_(u, p),
          professionals: p
            .filter((person) => u.ROL === "admin" || String(person.ID) === String(u.PROFESIONAL_ID))
            .map((person) => {
              const { id, name, active } = publicProfessional_(person);
              return { id, name, active };
            }),
          canSaveAppointments: true,
          revision: props_().getProperty("REVISION") || "0",
        };
        break;
      }
      case "revision":
        result = { revision: props_().getProperty("REVISION") || "0" };
        break;
      case "team":
        result = { professionals: team_(u) };
        break;
      case "admins":
        result = { admins: adminAccounts_(records_("Usuarios")) };
        break;
      case "saveProfessional":
        result = saveProfessional_(data);
        break;
      case "deleteAppointment":
        result = deleteAppointment_(u, data.id);
        break;
      case "deletePast":
        result = deletePast_();
        break;
      case "registerDevice":
        result = registerDevice_(u, data.deviceToken);
        break;
      case "unregisterDevice":
        result = unregisterDevice_(u, data.deviceToken);
        break;
      case "logout":
        if (data.deviceToken) unregisterDevice_(u, data.deviceToken);
        CacheService.getScriptCache().remove("session:" + digest_(data.token));
        result = { loggedOut: true };
        break;
      default:
        fail_("Acción no válida.");
    }
    return json_(Object.assign({ ok: true }, result));
  } catch (error) {
    console.error(error.message);
    return json_({
      ok: false,
      error: error.code
        ? error.message
        : "No fue posible procesar la solicitud. Verifica la configuración del servidor.",
      code: error.code || "SERVER",
    });
  }
}

function ensureTableSchema_(db, name) {
  let sheet = db.getSheetByName(name);
  if (!sheet) sheet = db.insertSheet(name);
  const existing = sheet.getLastRow()
    ? sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(key_)
    : [];
  SCHEMA[name].forEach((header) => {
    if (!existing.includes(header)) {
      sheet.getRange(1, existing.length + 1).setValue(header);
      existing.push(header);
    }
  });
  sheet.setFrozenRows(1);
}
function createFirstAdmin_(users, properties) {
  const initialUser = properties.getProperty("INIT_ADMIN_USER"),
    password = properties.getProperty("INIT_ADMIN_PASSWORD");
  if (!initialUser || !password)
    fail_("Define INIT_ADMIN_USER e INIT_ADMIN_PASSWORD para crear el primer jefe.", "SETUP");
  const username = adminUsername_(initialUser);
  if (users.some((u) => norm_(u.USUARIO) === username))
    fail_("INIT_ADMIN_USER ya pertenece a otro usuario. Elige uno distinto.", "SETUP");
  const credentials = adminPasswordFields_(password);
  append_("Usuarios", Object.assign(
    {
      ID: Utilities.getUuid(),
      USUARIO: username,
      NOMBRE: "Administrador",
      ROL: "admin",
      ACTIVO: true,
    },
    credentials,
  ));
  SpreadsheetApp.flush();
  properties.deleteProperty("INIT_ADMIN_PASSWORD");
}

/** Idempotent schema migration. Existing appointments and availability are preserved. */
function setupVisionary() {
  locked_(() => {
    const p = props_();
    if (!p.getProperty("AUTH_SECRET"))
      p.setProperty("AUTH_SECRET", Utilities.getUuid() + Utilities.getUuid());
    const db = db_();
    db.setSpreadsheetTimeZone(TZ);
    Object.keys(SCHEMA).forEach((name) => ensureTableSchema_(db, name));
    if (!professionals_().length) {
      const legacy = db.getSheetByName("disponibilidad"),
        rows = legacy ? legacy.getDataRange().getValues().slice(1) : [],
        defaults = [
          { id: "c1", name: "Lady Barber" },
          { id: "c2", name: "Camilo" },
          { id: "c3", name: "Juan" },
        ];
      const dayMap = {
        domingo: 0,
        lunes: 1,
        martes: 2,
        miercoles: 3,
        jueves: 4,
        viernes: 5,
        sabado: 6,
      };
      (rows.length
        ? rows
        : defaults.map((p) => [
            p.name,
            "lunes,martes,miércoles,jueves,viernes,sábado",
            "08:00 - 20:00",
            "",
            "",
            "",
          ])
      ).forEach((r, i) => {
        if (!r[0]) return;
        const existing = defaults.find((p) => norm_(p.name) === norm_(r[0])),
          range = String(r[2] || "08:00 - 20:00").split(/\s+-\s+/),
          days = String(r[1] || "lunes,martes,miércoles,jueves,viernes,sábado")
            .split(",")
            .map(norm_)
            .map((d) => dayMap[d])
            .filter((d) => d !== undefined);
        if (!time_(range[0]) || !time_(range[1]) || !days.length)
          fail_(
            "Revisa los días y horario de " + r[0] + " en disponibilidad.",
            "SETUP",
          );
        append_("Profesionales", {
          ID: existing ? existing.id : "p-legacy-" + i,
          NOMBRE: cell_(r[0]),
          WHATSAPP: phone_(r[5]),
          DIAS: days.join(","),
          INICIO: time_(range[0]),
          FIN: time_(range[1]),
          ACTIVO: true,
        });
      });
    }
    const users = records_("Usuarios");
    if (!users.some((u) => u.ROL === "admin")) createFirstAdmin_(users, p);
    const professionals = professionals_();
    records_("Citas").forEach((b) => {
      const changes = {};
      if (!b.PROFESIONAL_ID)
        changes.PROFESIONAL_ID = bookingProfessionalId_(b, professionals);
      if (!b.DURACION) changes.DURACION = 60;
      if (b.NEW_QUEUED === "") changes.NEW_QUEUED = true;
      if (b.REMINDER_QUEUED === "") changes.REMINDER_QUEUED = false;
      if (Object.keys(changes).length) update_("Citas", b._row, changes);
    });
    bump_();
  });
  installNotificationTrigger_();
  console.log(
    "Visionary listo. Actualiza el despliegue web y config.js. No se borraron citas ni disponibilidad.",
  );
}

function pushConfigured_() {
  return !!(
    props_().getProperty("FIREBASE_SERVICE_ACCOUNT") &&
    props_().getProperty("APP_URL")
  );
}
function installNotificationTrigger_() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "processNotifications")
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("processNotifications")
    .timeBased()
    .everyMinutes(1)
    .create();
}
function queueEvent_(b, type, users, devices, knownIds) {
  const title =
    type === "reminder"
      ? "Tu próxima cita es en 30 minutos"
      : "Tienes una nueva reserva";
  // Avoid putting client phone or full service details on a phone's lock screen.
  const body =
    "Visionary · " +
    date_(b.FECHA) +
    " a las " +
    time_(b.HORA) +
    ". Abre tu agenda para ver los detalles.";
  users
    .filter(
      (u) =>
        active_(u.ACTIVO) &&
        (u.ROL === "admin" ||
          String(u.PROFESIONAL_ID) === String(b.PROFESIONAL_ID)),
    )
    .forEach((u) =>
      devices
        .filter((d) => String(d.USUARIO_ID) === String(u.ID))
        .forEach((d) => {
          const id =
            String(b.ID) +
            ":" +
            type +
            ":" +
            digest_(String(d.TOKEN)).slice(0, 16) +
            (type === "reminder" ? ":" + date_(b.FECHA) + "T" + time_(b.HORA) + ":" + b.PROFESIONAL_ID : "");
          if (knownIds.has(id)) return;
          append_("Notificaciones", {
            ID: id,
            TOKEN: d.TOKEN,
            USUARIO_ID: String(u.ID),
            CITA_ID: String(b.ID),
            TIPO: type,
            TITULO: title,
            CUERPO: body,
            ESTADO: "pending",
            INTENTOS: 0,
            REINTENTAR_AT: 0,
            CREADO_AT: new Date(),
          });
          knownIds.add(id);
        }),
    );
}
function queueBookingEvents_() {
  if (!pushConfigured_()) return;
  locked_(() => {
    const users = records_("Usuarios"),
      devices = records_("Dispositivos"),
      knownIds = new Set(records_("Notificaciones").map((n) => String(n.ID))),
      now = Date.now();
    records_("Citas").forEach((b) => {
      const date = date_(b.FECHA),
        time = time_(b.HORA);
      if (!date || !time) return;
      const start = new Date(date + "T" + time + ":00-05:00").getTime();
      if (!active_(b.NEW_QUEUED)) {
        if (start > now) queueEvent_(b, "new", users, devices, knownIds);
        update_("Citas", b._row, { NEW_QUEUED: true });
      }
      // No fabricated catch-up alerts after an appointment has begun. Trigger granularity is one minute.
      if (
        !active_(b.REMINDER_QUEUED) &&
        start > now &&
        start - now <= 30 * 60000
      ) {
        queueEvent_(b, "reminder", users, devices, knownIds);
        update_("Citas", b._row, { REMINDER_QUEUED: true });
      }
    });
  });
}
function accessToken_() {
  const cache = CacheService.getScriptCache(),
    existing = cache.get("fcm-oauth");
  if (existing) return existing;
  const account = JSON.parse(
    props_().getProperty("FIREBASE_SERVICE_ACCOUNT") || "{}",
  );
  if (!account.client_email || !account.private_key || !account.project_id)
    fail_("La cuenta de servicio de Firebase no es válida.", "PUSH_SETUP");
  const now = Math.floor(Date.now() / 1000),
    encode = (o) =>
      Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, "");
  const unsigned =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    });
  const signature = Utilities.base64EncodeWebSafe(
    Utilities.computeRsaSha256Signature(unsigned, account.private_key),
  ).replace(/=+$/, "");
  const response = UrlFetchApp.fetch("https://oauth2.googleapis.com/token", {
    method: "post",
    payload: {
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: unsigned + "." + signature,
    },
    muteHttpExceptions: true,
  });
  const json = JSON.parse(response.getContentText());
  if (!json.access_token)
    fail_("Firebase no pudo autorizar el envío.", "PUSH_SETUP");
  cache.put(
    "fcm-oauth",
    json.access_token,
    Math.min(3500, Number(json.expires_in) - 60),
  );
  return json.access_token;
}
function dispatchNotifications_(bookingId) {
  if (!pushConfigured_()) return;
  // Reserve jobs briefly; no network request holds the booking lock.
  const jobs = locked_(() => {
    const devices = records_("Dispositivos"),
      users = records_("Usuarios"),
      bookings = records_("Citas"),
      professionals = professionals_(),
      jobs = [];
    records_("Notificaciones")
      .filter(
        (n) =>
          (n.ESTADO === "pending" || n.ESTADO === "sending") &&
          Number(n.REINTENTAR_AT || 0) <= Date.now() &&
          (!bookingId || String(n.CITA_ID) === String(bookingId)),
      )
      .slice(0, 30)
      .forEach((n) => {
        const user = users.find(
          (u) => String(u.ID) === String(n.USUARIO_ID) && active_(u.ACTIVO),
        );
        const b = bookings.find((b) => String(b.ID) === String(n.CITA_ID));
        const device = devices.some(
          (d) =>
            String(d.TOKEN) === String(n.TOKEN) &&
            String(d.USUARIO_ID) === String(n.USUARIO_ID),
        );
        const allowed =
          user &&
          (user.ROL === "admin" ||
            (b &&
              bookingProfessionalId_(b, professionals) ===
                String(user.PROFESIONAL_ID) &&
              professionals.some(
                (p) =>
                  String(p.ID) === String(user.PROFESIONAL_ID) &&
                  active_(p.ACTIVO),
              )));
        if (
          !b ||
          !allowed ||
          !device ||
          new Date(
            date_(b.FECHA) + "T" + time_(b.HORA) + ":00-05:00",
          ).getTime() <= Date.now()
        ) {
          update_("Notificaciones", n._row, { ESTADO: "cancelled" });
          return;
        }
        if (Number(n.INTENTOS) >= 5) {
          update_("Notificaciones", n._row, { ESTADO: "failed" });
          return;
        }
        const attempts = Number(n.INTENTOS) + 1;
        update_("Notificaciones", n._row, {
          ESTADO: "sending",
          INTENTOS: attempts,
          REINTENTAR_AT: Date.now() + 300000,
        });
        jobs.push({
          notification: n,
          attempts,
          payload: {
            message: {
              token: String(n.TOKEN),
              data: {
                title: String(n.TITULO),
                body: String(n.CUERPO),
                eventId: String(n.ID),
                bookingId: String(b.ID),
                userId: String(n.USUARIO_ID),
                type: String(n.TIPO),
              },
              webpush: { headers: { TTL: "1800", Urgency: "high" } },
            },
          },
        });
      });
    return jobs;
  });
  if (!jobs.length) return;
  let responses = [];
  try {
    const account = JSON.parse(
        props_().getProperty("FIREBASE_SERVICE_ACCOUNT"),
      ),
      access = accessToken_();
    responses = UrlFetchApp.fetchAll(
      jobs.map((job) => ({
        url:
          "https://fcm.googleapis.com/v1/projects/" +
          account.project_id +
          "/messages:send",
        method: "post",
        contentType: "application/json",
        headers: { Authorization: "Bearer " + access },
        payload: JSON.stringify(job.payload),
        muteHttpExceptions: true,
      })),
    );
  } catch (error) {
    console.error("FCM temporalmente no disponible: " + error.message);
  }
  locked_(() => {
    const notifications = records_("Notificaciones"),
      invalidTokens = new Set();
    jobs.forEach((job, index) => {
      const n = notifications.find(
        (n) => String(n.ID) === String(job.notification.ID),
      );
      if (!n || n.ESTADO !== "sending" || Number(n.INTENTOS) !== job.attempts)
        return;
      const response = responses[index],
        status = response ? response.getResponseCode() : 0;
      let invalid = false;
      try {
        const json = JSON.parse(response.getContentText());
        invalid = ((json.error && json.error.details) || []).some(
          (d) => d.errorCode === "UNREGISTERED",
        );
      } catch (_) {}
      update_("Notificaciones", n._row, {
        ESTADO:
          status >= 200 && status < 300
            ? "sent"
            : invalid
              ? "invalid"
              : job.attempts >= 5
                ? "failed"
                : "pending",
        REINTENTAR_AT:
          Date.now() + Math.min(60 * Math.pow(2, job.attempts), 1800) * 1000,
      });
      if (invalid) invalidTokens.add(String(n.TOKEN));
    });
    records_("Dispositivos")
      .filter((d) => invalidTokens.has(String(d.TOKEN)))
      .sort((a, b) => b._row - a._row)
      .forEach((d) => table_("Dispositivos").deleteRow(d._row));
  });
}
function processNotifications() {
  queueBookingEvents_();
  dispatchNotifications_();
}

/** Owner-only recovery or first account creation, run from the Apps Script editor. */
function resetAdminPassword() {
  locked_(() => {
    const p = props_();
    ensureTableSchema_(db_(), "Usuarios");
    const users = records_("Usuarios"),
      admins = users.filter((u) => u.ROL === "admin"),
      username = norm_(p.getProperty("INIT_ADMIN_USER"));
    if (!admins.length) {
      if (!p.getProperty("AUTH_SECRET")) {
        if (users.length)
          fail_("Falta el AUTH_SECRET original de las cuentas existentes.", "SETUP");
        p.setProperty("AUTH_SECRET", Utilities.getUuid() + Utilities.getUuid());
      }
      createFirstAdmin_(users, p);
      console.log("Primer jefe creado. Ya puedes iniciar sesión.");
      return;
    }
    const admin = username
      ? admins.find((u) => norm_(u.USUARIO) === username)
      : admins.length === 1
        ? admins[0]
        : null;
    if (!admin)
      fail_(
        "En INIT_ADMIN_USER escribe el USUARIO de un jefe tal como aparece en la hoja Usuarios.",
        "SETUP",
      );
    const credentials = adminPasswordFields_(p.getProperty("INIT_ADMIN_PASSWORD") || "");
    update_("Usuarios", admin._row, Object.assign({ ACTIVO: true }, credentials));
    SpreadsheetApp.flush();
    p.deleteProperty("INIT_ADMIN_PASSWORD");
    console.log("Contraseña actualizada. Ya puedes iniciar sesión.");
  });
}
