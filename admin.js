(() => {
  "use strict";
  const V = window.Visionary,
    $ = (id) => document.getElementById(id),
    esc = V.escape;
  let session = null,
    appointments = [],
    team = [],
    revision = null,
    checking = false,
    pollTimer = null,
    selectedDate = "",
    showHistory = false,
    view = "list",
    month = Number(V.today().slice(5, 7)) - 1,
    year = Number(V.today().slice(0, 4)),
    editing = false;
  const sessionRead = () => {
    try {
      return JSON.parse(sessionStorage.getItem("visionary-session"));
    } catch {
      return null;
    }
  };
  const sessionSave = (s) => {
    try {
      s
        ? sessionStorage.setItem("visionary-session", JSON.stringify(s))
        : sessionStorage.removeItem("visionary-session");
    } catch {}
  };
  async function api(action, data = {}) {
    try {
      return await V.api(action, { ...data, token: session?.token });
    } catch (e) {
      if (e.code === "AUTH") expireSession();
      throw e;
    }
  }
  function expireSession() {
    clearTimeout(pollTimer);
    window.VisionaryNotifications?.detach();
    session = null;
    sessionSave(null);
    appointments = [];
    team = [];
    $("appointments").replaceChildren();
    $("team-list").replaceChildren();
    document.body.classList.remove("signed-in");
    $("admin-panel").hidden = true;
    $("login-screen").hidden = false;
    $("admin-pass").value = "";
    $("login-error").textContent = "Tu sesión venció. Inicia sesión de nuevo.";
  }
  function showPanel() {
    $("login-screen").hidden = true;
    $("admin-panel").hidden = false;
    document.body.classList.add("signed-in");
    $("admin-pass").value = "";
    $("welcome-name").textContent =
      "Hola, " + session.user.name.split(" ")[0] + ".";
    $("user-role").textContent =
      session.user.role === "admin"
        ? "ADMINISTRACIÓN · VISIONARY"
        : "TU ESPACIO PROFESIONAL";
    const admin = session.user.role === "admin";
    $("team-tab").hidden = !admin;
    $("delete-past").hidden = !admin;
    $("professional-filter-field").hidden = !admin;
    setPanel("agenda");
    window.VisionaryNotifications.attach(session, api, () => refresh(false));
    refresh(true);
    if (admin) loadTeam();
    schedulePoll();
  }
  $("login-form").onsubmit = async (e) => {
    e.preventDefault();
    $("login-submit").disabled = true;
    $("login-error").textContent = "";
    $("login-submit").textContent = "Entrando…";
    try {
      const r = await V.api("login", {
        username: $("admin-user").value.trim(),
        password: $("admin-pass").value,
      });
      session = { token: r.token, user: r.user, expiresAt: r.expiresAt };
      sessionSave(session);
      revision = null;
      showPanel();
    } catch (e) {
      $("login-error").textContent = e.message;
    } finally {
      $("login-submit").disabled = false;
      $("login-submit").textContent = "Entrar a mi espacio →";
    }
  };
  $("toggle-password").onclick = () => {
    const input = $("admin-pass"),
      show = input.type === "password";
    input.type = show ? "text" : "password";
    $("toggle-password").textContent = show ? "Ocultar" : "Ver";
    $("toggle-password").setAttribute(
      "aria-label",
      show ? "Ocultar contraseña" : "Mostrar contraseña",
    );
  };
  $("logout").onclick = async () => {
    if (!session) return;
    $("logout").disabled = true;
    try {
      await window.VisionaryNotifications.logout();
      await api("logout");
      V.toast("Sesión cerrada");
    } catch (e) {
      V.toast(
        "Sesión cerrada en este dispositivo. No hubo conexión para revocarla en el servidor.",
      );
    } finally {
      expireSession();
      $("login-error").textContent = "";
      $("logout").disabled = false;
    }
  };
  function schedulePoll(delay = 30000) {
    clearTimeout(pollTimer);
    if (session) pollTimer = setTimeout(poll, delay);
  }
  async function poll() {
    if (!session) return;
    if (!document.hidden && navigator.onLine && !checking) {
      try {
        const r = await api("revision");
        if (revision !== r.revision) await refresh(false);
      } catch (e) {
        if (session) $("panel-error").textContent = e.message;
      }
    }
    schedulePoll(document.hidden ? 60000 : 30000);
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && session) {
      refresh(false);
      schedulePoll();
    }
  });
  window.addEventListener("online", () => {
    if (session) refresh(false);
  });
  async function refresh(manual = false) {
    if (checking || !session) return;
    checking = true;
    $("refresh").disabled = true;
    try {
      const r = await api("appointments");
      appointments = r.appointments || [];
      revision = r.revision;
      render();
      $("last-sync").textContent =
        "Actualizado " +
        new Date().toLocaleTimeString("es-CO", {
          timeZone: "America/Bogota",
          hour: "2-digit",
          minute: "2-digit",
        });
      $("panel-error").textContent = "";
      if (manual) V.toast("Agenda actualizada");
    } catch (e) {
      if (session) $("panel-error").textContent = e.message;
    } finally {
      checking = false;
      $("refresh").disabled = false;
    }
  }
  function filtered() {
    const term = $("admin-search").value.trim().toLocaleLowerCase("es"),
      professional = $("professional-filter").value;
    return appointments.filter(
      (a) =>
        (!professional || a.professionalId === professional) &&
        (!term ||
          [a.name, a.phone, a.professional, a.services, a.date]
            .join(" ")
            .toLocaleLowerCase("es")
            .includes(term)),
    );
  }
  function render() {
    const today = V.today();
    $("kpi-today").textContent = appointments.filter(
      (a) => a.date === today,
    ).length;
    $("kpi-total").textContent = appointments.length;
    $("kpi-clients").textContent = new Set(
      appointments.map((a) => a.phone || a.name),
    ).size;
    renderCalendar();
    renderAppointments();
  }
  function renderAppointments() {
    const now = Date.now();
    const rows = filtered()
      .filter((a) =>
        selectedDate
          ? a.date === selectedDate
          : showHistory
            ? new Date(a.date + "T" + a.time + ":00-05:00").getTime() < now
            : new Date(a.date + "T" + a.time + ":00-05:00").getTime() >= now,
      )
      .sort(
        (a, b) =>
          (a.date + " " + a.time).localeCompare(b.date + " " + b.time) *
          (showHistory && !selectedDate ? -1 : 1),
      );
    $("appointments-label").textContent = selectedDate
      ? V.dateLabel(selectedDate)
      : showHistory
        ? "Citas anteriores"
        : "Próximas citas";
    $("clear-date").hidden = !selectedDate;
    $("toggle-history").textContent = showHistory
      ? "Ver próximas"
      : "Ver anteriores";
    $("appointments").innerHTML =
      rows
        .map(
          (a) =>
            `<article class="appointment"><div class="appointment-time"><strong>${esc(V.timeLabel(a.time))}</strong><span>${esc(V.dateLabel(a.date))}</span></div><div class="appointment-info"><h3>${esc(a.name)}</h3><p>${esc(a.services)}</p><p>${esc(a.professional)} · ${a.duration} min${a.total ? " · " + V.money(a.total) : ""}</p></div><div class="appointment-actions">${a.phone ? `<a class="icon-button" href="tel:+${a.phone.replace(/\D/g, "")}" aria-label="Llamar a ${esc(a.name)}">↗</a><a class="icon-button" href="https://wa.me/${a.phone.replace(/\D/g, "")}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp de ${esc(a.name)}">◉</a>` : ""}<button class="icon-button danger" data-delete="${esc(a.id)}" aria-label="Eliminar cita de ${esc(a.name)}">⌫</button></div></article>`,
        )
        .join("") ||
      '<div class="empty-state"><span class="empty-symbol">✧</span><strong>Tu agenda tiene espacio</strong>No hay citas para esta selección.</div>';
  }
  function renderCalendar() {
    $("month-label").textContent = new Date(year, month, 1).toLocaleDateString(
      "es-CO",
      { month: "long", year: "numeric" },
    );
    const days = new Date(year, month + 1, 0).getDate(),
      offset = (new Date(year, month, 1).getDay() + 6) % 7,
      rows = filtered();
    let html = "<span></span>".repeat(offset);
    for (let day = 1; day <= days; day++) {
      const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        count = rows.filter((a) => a.date === date).length;
      html += `<button class="calendar-day ${date === V.today() ? "today" : ""} ${date === selectedDate ? "selected" : ""} ${date < V.today() ? "past" : ""}" data-date="${date}" aria-label="${esc(V.dateLabel(date))}, ${count} citas"><strong>${day}</strong>${count ? `<span class="calendar-count">${count} cita${count === 1 ? "" : "s"}</span>` : ""}</button>`;
    }
    $("calendar").innerHTML = html;
  }
  $("refresh").onclick = () => refresh(true);
  $("admin-search").oninput = render;
  $("professional-filter").onchange = render;
  $("prev-month").onclick = () => {
    month--;
    if (month < 0) {
      month = 11;
      year--;
    }
    renderCalendar();
  };
  $("next-month").onclick = () => {
    month++;
    if (month > 11) {
      month = 0;
      year++;
    }
    renderCalendar();
  };
  $("calendar").onclick = (e) => {
    const b = e.target.closest("[data-date]");
    if (b) {
      selectedDate = b.dataset.date;
      render();
      $("appointments-label").scrollIntoView({ behavior: "smooth" });
    }
  };
  $("clear-date").onclick = () => {
    selectedDate = "";
    render();
  };
  $("toggle-history").onclick = () => {
    selectedDate = "";
    showHistory = !showHistory;
    render();
  };
  function setView(next) {
    view = next;
    $("calendar-section").hidden = view !== "calendar";
    $("calendar-view").className =
      "button " + (view === "calendar" ? "dark" : "outline");
    $("list-view").className =
      "button " + (view === "list" ? "dark" : "outline");
    if (next === "list") selectedDate = "";
    render();
  }
  $("calendar-view").onclick = () => setView("calendar");
  $("list-view").onclick = () => setView("list");
  $("appointments").onclick = async (e) => {
    const button = e.target.closest("[data-delete]");
    if (!button) return;
    const a = appointments.find((a) => a.id === button.dataset.delete);
    if (
      !confirm(
        `¿Eliminar la cita de ${a.name} del ${V.dateLabel(a.date)} a las ${V.timeLabel(a.time)}?`,
      )
    )
      return;
    button.disabled = true;
    try {
      await api("deleteAppointment", { id: a.id });
      await refresh();
      V.toast("Cita eliminada");
    } catch (e) {
      $("panel-error").textContent = e.message;
      button.disabled = false;
    }
  };
  $("delete-past").onclick = async () => {
    if (
      !confirm(
        "¿Eliminar todas las citas de días anteriores? Esta acción también las quita de Google Sheets.",
      )
    )
      return;
    $("delete-past").disabled = true;
    try {
      const r = await api("deletePast");
      await refresh();
      V.toast(r.deleted + " citas eliminadas");
    } catch (e) {
      $("panel-error").textContent = e.message;
    } finally {
      $("delete-past").disabled = false;
    }
  };
  function setPanel(name) {
    if (name === "team" && session?.user.role !== "admin") return;
    $("agenda-panel").hidden = name !== "agenda";
    $("team-panel").hidden = name !== "team";
    document
      .querySelectorAll("[data-panel]")
      .forEach((b) => b.classList.toggle("active", b.dataset.panel === name));
  }
  document.querySelector(".panel-tabs").onclick = (e) => {
    const b = e.target.closest("[data-panel]");
    if (b) setPanel(b.dataset.panel);
  };
  async function loadTeam() {
    try {
      const r = await api("team");
      team = r.professionals;
      renderTeam();
      const selected = $("professional-filter").value;
      $("professional-filter").innerHTML =
        '<option value="">Todos los profesionales</option>' +
        team
          .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
          .join("");
      $("professional-filter").value = selected;
    } catch (e) {
      if (session) $("panel-error").textContent = e.message;
    }
  }
  function renderTeam() {
    $("team-list").innerHTML = team
      .map(
        (p) =>
          `<article class="team-member"><span class="avatar">${esc(p.name.charAt(0))}</span><h3>${esc(p.name)}</h3><span class="status-label ${p.active ? "" : "inactive"}">${p.active ? "Activo" : "Inactivo"}</span><p>${esc(p.username || "Sin acceso creado")}<br>${esc(p.start)} – ${esc(p.end)}<br>${p.days.map((d) => ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][d]).join(" · ")}</p><button class="button outline" data-edit="${esc(p.id)}">${p.hasAccount ? "Editar profesional" : "Configurar acceso"} ↗</button></article>`,
      )
      .join("");
  }
  $("team-list").onclick = (e) => {
    const b = e.target.closest("[data-edit]");
    if (!b) return;
    const p = team.find((p) => p.id === b.dataset.edit);
    editing = true;
    $("professional-id").value = p.id;
    $("professional-name").value = p.name;
    $("professional-username").value = p.username;
    $("professional-phone").value = p.whatsapp;
    $("professional-start").value = p.start;
    $("professional-end").value = p.end;
    $("professional-active").checked = p.active;
    $("professional-password").value = "";
    $("professional-password").required = !p.hasAccount;
    $("password-hint").textContent = p.hasAccount
      ? "Déjala vacía para conservar la contraseña"
      : "Crea una contraseña (mínimo 10 caracteres)";
    document
      .querySelectorAll("[name=days]")
      .forEach((x) => (x.checked = p.days.includes(Number(x.value))));
    $("professional-form-title").textContent = "Editar " + p.name;
    $("cancel-edit").hidden = false;
    $("professional-form").scrollIntoView({ behavior: "smooth" });
  };
  function resetForm() {
    editing = false;
    $("professional-form").reset();
    $("professional-id").value = "";
    $("professional-password").required = true;
    $("professional-form-title").textContent = "Crear profesional";
    $("password-hint").textContent = "Mínimo 10 caracteres";
    $("cancel-edit").hidden = true;
    $("professional-error").textContent = "";
  }
  $("cancel-edit").onclick = resetForm;
  $("professional-form").onsubmit = async (e) => {
    e.preventDefault();
    const days = [...document.querySelectorAll("[name=days]:checked")].map(
      (x) => Number(x.value),
    );
    if (!days.length) {
      $("professional-error").textContent =
        "Selecciona al menos un día de atención.";
      return;
    }
    $("save-professional").disabled = true;
    $("professional-error").textContent = "";
    try {
      await api("saveProfessional", {
        id: $("professional-id").value || undefined,
        name: $("professional-name").value.trim(),
        username: $("professional-username").value.trim(),
        password: $("professional-password").value,
        whatsapp: $("professional-phone").value,
        start: $("professional-start").value,
        end: $("professional-end").value,
        days,
        active: $("professional-active").checked,
      });
      resetForm();
      await loadTeam();
      V.toast("Profesional guardado");
    } catch (e) {
      $("professional-error").textContent = e.message;
    } finally {
      $("save-professional").disabled = false;
    }
  };
  (async () => {
    const saved = sessionRead();
    if (!saved?.token || saved.expiresAt < Date.now()) return;
    session = saved;
    try {
      const r = await api("session");
      session.user = r.user;
      sessionSave(session);
      showPanel();
    } catch (e) {
      if (session) expireSession();
      $("login-error").textContent = e.message;
    }
  })();
})();
