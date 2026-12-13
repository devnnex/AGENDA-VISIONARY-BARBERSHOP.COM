(() => {
  "use strict";
  const V = window.Visionary,
    $ = (id) => document.getElementById(id),
    esc = V.escape,
    appointmentDateFormat = new Intl.DateTimeFormat("es-CO", {
      weekday: "short", day: "numeric", month: "short", year: "numeric",
      timeZone: "America/Bogota",
    }),
    appointmentTimeFormat = new Intl.DateTimeFormat("es-CO", {
      hour: "numeric", minute: "2-digit", timeZone: "America/Bogota",
    });
  let session = null,
    appointments = [],
    team = [],
    professionals = [],
    teamLoaded = false,
    admins = null,
    revision = null,
    checking = false,
    mutating = false,
    dataChange = 0,
    canSaveAppointments = false,
    appointmentDraft = null,
    pollTimer = null,
    selectedDate = "",
    period = "all",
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
    const current = session;
    try {
      return await V.api(action, { ...data, token: current?.token });
    } catch (e) {
      if (e.code === "AUTH" && session === current) expireSession();
      throw e;
    }
  }
  function expireSession(message = "Tu sesión venció. Inicia sesión de nuevo.") {
    clearTimeout(pollTimer);
    window.VisionaryNotifications?.detach();
    session = null;
    sessionSave(null);
    appointments = [];
    team = [];
    professionals = [];
    teamLoaded = false;
    admins = null;
    revision = null;
    checking = false;
    mutating = false;
    dataChange++;
    canSaveAppointments = false;
    appointmentDraft = null;
    $("appointment-dialog").close();
    $("delete-past").disabled = false;
    selectedDate = "";
    period = "all";
    $("appointment-period").value = period;
    $("appointments").replaceChildren();
    $("calendar").replaceChildren();
    $("admin-search").value = "";
    $("professional-filter").options.length = 1;
    $("team-list").replaceChildren();
    $("team-list").removeAttribute("aria-busy");
    $("team-status").textContent = "";
    resetForm();
    $("admins-list").replaceChildren();
    $("admins-list").removeAttribute("aria-busy");
    $("admins-status").textContent = "";
    closeAdminForm();
    document.body.classList.remove("signed-in");
    $("admin-panel").hidden = true;
    $("login-screen").hidden = false;
    $("admin-pass").value = "";
    $("login-error").textContent = message;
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
    $("admins-tab").hidden = !admin;
    $("delete-past").hidden = !admin;
    $("professional-filter-field").hidden = !admin;
    $("new-appointment").hidden = true;
    $("appointments").textContent = "Cargando citas…";
    $("appointments-summary").textContent = "";
    for (const id of ["kpi-today", "kpi-total", "kpi-clients"]) $(id).textContent = "—";
    setPanel("agenda");
    window.VisionaryNotifications.attach(session, () => refresh(false));
    refresh();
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
    if (!document.hidden && navigator.onLine && !checking && !mutating) {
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
    if (checking || mutating || !session) return;
    const current = session,
      generation = dataChange;
    checking = true;
    $("refresh").disabled = true;
    $("last-sync").textContent = "Cargando agenda…";
    try {
      const r = await api("appointments");
      if (session !== current || dataChange !== generation) return;
      appointments = r.appointments || [];
      revision = r.revision;
      canSaveAppointments = r.canSaveAppointments === true;
      $("new-appointment").hidden = !canSaveAppointments || $("agenda-panel").hidden;
      if (Array.isArray(r.professionals)) setProfessionals(r.professionals);
      else if (!teamLoaded && current.user.role === "admin") loadTeam();
      render();
      showSynced();
      $("panel-error").textContent = "";
      if (manual) V.toast("Agenda actualizada");
    } catch (e) {
      if (session === current && dataChange === generation) {
        $("panel-error").textContent = e.message;
        $("last-sync").textContent = "Pendiente de actualizar";
      }
    } finally {
      if (session === current) {
        checking = false;
        $("refresh").disabled = false;
      }
    }
  }
  function showSynced() {
    $("last-sync").textContent = "Actualizado " + new Date().toLocaleTimeString("es-CO", {
      timeZone: "America/Bogota",
      hour: "2-digit",
      minute: "2-digit",
    });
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
    if (view === "calendar") renderCalendar();
    renderAppointments();
  }
  function appointmentStart(a) {
    if (!a.date || !a.time) return NaN;
    return Date.parse(a.date + "T" + a.time + ":00-05:00");
  }
  function renderAppointments() {
    const now = Date.now(), group = { upcoming: [], past: [], undated: [] };
    filtered().forEach((a) => {
      if (selectedDate && a.date !== selectedDate) return;
      const start = appointmentStart(a);
      const status = Number.isNaN(start) ? "undated" : start < now ? "past" : "upcoming";
      if (period === "all" || period === status) group[status].push(a);
    });
    const sort = (a, b) => appointmentStart(a) - appointmentStart(b);
    group.upcoming.sort(sort);
    group.past.sort((a, b) => sort(b, a));
    const count = group.upcoming.length + group.past.length + group.undated.length;
    $("appointments-label").textContent = selectedDate
      ? V.dateLabel(selectedDate)
      : { all: "Todas las citas", upcoming: "Próximas citas", past: "Citas anteriores" }[period];
    $("clear-date").hidden = !selectedDate;
    $("appointments-summary").textContent = count === 1 ? "1 cita" : count + " citas";
    $("appointments").innerHTML = [
      ["Próximas", "upcoming"],
      ["Anteriores", "past"],
      ["Sin horario válido", "undated"],
    ].map(([label, status]) => group[status].length
      ? `<section class="appointment-group"><h3>${label}</h3>${group[status].map(renderAppointment).join("")}</section>`
      : "",
    ).join("") || '<div class="empty-state"><strong>No hay citas para esta selección.</strong></div>';
  }
  function renderAppointment(a) {
    const phone = String(a.phone || "").replace(/\D/g, ""),
      start = appointmentStart(a),
      noon = Date.parse(a.date + "T12:00:00-05:00"),
      time = Number.isNaN(start) ? "Hora pendiente" : appointmentTimeFormat.format(start),
      date = Number.isNaN(noon) ? "Fecha pendiente" : appointmentDateFormat.format(noon);
    return `<article class="appointment">
      <div class="appointment-time"><strong>${esc(time)}</strong><span>${esc(date)}</span></div>
      <div class="appointment-info"><h4>${esc(a.name)}</h4><p>${esc(a.services)}</p><p>${esc(a.professional || "Sin profesional")} · ${Number(a.duration) || 60} min${a.total ? " · " + V.money(a.total) : ""}</p></div>
      <div class="appointment-actions">
        ${phone ? `<a class="button outline" href="https://wa.me/${phone}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp de ${esc(a.name)}">WhatsApp</a>` : ""}
        ${canSaveAppointments ? `<button type="button" class="button outline" data-appointment-edit="${esc(a.id)}" aria-label="Editar cita de ${esc(a.name)}">Editar</button>` : ""}
        <button type="button" class="button outline danger" data-delete="${esc(a.id)}" aria-label="Eliminar cita de ${esc(a.name)}">Eliminar</button>
      </div></article>`;
  }
  function renderCalendar() {
    $("month-label").textContent = new Date(year, month, 1).toLocaleDateString(
      "es-CO",
      { month: "long", year: "numeric" },
    );
    const days = new Date(year, month + 1, 0).getDate(),
      offset = (new Date(year, month, 1).getDay() + 6) % 7,
      today = V.today(),
      now = Date.now(),
      counts = new Map();
    for (const a of filtered()) {
      const start = appointmentStart(a);
      if (period === "all" || (period === "past" ? start < now : start >= now))
        counts.set(a.date, (counts.get(a.date) || 0) + 1);
    }
    let html = "<span></span>".repeat(offset);
    for (let day = 1; day <= days; day++) {
      const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        count = counts.get(date) || 0;
      html += `<button class="calendar-day ${date === today ? "today" : ""} ${date === selectedDate ? "selected" : ""} ${date < today ? "past" : ""}" data-date="${date}" aria-label="${esc(V.dateLabel(date))}, ${count} citas"><strong>${day}</strong>${count ? `<span class="calendar-count">${count} cita${count === 1 ? "" : "s"}</span>` : ""}</button>`;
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
  $("appointment-period").onchange = (e) => {
    period = e.target.value;
    render();
  };
  function setView(next) {
    view = next;
    $("calendar-section").hidden = view !== "calendar";
    $("calendar-view").className =
      "button " + (view === "calendar" ? "dark" : "outline");
    $("list-view").className =
      "button " + (view === "list" ? "dark" : "outline");
    $("list-view").setAttribute("aria-pressed", String(view === "list"));
    $("calendar-view").setAttribute("aria-pressed", String(view === "calendar"));
    if (next === "list") selectedDate = "";
    render();
  }
  $("calendar-view").onclick = () => setView("calendar");
  $("list-view").onclick = () => setView("list");
  function setProfessionals(list) {
    professionals = list;
    const filter = $("professional-filter"),
      previous = filter.value;
    filter.replaceChildren(new Option("Todos los profesionales", ""));
    for (const p of professionals) filter.add(new Option(p.name, p.id));
    if (professionals.some((p) => p.id === previous)) filter.value = previous;
  }
  function openAppointment(appointment) {
    if (mutating || !canSaveAppointments) return;
    const form = $("appointment-form"),
      fields = form.elements,
      professionalId = appointment?.professionalId || $("professional-filter").value,
      options = professionals.filter((p) => p.active || p.id === professionalId);
    form.reset();
    fields.professionalId.replaceChildren(new Option("Seleccionar profesional", ""));
    for (const p of options) fields.professionalId.add(new Option(p.name, p.id));
    if (options.some((p) => p.id === professionalId)) fields.professionalId.value = professionalId;
    else if (options.length === 1) fields.professionalId.value = options[0].id;
    for (const field of ["name", "phone", "date", "time", "services", "duration", "total"]) {
      if (appointment) fields[field].value = appointment[field] ?? "";
    }
    if (!appointment) fields.date.value = selectedDate || V.today();
    appointmentDraft = { id: appointment?.id, requestId: crypto.randomUUID() };
    $("appointment-title").textContent = appointment ? "Editar cita" : "Nueva cita";
    $("appointment-error").textContent = "";
    $("appointment-dialog").showModal();
  }
  $("new-appointment").onclick = () => openAppointment();
  $("close-appointment").onclick = () => $("appointment-dialog").close();
  $("appointment-dialog").oncancel = (e) => {
    if (mutating) e.preventDefault();
  };
  $("appointment-form").onsubmit = async (e) => {
    e.preventDefault();
    if (mutating || !appointmentDraft) return;
    const current = session,
      save = $("save-appointment"),
      close = $("close-appointment");
    mutating = true;
    dataChange++;
    save.disabled = close.disabled = true;
    save.textContent = "Guardando…";
    $("appointment-error").textContent = "";
    try {
      const r = await api("saveAppointment", {
        ...Object.fromEntries(new FormData(e.currentTarget)),
        ...appointmentDraft,
      });
      if (session !== current) return;
      appointments = appointments.filter((a) => a.id !== r.appointment.id);
      appointments.push(r.appointment);
      const editingAppointment = Boolean(appointmentDraft.id);
      $("appointment-dialog").close();
      if (!filtered().some((a) => a.id === r.appointment.id)) {
        $("admin-search").value = "";
        $("professional-filter").value = "";
      }
      if (selectedDate && selectedDate !== r.appointment.date) selectedDate = "";
      if (period !== "all" && (period === "past") !== (appointmentStart(r.appointment) < Date.now())) {
        period = "all";
        $("appointment-period").value = period;
      }
      render();
      showSynced();
      V.toast(editingAppointment ? "Cita actualizada" : "Cita creada");
    } catch (error) {
      if (session === current) {
        $("appointment-error").textContent = error.message;
        if (error.code === "INVALID" && /reserva cambió/.test(error.message))
          appointmentDraft.requestId = crypto.randomUUID();
      }
    } finally {
      if (session === current) mutating = false;
      save.disabled = close.disabled = false;
      save.textContent = "Guardar cita";
    }
  };
  $("appointments").onclick = async (e) => {
    const button = e.target.closest("[data-delete], [data-appointment-edit]");
    if (!button || mutating) return;
    const a = appointments.find((a) => a.id === (button.dataset.delete || button.dataset.appointmentEdit));
    if (!a) return;
    if (button.dataset.appointmentEdit) {
      openAppointment(a);
    } else if (confirm(`¿Eliminar la cita de ${a.name}?`)) {
      await deleteAppointments([a.id], "deleteAppointment", { id: a.id });
    }
  };
  $("delete-past").onclick = async () => {
    if (mutating) return;
    const today = V.today(),
      ids = appointments.filter((a) => a.date && a.date < today).map((a) => a.id);
    if (!ids.length) return V.toast("No hay citas de días anteriores");
    if (
      !confirm(
        "¿Eliminar todas las citas de días anteriores? Esta acción también las quita de Google Sheets.",
      )
    )
      return;
    await deleteAppointments(ids, "deletePast");
  };
  async function deleteAppointments(ids, action, data) {
    const current = session,
      previous = appointments,
      selected = new Set(ids);
    mutating = true;
    dataChange++;
    appointments = appointments.filter((a) => !selected.has(a.id));
    $("delete-past").disabled = true;
    $("panel-error").textContent = "";
    render();
    try {
      const r = await api(action, data);
      if (session !== current) return;
      if (Array.isArray(r.ids)) {
        const removed = new Set(r.ids);
        appointments = previous.filter((a) => !removed.has(a.id));
        render();
      }
      showSynced();
      V.toast(action === "deletePast" ? r.deleted + " citas eliminadas" : "Cita eliminada");
    } catch (e) {
      if (session === current) {
        appointments = previous;
        render();
        $("last-sync").textContent = "Pendiente de actualizar";
        $("panel-error").textContent = e.message;
      }
    } finally {
      if (session === current) {
        mutating = false;
        $("delete-past").disabled = false;
      }
    }
  }
  function setPanel(name) {
    if (name !== "agenda" && session?.user.role !== "admin") return;
    $("agenda-panel").hidden = name !== "agenda";
    $("team-panel").hidden = name !== "team";
    $("admins-panel").hidden = name !== "admins";
    $("new-appointment").hidden = name !== "agenda" || !canSaveAppointments;
    document
      .querySelectorAll("[data-panel]")
      .forEach((b) => {
        const selected = b.dataset.panel === name;
        b.classList.toggle("active", selected);
        b.setAttribute("aria-pressed", String(selected));
      });
    if (name === "admins") loadAdmins();
    if (name === "team" && !teamLoaded) loadTeam();
  }
  document.querySelector(".panel-tabs").onclick = (e) => {
    const b = e.target.closest("[data-panel]");
    if (b) setPanel(b.dataset.panel);
  };
  async function loadAdmins() {
    const list = $("admins-list");
    if (admins || list.hasAttribute("aria-busy")) return;
    const current = session;
    list.setAttribute("aria-busy", "true");
    $("admins-status").textContent = "Cargando jefes…";
    try {
      const r = await api("admins");
      if (session === current && !admins) renderAdmins(r.admins);
    } catch (e) {
      if (session === current && !admins) $("admins-status").textContent = e.message;
    } finally {
      if (session === current) list.removeAttribute("aria-busy");
    }
  }
  function renderAdmins(accounts) {
    admins = accounts;
    $("admins-status").textContent = admins.length ? "" : "Aún no hay jefes.";
    $("admins-list").innerHTML = admins.map((a) =>
      `<article class="team-member"><h3>${esc(a.name)}</h3><p>${esc(a.username)}</p><span class="status-label ${a.active ? "" : "inactive"}">${a.active ? "Activo" : "Inactivo"}</span><button class="button outline" type="button" data-admin-id="${esc(a.id)}" aria-label="Editar acceso de ${esc(a.name)}">Editar acceso</button></article>`,
    ).join("");
  }
  function closeAdminForm() {
    const form = $("admin-account-form");
    form.hidden = true;
    form.reset();
    $("admin-account-id").value = "";
    $("admin-account-error").textContent = "";
  }
  function openAdminForm(account) {
    if ($("save-admin-account").disabled) return;
    closeAdminForm();
    $("admin-account-id").value = account?.id || "";
    $("admin-account-title").textContent = account ? "Editar jefe" : "Crear jefe";
    $("admin-account-name").value = account?.name || "";
    $("admin-account-username").value = account?.username || "";
    $("admin-account-password").required = !account;
    $("admin-account-password-note").textContent = account
      ? "Déjala vacía para conservar la contraseña actual."
      : "Entre 10 y 128 caracteres.";
    $("admin-account-access").hidden = !account;
    $("admin-account-active").checked = account?.active ?? true;
    $("admin-account-form").hidden = false;
    $("admin-account-name").focus();
  }
  $("new-admin").onclick = () => openAdminForm();
  $("cancel-admin-account").onclick = closeAdminForm;
  $("admins-list").onclick = (e) => {
    const button = e.target.closest("[data-admin-id]");
    if (button) openAdminForm(admins.find((a) => a.id === button.dataset.adminId));
  };
  $("admin-account-form").onsubmit = async (e) => {
    e.preventDefault();
    const save = $("save-admin-account"),
      cancel = $("cancel-admin-account"),
      error = $("admin-account-error"),
      current = session,
      id = $("admin-account-id").value,
      password = $("admin-account-password").value,
      active = $("admin-account-active").checked;
    if (save.disabled) return;
    save.disabled = cancel.disabled = true;
    save.textContent = "Guardando…";
    error.textContent = "";
    try {
      const r = await api("saveAdmin", {
        id,
        name: $("admin-account-name").value.trim(),
        username: $("admin-account-username").value.trim(),
        password,
        active,
      });
      if (session !== current) return;
      const ownAccount = r.id === current.user.id;
      if (ownAccount && (!active || password)) {
        expireSession(active
          ? "Contraseña actualizada. Inicia sesión de nuevo."
          : "Tu acceso se desactivó.");
        return;
      }
      if (ownAccount) {
        current.user = r.admins.find((a) => a.id === r.id);
        sessionSave(current);
        $("welcome-name").textContent = "Hola, " + current.user.name.split(" ")[0] + ".";
      }
      renderAdmins(r.admins);
      closeAdminForm();
      $("new-admin").focus();
      V.toast("Acceso guardado");
    } catch (e) {
      if (session === current) error.textContent = e.message;
    } finally {
      save.disabled = cancel.disabled = false;
      save.textContent = "Guardar jefe";
    }
  };
  async function loadTeam() {
    const list = $("team-list");
    if (list.hasAttribute("aria-busy")) return;
    const current = session;
    list.setAttribute("aria-busy", "true");
    if (!teamLoaded) $("team-status").textContent = "Cargando profesionales…";
    try {
      const r = await api("team");
      if (session !== current) return;
      team = r.professionals;
      teamLoaded = true;
      renderTeam();
      setProfessionals(team);
      $("team-status").textContent = "";
    } catch (e) {
      if (session === current) $("team-status").textContent = e.message;
    } finally {
      if (session === current) list.removeAttribute("aria-busy");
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
    const current = session,
      days = [...document.querySelectorAll("[name=days]:checked")].map(
      (x) => Number(x.value),
    );
    if (!days.length) {
      $("professional-error").textContent =
        "Selecciona al menos un día de atención.";
      return;
    }
    $("save-professional").disabled = true;
    $("save-professional").textContent = "Guardando…";
    $("professional-error").textContent = "";
    try {
      const r = await api("saveProfessional", {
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
      if (session !== current) return;
      resetForm();
      if (r.professional && teamLoaded) {
        const index = team.findIndex((p) => p.id === r.professional.id);
        if (index === -1) team.push(r.professional);
        else team[index] = r.professional;
        renderTeam();
        setProfessionals(team);
      } else {
        loadTeam();
      }
      V.toast("Profesional guardado");
    } catch (e) {
      $("professional-error").textContent = e.message;
    } finally {
      $("save-professional").disabled = false;
      $("save-professional").textContent = "Guardar profesional";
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
