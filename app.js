(() => {
  "use strict";
  const V = window.Visionary,
    $ = (id) => document.getElementById(id),
    esc = V.escape;
  const saved = V.storage.get("cart", []);
  const state = {
    cart: Array.isArray(saved)
      ? saved.filter(
          (x) =>
            V.services.some((s) => s.id === x.id) &&
            Number.isInteger(x.qty) &&
            x.qty > 0 &&
            x.qty <= 10,
        )
      : [],
    favorites: new Set(V.storage.get("favorites", [])),
    page: 1,
    category: "all",
    step: 0,
    professional: null,
    date: V.today(),
    time: null,
    professionals: [],
    busy: false,
    name: "",
    phone: "",
    requestId: null,
  };
  let availabilityVersion = 0,
    returnFocus = null;
  const items = () =>
    state.cart.map((x) => ({
      ...x,
      service: V.services.find((s) => s.id === x.id),
    }));
  const total = () => items().reduce((n, x) => n + x.service.price * x.qty, 0);
  const duration = () =>
    items().reduce((n, x) => n + x.service.time * x.qty, 0);
  function persistCart() {
    V.storage.set("cart", state.cart);
    $("cart-count").textContent = state.cart.reduce((n, x) => n + x.qty, 0);
    $("cart-total").textContent = V.money(total());
    $("total-duration").textContent = duration() + " min de servicio";
  }
  function renderServices() {
    const q = $("search").value.toLocaleLowerCase("es").trim();
    const filtered = V.services.filter(
      (s) =>
        (state.category === "all" ||
          (state.category === "favorites"
            ? state.favorites.has(s.id)
            : s.category === state.category)) &&
        `${s.title} ${s.desc}`.toLocaleLowerCase("es").includes(q),
    );
    const pages = Math.max(1, Math.ceil(filtered.length / 6));
    state.page = Math.min(state.page, pages);
    $("service-total").textContent = filtered.length + " servicios";
    $("services-list").innerHTML =
      filtered
        .slice((state.page - 1) * 6, state.page * 6)
        .map(
          (s, i) =>
            `<article class="service-card"><img class="service-image" src="${s.image}" alt="${esc(s.title)}" width="400" height="260" loading="${i < 2 ? "eager" : "lazy"}" decoding="async">${s.popular ? '<span class="popular-badge">LOS FAVORITOS</span>' : ""}<button class="favorite-btn" data-favorite="${s.id}" aria-label="Guardar ${esc(s.title)} en favoritos" aria-pressed="${state.favorites.has(s.id)}">${state.favorites.has(s.id) ? "♥" : "♡"}</button><div class="service-copy"><h3>${esc(s.title)}</h3><p>${esc(s.desc)}</p><div class="service-bottom"><div class="service-price">${V.money(s.price)}<small>◷ ${s.time} min</small></div><button class="add-btn" data-add="${s.id}" aria-label="Añadir ${esc(s.title)}">+</button></div></div></article>`,
        )
        .join("") ||
      '<div class="empty-state"><span class="empty-symbol">♡</span><strong>No hay servicios aquí todavía</strong>Prueba otra búsqueda o guarda tus favoritos.</div>';
    $("page-indicator").textContent = state.page + " / " + pages;
    $("prev-page").disabled = state.page === 1;
    $("next-page").disabled = state.page === pages;
  }
  function resetSelection() {
    state.time = null;
    state.requestId = null;
    availabilityVersion++;
  }
  function changeQuantity(id, delta) {
    if (state.busy) return;
    let item = state.cart.find((x) => x.id === id);
    if (!item && delta > 0) {
      item = { id, qty: 0 };
      state.cart.push(item);
    }
    if (!item) return;
    item.qty = Math.min(10, item.qty + delta);
    state.cart = state.cart.filter((x) => x.qty > 0);
    resetSelection();
    persistCart();
    if (!$("drawer").hidden) {
      state.step = 0;
      renderStep();
    }
  }
  function openDrawer() {
    returnFocus = document.activeElement;
    $("drawer").hidden = false;
    $("drawer-backdrop").hidden = false;
    document.body.classList.add("is-locked");
    $("main").inert = true;
    document.querySelector(".bottom-nav").inert = true;
    renderStep();
    $("drawer-close").focus();
  }
  function closeDrawer() {
    if (state.busy) {
      V.toast("Estamos confirmando tu reserva. Espera un momento.");
      return;
    }
    $("drawer").hidden = true;
    $("drawer-backdrop").hidden = true;
    document.body.classList.remove("is-locked");
    $("main").inert = false;
    document.querySelector(".bottom-nav").inert = false;
    returnFocus?.focus();
  }
  function renderStep() {
    $("drawer-title").textContent = [
      "Mi reserva",
      "Elige tu momento",
      "Casi listo",
      "¡Ya tienes cita!",
    ][state.step];
    $("step-label").textContent = [
      "TU SELECCIÓN",
      "PROFESIONAL Y HORARIO",
      "TUS DATOS",
      "RESERVA CONFIRMADA",
    ][state.step];
    $("drawer-back").hidden = state.step === 0 || state.step === 3;
    document
      .querySelectorAll(".booking-progress span")
      .forEach((x, i) => x.classList.toggle("active", i <= state.step));
    document.querySelector(".drawer-footer").hidden = state.step === 3;
    $("next-step").textContent =
      ["Elegir profesional →", "Continuar →", "Confirmar mi reserva →"][
        state.step
      ] || "";
    $("next-step").disabled =
      state.busy ||
      !state.cart.length ||
      (state.step === 1 && (!state.professional || !state.time));
    if (state.step === 0) renderCart();
    if (state.step === 1) renderBooking();
    if (state.step === 2) renderClient();
    persistCart();
  }
  function renderCart() {
    $("cart-contents").innerHTML = state.cart.length
      ? items()
          .map(
            (x) =>
              `<article class="cart-item"><img src="${x.service.image}" alt="" width="64" height="78"><div class="cart-item-info"><h3>${esc(x.service.title)}</h3><p>${V.money(x.service.price)} · ${x.service.time} min</p><div class="quantity"><button data-quantity="${x.id}" data-delta="-1" aria-label="Reducir ${esc(x.service.title)}">−</button><span>${x.qty}</span><button data-quantity="${x.id}" data-delta="1" aria-label="Aumentar ${esc(x.service.title)}" ${x.qty >= 10 ? "disabled" : ""}>+</button><button class="remove" data-remove="${x.id}">Quitar</button></div></div></article>`,
          )
          .join("") +
        '<p class="inline-notice">Selecciona tus servicios y después elige al profesional y un horario disponible. El pago se realiza en el estudio.</p>'
      : '<div class="empty-state"><span class="empty-symbol">✂</span><strong>Tu próximo look empieza aquí</strong>Añade un servicio para reservar.</div>';
  }
  let catalogPromise;
  async function loadProfessionals() {
    if (state.professionals.length) return;
    if (!catalogPromise)
      catalogPromise = V.api("catalog")
        .then((r) => {
          state.professionals = r.professionals;
          return r;
        })
        .finally(() => {
          catalogPromise = null;
        });
    return catalogPromise;
  }
  async function renderBooking() {
    $("cart-contents").innerHTML =
      '<p class="note"><span class="loading-dot"></span> Consultando profesionales…</p>';
    try {
      await loadProfessionals();
    } catch (e) {
      if (state.step === 1) {
        $("cart-contents").innerHTML =
          `<p class="error-text">${esc(e.message)}</p><button class="button outline" id="retry-professionals">Reintentar</button>`;
        $("retry-professionals").onclick = renderBooking;
      }
      return;
    }
    if (state.step !== 1) return;
    $("cart-contents").innerHTML =
      `<h3 class="step-heading">¿Con quién te atendemos?</h3><div class="professional-list">${state.professionals.map((p) => `<button class="professional ${p.id === state.professional ? "selected" : ""}" data-professional="${esc(p.id)}" aria-pressed="${p.id === state.professional}"><span class="avatar">${esc(p.name.charAt(0))}</span><span>${esc(p.name)}</span></button>`).join("") || '<p class="note">No hay profesionales disponibles en este momento.</p>'}</div><label class="field">Elige una fecha<input type="date" id="booking-date" min="${V.today()}" value="${state.date}"></label><h3 class="step-heading">Un momento para ti</h3><div id="hours-container"><p class="note">Selecciona un profesional para ver sus horarios.</p></div>`;
    $("booking-date").onchange = (e) => {
      state.date = e.target.value;
      resetSelection();
      loadHours();
    };
    if (state.professional) loadHours();
  }
  async function loadHours() {
    const version = ++availabilityVersion;
    state.time = null;
    $("next-step").disabled = true;
    const container = $("hours-container");
    if (!container) return;
    if (!state.professional || !state.date) return;
    if (state.date < V.today()) {
      container.innerHTML =
        '<p class="error-text">Elige hoy o una fecha futura.</p>';
      return;
    }
    container.innerHTML =
      '<p class="note"><span class="loading-dot"></span> Buscando horarios disponibles…</p>';
    try {
      const r = await V.api("availability", {
        professionalId: state.professional,
        date: state.date,
        items: state.cart,
      });
      if (version !== availabilityVersion || state.step !== 1) return;
      container.innerHTML = r.slots.length
        ? `<div class="hours-grid">${r.slots.map((t) => `<button class="slot" data-time="${esc(t)}">${esc(V.timeLabel(t))}</button>`).join("")}</div><p class="note">Los horarios contemplan los ${duration()} minutos de tus servicios.</p>`
        : '<p class="inline-notice">No hay horarios disponibles para estos servicios en esta fecha. Prueba otro día o profesional.</p>';
    } catch (e) {
      if (version === availabilityVersion && state.step === 1) {
        container.innerHTML = `<p class="error-text">${esc(e.message)}</p><button class="button outline" id="retry-hours">Reintentar</button>`;
        $("retry-hours").onclick = loadHours;
      }
    }
  }
  function renderClient() {
    const p = state.professionals.find((p) => p.id === state.professional);
    $("cart-contents").innerHTML =
      `<div class="summary"><strong>Tu próxima visita</strong><p>${esc(
        items()
          .map((x) => x.service.title + (x.qty > 1 ? " × " + x.qty : ""))
          .join(", "),
      )}</p><p>${esc(p?.name)} · ${esc(V.dateLabel(state.date))}<br><strong>${esc(V.timeLabel(state.time))}</strong> · ${duration()} min</p></div><form id="client-form"><label class="field">Nombre completo<input id="client-name" name="name" autocomplete="name" minlength="2" maxlength="80" placeholder="¿Cómo te llamas?" value="${esc(state.name)}" required></label><label class="field">Teléfono / WhatsApp<input id="client-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" pattern="[+0-9 ()-]{10,20}" placeholder="300 123 4567" value="${esc(state.phone)}" required></label><p class="note">Usaremos estos datos para gestionar y confirmar tu cita. El pago se realiza en el estudio. Te recomendamos llegar 15–30 minutos antes.</p><button type="submit" hidden>Confirmar</button><p id="booking-error" class="error-text" role="alert"></p></form>`;
    $("client-name").oninput = (e) => {
      state.name = e.target.value;
      state.requestId = null;
    };
    $("client-phone").oninput = (e) => {
      state.phone = e.target.value;
      state.requestId = null;
    };
    $("client-form").onsubmit = (e) => {
      e.preventDefault();
      confirmBooking();
    };
  }
  async function confirmBooking() {
    if (state.busy || !$("client-form").reportValidity()) return;
    const name = state.name.trim(),
      phone = state.phone.replace(/\D/g, "");
    if (name.length < 2 || phone.length < 10 || phone.length > 15) {
      $("booking-error").textContent =
        "Revisa tu nombre y tu número de teléfono.";
      return;
    }
    state.busy = true;
    state.requestId ??= crypto.randomUUID();
    $("next-step").disabled = true;
    $("next-step").textContent = "Confirmando tu cita…";
    try {
      const r = await V.api("book", {
        requestId: state.requestId,
        name,
        phone,
        professionalId: state.professional,
        date: state.date,
        time: state.time,
        items: state.cart,
      });
      const p = state.professionals.find((p) => p.id === state.professional);
      const msg = `Hola, soy ${name}. Mi cita en Visionary quedó registrada.\nServicios: ${items()
        .map((x) => x.service.title + " × " + x.qty)
        .join(
          ", ",
        )}\nProfesional: ${p.name}\nFecha: ${V.dateLabel(state.date)}\nHora: ${V.timeLabel(state.time)}\nReserva: ${r.booking.id}`;
      state.step = 3;
      renderStep();
      $("cart-contents").innerHTML =
        `<div class="confirmation"><div class="success-mark">✓</div><p class="eyebrow">TU ESTILO YA TIENE FECHA</p><h3>¡Nos vemos pronto,<br>${esc(name.split(" ")[0])}!</h3><p>Tu cita con <strong>${esc(p.name)}</strong><br>${esc(V.dateLabel(state.date))}<br><strong>${esc(V.timeLabel(state.time))}</strong></p><p class="note">Reserva ${esc(r.booking.id)}</p>${r.whatsapp ? `<a class="button red" target="_blank" rel="noopener noreferrer" href="https://wa.me/${encodeURIComponent(r.whatsapp)}?text=${encodeURIComponent(msg)}">Compartir por WhatsApp ↗</a>` : ""}<br><button class="button outline" id="finish-booking">Volver al inicio</button></div>`;
      state.cart = [];
      persistCart();
      celebrate();
      $("finish-booking").onclick = () => {
        state.step = 0;
        state.professional = null;
        state.time = null;
        state.name = "";
        state.phone = "";
        state.requestId = null;
        closeDrawer();
      };
    } catch (e) {
      $("booking-error").textContent = e.message;
      if (e.code === "SLOT_TAKEN") {
        state.time = null;
        state.requestId = null;
        state.step = 1;
        renderStep();
        V.toast("Ese horario acaba de ocuparse. Elige otro.");
      }
    } finally {
      state.busy = false;
      $("next-step").disabled = state.step === 1 && !state.time;
      $("next-step").textContent =
        state.step === 1 ? "Continuar →" : "Confirmar mi reserva →";
    }
  }
  function celebrate() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const canvas = $("confetti"),
      ctx = canvas.getContext("2d");
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = innerWidth * ratio;
    canvas.height = innerHeight * ratio;
    ctx.scale(ratio, ratio);
    const pieces = Array.from({ length: 110 }, () => ({
      x: innerWidth / 2,
      y: innerHeight * 0.6,
      vx: (Math.random() - 0.5) * 17,
      vy: -Math.random() * 14 - 4,
      color: ["#c4001d", "#e5c991", "#1c1c1a", "#f36c78"][
        Math.floor(Math.random() * 4)
      ],
      r: Math.random() * 6 + 3,
      angle: Math.random() * 6,
    }));
    const start = performance.now();
    let last = start;
    function frame(now) {
      const dt = Math.min((now - last) / 16.67, 2);
      last = now;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      pieces.forEach((p) => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 0.18 * dt;
        p.angle += 0.08 * dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 0.6);
        ctx.restore();
      });
      if (now - start < 3400) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, innerWidth, innerHeight);
    }
    requestAnimationFrame(frame);
  }
  function selectView(view) {
    document.querySelectorAll("[data-view]").forEach((b) => {
      b.classList.toggle("active", b.dataset.view === view);
      b.setAttribute("aria-pressed", b.dataset.view === view);
    });
    ["services", "details", "reviews"].forEach(
      (x) => ($(x + "-view").hidden = x !== view),
    );
  }
  document.querySelector(".section-tabs").onclick = (e) => {
    const b = e.target.closest("[data-view]");
    if (b) selectView(b.dataset.view);
  };
  document.querySelector(".category-list").onclick = (e) => {
    const b = e.target.closest("[data-category]");
    if (!b) return;
    state.category = b.dataset.category;
    state.page = 1;
    document
      .querySelectorAll(".category")
      .forEach((x) => x.classList.toggle("active", x === b));
    renderServices();
  };
  $("services-list").onclick = (e) => {
    const add = e.target.closest("[data-add]"),
      fav = e.target.closest("[data-favorite]");
    if (add) {
      changeQuantity(add.dataset.add, 1);
      V.toast("Servicio añadido a tu reserva");
    }
    if (fav) {
      const id = fav.dataset.favorite;
      state.favorites.has(id)
        ? state.favorites.delete(id)
        : state.favorites.add(id);
      V.storage.set("favorites", [...state.favorites]);
      renderServices();
    }
  };
  $("search").oninput = () => {
    state.page = 1;
    renderServices();
  };
  $("prev-page").onclick = () => {
    state.page--;
    renderServices();
  };
  $("next-page").onclick = () => {
    state.page++;
    renderServices();
  };
  $("nav-favorites").onclick = () => {
    selectView("services");
    document.querySelector('[data-category="favorites"]').click();
    $("catalog").scrollIntoView({ behavior: "smooth" });
  };
  $("cart-toggle").onclick = () => {
    if (state.step === 3) state.step = 0;
    openDrawer();
  };
  $("drawer-close").onclick = closeDrawer;
  $("drawer-backdrop").onclick = closeDrawer;
  $("drawer-back").onclick = () => {
    if (!state.busy) {
      state.step = Math.max(0, state.step - 1);
      availabilityVersion++;
      renderStep();
    }
  };
  $("next-step").onclick = () => {
    if (state.busy) return;
    if (state.step === 2) {
      $("client-form").requestSubmit();
      return;
    }
    if (state.step === 1 && (!state.professional || !state.time)) return;
    if (!state.cart.length) return;
    state.step++;
    renderStep();
  };
  $("cart-contents").onclick = (e) => {
    if (state.busy) return;
    const q = e.target.closest("[data-quantity]"),
      r = e.target.closest("[data-remove]"),
      p = e.target.closest("[data-professional]"),
      t = e.target.closest("[data-time]");
    if (q) changeQuantity(q.dataset.quantity, Number(q.dataset.delta));
    if (r) {
      state.cart = state.cart.filter((x) => x.id !== r.dataset.remove);
      resetSelection();
      persistCart();
      renderStep();
    }
    if (p) {
      state.professional = p.dataset.professional;
      resetSelection();
      document.querySelectorAll(".professional").forEach((x) => {
        x.classList.toggle("selected", x === p);
        x.setAttribute("aria-pressed", x === p);
      });
      loadHours();
    }
    if (t) {
      state.time = t.dataset.time;
      state.requestId = null;
      document
        .querySelectorAll(".slot")
        .forEach((x) => x.classList.toggle("selected", x === t));
      $("next-step").disabled = false;
    }
  };
  document.addEventListener("keydown", (e) => {
    if ($("drawer").hidden) return;
    if (e.key === "Escape") closeDrawer();
    if (e.key === "Tab") {
      const focusable = [
        ...$("drawer").querySelectorAll("button:not(:disabled),input,a[href]"),
      ].filter((x) => x.getClientRects().length);
      const first = focusable[0],
        last = focusable.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  $("year").textContent = new Date().getFullYear();
  persistCart();
  renderServices();
})();
