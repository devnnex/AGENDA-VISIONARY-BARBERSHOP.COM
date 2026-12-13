const assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  { spawn } = require("node:child_process");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  port = 4189,
  base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ["scripts/serve.cjs"], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdio: "pipe",
  windowsHide: true,
});
const waitReady = new Promise((resolve, reject) => {
  server.stdout.on("data", resolve);
  server.once("error", reject);
  server.once("exit", (code) =>
    reject(new Error("Preview server exited: " + code)),
  );
});
const professionals = [
  {
    id: "c1",
    name: "Lady Barber",
    username: "lady",
    hasAccount: true,
    whatsapp: "573001112233",
    start: "08:00",
    end: "20:00",
    days: [1, 2, 3, 4, 5, 6],
    active: true,
  },
  {
    id: "c2",
    name: "Camilo",
    username: "camilo",
    hasAccount: true,
    whatsapp: "573002223344",
    start: "08:00",
    end: "20:00",
    days: [1, 2, 3, 4, 5, 6],
    active: true,
  },
];
let calls = [],
  bookings = 0;
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const appointments = [
  {
    id: "B1",
    name: "Cliente <seguro>",
    phone: "573001112233",
    services: "Manicura tradicional",
    professionalId: "c2",
    professional: "Camilo",
    date: today,
    time: "23:45",
    duration: 40,
    total: 25000,
  },
];
async function mockAPI(context) {
  const agenda = [...appointments, {
    ...appointments[0],
    id: "B-past",
    name: "Cliente anterior",
    date: "2025-01-10",
  }];
  let revision = 1;
  let admins = [
    { id: "u1", name: "Administrador", username: "admin", role: "admin", active: true },
  ];
  await context.route("https://script.google.com/**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({
          ok: true,
          version: 2,
          service: "Visionary API",
        }),
      });
      return;
    }
    let data;
    try {
      data = route.request().postDataJSON() || {};
    } catch {
      data = {};
    }
    calls.push(data);
    let result;
    switch (data.action) {
      case "catalog":
        result = { professionals };
        break;
      case "availability":
        if (data.professionalId === "c1")
          await new Promise((r) => setTimeout(r, 250));
        result = {
          slots: data.professionalId === "c1" ? ["10:00"] : ["12:00", "13:00"],
        };
        break;
      case "book":
        bookings++;
        result = { booking: { id: "V-TEST-123" }, whatsapp: "573002223344" };
        break;
      case "login":
        result =
          data.password === "test-password"
            ? {
                token: "mock-session",
                user: { id: "u1", name: "Administrador", role: "admin" },
                expiresAt: Date.now() + 21600000,
              }
            : {
                ok: false,
                error: "Usuario o contraseña incorrectos.",
                code: "CREDENTIALS",
              };
        break;
      case "session":
        result = { user: { id: "u1", name: "Administrador", role: "admin" } };
        break;
      case "appointments":
        result = {
          appointments: agenda,
          professionals,
          canSaveAppointments: true,
          revision: String(revision),
        };
        break;
      case "revision":
        result = { revision: String(revision) };
        break;
      case "team":
        result = { professionals };
        break;
      case "admins":
        result = { admins };
        break;
      case "saveAdmin": {
        const id = data.id || "u2";
        admins = admins.filter((account) => account.id !== id);
        admins.push({
          id,
          name: data.name,
          username: data.username,
          role: "admin",
          active: data.active,
        });
        result = { id, admins };
        break;
      }
      case "saveProfessional":
        result = { id: "new-professional" };
        break;
      case "saveAppointment": {
        const saved = {
          id: data.id || "B-new",
          name: data.name,
          phone: data.phone,
          services: data.services,
          date: data.date,
          time: data.time,
          professionalId: data.professionalId,
          professional: professionals.find((p) => p.id === data.professionalId).name,
          duration: Number(data.duration),
          total: Number(data.total),
        };
        const index = agenda.findIndex((record) => record.id === saved.id);
        if (index === -1) agenda.push(saved);
        else agenda[index] = saved;
        result = { appointment: saved, revision: String(++revision) };
        break;
      }
      case "deleteAppointment": {
        const index = agenda.findIndex((record) => record.id === data.id);
        if (index !== -1) agenda.splice(index, 1);
        result = { deleted: true, revision: String(++revision) };
        break;
      }
      case "logout":
      case "unregisterDevice":
        result = { loggedOut: true };
        break;
      default:
        result = {};
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ ok: true, version: 2, ...result }),
    });
  });
}
async function main() {
  await waitReady;
  await fs.mkdir(path.join(root, "test-results"), { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : {}),
  });
  try {
    const errors = [];
    for (const width of [320, 390, 768, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: 1000 },
      });
      await mockAPI(context);
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(base);
      await page.locator(".service-card").first().waitFor();
      assert.equal(await page.locator(".service-card").count(), 6);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
        `overflow at ${width}`,
      );
      await page.screenshot({
        path: path.join(root, `test-results/index-${width}.png`),
        fullPage: true,
      });
      await page.locator('[data-favorite="s1"]').click();
      await page
        .getByRole("button", { name: "Favoritos", exact: true })
        .last()
        .click();
      assert.equal(await page.locator(".service-card").count(), 1);
      await page.locator('[data-category="all"]').click();
      await page.locator("#search").fill("NO SUCH SERVICE");
      assert.equal(await page.locator(".service-card").count(), 0);
      await page.locator("#search").fill("");
      await page.locator('[data-add="s1"]').click();
      await page.locator("#cart-toggle").click();
      await page.locator("#next-step").click();
      await page.locator('[data-professional="c1"]').waitFor();
      // A slow response from the previous professional must not replace current availability.
      await page.locator('[data-professional="c1"]').click();
      await page.locator('[data-professional="c2"]').click();
      await page.locator('[data-time="12:00"]').waitFor();
      await page.waitForTimeout(350);
      assert.equal(await page.locator('[data-time="10:00"]').count(), 0);
      await page.locator('[data-time="12:00"]').click();
      await page.locator("#next-step").click();
      await page.locator("#client-name").fill("Ana Visionary");
      await page.locator("#client-phone").fill("3001234567");
      const before = bookings;
      await page.locator("#next-step").click();
      await page.locator(".confirmation").waitFor();
      assert.equal(bookings, before + 1);
      assert.ok(
        (await page.locator(".confirmation").innerText()).includes(
          "V-TEST-123",
        ),
      );
      assert.equal(await page.locator("#cart-count").textContent(), "0");
      assert.equal(
        await page
          .locator(".confirmation a")
          .getAttribute("href")
          .then((h) => h.startsWith("https://wa.me/")),
        true,
      );
      await page.screenshot({
        path: path.join(root, `test-results/confirmation-${width}.png`),
        fullPage: true,
      });
      await page.locator("#finish-booking").click();
      await page.goto(base + "/admin.html");
      assert.equal(await page.locator("#login-close").count(), 0);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      await page.screenshot({
        path: path.join(root, `test-results/login-${width}.png`),
        fullPage: true,
      });
      await page.locator("#admin-user").fill("admin");
      await page.locator("#admin-pass").fill("wrong");
      await page.locator("#login-submit").click();
      await page.getByText("Usuario o contraseña incorrectos.").waitFor();
      await page.locator("#admin-pass").fill("test-password");
      await page.locator("#login-submit").click();
      const appointment = page.locator(".appointment").filter({ hasText: "Cliente <seguro>" });
      await appointment.waitFor();
      await page.getByRole("heading", { name: "Cliente anterior" }).waitFor();
      assert.equal(await page.locator("#kpi-total").textContent(), "2");
      assert.ok(
        (await appointment.innerText()).includes(
          "Cliente <seguro>",
        ),
      );
      assert.equal(await page.locator(".appointment seguro").count(), 0);
      await page.locator("#appointment-period").selectOption("past");
      assert.equal(await appointment.count(), 0);
      await page.locator("#appointment-period").selectOption("all");
      if (width === 390) {
        await page.getByRole("button", { name: "Nueva cita", exact: true }).click();
        const form = page.locator("#appointment-form");
        await form.getByLabel("Cliente").fill("Cliente nuevo");
        await form.getByLabel("Profesional").selectOption("c2");
        await form.getByLabel("Servicio").fill("Corte");
        await form.getByLabel("Hora de Colombia").fill("19:45");
        await form.getByRole("button", { name: "Guardar cita" }).click();
        await page.getByRole("heading", { name: "Cliente nuevo" }).waitFor();
        await page.getByRole("button", { name: "Editar cita de Cliente nuevo" }).click();
        await form.getByLabel("Cliente").fill("Cliente editado");
        await form.getByRole("button", { name: "Guardar cita" }).click();
        await page.getByRole("heading", { name: "Cliente editado" }).waitFor();
        page.once("dialog", (dialog) => dialog.accept());
        await page.getByRole("button", { name: "Eliminar cita de Cliente editado" }).click();
        await page.getByRole("heading", { name: "Cliente editado" }).waitFor({ state: "detached" });
        assert.equal(await page.locator("#kpi-total").textContent(), "2");
      }
      await page.locator("#calendar-view").click();
      await page.locator(".calendar-day").first().waitFor();
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
        `admin overflow at ${width}`,
      );
      await page.screenshot({
        path: path.join(root, `test-results/admin-${width}.png`),
        fullPage: true,
      });
      await page.locator("#team-tab").click();
      await page.locator('[data-edit="c2"]').click();
      assert.equal(
        await page.locator("#professional-name").inputValue(),
        "Camilo",
      );
      await page.locator("#cancel-edit").click();
      await page.locator("#professional-name").fill("Nuevo profesional");
      await page.locator("#professional-username").fill("nuevo");
      await page.locator("#professional-password").fill("test-new-password");
      await page.locator("#save-professional").click();
      assert.ok(
        calls.some(
          (c) =>
            c.action === "saveProfessional" && c.name === "Nuevo profesional",
        ),
      );
      await page.locator("#admins-tab").click();
      await page.getByRole("button", { name: "Nuevo jefe" }).click();
      await page.locator("#admin-account-name").fill("Jefe de turno");
      await page.locator("#admin-account-username").fill("jefe.turno");
      await page.locator("#admin-account-password").fill("test-chief-password");
      await page.locator("#save-admin-account").click();
      const newChief = page.locator("#admins-list article").filter({ hasText: "Jefe de turno" });
      await newChief.getByText("Activo", { exact: true }).waitFor();
      await newChief.getByRole("button", { name: "Editar acceso de Jefe de turno" }).click();
      await page.locator("#admin-account-active").uncheck();
      await page.locator("#save-admin-account").click();
      await newChief.getByText("Inactivo", { exact: true }).waitFor();
      await page.locator('[data-panel="agenda"]').click();
      assert.equal(await page.getByText("Firebase").count(), 0);
      if (width === 320) await context.setOffline(true);
      await page.locator("#logout").click();
      await page.locator("#login-screen").waitFor({ state: "visible" });
      assert.equal(
        await page.evaluate(() => sessionStorage.getItem("visionary-session")),
        null,
      );
      await context.close();
      console.log(`Browser flow passed at ${width}px`);
    }
    // PWA installation shell + navigation while offline. This uses a separate context without API mocks.
    const offlineContext = await browser.newContext();
    const offlinePage = await offlineContext.newPage();
    await offlinePage.goto(base);
    await offlinePage.evaluate(() => navigator.serviceWorker.ready);
    await offlinePage.reload();
    await offlinePage.waitForFunction(
      () => navigator.serviceWorker.controller !== null,
    );
    const keys = await offlinePage.evaluate(() => caches.keys());
    assert.ok(keys.some((k) => k.startsWith("visionary-shell-")));
    await offlineContext.setOffline(true);
    await offlinePage.reload();
    assert.equal(await offlinePage.locator(".service-card").count(), 6);
    await offlinePage
      .locator("#connection-status")
      .waitFor({ state: "visible" });
    await offlinePage.goto(base + "/admin.html");
    await offlinePage.locator("#login-form").waitFor();
    await offlineContext.close();
    assert.deepEqual(errors, [], "Uncaught browser errors");
    console.log("PWA offline shell and all browser checks passed.");
  } finally {
    await browser.close();
  }
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => server.kill());
