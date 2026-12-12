// Componente compartido: el panel de Slack. Interruptor de la vigilancia (slack.watch en config.toml), estado del
// vigilante, el análisis manual del último mensaje y «Elegir un mensaje…». El análisis de cada pedido queda como una
// sesión normal.
//
// createSlackPanel({slot, onState(st)}) arma el panel en `slot` (Consola: el popover de la barra de estado).
// onState recibe el estado de /api/slack cada vez que cambia: con él la plantilla dibuja su indicador (en Consola,
// «slack: vigilando» en la barra). La sesión que se está analizando queda en store.state.analyzingSession.

let slackPanel = null;
function createSlackPanel({ slot, onState }) {
  slot.insertAdjacentHTML("beforeend", `<section class="conn-panel slack-panel" id="slack-panel" aria-labelledby="slack-title" hidden>
  <div class="conn-head">
    <span class="conn-title" id="slack-title">Slack</span>
    <span class="slack-light" id="slack-light" aria-hidden="true"></span>
    <span class="conn-when" id="slack-when"></span>
    <button class="switch" role="switch" id="slack-toggle" aria-checked="false" aria-label="Vigilar el canal de soporte"></button>
  </div>
  <div class="conn-body" id="slack-body">
    <p class="slack-status" id="slack-status" aria-live="polite"></p>
    <div id="slack-alert"></div>
    <button class="slack-latest" id="slack-latest" data-tip="Busca el último pedido del canal y lo analiza, aunque la vigilancia esté apagada.&#10;Si ya está analizado, te lleva a su sesión."><span class="btn-icon" data-icon="spark" aria-hidden="true"></span><span class="label">Analizar el último mensaje</span></button>
    <button class="slack-pick" id="slack-pick" data-tip="Elige un día y, de los mensajes de ese día, cuál analizar (o volver a analizar)."><span class="btn-icon" data-icon="clock" aria-hidden="true"></span><span>Elegir un mensaje…</span></button>
    <div class="slack-status" id="slack-manual" aria-live="polite" hidden></div>
  </div>
</section>`);
  const panel = $("#slack-panel", slot);
  fillIcons(panel);
  const toggle = $("#slack-toggle");
  let st = null;

  async function refresh() {
    try {
      const r = await api.fetch("/api/slack");
      if (!r.ok) return; // servidor de una versión anterior: el panel queda oculto
      st = await r.json();
    } catch {
      return;
    }
    render();
  }

  function render() {
    panel.hidden = false;
    onState?.(st);
    toggle.setAttribute("aria-checked", String(st.enabled));
    // Lo que antes decía el panel con la vigilancia apagada ahora lo dice el interruptor al pasar el mouse.
    toggle.dataset.tip = `Vigilancia ${st.enabled ? "activa" : "apagada"}. Nunca escribe en Slack.`;
    const status = $("#slack-status");
    status.className = "slack-status";
    // La sesión que se está analizando: la lista de sesiones la marca.
    const info = st.analyzing ? st.analyzing_info : null;
    const analyzing = info?.session_id ?? null;
    store.set("analyzingSession", analyzing); // la plantilla marca esa sesión en su lista
    runningSince = st.analyzing ? (info?.since ?? Date.now() / 1000) : null;
    if (st.analyzing) renderRunning(status, info);
    else if (!st.enabled) status.replaceChildren();
    else if (!st.listening && !st.listener_error) status.textContent = "Arrancando…";
    else {
      const how = st.listening ? "Escuchando las notificaciones" : "Sin notificaciones";
      const backup = st.backup_poll_minutes ? ` · respaldo cada ${st.backup_poll_minutes} min` : "";
      status.textContent = `${how}${backup} · ${st.today}/${st.max_per_day} análisis hoy`;
    }
    // El error, en su recuadro: título, qué hacer y el detalle plegado. Con la vigilancia apagada no se muestra.
    showAlert($("#slack-alert"), st.enabled ? st.last_error || st.listener_error : null,
      st.enabled && st.last_error ? retryPoll : null);
    status.hidden = !status.textContent.trim();
    status.dataset.tip = st.enabled && st.last_notification ? `Última notificación: ${relTime(st.last_notification * 1000)}` : "";
    $("#slack-when").textContent = st.enabled && st.last_poll ? relTime(st.last_poll * 1000) : "";
    renderManual();
    renderLight();
  }

  // Ir a la sesión de un análisis: un botón chico con flecha, el mismo en «Analizando…» y en el resultado.
  function openButton(sessionId, label = "Ver sesión") {
    const a = document.createElement("a");
    a.className = "slack-open";
    a.href = `#/sessions/${sessionId}`;
    a.innerHTML = `<span></span><span class="slack-open-arrow" aria-hidden="true">${ICONS.chevron}</span>`;
    a.firstElementChild.textContent = label;
    return a;
  }

  function renderLight() {
    const watching = !!st?.enabled;
    const analyzing = !!st?.analyzing;
    panel.classList.toggle("watching", watching);
    panel.classList.toggle("analyzing", analyzing);
    const light = $("#slack-light");
    light.dataset.tip = analyzing ? "Analizando un mensaje" : watching ? "Vigilancia activa" : "";
  }

  // «Analizando el mensaje de Ana · 1:42 · 2 en cola · Ver»: el mismo indicador que la tarjeta de la sesión.
  let runningSince = null;
  function renderRunning(status, info) {
    status.className = "slack-status slack-running";
    const orb = document.createElement("span");
    orb.className = "run-orb";
    orb.setAttribute("aria-hidden", "true");
    const what = document.createElement("span");
    what.className = "what";
    if (info?.author) {
      const who = document.createElement("strong");
      who.textContent = info.author;
      what.append(`Analizando ${info.follow_up ? "la repregunta" : "el mensaje"} de `, who);
    } else what.textContent = "Analizando un pedido";
    const clock = document.createElement("time");
    clock.className = "slack-run-clock";
    what.prepend(orb);
    const parts = [what, clock];
    if (st.queued) {
      const queue = document.createElement("span");
      queue.className = "queue";
      queue.textContent = `${st.queued} en cola`;
      parts.push(queue);
    }
    if (info?.session_id) parts.push(openButton(info.session_id));
    status.replaceChildren(...parts);
    tickRunning();
  }

  function tickRunning() {
    const clock = $("#slack-status .slack-run-clock");
    if (!clock || runningSince == null) return;
    const s = Math.max(0, Math.round(Date.now() / 1000 - runningSince));
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
  lifetime.every(tickRunning, 1000);

  // Se reconstruye solo si cambió el error, así un «Ver detalle» abierto no se cierra con cada refresco.
  function showAlert(box, err, retry) {
    if (!err) {
      box.replaceChildren();
      return;
    }
    const alert = renderSlackError(err, { retry });
    if (box.firstElementChild?.dataset.key !== alert.dataset.key) box.replaceChildren(alert);
  }

  async function retryPoll(button) {
    button.disabled = true;
    try {
      await action("/api/slack/poll-now");
    } finally {
      setTimeout(refresh, 1500);
    }
  }

  const MANUAL = {
    searching: () => "Buscando el último mensaje…",
    queued: (m) => `Analizando el mensaje de ${m.author}…`,
    done: (m) => `Listo: análisis del mensaje de ${m.author}.`,
    failed: (m) => `El análisis del mensaje de ${m.author} falló; el detalle está en la sesión.`,
    skipped: (m) => `El mensaje de ${m.author} quedó sin analizar: se alcanzó el tope del día.`,
    existing: (m) => m.job_status === "done"
      ? `El último mensaje (de ${m.author}) ya estaba analizado.`
      : `El último mensaje (de ${m.author}) ya se está analizando.`,
  };

  function renderManual() {
    const m = st.manual;
    const el = $("#slack-manual");
    const busy = m && (m.status === "searching" || m.status === "queued");
    const btn = $("#slack-latest");
    btn.disabled = !!busy;
    btn.classList.toggle("busy", !!busy);
    $(".btn-icon", btn).innerHTML = busy ? ICONS.refresh : ICONS.spark;
    $(".label", btn).textContent = !busy ? "Analizar el último mensaje"
      : m.status === "searching" ? "Buscando el mensaje…" : "Analizando…";
    // Mientras busca, el botón ya lo dice; el resultado se muestra un rato y después queda en la lista de abajo.
    if (!m || m.status === "searching" || (!busy && Date.now() / 1000 - m.at > 600)) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    if (m.status === "error") {
      // Formato viejo: el texto venía en detail.
      showAlert(el, m.error || m.detail || "No se pudo analizar.");
      return;
    }
    el.replaceChildren();
    el.className = `slack-status${m.status === "failed" ? " fail" : ""}`;
    el.textContent = (MANUAL[m.status] || (() => ""))(m);
    // Si al mismo tiempo se está analizando otra sesión, este botón es el de la anterior; si es la misma, ya está
    // el de «Analizando…» y no se repite.
    const running = st?.analyzing ? st.analyzing_info?.session_id : null;
    if (m.session_id && m.session_id !== running) {
      el.append(openButton(m.session_id, running ? "Ver sesión anterior" : "Ver sesión"));
    }
  }

  $("#slack-pick").addEventListener("click", () => slackPick.open()); // el elegidor de mensajes (slack.js)
  $("#slack-latest").addEventListener("click", async () => {
    $("#slack-latest").disabled = true;
    try {
      const r = await action("/api/slack/analyze-latest");
      if (!r.ok && r.status !== 409) {
        const body = await r.json().catch(() => ({}));
        st.manual = { status: "error", at: Date.now() / 1000, error: { code: "other", title: "No se pudo empezar el análisis",
          hint: "", detail: typeof body.detail === "string" ? body.detail : `HTTP ${r.status}`, at: Date.now() / 1000 } };
        renderManual();
        return;
      }
      await refresh();
    } finally {
      if (!st?.manual || !["searching", "queued"].includes(st.manual.status)) $("#slack-latest").disabled = false;
    }
  });

  const enableModal = $("#slack-enable-modal");
  const modalCancel = $(".modal-cancel", enableModal);
  const modalConfirm = $(".modal-confirm", enableModal);
  const modalClose = $(".modal-close", enableModal);
  const hoursInput = $("#slack-custom-hours", enableModal);
  const realtimeRadio = $('input[name="slack-lookback"][value="0"]', enableModal);
  const customRadio = $('input[name="slack-lookback"][value="custom"]', enableModal);

  function promptLookback() {
    return new Promise((resolve) => {
      const defaultMins = st?.default_lookback_minutes ?? 0;
      if (defaultMins > 0) {
        const defaultHours = Math.min(24, Math.max(1, Math.round(defaultMins / 60)));
        hoursInput.value = defaultHours;
        customRadio.checked = true;
      } else {
        realtimeRadio.checked = true;
        hoursInput.value = 1;
      }

      function onFocusHours() {
        customRadio.checked = true;
      }

      function onPresetClick(e) {
        const btn = e.target.closest(".chip-preset");
        if (!btn) return;
        hoursInput.value = btn.dataset.hours;
        customRadio.checked = true;
      }

      function cleanup() {
        modalConfirm.removeEventListener("click", onConfirm);
        modalCancel.removeEventListener("click", onCancel);
        modalClose.removeEventListener("click", onCancel);
        enableModal.removeEventListener("click", onBackdrop);
        enableModal.removeEventListener("close", onCancel);
        hoursInput.removeEventListener("focus", onFocusHours);
        hoursInput.removeEventListener("click", onFocusHours);
        enableModal.removeEventListener("click", onPresetClick);
      }

      function onConfirm() {
        cleanup();
        let minutes = 0;
        if (customRadio.checked) {
          let h = parseInt(hoursInput.value, 10);
          if (isNaN(h) || h < 1) h = 1;
          if (h > 24) h = 24;
          minutes = h * 60;
        }
        enableModal.close();
        resolve(minutes);
      }

      function onCancel() {
        cleanup();
        if (enableModal.open) enableModal.close();
        resolve(null);
      }

      function onBackdrop(e) {
        if (e.target === enableModal) onCancel();
      }

      modalConfirm.addEventListener("click", onConfirm);
      modalCancel.addEventListener("click", onCancel);
      modalClose.addEventListener("click", onCancel);
      enableModal.addEventListener("click", onBackdrop);
      enableModal.addEventListener("close", onCancel);
      hoursInput.addEventListener("focus", onFocusHours);
      hoursInput.addEventListener("click", onFocusHours);
      enableModal.addEventListener("click", onPresetClick);

      enableModal.showModal();
    });
  }

  toggle.addEventListener("click", async () => {
    const isChecked = toggle.getAttribute("aria-checked") === "true";
    if (isChecked) {
      toggle.disabled = true;
      try {
        const r = await action("/api/slack/watch/disable");
        const body = await r.json().catch(() => ({}));
        if (!r.ok) {
          $("#slack-status").className = "slack-status fail";
          $("#slack-status").textContent = typeof body.detail === "string" ? body.detail : "No se pudo cambiar.";
          $("#slack-status").hidden = false;
          return;
        }
        if (typeof settingsView !== "undefined") settingsView.onExternalChange(body, ["slack.watch"]);
        await refresh();
      } finally {
        toggle.disabled = false;
      }
    } else {
      let lookback = 0;
      if (st?.ask_lookback_on_enable !== false) {
        const chosen = await promptLookback();
        if (chosen === null) return;
        lookback = chosen;
      } else {
        lookback = st?.default_lookback_minutes ?? 0;
      }

      toggle.disabled = true;
      try {
        const r = await action("/api/slack/watch/enable", { lookback_minutes: lookback });
        const body = await r.json().catch(() => ({}));
        if (!r.ok) {
          $("#slack-status").className = "slack-status fail";
          $("#slack-status").textContent = typeof body.detail === "string" ? body.detail : "No se pudo cambiar.";
          $("#slack-status").hidden = false;
          return;
        }
        if (typeof settingsView !== "undefined") settingsView.onExternalChange(body, ["slack.watch"]);
        await refresh();
      } finally {
        toggle.disabled = false;
      }
    }
  });

  refresh();
  // Cada 10 s, y cada 2 s mientras hay algo en curso para ver el avance.
  let tick = 0;
  lifetime.every(() => {
    const busy = st && (st.analyzing || ["searching", "queued"].includes(st.manual?.status));
    if (busy || ++tick % 5 === 0) refresh();
  }, 2_000);
  return { refresh };
}
