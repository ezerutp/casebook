// «Elegir un mensaje…»: la ventana para escoger qué mensaje del canal analizar. Se elige el día (hoy por defecto),
// el vigilante lee sus mensajes (tarda: lo hace Claude por el conector) y cada fila se analiza, se abre o se reanaliza.
const slackPick = (() => {
  const modal = $("#slack-pick-modal");
  const body = $(".pick-body", modal);
  const foot = $(".pick-foot", modal);
  const dateInput = $(".pick-date", modal);
  const onlyRequests = $(".pick-only-input", modal);
  const dayLabelFmt = new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long" });
  const hourFmt = new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" });
  $(".pick-prev", modal).innerHTML = ICONS.chevron;
  $(".pick-next", modal).innerHTML = ICONS.chevron;
  $(".pick-refresh", modal).innerHTML = ICONS.refresh;
  let day = null; // "YYYY-MM-DD" en la hora local
  let data = null; // la última respuesta de /api/slack/day
  let timer = null;
  let confirmTs = null; // la fila que pidió confirmar «Reanalizar»

  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parse = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const today = () => iso(new Date());
  // El día va en el reloj de quien mira: de las 00:00 a las 00:00 del día siguiente, en epoch.
  const range = (s) => {
    const start = parse(s);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { oldest: start.getTime() / 1000, latest: end.getTime() / 1000 };
  };

  function open() {
    foot.hidden = true;
    setDay(today());
    modal.showModal();
  }

  function setDay(value, { refresh = false } = {}) {
    day = value > today() ? today() : value;
    dateInput.value = day;
    dateInput.max = today();
    $(".pick-next", modal).disabled = day >= today();
    const diff = Math.round((parse(today()) - parse(day)) / 86400000);
    $(".pick-day-label", modal).textContent = diff === 0 ? "Hoy" : diff === 1 ? "Ayer" : dayLabelFmt.format(parse(day));
    data = null;
    confirmTs = null;
    load({ refresh, revalidate: true });
  }

  async function load({ refresh = false, revalidate = false } = {}) {
    clearTimeout(timer);
    const asked = day;
    if (!data || refresh) {
      foot.hidden = true; // un aviso de otro día o de una lectura anterior ya no aplica
      renderLoading();
    }
    let r;
    try {
      r = await action("/api/slack/day", { ...range(asked), refresh, revalidate });
    } catch {
      r = null;
    }
    if (asked !== day || !modal.open) return;
    if (!r || !r.ok) {
      const detail = r ? (await r.json().catch(() => ({}))).detail : "sin conexión con el visor";
      return renderError({ code: "other", title: "No pude leer los mensajes del día", hint: "",
        detail: typeof detail === "string" ? detail : `HTTP ${r?.status}`, at: Date.now() / 1000 });
    }
    data = await r.json();
    render();
    // Mientras lee, o mientras hay algo analizándose, se vuelve a preguntar (sin releer Slack).
    const busy = data.status === "searching" || data.messages.some((m) => ["queued", "analyzing"].includes(m.job?.status));
    if (busy) timer = setTimeout(() => load(), data.status === "searching" ? 2000 : 4000);
  }

  function renderLoading() {
    const box = document.createElement("div");
    box.className = "pick-loading";
    box.innerHTML = `<div class="pick-loading-head"><span class="run-orb" aria-hidden="true"></span><div>
        <strong>Leyendo los mensajes del día…</strong>
        <p>Los trae el conector de Slack y van apareciendo mientras llegan.</p></div></div>
      <ol class="pick-ghosts" aria-hidden="true"><li></li><li></li><li></li></ol>`;
    body.replaceChildren(box);
  }

  function renderError(error) {
    const box = document.createElement("div");
    box.className = "pick-error";
    box.append(renderSlackError(error));
    const again = Object.assign(document.createElement("button"), { className: "pick-go", textContent: "Volver a intentar" });
    again.addEventListener("click", () => load({ refresh: true }));
    box.append(again);
    body.replaceChildren(box);
  }

  function render() {
    if (data.status === "searching" && !data.messages.length) return renderLoading();
    if (data.status === "error" && !data.messages.length) return renderError(data.error);
    // Si falló al volver a leer pero hay una lista anterior, se sigue mostrando y el error queda abajo.
    if (data.status === "error") {
      foot.hidden = false;
      foot.className = "pick-foot fail";
      foot.textContent = `No pude volver a leer el día (${data.error?.title || "error"}): muestro la lista anterior.`;
    }
    const all = data.messages;
    const shown = onlyRequests.checked ? all.filter((m) => m.is_request !== false) : all;
    if (!shown.length) {
      const empty = document.createElement("div");
      empty.className = "pick-empty";
      if (!all.length) empty.textContent = "Nadie escribió en el canal ese día.";
      else {
        empty.append(`Ese día hubo ${all.length} ${all.length === 1 ? "mensaje" : "mensajes"}, pero ninguno es un pedido. `);
        const showAll = Object.assign(document.createElement("button"), { className: "link-btn", textContent: "Mostrar todos" });
        showAll.addEventListener("click", () => {
          onlyRequests.checked = false;
          render();
        });
        empty.append(showAll);
      }
      return body.replaceChildren(empty);
    }
    const list = document.createElement("ol");
    list.className = "pick-list";
    list.append(...shown.map(row));
    const parts = [list];
    if (data.status === "searching") {
      const note = document.createElement("p");
      note.className = "pick-reloading";
      const count = all.length;
      note.innerHTML = `<span class="run-orb" aria-hidden="true"></span>Leyendo el día… `
        + `${count} ${count === 1 ? "mensaje" : "mensajes"} hasta ahora`;
      parts.unshift(note);
    }
    body.replaceChildren(...parts);
  }

  function row(m) {
    const li = document.createElement("li");
    const job = m.job || {};
    const state = ["queued", "analyzing"].includes(job.status) ? "busy" : job.status === "done" ? "done" : "new";
    li.className = `pick-row ${m.is_request === false ? "is-note" : "is-request"} ${state}`;
    li.innerHTML = `<time class="pick-time"></time>
      <div class="pick-main"><div class="pick-who"><strong></strong><span class="pick-tag"></span></div>
        <p class="pick-text"></p></div>
      <div class="pick-actions"></div>`;
    $(".pick-time", li).textContent = hourFmt.format(new Date(Number(m.ts) * 1000));
    $(".pick-who strong", li).textContent = m.user_name;
    $(".pick-tag", li).textContent = m.is_request === false ? "Aviso" : "Pedido";
    if (m.files?.length) {
      const files = document.createElement("span");
      files.className = "pick-files";
      files.textContent = `${m.files.length} ${m.files.length === 1 ? "adjunto" : "adjuntos"}`;
      $(".pick-who", li).append(files);
    }
    $(".pick-text", li).textContent = m.preview || "(sin texto)";
    const actions = $(".pick-actions", li);
    if (state === "busy") {
      const busy = document.createElement("span");
      busy.className = "pick-state";
      busy.innerHTML = `<span class="run-orb" aria-hidden="true"></span>${job.status === "queued" ? "En cola…" : "Analizando…"}`;
      actions.append(busy);
      if (job.session_id) actions.append(openLink(job.session_id));
    } else if (state === "done") {
      const done = document.createElement("span");
      done.className = "pick-done";
      done.innerHTML = `${ICONS.ok}<span>Analizado</span>`;
      actions.append(done, openLink(job.session_id));
      const again = document.createElement("button");
      again.className = "link-btn pick-again";
      again.textContent = confirmTs === m.ts ? "¿Confirmas? Se vuelve a investigar" : "Reanalizar";
      again.addEventListener("click", () => {
        if (confirmTs !== m.ts) {
          confirmTs = m.ts;
          return render();
        }
        start(m, true);
      });
      actions.append(again);
    } else {
      const go = document.createElement("button");
      go.className = "pick-go";
      go.innerHTML = `${ICONS.spark}<span>${job.status === "error" || job.status === "skipped" ? "Reintentar" : "Analizar"}</span>`;
      go.addEventListener("click", () => start(m, false, go));
      actions.append(go);
    }
    return li;
  }

  function openLink(sessionId) {
    const a = document.createElement("a");
    a.className = "slack-open";
    a.href = `#/sessions/${sessionId}`;
    a.innerHTML = `<span>Ver sesión</span><span class="slack-open-arrow" aria-hidden="true">${ICONS.chevron}</span>`;
    a.addEventListener("click", () => modal.close());
    return a;
  }

  async function start(m, reanalyze, button) {
    if (button) button.disabled = true;
    confirmTs = null;
    let r;
    try {
      r = await action("/api/slack/analyze-message", { ts: m.ts, reanalyze });
    } catch {
      r = null;
    }
    const res = r ? await r.json().catch(() => ({})) : {};
    foot.hidden = false;
    foot.className = "pick-foot";
    if (!r) {
      foot.classList.add("fail");
      foot.textContent = "No se pudo empezar el análisis: sin conexión con el visor.";
      if (button) button.disabled = false;
      return;
    }
    if (!r.ok) {
      foot.classList.add("fail");
      foot.textContent = typeof res.detail === "string" ? res.detail : `No se pudo empezar el análisis (HTTP ${r.status}).`;
    } else if (res.status === "existing") {
      foot.textContent = `El mensaje de ${m.user_name} ya estaba analizado.`;
    } else if (res.status === "busy") {
      foot.textContent = `El mensaje de ${m.user_name} ya se está analizando: no se lanza otro análisis.`;
    } else {
      foot.textContent = `${reanalyze ? "Reanalizando" : "Analizando"} el mensaje de ${m.user_name}: lo puedes seguir en vivo en su sesión `
        + "y en el panel de Slack.";
    }
    slackPanel.refresh();
    load();
  }

  $(".modal-close", modal).addEventListener("click", () => modal.close());
  modal.addEventListener("close", () => clearTimeout(timer));
  modal.addEventListener("click", (e) => e.target === modal && modal.close()); // clic en el fondo
  $(".pick-prev", modal).addEventListener("click", () => {
    const d = parse(day);
    d.setDate(d.getDate() - 1);
    setDay(iso(d));
  });
  $(".pick-next", modal).addEventListener("click", () => {
    const d = parse(day);
    d.setDate(d.getDate() + 1);
    setDay(iso(d));
  });
  dateInput.addEventListener("change", () => dateInput.value && setDay(dateInput.value));
  onlyRequests.addEventListener("change", () => data && render());
  $(".pick-refresh", modal).addEventListener("click", () => setDay(day, { refresh: true }));
  return { open };
})();
