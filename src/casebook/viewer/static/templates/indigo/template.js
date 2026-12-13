// Plantilla A · Nocturno índigo: el caso primero. Rail de íconos a la izquierda (Slack, Conexiones y Remoto abajo,
// con su punto de estado), la lista de casos agrupada por día, el caso con su progreso (Investigando → Conclusión →
// Borrador → Revisión) y su línea de tiempo, y a la derecha «Respuesta del caso» siempre a la vista.
//
// Las tarjetas las arma ui/session-cards.js; acá se ubican y se pliegan. Todo va dentro de un bloque: los template.js
// comparten el ámbito global y los nombres de Consola no pueden chocar con estos. Una IIFE y no un bloque: en un
// script clásico, una función declarada en un bloque también queda como var global (anexo B) y chocaría igual.

(() => {
  const MARKUP = `<div class="ix">
  <nav class="ix-rail" aria-label="Secciones">
    <a class="ix-logo" href="#/sessions" aria-label="casebook · casos">cb</a>
    <a class="ix-nav" href="#/sessions" data-view="sessions" data-tip="Casos" data-tip-place="right" aria-label="Casos"><span data-icon="sessions"></span><span class="ix-nav-label" aria-hidden="true">Sesiones</span></a>
    <a class="ix-nav" href="#/knowledge" data-view="knowledge" data-cap="knowledge" data-tip="Conocimiento" data-tip-place="right" aria-label="Conocimiento"><span data-icon="db"></span><span class="ix-nav-label" aria-hidden="true">Conocimiento</span></a>
    <a class="ix-nav" href="#/skills" data-view="skills" data-cap="skills" data-tip="Skills" data-tip-place="right" aria-label="Skills"><span data-icon="skills"></span><span class="ix-nav-label" aria-hidden="true">Skills</span><span class="ix-badge" id="skills-badge" hidden></span></a>
    <span class="grow"></span>
    <button class="ix-nav ix-status" id="ix-slack" data-cap="slack" aria-expanded="false" aria-controls="ix-slack-pop" data-tip-place="right" aria-label="Slack" hidden><span data-icon="slack"></span><span class="ix-dot"></span></button>
    <button class="ix-nav ix-status" id="ix-conns" data-cap="connections" aria-expanded="false" aria-controls="ix-conn-pop" data-tip-place="right" aria-label="Conexiones"><span data-icon="health"></span><span class="ix-dot"></span></button>
    <button class="ix-nav ix-status" id="ix-remote" data-cap="remote" aria-expanded="false" aria-controls="ix-remote-pop" data-tip-place="right" aria-label="Visor remoto"><span data-icon="external"></span><span class="ix-dot"></span></button>
    <a class="ix-nav" href="#/settings" data-view="settings" data-cap="settings" data-tip="Ajustes" data-tip-place="right" aria-label="Ajustes"><span data-icon="settings"></span><span class="ix-nav-label" aria-hidden="true">Ajustes</span></a>
  </nav>

  <aside class="ix-cases" aria-labelledby="ix-cases-title">
    <div class="ix-cases-head">
      <span class="ix-m-logo" aria-hidden="true">cb</span>
      <h2 id="ix-cases-title">Casos</h2>
      <span class="ix-m-status">
        <button class="ix-m-pop" data-for="ix-slack" aria-label="Slack" hidden><span data-icon="slack"></span><span class="ix-dot"></span></button>
        <button class="ix-m-pop" data-for="ix-conns" aria-label="Conexiones"><span data-icon="health"></span><span class="ix-dot"></span></button>
        <button class="ix-m-pop" data-for="ix-remote" aria-label="Visor remoto"><span data-icon="external"></span><span class="ix-dot"></span></button>
      </span>
      <button class="ix-chip-btn" id="ix-guide" data-cap="guide" data-tip="La guía recorre el visor con un caso de ejemplo (en Consola)">Guía</button>
    </div>
    <button class="ix-search" id="ix-search" aria-haspopup="dialog" aria-controls="palette"><span data-icon="os"></span><span class="ix-search-text">Buscar en todo…</span><kbd class="ix-key">⌘K</kbd></button>
    <div class="ix-seg" role="group" aria-label="Filtrar casos" data-cap="session-filter">
      <button data-filter="all">Todos</button>
      <button data-filter="card" class="ix-card-filter">Cards</button>
      <button data-filter="slack">Slack</button>
      <button data-filter="errors">Errores</button>
      <button data-filter="week" class="ix-week" aria-label="Esta semana" data-tip="Solo los de esta semana"><span data-icon="clock"></span></button>
    </div>
    <nav class="ix-list" id="ix-list" aria-label="Casos" data-cap="session-list"></nav>
    <div class="ix-cases-foot">
      <label class="ix-follow" data-tip="Cuando empieza o se retoma una sesión (tuya o de un análisis de Slack), el visor salta a ella." data-tip-place="top">
        <span>Seguir sesión activa</span><input type="checkbox" id="ix-follow" checked data-cap="follow"><span class="ix-switch" aria-hidden="true"></span>
      </label>
      <p class="ix-meta"><span class="ix-live" id="ix-live" data-cap="live" data-tip="Conexión en vivo con el servidor"></span><span id="ix-version" data-cap="version"></span></p>
    </div>
    <div class="ix-resize" id="ix-resize-cases" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Ancho de la lista de casos" data-tip="Arrastra para cambiar el ancho · doble clic: el de siempre" data-tip-place="right"></div>
  </aside>

  <main class="ix-main">
    <section class="ix-case" id="ix-case" aria-live="off"></section>
  </main>

  <aside class="ix-answer" id="ix-answer" aria-labelledby="ix-answer-title">
    <div class="ix-resize" id="ix-resize-answer" data-side="left" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Ancho de la respuesta del caso" data-tip="Arrastra para cambiar el ancho · doble clic: el de siempre" data-tip-place="left"></div>
    <div class="ix-answer-head"><h2 id="ix-answer-title">Respuesta del caso</h2>
      <button class="icon-btn ix-sheet-close" aria-label="Cerrar"><span data-icon="close"></span></button></div>
    <div class="ix-tabs" role="tablist" aria-label="Respuesta del caso">
      <button role="tab" data-tab="conclusion" aria-selected="true">Conclusión</button>
      <button role="tab" data-tab="draft" aria-selected="false">Borrador</button>
      <button role="tab" data-tab="sources" aria-selected="false">Fuentes</button>
    </div>
    <div class="ix-answer-body">
      <section class="ix-pane" data-pane="conclusion">
        <div class="ix-conclusion" id="ix-conclusion" data-cap="conclusion"><p class="ix-label"></p><p class="ix-conc-text"></p></div>
        <div class="ix-pending" id="ix-pending" hidden><p class="ix-label">Pendientes</p><ul></ul></div>
        <div class="ix-sources-mini"><p class="ix-label">Fuentes</p><ul class="ix-sources" id="ix-sources-mini"></ul></div>
      </section>
      <section class="ix-pane" data-pane="draft" hidden><p class="ix-draft-full" id="ix-draft-full"></p></section>
      <section class="ix-pane" data-pane="sources" hidden><ul class="ix-sources" id="ix-sources-all"></ul></section>
    </div>
    <div class="ix-draft" id="ix-draft">
      <p class="ix-draft-title"></p>
      <p class="ix-draft-text"></p>
      <div class="ix-draft-actions">
        <button class="primary copy-draft" data-target="jira" data-cap="copy-jira">Copiar a Jira</button>
        <button class="copy-draft" data-target="slack" data-cap="copy-slack">Slack</button>
      </div>
    </div>
  </aside>
</div>

<div class="popover ix-pop" id="ix-slack-pop" hidden></div>
<div class="popover ix-pop" id="ix-conn-pop" hidden>
  <section class="ix-panel" aria-labelledby="ix-conn-title">
    <div class="ix-panel-head"><span class="ix-panel-title" id="ix-conn-title">Conexiones</span><span class="ix-when" id="ix-conn-when"></span>
      <button class="icon-btn" id="ix-recheck" data-cap="recheck" aria-label="Revisar las conexiones ahora" data-tip="Revisar las conexiones ahora"><span data-icon="refresh"></span></button></div>
    <ul class="ix-conn-list" id="ix-conn-list"><li class="ix-empty">Sin chequeos todavía.</li></ul>
  </section>
</div>
<div class="popover ix-pop" id="ix-remote-pop" hidden>
  <section class="ix-panel" aria-labelledby="ix-remote-title">
    <div class="ix-panel-head"><span class="ix-panel-title" id="ix-remote-title">Acceso remoto</span><span class="ix-when" id="ix-remote-when"></span></div>
    <p class="ix-remote-status" id="ix-remote-status" aria-live="polite"></p>
    <p class="ix-remote-link" id="ix-remote-link" hidden><code></code></p>
    <p class="ix-remote-warn" id="ix-remote-warn" hidden></p>
    <div class="ix-remote-actions">
      <button class="primary" id="ix-remote-copy" hidden>Copiar link</button>
      <button class="danger" id="ix-remote-stop" hidden>Apagar</button>
      <button class="primary" id="ix-remote-start" hidden>Encender</button>
    </div>
  </section>
</div>`;

  // --- estado de la plantilla (lo de la sesión vive en el núcleo) ---------------------------------------------
  const S = () => store.state;
  const ui = {
    root: null,
    filter: "all",       // filtro de la línea de tiempo: all, os, cw, db, note, mine, err
    hideEmpty: true,     // «Ocultar vacías»: filtros sin nada (así lo trae el diseño)
    open: null,          // la consulta desplegada (las demás quedan en una línea)
    tab: "conclusion",   // pestaña de «Respuesta del caso»
    health: null,
    remote: null,
    slack: null,
    palette: null,
    modal: null,
  };

  // Mobile (debajo de 760 px): tres pantallas que salen de la dirección, como en Consola. #/sessions es Casos,
  // #/sessions/<id> el caso y #/sessions/<id>/<clave> la consulta; así el «atrás» del teléfono vuelve un paso.
  const mobileQuery = window.matchMedia("(max-width: 760px)");
  const isMobile = () => mobileQuery.matches;
  const screen = () => ui.root?.querySelector(".ix")?.dataset.mscreen;

  const currentSession = () => S().sessions.find((x) => x.id === S().current) || null;
  const currentView = () => router.current().view;
  const origin = (s) => selectors.sessionOrigin(s, S().meta.card_prefix);
  const running = (s) => s.id === S().analyzingSession || (s.id === S().current && model.totals(S().session).running > 0);

  // --- lista de casos ------------------------------------------------------------------------------------------

  // Hasta qué paso llegó una sesión abierta (0 Investigando … 3 Revisión). De la abierta en el visor se sabe todo; de
  // las otras, solo el loop.
  function reachedOf(entry) {
    const loop = entry.loop;
    if (loop && ["reviewing", "pending", "stopping"].includes(loop.status)) return 3;
    if (entry.id !== S().current) return null;
    const s = S().session;
    if (s.draft) return 2;
    const conc = model.conclusion(s);
    return conc && (conc.kind === "provisional" || conc.kind === "final") ? 1 : 0;
  }
  const STEPS = ["Investigando", "Conclusión", "Borrador", "Revisión"];

  // Los cuatro pasos con su estado: hecho, en curso, por venir, omitido o parcial. Una sesión cerrada (loop completed o
  // stopped) no queda a la mitad: lo que no se hizo pasa a omitido y `end` dice cómo cerró (Cerrado o Detenido) y dónde.
  function progressOf(entry) {
    const loop = entry?.loop;
    if (!loop || !["completed", "stopped"].includes(loop.status)) {
      const reached = entry && reachedOf(entry);
      if (reached == null) return null;
      return { reached, end: null,
        steps: STEPS.map((label, i) => ({ label, state: i < reached ? "done" : i === reached ? "now" : "todo" })) };
    }
    const s = entry.id === S().current ? S().session : null;
    const conc = s && model.conclusion(s);
    // session_finish exige una conclusión; un loop detenido antes (un análisis interrumpido) puede no tenerla.
    const concluded = loop.status === "completed" || loop.current > 0 || ["provisional", "final"].includes(conc?.kind);
    const drafted = !!entry.drafted || !!s?.draft;
    const loopOff = loop.status === "completed" && !loop.current;
    const review = !loop.current ? { state: "skip", detail: loopOff ? "loop desactivado" : "omitida" }
      : loop.status === "completed" ? { state: "done", detail: `${loop.completed}/${loop.maximum}` }
      : { state: "partial", detail: `${loop.completed} de ${loop.maximum}` };
    const steps = [
      { label: STEPS[0], state: "done" },
      concluded ? { label: STEPS[1], state: "done" } : { label: STEPS[1], state: "skip", detail: "omitida" },
      drafted ? { label: STEPS[2], state: "done" } : { label: STEPS[2], state: "skip", detail: "omitido" },
      { label: STEPS[3], ...review },
    ];
    const last = steps.findLastIndex((x) => x.state !== "skip");
    const done = steps.filter((x) => x.state === "done").length;
    const skipped = steps.filter((x) => x.state === "skip");
    const stopped = loop.status === "stopped";
    const where = stopped && review.state === "partial" ? `en Revisión · ${loop.completed}/${loop.maximum}`
      : done === 4 ? "completo" : last === 2 && !stopped ? "con borrador" : `en ${steps[last].label}`;
    const why = skipped.length
      ? `${skipped.length === 1 ? "Omitida" : "Omitidos"}: ${skipped.map((x) => x.label).join(" · ")}${loopOff ? " (loop desactivado)" : ""}`
      : stopped ? loop.reason || "" : "";
    return { reached: last, steps, done,
      end: { state: stopped ? "stop" : "end", label: stopped ? "Detenido" : "Cerrado", detail: where, why, reason: loop.reason || "" } };
  }

  // En curso / Revisión / Cerrado / Con errores; en la abierta, también Borrador listo.
  function caseState(s) {
    const loop = s.loop?.status;
    if (running(s)) return { label: "En curso", tone: "run" };
    if (["reviewing", "pending", "stopping"].includes(loop)) return { label: "Revisión", tone: "warn" };
    const closed = loop === "stopped" ? { label: "Detenido", tone: "muted" } : loop === "completed" ? { label: "Cerrado", tone: "muted" } : null;
    if (closed && s.loop.current) return closed;
    if (s.errors) return { label: "Con errores", tone: "fail" };
    if (closed) return closed;
    if (s.id === S().current && S().session.draft) return { label: "Borrador listo", tone: "ok" };
    return null;
  }

  function dayLabel(ts) {
    const d = new Date(ts);
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return "Hoy";
    if (d.toDateString() === yesterday.toDateString()) return "Ayer";
    return dayFmt.format(d);
  }

  function visible(s) {
    const f = S().sessionFilter;
    return selectors.sessionVisible(s, f, S().meta.card_prefix);
  }

  function setFilter(key) {
    const f = { ...S().sessionFilter };
    if (key === "week") f.week = !f.week;
    else if (key === "errors") f.errors = !f.errors;
    else f.origin = key;
    store.set("sessionFilter", f);
    prefs.saveSessionFilter(f);
    renderList();
  }

  function renderList() {
    const list = $("#ix-list");
    if (!list) return;
    selectors.sortSessions(S().sessions);
    const f = S().sessionFilter;
    document.querySelectorAll(".ix-seg button").forEach((b) => {
      const k = b.dataset.filter;
      const on = k === "week" ? f.week : k === "errors" ? f.errors : f.origin === k;
      b.setAttribute("aria-pressed", String(!!on));
    });
    const shown = S().sessions.filter(visible);
    const parts = [];
    let day = null;
    for (const s of shown) {
      const label = dayLabel(s.last_event_at || s.created_at);
      if (label !== day) {
        day = label;
        parts.push(Object.assign(document.createElement("p"), { className: "ix-day", textContent: label }));
      }
      const a = document.createElement("a");
      a.className = "ix-case-item";
      a.href = `#/sessions/${s.id}`;
      if (s.id === S().current) a.setAttribute("aria-current", "page");
      if (s.id === S().analyzingSession) a.classList.add("analyzing");
      a.innerHTML = `<span class="ix-ci-top"><span class="ix-ci-card"></span><span class="ix-pill"></span></span>
        <span class="ix-ci-name"></span><span class="ix-ci-sub"></span><span class="ix-ci-bar" aria-hidden="true"><i></i><i></i><i></i><i></i></span>`;
      const top = s.card || (s.slack ? "#slack" : `#${s.id}`);
      $(".ix-ci-card", a).textContent = top;
      const st = caseState(s);
      const pill = $(".ix-pill", a);
      pill.hidden = !st;
      if (st) {
        pill.textContent = st.label;
        pill.dataset.tone = st.tone;
      }
      $(".ix-ci-name", a).textContent = s.name !== top ? s.name : "";
      const kind = origin(s) === "slack" ? "Slack · " : "";
      $(".ix-ci-sub", a).textContent = `${kind}${s.events} ${s.events === 1 ? "evento" : "eventos"} · ${relTime(s.last_event_at || s.created_at)}`;
      const progress = progressOf(s);
      const bar = $(".ix-ci-bar", a);
      bar.hidden = !progress;
      if (progress) [...bar.children].forEach((seg, i) => (seg.dataset.state = progress.steps[i].state));
      parts.push(a);
    }
    if (!shown.length) parts.push(Object.assign(document.createElement("p"), { className: "ix-empty",
      textContent: S().sessions.length ? "Ningún caso coincide." : "Todavía no hay casos. Pídele a Claude que investigue uno." }));
    list.replaceChildren(...parts);
  }

  // --- el caso: cabecera, progreso, filtros y línea de tiempo --------------------------------------------------

  const FILTERS = [
    { kind: "all", label: "Todo" },
    { kind: "os", label: "OpenSearch", svc: "os" },
    { kind: "db", label: "MySQL", svc: "db" },
    { kind: "cw", label: "CloudWatch", svc: "cw" },
    { kind: "slack", label: "Slack", svc: "slack", optional: true },
    { kind: "note", label: "Notas", svc: "note" },
    { kind: "mine", label: "Tuyas", cap: "mine" },
    { kind: "err", label: "Errores", svc: "fail" },
  ];

  function matches(el, kind) {
    if (kind === "all") return true;
    if (kind === "mine") return el.dataset.origin === "manual" || el.dataset.pinned === "1";
    if (kind === "err") return el.dataset.error === "1";
    return el.dataset.kind === kind;
  }

  function sessionShown(id) {
    sessionCards.reset();
    draftHistory.close();
    ui.open = null;
    ui.filter = "all";
    const box = $("#ix-case");
    const session = currentSession();
    renderList();
    syncTitle();
    if (!session) {
      box.innerHTML = `<p class="ix-empty ix-none"></p>`;
      $(".ix-none", box).textContent = S().sessions.length
        ? "Elige un caso de la lista, o búscalo con ⌘K."
        : "Todavía no hay sesiones. Pídele a Claude que investigue un caso y aquí verás sus consultas y hallazgos.";
      renderAnswer();
      return;
    }
    box.innerHTML = `<nav class="ix-m-nav"><a class="ix-m-back" href="#/sessions"><span data-icon="chevron"></span><span class="ix-m-back-label">Casos</span></a></nav>
      <header class="ix-head">
        <div class="ix-head-main">
          <h1><span class="ix-title"></span><span class="ix-pill ix-state"></span></h1>
          <p class="ix-sub"></p>
        </div>
        <div class="ix-head-actions">
          <div class="ix-loop" data-cap="loop"></div>
          <button class="ix-btn" id="ix-new" data-cap="manual-new" data-tip="Correr una consulta tuya en esta sesión (el agente la ve)">+ Consulta</button>
          <button class="ix-btn" id="ix-copy-md" data-tip="Copiar la investigación en Markdown">Copiar .md</button>
        </div>
      </header>
      <ol class="ix-progress" aria-label="Progreso del caso"></ol>
      <p class="ix-progress-note"></p>
      <section class="ix-m-answer" aria-label="Respuesta del caso">
        <button class="ix-ma-head"><span class="ix-ma-label"></span><span class="ix-ma-count"></span><span data-icon="chevron"></span></button>
        <p class="ix-ma-text"></p>
        <div class="ix-ma-actions">
          <button class="primary copy-draft" data-target="jira"><span data-icon="copy"></span>Copiar a Jira</button>
          <button class="copy-draft" data-target="slack"><span data-icon="slack"></span>Slack</button>
        </div>
      </section>
      <div class="ix-filters" role="group" aria-label="Filtrar la línea de tiempo"></div>
      <ol class="ix-timeline" id="ix-timeline" aria-label="Línea de tiempo"></ol>
      <p class="ix-empty" id="ix-filtered-empty" hidden>Nada con este filtro.</p>
      <div class="ix-m-actions"><button class="primary ix-m-new"><span data-icon="plus"></span>Consulta</button></div>`;
    fillIcons(box);
    $(".ix-m-new", box).addEventListener("click", () => casebook.ui.manualEditor?.openNew());
    $(".ix-ma-head", box).addEventListener("click", () => openSheet(true));
    box.querySelectorAll(".ix-m-answer .copy-draft").forEach((b) => b.addEventListener("click", copyAnswer));
    setScreen();
    $("#ix-new").addEventListener("click", () => casebook.ui.manualEditor?.openNew());
    $("#ix-copy-md").addEventListener("click", async (e) => {
      await navigator.clipboard.writeText(await actions.exportMarkdown(id));
      flash(e.currentTarget, "Copiado");
    });
    renderHead();
  }

  function renderHead() {
    const session = currentSession();
    const box = $("#ix-case");
    if (!session || !$(".ix-head", box)) return;
    const s = S().session;
    const t = model.totals(s);
    $(".ix-title", box).textContent = session.card || session.name;
    const st = caseState(session);
    const pill = $(".ix-state", box);
    pill.hidden = !st;
    if (st) {
      pill.textContent = st.label;
      pill.dataset.tone = st.tone;
    }
    const parts = [];
    if (session.card && session.name !== session.card) parts.push(session.name);
    parts.push(dateFmt.format(new Date(session.created_at)));
    parts.push(`${t.total} ${t.total === 1 ? "consulta" : "consultas"}`);
    if (t.bad) parts.push(`${t.bad} con error`);
    if (s.waiting) parts.push(`${s.waiting} esperando aprobación`);
    $(".ix-sub", box).textContent = parts.join(" · ");
    renderProgress();
    renderLoop();
    renderFilters();
  }

  const MARKS = {
    skip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M8 12h8"/></svg>',
    end: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m6.5 12.5 3.5 3.5L17.5 8.5"/></svg>',
    stop: '<svg viewBox="0 0 24 24"><rect x="7.5" y="7.5" width="9" height="9" rx="1.5" fill="currentColor"/></svg>',
  };
  const mark = (state, i) => state === "done" ? ICONS.ok : state === "partial" ? "½" : MARKS[state] || String(i + 1);

  // Investigando → Conclusión → Borrador → Revisión, y al cerrar el nodo final (Cerrado o Detenido).
  function renderProgress() {
    const box = $(".ix-progress");
    if (!box) return;
    const progress = progressOf(currentSession());
    box.hidden = !progress;
    const note = $(".ix-progress-note");
    if (note) note.hidden = !progress;
    if (!progress) return;
    const { reached, steps, end } = progress;
    if (note && end) {
      note.innerHTML = `<span class="ix-pn-steps"><span class="ix-pn-end" data-state="${end.state}"></span><b></b><span></span></span>
        <span class="ix-pn-count"></span><span class="ix-pn-why"></span>`;
      $(".ix-pn-end", note).innerHTML = MARKS[end.state];
      $(".ix-pn-steps b", note).textContent = end.label;
      $(".ix-pn-steps > span:last-child", note).textContent = end.detail;
      $(".ix-pn-count", note).textContent = end.state === "stop" && steps[3].state === "partial" ? steps[3].detail : `${progress.done} de 4`;
      $(".ix-pn-why", note).textContent = end.why;
      $(".ix-pn-why", note).hidden = !end.why;
    } else if (note) {
      const from = reached > 0 ? `${ICONS.ok}<span></span> → ` : "";
      note.innerHTML = `<span class="ix-pn-steps">${from}<b></b></span><span class="ix-pn-count"></span>`;
      if (reached > 0) $(".ix-pn-steps span", note).textContent = STEPS[reached - 1];
      $(".ix-pn-steps b", note).textContent = STEPS[reached];
      $(".ix-pn-count", note).textContent = `paso ${reached + 1} de 4`;
    }
    const item = (state, label, detail, i) => {
      const li = document.createElement("li");
      li.dataset.state = state;
      li.innerHTML = `<span class="ix-step-mark" aria-hidden="true"></span><span class="ix-step-label"></span>`;
      $(".ix-step-mark", li).innerHTML = mark(state, i);
      $(".ix-step-label", li).textContent = label;
      if (detail) li.append(Object.assign(document.createElement("span"), { className: "ix-step-detail", textContent: detail }));
      return li;
    };
    const items = steps.map((st, i) => {
      const li = item(st.state, st.label, st.detail, i);
      if (!end && st.state === "now") li.setAttribute("aria-current", "step");
      return li;
    });
    if (end) {
      const li = item(end.state, end.label, end.detail);
      li.classList.add("ix-step-end");
      li.setAttribute("aria-current", "step");
      if (end.reason) li.title = end.reason;
      items.push(li);
    }
    box.replaceChildren(...items);
  }

  // El loop de revisión: activarlo o apagarlo para esta investigación (la misma regla que Consola).
  function renderLoop() {
    const box = $(".ix-loop");
    const session = currentSession();
    if (!box || !session) return;
    const st = session.loop;
    if (!st) {
      box.replaceChildren();
      return;
    }
    const terminal = ["completed", "stopped"].includes(st.status);
    const progress = st.current ? `${terminal ? st.completed : st.current}/${st.maximum}` : "";
    const neverRan = terminal && !st.current;
    const label = st.status === "stopping" ? `${progress} · Deteniendo…`
      : neverRan ? "Desactivado"
      : terminal ? `${progress} · ${st.status === "stopped" ? "Detenido" : st.completed < st.maximum ? "Finalizado" : "Completado"}`
      : st.status === "initial" ? (st.enabled ? "Activado" : "Desactivado") : progress;
    const help = st.reason || (st.status === "initial"
      ? `Hasta ${st.maximum} revisiones adicionales al finalizar. Consume más tokens. Apagarlo no interrumpe la investigación inicial.`
      : "Revisiones adicionales, no consultas. Apagarlo solicita detenerse en el próximo punto de control.");
    if (!$(".ix-loop-pill", box)) box.innerHTML = `<span class="ix-loop-pill"><span>Loop</span><span class="ix-loop-state" aria-live="polite"></span>
      <button class="switch" role="switch" aria-label="Loop para esta investigación"></button></span>`;
    const toggle = $("button", box);
    $(".ix-loop-pill", box).classList.toggle("enabled", st.enabled);
    $(".ix-loop-pill", box).dataset.tip = help;
    $(".ix-loop-state", box).textContent = label.replace(/^ · /, "");
    toggle.setAttribute("aria-checked", String(st.enabled));
    toggle.setAttribute("aria-label", `Loop para esta investigación. ${label}. ${help}`);
    toggle.disabled = terminal || box.dataset.busy === "1";
    toggle.onclick = async () => {
      box.dataset.busy = "1";
      toggle.disabled = true;
      try {
        const r = await actions.loop(session.id, !st.enabled, st.revision);
        const result = await r.json();
        if (!r.ok) throw new Error(result.detail || "No se pudo cambiar el loop");
        if ((session.loop?.revision ?? -1) <= result.revision) session.loop = result;
      } catch (error) {
        await session_.loadSessions();
        notice("Loop", error.message, "fail");
      }
      box.dataset.busy = "0";
      renderLoop();
    };
  }
  const session_ = session; // el núcleo (core/session.js): «session» es también el nombre de la sesión abierta

  function renderFilters() {
    const box = $(".ix-filters");
    const timeline = $("#ix-timeline");
    if (!box || !timeline) return;
    const items = [...timeline.children];
    const buttons = FILTERS.map((f) => {
      const n = f.kind === "all" ? items.length : items.filter((el) => matches(el, f.kind)).length;
      if (f.optional && !n) return null;
      // «Todo» y «Tuyas» siempre: «Tuyas» es la entrada a las consultas propias y fijadas, aunque aún no haya.
      if (ui.hideEmpty && !n && f.kind !== "all" && f.kind !== "mine" && f.kind !== ui.filter) return null;
      const b = document.createElement("button");
      b.className = "ix-filter";
      b.dataset.kind = f.kind;
      if (f.cap) b.dataset.cap = f.cap;
      b.setAttribute("aria-pressed", String(ui.filter === f.kind));
      b.innerHTML = `<span></span>${f.svc ? `<span class="ix-fdot" data-svc="${f.svc}" aria-hidden="true"></span>` : ""}`;
      b.firstChild.textContent = f.kind === "all" ? f.label : `${f.label} · ${n}`;
      b.addEventListener("click", () => {
        ui.filter = f.kind;
        applyFilter();
      });
      return b;
    }).filter(Boolean);
    const hide = document.createElement("button");
    hide.className = "ix-hide-empty";
    hide.setAttribute("aria-pressed", String(ui.hideEmpty));
    hide.textContent = ui.hideEmpty ? "Ocultar vacías ✓" : "Ocultar vacías";
    hide.addEventListener("click", () => {
      ui.hideEmpty = !ui.hideEmpty;
      renderFilters();
    });
    box.replaceChildren(...buttons, Object.assign(document.createElement("span"), { className: "grow" }), hide);
  }

  function applyFilter() {
    const timeline = $("#ix-timeline");
    if (!timeline) return;
    let shown = 0;
    for (const el of timeline.children) {
      el.hidden = !matches(el, ui.filter);
      if (!el.hidden) shown += 1;
    }
    $("#ix-filtered-empty").hidden = !timeline.children.length || shown > 0;
    renderFilters();
  }

  // Una consulta se ve en una línea; la elegida, entera (el detalle se abre en el lugar). En el celular el caso las
  // muestra todas plegadas y la elegida se ve en su propia pantalla.
  function fold(el) {
    if (!el.classList.contains("query")) return;
    const open = el.dataset.key === ui.open && (!isMobile() || screen() === "query");
    el.classList.toggle("folded", !open);
    el.setAttribute("aria-expanded", String(open));
  }

  function place(el, ev, live) {
    const timeline = $("#ix-timeline");
    if (!timeline) return;
    if (el.classList.contains("query")) {
      el.tabIndex = 0;
      // Clic en la línea de una consulta plegada: se despliega (los botones de adentro hacen lo suyo).
      el.addEventListener("click", (e) => {
        if (!el.classList.contains("folded") || e.target.closest("button, a, input")) return;
        openQuery(el.dataset.key);
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && el.classList.contains("folded") && e.target === el) openQuery(el.dataset.key);
      });
    }
    if (el.classList.contains("slack")) el.dataset.kind = "slack";
    timeline.prepend(el);
    if (live && el.classList.contains("query") && ui.open == null) ui.open = el.dataset.key;
    fold(el);
    if (live) {
      el.hidden = !matches(el, ui.filter);
      renderFilters();
    }
  }

  function openQuery(key) {
    if (isMobile()) router.go({ session: S().current, card: key });
    else focusCard(key);
  }

  // Ir a una tarjeta: se despliega (si es consulta), se elige en la dirección y se trae a la vista.
  function focusCard(key) {
    if (!key) return;
    const el = sessionCards.cards.get(key)?.el || $(`#ix-timeline > [data-key="${CSS.escape(key)}"]`);
    if (!el) return;
    if (ui.filter !== "all" && !matches(el, ui.filter)) {
      ui.filter = "all";
      applyFilter();
    }
    if (el.classList.contains("query")) {
      ui.open = key;
      document.querySelectorAll("#ix-timeline > .query").forEach(fold);
    }
    document.querySelectorAll("#ix-timeline > .selected").forEach((x) => x.classList.remove("selected"));
    el.classList.add("selected");
    store.set("selected", key);
    if (S().current != null) router.replace({ session: S().current, card: key });
    if (isMobile() && screen() === "query") $(".ix-main").scrollTop = 0;
    else el.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  // --- respuesta del caso ----------------------------------------------------------------------------------------

  // Los pendientes, del texto de la conclusión: casillas «- [ ]» / «- [x]» o la lista que sigue a «Pendientes».
  function pendingOf(text) {
    const items = [];
    let inPending = false;
    for (const line of (text || "").split("\n")) {
      const box = /^\s*[-*]\s*\[( |x|X)\]\s+(.+)$/.exec(line);
      if (box) {
        items.push({ done: box[1] !== " ", text: box[2].trim() });
        continue;
      }
      if (/^\s*(#+\s*)?\**pendientes\**\s*:?\s*$/i.test(line)) {
        inPending = true;
        continue;
      }
      const bullet = /^\s*[-*•]\s+(.+)$/.exec(line);
      if (inPending && bullet) items.push({ done: false, text: bullet[1].trim() });
      else if (inPending && line.trim()) inPending = false;
    }
    return items;
  }

  function sourcesList(box, limit) {
    const sources = [...S().session.sources.values()].sort((a, b) => b.total - a.total);
    const shown = limit ? sources.slice(0, limit) : sources;
    box.replaceChildren(...shown.map((src) => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="ix-fdot" aria-hidden="true"></span><span class="ix-src-name"></span><span class="ix-src-n"></span>`;
      $(".ix-fdot", li).dataset.svc = src.svc;
      $(".ix-src-name", li).textContent = src.name;
      $(".ix-src-n", li).textContent = src.errors ? `${src.total} · ${src.errors} err` : String(src.total);
      return li;
    }));
    if (!shown.length) box.innerHTML = `<li class="ix-empty">Todavía sin fuentes.</li>`;
  }

  // La conclusión de A: la nota de cierre (session_finish) o, mientras no la haya, la última nota. El borrador tiene
  // su propia caja abajo (model.conclusion cae en él cuando no hay cierre).
  function answerOf(s) {
    const conc = model.conclusion(s);
    if (conc && (conc.kind === "provisional" || conc.kind === "final")) return conc;
    const note = s.notes.at(-1);
    return note ? { key: note.key, kind: "note", text: note.text } : null;
  }

  function renderAnswer() {
    const s = S().session;
    const session = currentSession();
    const conc = session ? answerOf(s) : null;
    const box = $("#ix-conclusion");
    box.dataset.kind = conc?.kind || "none";
    box.dataset.key = conc?.key || "";
    $(".ix-label", box).textContent = !conc ? "Sin conclusión"
      : conc.kind === "provisional" ? "Conclusión provisional" : conc.kind === "final" ? "Conclusión" : "Última nota";
    const text = $(".ix-conc-text", box);
    if (conc) sessionCards.linkQueries(text, conc.text.replace(/\n*(#+\s*)?\**pendientes\**[\s\S]*$/i, "").trim() || conc.text);
    else text.textContent = session ? "Cuando Claude cierre la investigación, su conclusión queda acá." : "";
    const pending = conc ? pendingOf(conc.text) : [];
    $("#ix-pending").hidden = !pending.length;
    $("#ix-pending ul").replaceChildren(...pending.map((p) => {
      const li = document.createElement("li");
      li.dataset.done = String(p.done);
      li.innerHTML = `<span class="ix-check" aria-hidden="true"></span><span></span>`;
      li.lastChild.textContent = p.text;
      li.setAttribute("aria-label", `${p.done ? "Hecho" : "Pendiente"}: ${p.text}`);
      return li;
    }));
    sourcesList($("#ix-sources-mini"), 6);
    sourcesList($("#ix-sources-all"));
    const draft = s.draft;
    const d = $("#ix-draft");
    d.hidden = !session;
    $(".ix-draft-title", d).textContent = draft ? `Borrador para ${draft.card}` : "Sin borrador todavía";
    $(".ix-draft-text", d).textContent = draft ? draft.text : conc ? "Sin borrador, los botones copian la conclusión." : "";
    d.querySelectorAll(".copy-draft").forEach((b) => (b.disabled = !draft && !conc));
    $("#ix-draft-full").textContent = draft ? draft.text : "Todavía no hay borrador.";
    const m = $(".ix-m-answer");
    if (m) {
      m.hidden = !conc && !draft;
      $(".ix-ma-label", m).textContent = conc ? $(".ix-label", box).textContent : "Borrador";
      const counts = [];
      if (pending.length) counts.push(`${pending.filter((p) => !p.done).length} pendientes`);
      counts.push(`${s.sources.size} ${s.sources.size === 1 ? "fuente" : "fuentes"}`);
      $(".ix-ma-count", m).textContent = counts.join(" · ");
      const shown = conc ? conc.text.replace(/\n*(#+\s*)?\**pendientes\**[\s\S]*$/i, "").trim() || conc.text : draft?.text || "";
      $(".ix-ma-text", m).textContent = shown;
    }
  }

  function copyAnswer(e) {
    const s = S().session;
    const text = s.draft?.text || answerOf(s)?.text;
    if (text) copyDraft(e.currentTarget, text);
  }

  // En el celular la respuesta entera (pestañas, pendientes, fuentes, borrador) se abre como hoja sobre el caso.
  function openSheet(open) {
    ui.root.querySelector(".ix").dataset.sheet = open ? "answer" : "";
  }

  function setTab(tab) {
    ui.tab = tab;
    document.querySelectorAll(".ix-tabs [role=tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
    document.querySelectorAll(".ix-pane").forEach((p) => (p.hidden = p.dataset.pane !== tab));
  }

  // --- conexiones y remoto (popovers del rail) -------------------------------------------------------------------

  const RANK = { ok: 0, warn: 1, fail: 2, unknown: 1 };
  const connName = (check) => (S().meta.systems || []).find((x) => x.check === check)?.short || check;

  function renderHealth(h) {
    ui.health = h;
    store.set("health", h);
    const worst = new Map();
    for (const c of h?.checks || []) {
      const prev = worst.get(c.name);
      if (!prev) worst.set(c.name, { ...c, details: [c.detail] });
      else {
        prev.details.push(c.detail);
        if (RANK[c.status] > RANK[prev.status]) Object.assign(prev, { status: c.status, detail: c.detail });
      }
    }
    for (const { check: name } of S().meta.systems || []) {
      if (!worst.has(name)) worst.set(name, { name, status: "unknown", details: ["Sin chequear todavía."] });
    }
    const items = [...worst.values()];
    const words = { ok: "ok", warn: "aviso", fail: "falla", unknown: "sin chequear" };
    $("#ix-conn-list").replaceChildren(...(items.length ? items.map((c) => {
      const li = document.createElement("li");
      li.dataset.status = c.status;
      li.innerHTML = `<span class="ix-cicon" aria-hidden="true"></span><span class="ix-cname"></span><span class="ix-cstate"></span><span class="ix-cdetail"></span>`;
      $(".ix-cicon", li).innerHTML = ICONS[c.status] || ICONS.unknown;
      $(".ix-cname", li).textContent = connName(c.name);
      $(".ix-cstate", li).textContent = words[c.status] || c.status;
      $(".ix-cdetail", li).textContent = c.details.filter(Boolean).join("\n");
      return li;
    }) : [Object.assign(document.createElement("li"), { className: "ix-empty", textContent: "Sin chequeos todavía." })]));
    const fail = items.filter((c) => c.status === "fail").length;
    const warn = items.filter((c) => c.status === "warn" || c.status === "unknown").length;
    const btn = $("#ix-conns");
    btn.dataset.state = !items.length ? "unknown" : fail ? "fail" : warn ? "warn" : "ok";
    btn.dataset.tip = !items.length ? "Conexiones sin revisar" : fail ? `Conexiones: ${fail} con falla` : warn ? `Conexiones: ${warn} con aviso` : "Conexiones ok";
    $("#ix-conn-when").textContent = h ? `revisado ${relTime(h.ts)}` : "";
    syncStatus();
    if (typeof settingsView !== "undefined" && settingsView) settingsView.onHealth(h);
  }

  let rechecking = null;
  function recheckHealth() {
    if (rechecking) return rechecking;
    const btn = $("#ix-recheck");
    btn.disabled = true;
    btn.classList.add("spinning");
    $("#ix-conn-when").textContent = "revisando…";
    rechecking = (async () => {
      try {
        const r = await actions.recheckHealth();
        if (r.ok) renderHealth(await r.json());
        else $("#ix-conn-when").textContent = `falló (HTTP ${r.status})`;
      } catch (err) {
        $("#ix-conn-when").textContent = "falló: el visor no respondió";
      } finally {
        btn.disabled = false;
        btn.classList.remove("spinning");
        rechecking = null;
      }
    })();
    return rechecking;
  }

  let remoteBusy = false; // encendiendo: un refresco a mitad de camino no pisa el «Encendiendo…» ni el error

  async function refreshRemote() {
    if (remoteBusy) return;
    const fresh = await actions.remote(S().current);
    if (remoteBusy) return;
    ui.remote = fresh && !fresh.active && !fresh.error && ui.remote?.error ? { ...fresh, error: ui.remote.error } : fresh;
    renderRemote();
  }

  function renderRemote() {
    const st = ui.remote;
    const btn = $("#ix-remote");
    btn.dataset.state = st?.active ? "ok" : st?.error ? "warn" : "off";
    btn.dataset.tip = !st ? "Visor remoto" : st.active ? "Visor remoto encendido (Tailscale)" : st.error ? `Visor remoto apagado: ${st.error}` : "Visor remoto apagado";
    $("#ix-remote-status").textContent = !st ? "Sin datos del visor remoto." : st.active
      ? `Encendido por Tailscale en ${st.url}.` : st.error ? `Apagado: ${st.error}` : "Apagado.";
    $("#ix-remote-when").textContent = st?.active && st.since ? relTime(st.since * 1000) : "";
    const on = !!st?.active;
    $("#ix-remote-pop").dataset.on = on ? "1" : "0";
    $("#ix-remote-link").hidden = $("#ix-remote-warn").hidden = $("#ix-remote-copy").hidden = $("#ix-remote-stop").hidden = !on;
    $("#ix-remote-start").hidden = on || !st;
    syncStatus();
    if (on) {
      $("#ix-remote-link code").textContent = st.link;
      $("#ix-remote-warn").textContent = `Solo abre desde los dispositivos de Tailscale de ${st.login}, hasta que lo apagues.`;
    }
  }

  async function startRemote() {
    const btn = $("#ix-remote-start");
    btn.disabled = true;
    remoteBusy = true;
    $("#ix-remote-status").textContent = "Encendiendo Tailscale Serve…";
    const r = await actions.remoteStart(S().current).catch(() => null);
    remoteBusy = false;
    btn.disabled = false;
    ui.remote = !r ? { active: false, error: "el visor no respondió" } : !r.ok ? { active: false, error: await errorText(r) } : await r.json();
    renderRemote();
  }

  async function stopRemote() {
    const r = await actions.remoteStop();
    if (r.ok) ui.remote = await r.json();
    renderRemote();
    popovers.hide();
    if (r.ok) notice("Remoto apagado", "El link dejó de abrir y las pestañas de afuera se desconectaron.");
  }

  function renderSlackDot(st) {
    ui.slack = st;
    const btn = $("#ix-slack");
    btn.hidden = false;
    const failing = st.enabled && (st.last_error || st.listener_error);
    btn.dataset.state = st.analyzing ? "run" : failing ? "fail" : st.enabled ? "ok" : "off";
    btn.dataset.tip = st.analyzing ? "Slack: analizando…" : failing ? "Slack: con problemas"
      : st.enabled ? `Slack: vigilando · ${st.today}/${st.max_per_day} análisis hoy` : "Slack: vigilancia apagada";
    syncStatus();
  }

  // Los popovers del rail se abren a su derecha, alineados con el botón por abajo.
  function railPop(pop, button) {
    popovers.toggle(pop, button);
    if (!popovers.isOpen(pop)) return;
    const r = button.getBoundingClientRect();
    if (isMobile()) {
      pop.style.left = "8px";
      pop.style.top = `${r.bottom + 8}px`;
      pop.style.bottom = "auto";
      return;
    }
    pop.style.top = "auto";
    pop.style.left = `${r.right + 10}px`;
    pop.style.bottom = `${Math.max(8, window.innerHeight - r.bottom)}px`;
  }

  // Los íconos de estado de la cabecera de Casos (celular) copian el estado de los del rail.
  function syncStatus() {
    ui.root?.querySelectorAll(".ix-m-pop").forEach((b) => {
      const src = $(`#${b.dataset.for}`);
      b.hidden = src.hidden;
      b.dataset.state = src.dataset.state || "";
      if (src.dataset.tip) b.dataset.tip = src.dataset.tip;
    });
  }
  const POPS = { "ix-slack": "ix-slack-pop", "ix-conns": "ix-conn-pop", "ix-remote": "ix-remote-pop" };

  function setScreen() {
    const ix = ui.root?.querySelector(".ix");
    if (!ix) return;
    const r = router.current();
    ix.dataset.mscreen = r.view !== "sessions" ? "other" : r.session == null ? "cases" : r.card ? "query" : "case";
    if (ix.dataset.mscreen !== "case") ix.dataset.sheet = "";
    const back = $(".ix-m-back");
    if (back) {
      const query = ix.dataset.mscreen === "query";
      const session = currentSession();
      back.href = query ? router.href({ session: S().current }) : "#/sessions";
      $(".ix-m-back-label", back).textContent = query ? session?.card || session?.name || "Caso" : "Casos";
    }
    document.querySelectorAll("#ix-timeline > .query").forEach(fold);
  }

  // --- pantallas y en vivo ---------------------------------------------------------------------------------------

  function syncTitle() {
    const view = currentView();
    const titles = { knowledge: "Conocimiento · ", settings: "Ajustes · ", skills: "Skills · " };
    const session = view === "sessions" ? currentSession() : null;
    document.title = `${titles[view] || (session ? `${session.card || session.name} · ` : "")}casebook`;
  }

  function showView(view) {
    const sessions = view === "sessions";
    ui.root.querySelector(".ix").dataset.view = view;
    $("#ix-case").hidden = !sessions;
    $("#ix-answer").hidden = !sessions;
    ["settings", "skills", "knowledge"].forEach((v) => {
      const el = $(`#${v}-view`);
      if (el) el.hidden = v !== view;
    });
    document.querySelectorAll(".ix-nav[data-view]").forEach((a) =>
      a.dataset.view === view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    syncTitle();
  }

  function route() {
    const r = router.current();
    showView(r.view);
    setScreen();
    if (r.view === "settings") return settingsView.show();
    if (r.view === "knowledge") return knowledgeView.show();
    if (r.view === "skills") return skillsView.show();
    if (r.session == null) {
      if (S().current != null && !isMobile()) router.replace({ session: S().current });
      return;
    }
    if (r.session !== S().current) session_.open(r.session);
    else if (r.card) focusCard(r.card);
  }

  function onBatch(batch) {
    let live = false;
    for (const change of batch) {
      if (change.kind === "session") sessionShown(change.id);
      else if (change.kind === "loaded" && change.id === S().current) loaded();
      else if (change.kind === "view" && ["analyzingSession", "sessions"].includes(change.key)) renderList();
      else if (change.kind === "event" && change.ev.session_id === S().current) {
        const ev = change.ev;
        if (ev.type === "loop.updated") {
          const session = currentSession();
          if (session && (!session.loop || session.loop.revision <= ev.payload.loop.revision)) session.loop = ev.payload.loop;
        } else if (ev.type !== "slack.progress") {
          sessionCards.apply(ev, change.live).forEach(fold);
        }
        if (change.live) live = true;
      }
    }
    if (live) {
      renderHead();
      renderAnswer();
      applyFilter();
    }
  }

  // Ya están todos los eventos guardados: las ejecuciones, la consulta que pide la dirección (o la última) abierta.
  function loaded() {
    sessionCards.loaded();
    const key = router.current().card;
    const last = [...sessionCards.cards.keys()].at(-1) || null;
    ui.open = sessionCards.cards.has(key) ? key : last;
    document.querySelectorAll("#ix-timeline > .query").forEach(fold);
    renderHead();
    renderAnswer();
    applyFilter();
    renderList();
    if (key) requestAnimationFrame(() => focusCard(key));
  }

  async function onEvent(ev) {
    if (onboarding?.demo) return;
    const started = await session_.receive(ev);
    if (started && ($("#ix-follow").checked || S().current == null)) {
      if (currentView() === "sessions") router.go({ session: ev.session_id });
      else await session_.open(ev.session_id);
      return;
    }
    if (ev.type === "health" && ev.session_id !== S().current) renderHealth({ ts: ev.ts, checks: ev.payload.checks });
    renderList();
  }

  function onStatus(status) {
    const dot = $("#ix-live");
    if (!dot) return;
    dot.classList.toggle("live", status !== "lost");
    dot.dataset.tip = status === "polling" ? "En vivo por consultas periódicas (el SSE no conecta)"
      : status === "lost" ? "Sin conexión con el servidor" : "Conexión en vivo con el servidor";
    if (status === "lost") void pwa.lost();
  }

  // --- montar y desmontar ----------------------------------------------------------------------------------------

  casebook.templates.register({
    id: "indigo",
    async mount(root) {
      ui.root = root;
      root.innerHTML = MARKUP;
      fillIcons(root);
      const main = $(".ix-main", root);

      ui.palette = createPalette({
        slot: root,
        commands: () => [
          paletteCommands.newQuery,
          paletteCommands.copyMarkdown,
          { label: "Revisar las conexiones", icon: "refresh", run: () => { recheckHealth(); if (!popovers.isOpen($("#ix-conn-pop"))) railPop($("#ix-conn-pop"), $("#ix-conns")); } },
          { label: "Slack: vigilancia y análisis", icon: "slack", when: () => !$("#ix-slack").hidden, run: () => popovers.isOpen($("#ix-slack-pop")) || railPop($("#ix-slack-pop"), $("#ix-slack")) },
          { label: "Visor remoto", icon: "external", run: () => { refreshRemote(); if (!popovers.isOpen($("#ix-remote-pop"))) railPop($("#ix-remote-pop"), $("#ix-remote")); } },
          paletteCommands.knowledge,
          paletteCommands.skills,
          paletteCommands.settings,
        ],
      });
      palette = ui.palette; // la guía (onboarding.js) la busca con ese nombre
      $("#ix-search").addEventListener("click", ui.palette.open);
      $(".ix-key", root).textContent = ui.palette.shortcut;
      ui.modal = createCardModal({ slot: root, onGoto: focusCard });
      cardModal = ui.modal;
      sessionCards.use({ add: place, focus: focusCard, cite: (id) => (S().selected === id ? focusCard(id) : ui.modal.show(sessionCards.cards.get(id).el, id)), health: renderHealth });
      casebook.ui.focusCard = focusCard;
      casebook.ui.recheckHealth = recheckHealth;

      // Lista de casos
      root.querySelectorAll(".ix-seg button").forEach((b) => b.addEventListener("click", () => setFilter(b.dataset.filter)));
      $(".ix-card-filter", root).textContent = S().meta.card_prefix || "Cards";
      $("#ix-version").textContent = S().meta.version ? `v${S().meta.version}` : "";
      $("#ix-guide").addEventListener("click", () => onboarding?.start());

      // Respuesta del caso
      root.querySelectorAll(".ix-tabs [role=tab]").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
      $("#ix-conclusion").addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        const key = $("#ix-conclusion").dataset.key;
        if (key) focusCard(key);
      });
      root.querySelectorAll("#ix-draft .copy-draft").forEach((b) => b.addEventListener("click", (e) => {
        const s = S().session;
        const text = s.draft?.text || answerOf(s)?.text;
        if (text) copyDraft(e.currentTarget, text);
      }));

      // Rail: Slack, conexiones, remoto
      slackPanel = createSlackPanel({ slot: $("#ix-slack-pop", root), onState: renderSlackDot });
      $("#ix-slack").addEventListener("click", (e) => railPop($("#ix-slack-pop"), e.currentTarget));
      $("#ix-conns").addEventListener("click", (e) => railPop($("#ix-conn-pop"), e.currentTarget));
      $("#ix-recheck").addEventListener("click", recheckHealth);
      $("#ix-remote").addEventListener("click", (e) => {
        refreshRemote();
        railPop($("#ix-remote-pop"), e.currentTarget);
      });
      root.querySelectorAll(".ix-m-pop").forEach((b) => b.addEventListener("click", (e) => {
        if (b.dataset.for === "ix-remote") refreshRemote();
        railPop($(`#${POPS[b.dataset.for]}`), e.currentTarget);
      }));
      $(".ix-sheet-close", root).addEventListener("click", () => openSheet(false));
      lifetime.listen(mobileQuery, "change", () => {
        popovers.hide();
        setScreen();
        renderList();
      });
      $("#ix-remote-start").addEventListener("click", startRemote);
      $("#ix-remote-stop").addEventListener("click", stopRemote);
      $("#ix-remote-copy").addEventListener("click", async (e) => {
        await navigator.clipboard.writeText(ui.remote.link);
        flash(e.currentTarget, "Copiado");
      });

      // Los bordes con el caso se arrastran (o ← / → con el foco); doble clic vuelve al ancho de siempre.
      (() => {
        const KEY = "casebook-indigo-cols";
        const MIN_CASES = 200, MIN_ANSWER = 260, MIN_CASE = 420, RAIL = 60;
        const ed = $(".ix", root);
        const cases = $(".ix-cases", root);
        const answer = $("#ix-answer", root);
        let wanted = null;
        try { wanted = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
        const total = () => ed.getBoundingClientRect().width;
        const casesW = () => cases.getBoundingClientRect().width;
        const answerW = () => answer.getBoundingClientRect().width;
        const clamp = (v, lo, hi) => Math.round(Math.min(Math.max(lo, v), Math.max(lo, hi)));

        function show() {
          if (wanted?.answer != null) {
            const px = clamp(wanted.answer, MIN_ANSWER, total() - RAIL - MIN_CASE - MIN_CASES);
            ed.style.setProperty("--answer-w", `${px}px`);
            $("#ix-resize-answer").setAttribute("aria-valuenow", String(px));
          } else {
            ed.style.removeProperty("--answer-w");
            $("#ix-resize-answer").removeAttribute("aria-valuenow");
          }
          if (wanted?.cases != null) {
            const px = clamp(wanted.cases, MIN_CASES, total() - RAIL - MIN_CASE - answerW());
            ed.style.setProperty("--cases-w", `${px}px`);
            $("#ix-resize-cases").setAttribute("aria-valuenow", String(px));
          } else {
            ed.style.removeProperty("--cases-w");
            $("#ix-resize-cases").removeAttribute("aria-valuenow");
          }
        }

        function save() {
          try {
            if (wanted && Object.keys(wanted).length) localStorage.setItem(KEY, JSON.stringify(wanted));
            else localStorage.removeItem(KEY);
          } catch {}
        }

        function set(key, px, persist = true) {
          wanted = { ...(wanted || {}), [key]: Math.round(px) };
          show();
          if (persist) save();
        }

        function reset(key, handle) {
          if (wanted) delete wanted[key];
          if (wanted && !Object.keys(wanted).length) wanted = null;
          show();
          handle.removeAttribute("aria-valuenow");
          save();
        }

        function wire(handle, key) {
          const current = () => (key === "cases" ? casesW() : answerW());
          handle.setAttribute("aria-valuemin", String(key === "cases" ? MIN_CASES : MIN_ANSWER));
          handle.addEventListener("pointerdown", (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            handle.setPointerCapture(e.pointerId);
            const startX = e.clientX, startW = current();
            document.body.classList.add("resizing-cols");
            const move = (ev) => set(key, key === "cases" ? startW + ev.clientX - startX : startW - (ev.clientX - startX), false);
            const up = () => {
              handle.removeEventListener("pointermove", move);
              handle.removeEventListener("pointerup", up);
              handle.removeEventListener("pointercancel", up);
              document.body.classList.remove("resizing-cols");
              set(key, current());
            };
            handle.addEventListener("pointermove", move);
            handle.addEventListener("pointerup", up);
            handle.addEventListener("pointercancel", up);
          });
          handle.addEventListener("dblclick", () => reset(key, handle));
          handle.addEventListener("keydown", (e) => {
            const step = e.shiftKey ? 64 : 16;
            if (e.key === "ArrowLeft") set(key, current() - step);
            else if (e.key === "ArrowRight") set(key, current() + step);
            else if (e.key === "Home") reset(key, handle);
            else return;
            e.preventDefault();
          });
        }

        wire($("#ix-resize-cases"), "cases");
        wire($("#ix-resize-answer"), "answer");
        show();
        lifetime.listen(window, "resize", show);
      })();

      // Vistas compartidas
      settingsView = createSettingsView(main);
      skillsView = createSkillsView(main);
      knowledgeView = createKnowledgeView(main);
      fillIcons(root);

      lifetime.onEnd(store.subscribe(onBatch));
      lifetime.onEnd(router.onChange(route));
      lifetime.every(() => {
        renderList();
        if (ui.health && !rechecking) $("#ix-conn-when").textContent = `revisado ${relTime(ui.health.ts)}`;
      }, 30_000);
      lifetime.every(refreshRemote, 15_000);

      renderHealth(S().health);
      renderList();
      const id = router.current().session ?? S().current ?? S().sessions[0]?.id ?? null;
      if (id != null && currentView() === "sessions" && router.current().session == null && !isMobile()) router.replace({ session: id });
      showView(currentView());
      await session_.open(id);
      if (currentView() === "settings") settingsView.show();
      skillsView.init();
      if (currentView() === "skills") skillsView.show();
      if (currentView() === "knowledge") knowledgeView.show();
      void refreshRemote();
      onboarding = createOnboarding(); // la guía: sus pasos son los de esta plantilla
    },
    // La guía de A: sus propios pasos (onboarding.js arma la entrada y el cierre y le presta los guiones de la demo).
    tour(guide) {
      const queries = guide.queries;
      const opened = () => document.querySelector(".ix-timeline > .query:not(.folded)");
      return [
        {
          id: "casos",
          kicker: "Casos",
          title: "El caso primero",
          text: "A la izquierda, los casos por día con su card y su estado. El buscador abre ⌘K y los filtros dejan solo los de "
            + "Slack, los de cards, los que tienen errores o los de esta semana.",
          target: () => document.querySelector(".ix-case-item[aria-current='page']") || document.querySelector(".ix-case-item"),
          place: "right",
          async enter() {
            await guide.showCase();
          },
        },
        {
          id: "progreso",
          kicker: "El caso",
          title: "Investigando → Conclusión → Borrador → Revisión",
          text: "Arriba, por dónde va la investigación. Debajo, la línea de tiempo: cada consulta en una línea con su hora y el "
            + "color del servicio, y las viejas se pliegan solas.",
          target: () => document.querySelector(".ix-progress"),
          place: "bottom",
          async enter() {
            await guide.showCase();
          },
        },
        {
          id: "consulta",
          kicker: "Consultas",
          title: "Cada consulta con su resultado",
          text: "Claude busca en OpenSearch y la consulta queda con su propósito, sus filas y su costo. Para repetirla, editarla o "
            + "fijarla, ábrela y usa los botones de la tarjeta.",
          target: opened,
          place: "bottom",
          async enter() {
            await guide.showCase();
            guide.play("opensearch");
            await guide.done("opensearch");
            focusCard(queries.os);
          },
        },
        {
          id: "aprobacion",
          kicker: "Aprobación",
          title: "Lo caro te pide permiso",
          text: "Esta consulta a CloudWatch pasa el tope de gasto y espera tu decisión: léela y elige. Si no contestas, se rechaza "
            + "sola al vencer el plazo.",
          hint: "Pruébalo: pulsa «Aprobar y correr».",
          next: "Aprobar por mí",
          target: () => document.querySelector(".ix-timeline > .query.selected .approval:not([hidden])"),
          place: "bottom",
          async enter() {
            await guide.showCase();
            await guide.done("opensearch");
            guide.play("cloudwatch");
            focusCard(queries.cw);
            await guide.waitFor(() => document.querySelector(".approval:not([hidden])"));
          },
          async beforeNext() {
            await guide.approve();
          },
        },
        {
          id: "respuesta",
          kicker: "Respuesta",
          title: "La respuesta del caso, siempre a la vista",
          text: "A la derecha quedan la conclusión, los pendientes, las fuentes y el borrador para la card. Los botones lo copian "
            + "para Jira o Slack; nunca se publica solo.",
          target: () => document.querySelector(".ix-answer"),
          place: "left",
          async enter() {
            await guide.showCase();
            await guide.done("cloudwatch");
            guide.play("note");
            await guide.done("note");
            guide.play("draft");
            await guide.done("draft");
          },
        },
        {
          id: "estado",
          kicker: "El sistema",
          title: "Slack, conexiones y remoto",
          text: "Los íconos del rail, cada uno con su punto de estado. Conexiones muestra qué falla y se puede revisar de nuevo "
            + "desde ahí; Remoto enciende el visor por Tailscale.",
          target: () => document.querySelector("#ix-conn-pop:not([hidden]) .ix-panel"),
          place: "right",
          async enter() {
            railPop($("#ix-conn-pop"), $("#ix-conns"));
          },
        },
      ];
    },
    unmount() {
      if (ui.modal?.open) ui.modal.close();
      sessionCards.reset();
      draftHistory.close();
      popovers.hide();
    },
    onEvent,
    onStatus,
  });
})();
