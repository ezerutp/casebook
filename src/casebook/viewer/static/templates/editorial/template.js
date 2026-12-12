// Plantilla B · Claro editorial: la sesión se lee como un informe. Barra superior con la navegación en pestañas, la
// búsqueda global y el estado del sistema (Slack, conexiones, remoto) en dos píldoras; las sesiones a la izquierda,
// agrupadas por día; a la derecha la conclusión con sus métricas, «Evidencia clave» con las consultas fijadas y la
// «Bitácora», una línea por evento que se abre en el lugar al hacer clic.
//
// Las tarjetas las arma ui/session-cards.js; acá se les pone la línea de la bitácora y se abren. Todo va dentro de una
// IIFE: los template.js comparten el ámbito global y los nombres de Consola no pueden chocar con estos.

(() => {
  const MARKUP = `<div class="ed">
  <header class="ed-top">
    <a class="ed-brand" href="#/sessions" aria-label="casebook · sesiones"><span class="ed-logo" aria-hidden="true">cb</span><span class="ed-wordmark">casebook</span></a>
    <nav class="ed-nav" aria-label="Secciones">
      <a class="ed-navlink" href="#/sessions" data-view="sessions">Sesiones</a>
      <a class="ed-navlink" href="#/knowledge" data-view="knowledge" data-cap="knowledge">Conocimiento</a>
      <a class="ed-navlink" href="#/skills" data-view="skills" data-cap="skills">Skills<span class="ed-badge" id="skills-badge" hidden></span></a>
      <a class="ed-navlink" href="#/settings" data-view="settings" data-cap="settings">Ajustes</a>
    </nav>
    <button class="ed-search" id="ed-search" data-cap="global-search" data-tip="Buscar en todas las sesiones y correr comandos" aria-haspopup="dialog" aria-controls="palette">
      <span data-icon="os"></span><span class="ed-search-text">Buscar en todas las sesiones</span><kbd class="ed-key">⌘K</kbd>
    </button>
    <div class="ed-status">
      <button class="ed-pill" id="ed-slack" data-cap="slack" data-state="off" aria-expanded="false" aria-controls="ed-slack-pop" hidden>
        <span data-icon="slack"></span><span class="ed-pill-label">Slack</span><span class="ed-pill-short">Slack</span><span class="ed-dot" aria-hidden="true"></span></button>
      <button class="ed-pill" id="ed-conns" data-cap="connections" data-state="unknown" aria-expanded="false" aria-controls="ed-conn-pop" data-tip="Estado de las conexiones" data-tip-place="bottom">
        <span data-icon="health"></span><span class="ed-pill-label">Conexiones</span><span class="ed-pill-short">Conexiones</span><span class="ed-dot" aria-hidden="true"></span></button>
      <button class="ed-pill" id="ed-remote" data-cap="remote" data-state="off" aria-expanded="false" aria-controls="ed-remote-pop" data-tip="Visor remoto" data-tip-place="bottom">
        <span data-icon="external"></span><span class="ed-pill-label">Remoto</span><span class="ed-pill-short">Remoto</span><span class="ed-dot" aria-hidden="true"></span></button>
    </div>
  </header>

  <div class="ed-body">
    <aside class="ed-side" aria-labelledby="ed-side-title">
      <div class="ed-side-head">
        <h2 id="ed-side-title">Sesiones</h2>
        <span class="ed-count" id="ed-count"></span>
        <button class="ed-chip" id="ed-guide" data-cap="guide" data-tip="La guía recorre el visor con un caso de ejemplo (en Consola)">Guía</button>
      </div>
      <button class="ed-m-search" id="ed-m-search" data-tip="Buscar en todas las sesiones" aria-haspopup="dialog" aria-controls="palette">
        <span data-icon="os"></span><span>Buscar en todas las sesiones</span>
      </button>
      <div class="ed-seg" role="group" aria-label="Filtrar sesiones" data-cap="session-filter">
        <button data-filter="all">Todas</button>
        <button data-filter="card">Cards</button>
        <button data-filter="slack">Slack</button>
        <button data-filter="errors">Errores</button>
        <button data-filter="week" class="ed-week" aria-label="Esta semana" data-tip="Solo las de esta semana"><span data-icon="clock"></span></button>
      </div>
      <nav class="ed-list" id="ed-list" aria-label="Sesiones" data-cap="session-list"></nav>
      <div class="ed-side-foot">
        <label class="ed-follow" data-tip="Cuando empieza o se retoma una sesión (tuya o de un análisis de Slack), el visor salta a ella." data-tip-place="top">
          <span>Seguir la sesión activa</span><input type="checkbox" id="ed-follow" checked data-cap="follow"><span class="ed-switch" aria-hidden="true"></span>
        </label>
        <p class="ed-meta"><span class="ed-live" id="ed-live" data-cap="live" data-tip="Conexión en vivo con el servidor"></span><span id="ed-version" data-cap="version"></span></p>
      </div>
    </aside>

    <main class="ed-main">
      <section class="ed-report" id="ed-report" aria-live="off"></section>
    </main>
  </div>

  <nav class="ed-tabs" aria-label="Secciones">
    <a class="ed-tab" href="#/sessions" data-view="sessions"><span data-icon="sessions"></span><span>Sesiones</span></a>
    <a class="ed-tab" href="#/knowledge" data-view="knowledge" data-cap="knowledge"><span data-icon="db"></span><span>Conocimiento</span></a>
    <a class="ed-tab" href="#/skills" data-view="skills" data-cap="skills"><span data-icon="skills"></span><span>Skills</span></a>
    <a class="ed-tab" href="#/settings" data-view="settings" data-cap="settings"><span data-icon="settings"></span><span>Ajustes</span></a>
  </nav>
</div>

<div class="popover ed-pop" id="ed-slack-pop" hidden></div>
<div class="popover ed-pop" id="ed-conn-pop" hidden>
  <section class="ed-panel" aria-labelledby="ed-conn-title">
    <div class="ed-panel-head"><span class="ed-panel-title" id="ed-conn-title">Conexiones</span><span class="ed-when" id="ed-conn-when"></span>
      <button class="icon-btn" id="ed-recheck" data-cap="recheck" aria-label="Revisar las conexiones ahora" data-tip="Revisar las conexiones ahora"><span data-icon="refresh"></span></button></div>
    <ul class="ed-conn-list" id="ed-conn-list"><li class="ed-empty">Sin chequeos todavía.</li></ul>
  </section>
</div>
<div class="popover ed-pop" id="ed-remote-pop" hidden>
  <section class="ed-panel" aria-labelledby="ed-remote-title">
    <div class="ed-panel-head"><span class="ed-panel-title" id="ed-remote-title">Acceso remoto</span><span class="ed-when" id="ed-remote-when"></span></div>
    <p class="ed-remote-status" id="ed-remote-status" aria-live="polite"></p>
    <p class="ed-remote-link" id="ed-remote-link" hidden><code></code></p>
    <p class="ed-remote-warn" id="ed-remote-warn" hidden></p>
    <div class="ed-remote-actions">
      <button class="primary" id="ed-remote-copy" hidden>Copiar link</button>
      <button class="danger" id="ed-remote-stop" hidden>Apagar</button>
      <button class="primary" id="ed-remote-start" hidden>Encender</button>
    </div>
  </section>
</div>`;

  // --- estado de la plantilla (lo de la sesión vive en el núcleo) ---------------------------------------------
  const S = () => store.state;
  const session_ = session; // el núcleo (core/session.js): «session» también es el nombre de la sesión abierta
  const ui = {
    root: null,
    filter: "all",   // filtro de la bitácora: all, query, note, err, mine
    health: null,
    remote: null,
    slack: null,
    palette: null,
    modal: null,
  };

  const currentSession = () => S().sessions.find((x) => x.id === S().current) || null;
  const currentView = () => router.current().view;
  const origin = (s) => selectors.sessionOrigin(s, S().meta.card_prefix);
  const running = (s) => s.id === S().analyzingSession || (s.id === S().current && model.totals(S().session).running > 0);

  // Mobile (≤ 760 px): las pantallas salen de la dirección, como en Consola y en A. #/sessions es la lista,
  // #/sessions/<id> el informe y #/sessions/<id>/<clave> la consulta; el «atrás» del teléfono vuelve un paso.
  const mobileQuery = window.matchMedia("(max-width: 760px)");
  const isMobile = () => mobileQuery.matches;
  const screen = () => ui.root?.querySelector(".ed")?.dataset.mscreen;

  function setScreen() {
    const ed = ui.root?.querySelector(".ed");
    if (!ed) return;
    const r = router.current();
    ed.dataset.mscreen = r.view !== "sessions" ? "other" : r.session == null ? "cases" : r.card ? "query" : "case";
    const back = $(".ed-m-back");
    if (back) {
      const query = ed.dataset.mscreen === "query";
      const session = currentSession();
      back.href = query ? router.href({ session: S().current }) : "#/sessions";
      $(".ed-m-back-label", back).textContent = query ? session?.name || session?.card || "Informe" : "Sesiones";
    }
  }

  // --- lista de sesiones ---------------------------------------------------------------------------------------

  // En curso / Revisión / Borrador listo / Respondido / Con errores; la abierta sabe más que las otras.
  function caseState(s) {
    const loop = s.loop?.status;
    if (running(s)) return { label: "En curso", tone: "run" };
    if (["reviewing", "pending", "stopping"].includes(loop)) return { label: "Revisión", tone: "warn" };
    if (s.id === S().current && S().session.draft) return { label: "Borrador listo", tone: "ok" };
    if (["completed", "stopped"].includes(loop) && s.loop?.current) return { label: "Respondido", tone: "ok" };
    if (s.errors) return { label: "Con errores", tone: "fail" };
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
    const list = $("#ed-list");
    if (!list) return;
    selectors.sortSessions(S().sessions);
    const f = S().sessionFilter;
    document.querySelectorAll(".ed-seg button").forEach((b) => {
      const k = b.dataset.filter;
      const on = k === "week" ? f.week : k === "errors" ? f.errors : f.origin === k;
      b.setAttribute("aria-pressed", String(!!on));
    });
    const shown = S().sessions.filter((s) => selectors.sessionVisible(s, f, S().meta.card_prefix));
    const parts = [];
    let day = null;
    for (const s of shown) {
      const label = dayLabel(s.last_event_at || s.created_at);
      if (label !== day) {
        day = label;
        parts.push(Object.assign(document.createElement("p"), { className: "ed-day", textContent: label }));
      }
      const a = document.createElement("a");
      a.className = "ed-case";
      a.href = `#/sessions/${s.id}`;
      if (s.id === S().current) a.setAttribute("aria-current", "page");
      if (s.id === S().analyzingSession) a.classList.add("analyzing");
      a.innerHTML = `<span class="ed-case-top"><span class="ed-case-card"></span><span class="ed-tag" hidden></span></span>
        <span class="ed-case-name"></span><span class="ed-case-sub"></span>`;
      const top = s.card || (origin(s) === "slack" ? "#slack" : `#${s.id}`);
      $(".ed-case-card", a).textContent = top;
      const st = caseState(s);
      const tag = $(".ed-tag", a);
      tag.hidden = !st;
      if (st) {
        tag.textContent = st.label;
        tag.dataset.tone = st.tone;
      }
      $(".ed-case-name", a).textContent = s.name !== top ? s.name : "";
      const kind = origin(s) === "slack" ? "Slack · " : "";
      $(".ed-case-sub", a).textContent = `${kind}${s.events} ${s.events === 1 ? "evento" : "eventos"} · ${relTime(s.last_event_at || s.created_at)}`;
      parts.push(a);
    }
    if (!shown.length) parts.push(Object.assign(document.createElement("p"), { className: "ed-empty",
      textContent: S().sessions.length ? "Ninguna sesión coincide." : "Todavía no hay sesiones. Pídele a Claude que investigue un caso y aquí verás sus consultas y hallazgos." }));
    list.replaceChildren(...parts);
    const open = S().sessions.filter((s) => !["completed", "stopped"].includes(s.loop?.status)).length;
    $("#ed-count").textContent = open ? `${open} ${open === 1 ? "abierta" : "abiertas"}` : "";
  }

  // --- el informe: cabecera, conclusión, evidencia y bitácora --------------------------------------------------

  function sessionShown() {
    sessionCards.reset();
    draftHistory.close();
    ui.filter = "all";
    const box = $("#ed-report");
    const session = currentSession();
    renderList();
    syncTitle();
    $(".ed-main")?.scrollTo(0, 0);
    if (!session) {
      box.innerHTML = `<p class="ed-empty ed-none"></p>`;
      $(".ed-none", box).textContent = S().sessions.length
        ? "Elige una sesión de la izquierda, o búscala con ⌘K."
        : "Todavía no hay sesiones. Pídele a Claude que investigue un caso y aquí verás su informe.";
      setScreen();
      return;
    }
    box.innerHTML = `<nav class="ed-m-nav" aria-label="Volver">
        <a class="ed-m-back" href="#/sessions"><span data-icon="chevron"></span><span class="ed-m-back-label">Sesiones</span></a>
        <span class="grow"></span>
        <button class="icon-btn ed-m-download" id="ed-m-download" aria-label="Descargar la investigación en Markdown" data-tip="Descargar .md"><span data-icon="download"></span></button>
      </nav>
      <header class="ed-head">
        <div class="ed-head-t"><p class="ed-kicker"></p><h1 class="ed-title"></h1></div>
        <div class="ed-head-actions">
          <div class="ed-loop" data-cap="loop"></div>
          <button class="ed-btn" id="ed-new" data-cap="manual-new" data-tip="Correr una consulta tuya en esta sesión (el agente la ve)">+ Consulta</button>
          <button class="ed-btn" id="ed-md" data-tip="Descargar la investigación en Markdown"><span data-icon="download"></span>Descargar .md</button>
        </div>
      </header>

      <section class="ed-verdict" aria-labelledby="ed-verdict-label">
        <div class="ed-verdict-text">
          <p class="ed-verdict-kicker"><span class="ed-label" id="ed-verdict-label">Conclusión</span><span class="ed-badge" id="ed-badge" hidden></span></p>
          <div class="ed-conclusion" id="ed-conclusion" data-cap="conclusion"></div>
          <div class="ed-pending" id="ed-pending" hidden><p class="ed-label">Pendientes</p><ul></ul></div>
          <div class="ed-verdict-actions">
            <button class="primary copy-draft" data-target="jira" data-cap="copy-jira">Copiar para Jira</button>
            <button class="ed-copy copy-draft" data-target="slack" data-cap="copy-slack">Copiar para Slack</button>
            <button class="ghost ed-link" id="ed-see-draft" hidden>Ver borrador</button>
          </div>
        </div>
        <div class="ed-metrics">
          <div class="ed-metric"><span class="ed-metric-label">Consultas</span><span class="ed-metric-value" id="ed-m-consultas"><span class="ed-mv-long">—</span><span class="ed-mv-short">—</span></span></div>
          <div class="ed-metric"><span class="ed-metric-label">Duración</span><span class="ed-metric-value" id="ed-m-duration">—</span></div>
          <div class="ed-metric"><span class="ed-metric-label">Fuentes</span><span class="ed-metric-value mono" id="ed-m-sources">—</span></div>
        </div>
      </section>

      <section class="ed-section" id="ed-evidence-sec" hidden>
        <div class="ed-h"><h2>Evidencia clave</h2><span class="ed-h-note">fijadas por ti o por Claude</span><span class="grow"></span>
          <button class="ghost ed-link" id="ed-all">Ver las consultas ›</button></div>
        <div class="ed-evidence" id="ed-evidence"></div>
      </section>

      <section class="ed-section">
        <div class="ed-h"><h2>Bitácora</h2><span class="grow"></span>
          <div class="ed-log-filters" role="group" aria-label="Filtrar la bitácora" id="ed-filters"></div></div>
        <ol class="ed-log" id="ed-log" aria-label="Bitácora"></ol>
        <p class="ed-empty" id="ed-filtered-empty" hidden>Nada con este filtro.</p>
      </section>`;
    fillIcons(box);
    $("#ed-new").addEventListener("click", () => casebook.ui.manualEditor?.openNew());
    $("#ed-md").addEventListener("click", downloadMarkdown);
    $("#ed-m-download").addEventListener("click", downloadMarkdown);
    $("#ed-all").addEventListener("click", () => {
      ui.filter = "all";
      applyFilter();
      $("#ed-log").scrollIntoView({ block: "start", behavior: "smooth" });
    });
    $("#ed-see-draft").addEventListener("click", () => {
      const draft = S().session.draft;
      if (draft) focusCard(draft.key);
    });
    box.querySelectorAll(".ed-verdict .copy-draft").forEach((b) => b.addEventListener("click", copyAnswer));
    $("#ed-conclusion").addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      const key = $("#ed-conclusion").dataset.key;
      if (key) focusCard(key);
    });
    renderHead();
    setScreen();
  }

  async function downloadMarkdown() {
    const session = currentSession();
    if (!session) return;
    const text = await actions.exportMarkdown(session.id).catch(() => null);
    if (!text) return notice("No se pudo descargar", "El visor no respondió.", "fail");
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
      a.download = `${session.card || `sesion-${session.id}`}.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      await navigator.clipboard.writeText(text);
      notice("Copiado", "La investigación quedó en el portapapeles en Markdown.");
    }
  }

  function renderHead() {
    const session = currentSession();
    const box = $("#ed-report");
    if (!session || !$(".ed-head", box)) return;
    const s = S().session;
    $(".ed-kicker", box).textContent = [session.card || (origin(session) === "slack" ? "Slack" : `#${session.id}`),
      origin(session) === "slack" ? "Slack" : "Card de Jira",
      `abierta ${dateFmt.format(new Date(session.created_at))}`].join(" · ").toUpperCase();
    $(".ed-title", box).textContent = session.name || session.card || `Sesión ${session.id}`;
    renderLoop();
    renderVerdict();
    refreshEvidence();
    renderFilters();
  }

  // El loop de revisión (la misma regla que Consola): activarlo o apagarlo para esta investigación.
  function renderLoop() {
    const box = $(".ed-loop");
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
    if (!$(".ed-loop-pill", box)) box.innerHTML = `<span class="ed-loop-pill"><span>Loop</span><span class="ed-loop-state" aria-live="polite"></span>
      <button class="switch" role="switch" aria-label="Loop para esta investigación"></button></span>`;
    const toggle = $("button", box);
    $(".ed-loop-pill", box).classList.toggle("enabled", st.enabled);
    $(".ed-loop-pill", box).dataset.tip = help;
    $(".ed-loop-state", box).textContent = label.replace(/^ · /, "");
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

  // La conclusión del informe: la nota de cierre (session_finish) o, mientras no la haya, la última nota.
  function answerOf(s) {
    const conc = model.conclusion(s);
    if (conc && (conc.kind === "provisional" || conc.kind === "final")) return conc;
    const note = s.notes.at(-1);
    if (note) return { key: note.key, kind: "note", text: note.text };
    return s.draft ? { key: s.draft.key, kind: "borrador", text: s.draft.text } : null;
  }

  function renderVerdict() {
    const box = $("#ed-report");
    const session = currentSession();
    if (!session || !$("#ed-conclusion", box)) return;
    const s = S().session;
    const conc = answerOf(s);
    const concl = $("#ed-conclusion", box);
    concl.dataset.kind = conc?.kind || "none";
    concl.dataset.key = conc?.key || "";
    const badge = $("#ed-badge", box);
    badge.hidden = !conc || !["provisional", "borrador"].includes(conc.kind);
    if (conc?.kind === "provisional") {
      badge.textContent = "provisional";
      badge.dataset.tone = "run";
    } else if (conc?.kind === "borrador") {
      badge.textContent = "borrador";
      badge.dataset.tone = "muted";
    }
    $("#ed-verdict-label", box).textContent = !conc ? "Sin conclusión"
      : conc.kind === "note" ? "Última nota" : "Conclusión";
    if (conc) sessionCards.linkQueries(concl, conc.text.replace(/\n*(#+\s*)?\**pendientes\**[\s\S]*$/i, "").trim() || conc.text);
    else concl.textContent = "Cuando Claude cierre la investigación, su conclusión queda acá.";

    const pending = conc ? pendingOf(conc.text) : [];
    $("#ed-pending").hidden = !pending.length;
    $("#ed-pending ul").replaceChildren(...pending.map((p) => {
      const li = document.createElement("li");
      li.dataset.done = String(p.done);
      li.innerHTML = `<span class="ed-check" aria-hidden="true"></span><span></span>`;
      li.lastChild.textContent = p.text;
      li.setAttribute("aria-label", `${p.done ? "Hecho" : "Pendiente"}: ${p.text}`);
      return li;
    }));

    const t = model.totals(s);
    const os = s.stats.os?.total || 0;
    $(".ed-mv-long", box).textContent = t.total ? `${t.total}${os ? ` · ${os} OpenSearch` : ""}` : "—";
    $(".ed-mv-short", box).textContent = t.total ? `${t.total}${os ? ` · ${os} OS` : ""}` : "—";
    $("#ed-m-duration", box).textContent = s.lastTs ? duration(session.created_at, s.lastTs) : "—";
    const sources = [...s.sources.values()].sort((a, b) => b.total - a.total);
    $("#ed-m-sources", box).textContent = sources.length
      ? (sources.length > 1 ? `${sources[0].name} +${sources.length - 1}` : sources[0].name) : "—";

    $("#ed-see-draft", box).hidden = !s.draft;
    const text = s.draft?.text || conc?.text || "";
    box.querySelectorAll(".ed-verdict .copy-draft").forEach((b) => (b.disabled = !text));
  }

  function copyAnswer(e) {
    const s = S().session;
    const text = s.draft?.text || answerOf(s)?.text;
    if (text) copyDraft(e.currentTarget, text);
  }

  // --- evidencia clave: las consultas fijadas, con un adelanto de la tabla -------------------------------------

  function previewCell(v) {
    if (v == null) return "";
    const text = typeof v === "object" ? JSON.stringify(v) : String(v);
    return maskEmails(text.length > 28 ? `${text.slice(0, 27)}…` : text);
  }

  function evidenceCard(q) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "ed-ev-card";
    card.dataset.key = q.id;
    const svc = model.SERVICES[q.svc] || "Consulta";
    const env = q.env && q.env !== "default" ? ` · ${q.env}` : "";
    // La tabla principal; las consultas de logs traen su resultado en tables[0].
    const main = q.result?.columns?.length ? q.result : q.result?.tables?.[0] || {};
    const columns = (main.columns || []).slice(0, 2);
    const rows = (main.rows || []).slice(0, 2);
    card.innerHTML = `<span class="ed-ev-top"><span class="ed-ev-dot"></span><span class="ed-ev-svc"></span><span class="grow"></span><span class="ed-ev-who"></span></span>
      <span class="ed-ev-title"></span>
      <span class="ed-ev-table"></span>
      <span class="ed-ev-foot"><span class="ed-ev-meta"></span><span class="grow"></span><span class="ed-ev-open">Abrir ›</span></span>`;
    $(".ed-ev-dot", card).dataset.svc = q.svc || "";
    $(".ed-ev-svc", card).textContent = `${svc}${env}`;
    const who = $(".ed-ev-who", card);
    who.textContent = q.origin === "manual" ? "Tú" : "Claude";
    if (q.origin === "manual") who.dataset.me = "1";
    $(".ed-ev-title", card).textContent = q.purpose || q.tool || q.id;
    const table = $(".ed-ev-table", card);
    const line = (cells, head) => {
      const tr = document.createElement("span");
      tr.className = "ed-ev-tr";
      if (head) tr.dataset.head = "1";
      tr.style.gridTemplateColumns = `repeat(${cells.length || 1}, minmax(0, 1fr))`;
      tr.replaceChildren(...cells.map((c) => Object.assign(document.createElement("span"), { textContent: c })));
      return tr;
    };
    if (columns.length) {
      table.replaceChildren(line(columns, true), ...rows.map((r) => line(columns.map((_, i) => previewCell(r[i])))));
    } else {
      table.replaceChildren(line(["sin resultado todavía"]));
    }
    const n = q.rows ?? 0;
    $(".ed-ev-meta", card).textContent = `${n} ${n === 1 ? "fila" : "filas"}${q.ms != null ? ` · ${msText(q.ms)} ms` : ""}`;
    card.addEventListener("click", () => focusCard(q.id));
    return card;
  }

  function refreshEvidence() {
    const sec = $("#ed-evidence-sec");
    if (!sec) return;
    const s = S().session;
    const ids = [...s.pinned].filter((id) => s.queries.has(id));
    const withResult = ids.map((id) => s.queries.get(id))
      .filter((q) => q.result && (q.result.columns?.length || q.result.tables?.some((t) => t.columns?.length)));
    sec.hidden = !withResult.length;
    if (!withResult.length) return;
    $("#ed-all").textContent = `Ver las ${ids.length} ${ids.length === 1 ? "consulta" : "consultas"} ›`;
    $("#ed-evidence").replaceChildren(...withResult.slice(0, 4).map(evidenceCard));
  }

  // --- bitácora: una línea por evento, se abre en el lugar -----------------------------------------------------

  function kindOf(el) {
    if (el.classList.contains("query")) return { label: "Consulta", tone: el.dataset.kind || "other" };
    if (el.classList.contains("draft")) return { label: "Borrador", tone: "note" };
    if (el.classList.contains("note")) return { label: "Nota", tone: "note" };
    if (el.classList.contains("slack")) return { label: "Slack", tone: "slack" };
    if (el.classList.contains("health")) return { label: "Conexiones", tone: el.dataset.error === "1" ? "fail" : "ok" };
    return { label: "Evento", tone: "other" };
  }

  function purposeOf(el) {
    if (el.classList.contains("query")) return $(".purpose", el)?.textContent || $(".tool", el)?.textContent || "";
    if (el.classList.contains("draft")) return `Borrador para ${$(".draft-card", el)?.textContent || ""}`;
    const note = $(".note-text", el);
    if (el.classList.contains("note") && note) return note.textContent.split("\n")[0];
    return $(".purpose", el)?.textContent || "";
  }

  function metaOf(el) {
    if (el.classList.contains("query")) {
      const meta = $(".meta-line .meta", el)?.textContent || "";
      const status = $(".meta-line .status", el)?.textContent || "";
      return [meta, status].filter(Boolean).join(" · ");
    }
    if (el.classList.contains("draft")) {
      const versions = S().session.drafts.get($(".draft-card", el)?.textContent)?.versions.length || 1;
      return `${versions} ${versions === 1 ? "versión" : "versiones"}`;
    }
    if (el.classList.contains("slack")) return $(".slack-outcome", el)?.textContent || "";
    return "";
  }

  function refresh(el) {
    const row = el.querySelector(":scope > .ed-row");
    if (!row) return;
    const kind = kindOf(el);
    $(".ed-row-time", row).textContent = el.dataset.at || "";
    const tag = $(".ed-row-kind", row);
    tag.textContent = kind.label;
    tag.dataset.tone = kind.tone;
    const purpose = $(".ed-row-purpose", row);
    purpose.textContent = purposeOf(el);
    purpose.classList.toggle("is-note", el.classList.contains("note"));
    purpose.classList.toggle("is-error", el.dataset.error === "1");
    $(".ed-row-meta", row).textContent = metaOf(el);
    const open = el.dataset.open === "1";
    row.setAttribute("aria-expanded", String(open));
  }

  function matches(el, kind) {
    if (kind === "all") return true;
    if (kind === "mine") return el.dataset.origin === "manual" || el.dataset.pinned === "1";
    if (kind === "err") return el.dataset.error === "1";
    if (kind === "query") return el.classList.contains("query");
    if (kind === "note") return el.classList.contains("note") || el.classList.contains("draft");
    return true;
  }

  const FILTERS = [
    { kind: "all", label: "Todo" },
    { kind: "query", label: "Consultas" },
    { kind: "note", label: "Notas" },
    { kind: "err", label: "Errores" },
    { kind: "mine", label: "Tuyas", cap: "mine" },
  ];

  function renderFilters() {
    const box = $("#ed-filters");
    const log = $("#ed-log");
    if (!box || !log) return;
    const items = [...log.children];
    box.replaceChildren(...FILTERS.map((f) => {
      const n = f.kind === "all" ? items.length : items.filter((el) => matches(el, f.kind)).length;
      if (!n && f.kind !== "all" && f.kind !== "mine") return null;
      const b = document.createElement("button");
      b.className = "ed-log-filter";
      b.dataset.kind = f.kind;
      if (f.cap) b.dataset.cap = f.cap;
      b.setAttribute("aria-pressed", String(ui.filter === f.kind));
      b.innerHTML = `<span class="ed-f-label"></span><span class="ed-f-n"></span>`;
      $(".ed-f-label", b).textContent = f.label;
      $(".ed-f-n", b).textContent = f.kind === "all" ? "" : ` · ${n}`;
      b.setAttribute("aria-label", f.kind === "all" ? f.label : `${f.label}: ${n}`);
      b.addEventListener("click", () => {
        ui.filter = f.kind;
        applyFilter();
      });
      return b;
    }).filter(Boolean));
  }

  function applyFilter() {
    const log = $("#ed-log");
    if (!log) return;
    let shown = 0;
    for (const el of log.children) {
      el.hidden = !matches(el, ui.filter);
      if (!el.hidden) shown += 1;
    }
    const empty = $("#ed-filtered-empty");
    if (empty) empty.hidden = !log.children.length || shown > 0;
    renderFilters();
  }

  function place(el, ev, live) {
    const log = $("#ed-log");
    if (!log) return;
    if (el.dataset.row === "1") return; // ya tiene su línea (una tarjeta no se pone dos veces)
    el.dataset.row = "1";
    const row = document.createElement("button");
    row.type = "button";
    row.className = "ed-row";
    row.setAttribute("aria-expanded", "false");
    row.innerHTML = `<time class="ed-row-time"></time><span class="ed-row-kind"></span><span class="ed-row-purpose"></span><span class="ed-row-meta"></span><span class="ed-chev" data-icon="chevron" aria-hidden="true"></span>`;
    row.addEventListener("click", () => toggleEntry(el));
    el.prepend(row);
    fillIcons(row);
    log.prepend(el);
    refresh(el);
    if (live) {
      el.hidden = !matches(el, ui.filter);
      renderFilters();
    }
  }

  function toggleEntry(el, force) {
    const open = force ?? el.dataset.open !== "1";
    if (open) {
      document.querySelectorAll("#ed-log > .card[data-open]").forEach((other) => {
        if (other !== el) {
          other.dataset.open = "";
          other.classList.remove("selected");
          other.querySelector(":scope > .ed-row")?.setAttribute("aria-expanded", "false");
        }
      });
      el.dataset.open = "1";
      el.classList.add("selected");
      store.set("selected", el.dataset.key);
    } else {
      el.dataset.open = "";
      el.classList.remove("selected");
    }
    // En el celular cada tarjeta es su propia pantalla: se navega (así el «atrás» vuelve al informe); en escritorio
    // se elige en la dirección sin tocar el historial.
    if (isMobile()) {
      if (open && router.current().card !== el.dataset.key) router.go({ session: S().current, card: el.dataset.key });
      else if (!open && screen() === "query") router.go({ session: S().current });
    } else if (open && S().current != null) {
      router.replace({ session: S().current, card: el.dataset.key });
    }
    el.querySelector(":scope > .ed-row")?.setAttribute("aria-expanded", String(open));
  }

  // Ir a una tarjeta: se abre en la bitácora, se elige en la dirección y se trae a la vista.
  function focusCard(key) {
    if (!key) return;
    const el = sessionCards.cards.get(key)?.el || $(`#ed-log > [data-key="${CSS.escape(key)}"]`);
    if (!el) return;
    if (ui.filter !== "all" && !matches(el, ui.filter)) {
      ui.filter = "all";
      applyFilter();
    }
    toggleEntry(el, true);
    el.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  // --- conexiones, Slack y remoto (las píldoras de la barra) ---------------------------------------------------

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
    $("#ed-conn-list").replaceChildren(...(items.length ? items.map((c) => {
      const li = document.createElement("li");
      li.dataset.status = c.status;
      li.innerHTML = `<span class="ed-cicon" aria-hidden="true"></span><span class="ed-cname"></span><span class="ed-cstate"></span><span class="ed-cdetail"></span>`;
      $(".ed-cicon", li).innerHTML = ICONS[c.status] || ICONS.unknown;
      $(".ed-cname", li).textContent = connName(c.name);
      $(".ed-cstate", li).textContent = words[c.status] || c.status;
      $(".ed-cdetail", li).textContent = c.details.filter(Boolean).join("\n");
      return li;
    }) : [Object.assign(document.createElement("li"), { className: "ed-empty", textContent: "Sin chequeos todavía." })]));
    const fail = items.filter((c) => c.status === "fail").length;
    const warn = items.filter((c) => c.status === "warn" || c.status === "unknown").length;
    const btn = $("#ed-conns");
    btn.dataset.state = !items.length ? "unknown" : fail ? "fail" : warn ? "warn" : "ok";
    $(".ed-pill-label", btn).textContent = !items.length ? "Conexiones" : fail ? `${fail} ${fail === 1 ? "conexión falla" : "conexiones fallan"}`
      : warn ? `${warn} con aviso` : "Conexiones ok";
    $(".ed-pill-short", btn).textContent = !items.length ? "Conexiones" : fail ? `${fail} ${fail === 1 ? "falla" : "fallan"}`
      : warn ? `${warn} avisan` : "Conexiones";
    btn.dataset.tip = !items.length ? "Conexiones sin revisar" : fail ? `Conexiones: ${fail} con falla` : warn ? `Conexiones: ${warn} con aviso` : "Conexiones ok";
    $("#ed-conn-when").textContent = h ? `revisado ${relTime(h.ts)}` : "";
    if (typeof settingsView !== "undefined" && settingsView) settingsView.onHealth(h);
  }

  let rechecking = null;
  function recheckHealth() {
    if (rechecking) return rechecking;
    const btn = $("#ed-recheck");
    btn.disabled = true;
    btn.classList.add("spinning");
    $("#ed-conn-when").textContent = "revisando…";
    rechecking = (async () => {
      try {
        const r = await actions.recheckHealth();
        if (r.ok) renderHealth(await r.json());
        else $("#ed-conn-when").textContent = `falló (HTTP ${r.status})`;
      } catch {
        $("#ed-conn-when").textContent = "falló: el visor no respondió";
      } finally {
        btn.disabled = false;
        btn.classList.remove("spinning");
        rechecking = null;
      }
    })();
    return rechecking;
  }

  let remoteBusy = false;

  async function refreshRemote() {
    if (remoteBusy) return;
    const fresh = await actions.remote(S().current);
    if (remoteBusy) return;
    ui.remote = fresh && !fresh.active && !fresh.error && ui.remote?.error ? { ...fresh, error: ui.remote.error } : fresh;
    renderRemote();
  }

  function renderRemote() {
    const st = ui.remote;
    const btn = $("#ed-remote");
    btn.dataset.state = st?.active ? "ok" : st?.error ? "warn" : "off";
    btn.dataset.tip = !st ? "Visor remoto" : st.active ? "Visor remoto encendido (Tailscale)" : st.error ? `Visor remoto apagado: ${st.error}` : "Visor remoto apagado";
    $(".ed-pill-label", btn).textContent = st?.active ? "Remoto encendido" : "Remoto";
    $(".ed-pill-short", btn).textContent = st?.active ? "Remoto · on" : "Remoto";
    $("#ed-remote-status").textContent = !st ? "Sin datos del visor remoto." : st.active
      ? `Encendido por Tailscale en ${st.url}.` : st.error ? `Apagado: ${st.error}` : "Apagado.";
    $("#ed-remote-when").textContent = st?.active && st.since ? relTime(st.since * 1000) : "";
    const on = !!st?.active;
    $("#ed-remote-link").hidden = $("#ed-remote-warn").hidden = $("#ed-remote-copy").hidden = $("#ed-remote-stop").hidden = !on;
    $("#ed-remote-start").hidden = on || !st;
    if (on) {
      $("#ed-remote-link code").textContent = st.link;
      $("#ed-remote-warn").textContent = `Solo abre desde los dispositivos de Tailscale de ${st.login}, hasta que lo apagues.`;
    }
  }

  async function startRemote() {
    const btn = $("#ed-remote-start");
    btn.disabled = true;
    remoteBusy = true;
    $("#ed-remote-status").textContent = "Encendiendo Tailscale Serve…";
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

  function renderSlack(st) {
    ui.slack = st;
    const btn = $("#ed-slack");
    btn.hidden = false;
    const failing = st.enabled && (st.last_error || st.listener_error);
    btn.dataset.state = st.analyzing ? "run" : failing ? "fail" : st.enabled ? "ok" : "off";
    $(".ed-pill-label", btn).textContent = st.analyzing ? "Slack: analizando…" : failing ? "Slack: con problemas"
      : st.enabled ? `Slack: vigilando · ${st.today}/${st.max_per_day}` : "Slack: apagada";
    $(".ed-pill-short", btn).textContent = "Slack";
    btn.dataset.tip = st.analyzing ? "Slack: analizando…" : failing ? "Slack: con problemas"
      : st.enabled ? `Slack: vigilando · ${st.today}/${st.max_per_day} análisis hoy` : "Slack: vigilancia apagada";
  }

  // Las píldoras abren su panel debajo, alineado a la derecha del botón.
  function pillPop(pop, button) {
    popovers.toggle(pop, button);
    if (!popovers.isOpen(pop)) return;
    const r = button.getBoundingClientRect();
    pop.style.top = `${r.bottom + 8}px`;
    pop.style.bottom = "auto";
    pop.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
    pop.style.left = "auto";
  }

  // --- pantallas y en vivo ---------------------------------------------------------------------------------------

  function syncTitle() {
    const view = currentView();
    const titles = { knowledge: "Conocimiento · ", settings: "Ajustes · ", skills: "Skills · " };
    const session = view === "sessions" ? currentSession() : null;
    document.title = `${titles[view] || (session ? `${session.card || session.name} · ` : "")}casebook`;
  }

  function showView(view) {
    ui.root.querySelector(".ed").dataset.view = view;
    const report = $("#ed-report");
    if (report) report.hidden = view !== "sessions";
    ["settings", "skills", "knowledge"].forEach((v) => {
      const el = $(`#${v}-view`);
      if (el) el.hidden = v !== view;
    });
    document.querySelectorAll("[data-view]").forEach((a) =>
      a.dataset.view === view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    syncTitle();
    setScreen();
  }

  function route() {
    const r = router.current();
    showView(r.view);
    if (r.view === "settings") return settingsView.show();
    if (r.view === "knowledge") return knowledgeView.show();
    if (r.view === "skills") return skillsView.show();
    if (r.session == null) {
      if (S().current != null && !isMobile()) router.replace({ session: S().current });
      setScreen();
      return;
    }
    if (r.session !== S().current) session_.open(r.session);
    else if (r.card) focusCard(r.card);
    setScreen();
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
          sessionCards.apply(ev, change.live).forEach(refresh);
        }
        if (ev.type === "query.pinned" || ev.type === "query.unpinned") refreshEvidence();
        if (change.live) live = true;
      }
    }
    if (live) {
      renderHead();
      applyFilter();
    }
  }

  // Ya están todos los eventos guardados: las ejecuciones y lo que pida la dirección.
  function loaded() {
    sessionCards.loaded();
    const key = router.current().card;
    renderHead();
    applyFilter();
    renderList();
    setScreen();
    if (key) requestAnimationFrame(() => focusCard(key));
  }

  async function onEvent(ev) {
    if (onboarding?.demo) return;
    const started = await session_.receive(ev);
    const follow = $("#ed-follow");
    if (started && (follow?.checked || S().current == null)) {
      if (currentView() === "sessions") router.go({ session: ev.session_id });
      else await session_.open(ev.session_id);
      return;
    }
    if (ev.type === "health" && ev.session_id !== S().current) renderHealth({ ts: ev.ts, checks: ev.payload.checks });
    renderList();
  }

  function onStatus(status) {
    const dot = $("#ed-live");
    if (!dot) return;
    dot.classList.toggle("live", status !== "lost");
    dot.dataset.tip = status === "polling" ? "En vivo por consultas periódicas (el SSE no conecta)"
      : status === "lost" ? "Sin conexión con el servidor" : "Conexión en vivo con el servidor";
    if (status === "lost") void pwa.lost();
  }

  // --- montar y desmontar ----------------------------------------------------------------------------------------

  casebook.templates.register({
    id: "editorial",
    async mount(root) {
      ui.root = root;
      root.innerHTML = MARKUP;
      fillIcons(root);
      const main = $(".ed-main", root);

      $("#ed-m-search").addEventListener("click", () => ui.palette.open());
      ui.palette = createPalette({
        slot: root,
        commands: () => [
          paletteCommands.newQuery,
          paletteCommands.copyMarkdown,
          { label: "Revisar las conexiones", icon: "refresh", run: () => { recheckHealth(); if (!popovers.isOpen($("#ed-conn-pop"))) pillPop($("#ed-conn-pop"), $("#ed-conns")); } },
          { label: "Slack: vigilancia y análisis", icon: "slack", when: () => !$("#ed-slack").hidden, run: () => popovers.isOpen($("#ed-slack-pop")) || pillPop($("#ed-slack-pop"), $("#ed-slack")) },
          { label: "Visor remoto", icon: "external", run: () => { refreshRemote(); if (!popovers.isOpen($("#ed-remote-pop"))) pillPop($("#ed-remote-pop"), $("#ed-remote")); } },
          paletteCommands.knowledge,
          paletteCommands.skills,
          paletteCommands.settings,
        ],
      });
      palette = ui.palette; // la guía (onboarding.js) la busca con ese nombre
      $("#ed-search").addEventListener("click", ui.palette.open);
      $(".ed-key", root).textContent = ui.palette.shortcut;
      ui.modal = createCardModal({ slot: root, onGoto: focusCard });
      cardModal = ui.modal;
      sessionCards.use({ add: place, focus: focusCard, cite: (id) => (S().selected === id ? focusCard(id) : ui.modal.show(sessionCards.cards.get(id).el, id)), health: renderHealth });
      casebook.ui.focusCard = focusCard;
      casebook.ui.recheckHealth = recheckHealth;

      // Lista de sesiones
      root.querySelectorAll(".ed-seg button").forEach((b) => b.addEventListener("click", () => setFilter(b.dataset.filter)));
      $("#ed-version").textContent = S().meta.version ? `v${S().meta.version}` : "";
      $("#ed-guide").addEventListener("click", () => onboarding?.start());

      // Slack, conexiones y remoto
      slackPanel = createSlackPanel({ slot: $("#ed-slack-pop", root), onState: renderSlack });
      $("#ed-slack").addEventListener("click", (e) => pillPop($("#ed-slack-pop"), e.currentTarget));
      $("#ed-conns").addEventListener("click", (e) => pillPop($("#ed-conn-pop"), e.currentTarget));
      $("#ed-recheck").addEventListener("click", recheckHealth);
      $("#ed-remote").addEventListener("click", (e) => {
        refreshRemote();
        pillPop($("#ed-remote-pop"), e.currentTarget);
      });
      $("#ed-remote-start").addEventListener("click", startRemote);
      $("#ed-remote-stop").addEventListener("click", stopRemote);
      $("#ed-remote-copy").addEventListener("click", async (e) => {
        await navigator.clipboard.writeText(ui.remote.link);
        notice("Copiado", "El link del visor remoto quedó en el portapapeles.");
      });

      // Vistas compartidas
      settingsView = createSettingsView(main);
      skillsView = createSkillsView(main);
      knowledgeView = createKnowledgeView(main);
      fillIcons(root);

      lifetime.onEnd(store.subscribe(onBatch));
      lifetime.onEnd(router.onChange(route));
      lifetime.listen(mobileQuery, "change", () => {
        popovers.hide();
        setScreen();
      });
      lifetime.every(() => {
        renderList();
        if (ui.health && !rechecking) $("#ed-conn-when").textContent = `revisado ${relTime(ui.health.ts)}`;
      }, 30_000);
      lifetime.every(refreshRemote, 15_000);

      renderHealth(S().health);
      renderList();
      const id = router.current().session ?? S().current ?? S().sessions[0]?.id ?? null;
      if (id != null && currentView() === "sessions" && router.current().session == null && !isMobile()) router.replace({ session: id });
      showView(currentView());
      setScreen();
      await session_.open(id);
      if (currentView() === "settings") settingsView.show();
      skillsView.init();
      if (currentView() === "skills") skillsView.show();
      if (currentView() === "knowledge") knowledgeView.show();
      void refreshRemote();
      onboarding = createOnboarding(); // la guía: sus pasos son los de esta plantilla
    },
    // La guía de B: sus propios pasos (onboarding.js arma la entrada y el cierre y le presta los guiones de la demo).
    tour(guide) {
      const queries = guide.queries;
      const entry = () => document.querySelector('#ed-log > .card[data-open]') || document.querySelector("#ed-log");
      return [
        {
          id: "sesiones",
          kicker: "Sesiones",
          title: "Las sesiones, agrupadas por día",
          text: "Cada caso con su card, su título en serif y su estado. Los filtros separan cards, Slack y errores; el reloj deja "
            + "solo la semana, y ⌘K busca en todas a la vez.",
          target: () => document.querySelector(".ed-list .ed-case[aria-current='page']") || document.querySelector(".ed-list .ed-case"),
          place: "right",
          async enter() {
            await guide.showCase();
          },
        },
        {
          id: "informe",
          kicker: "El caso",
          title: "La sesión se lee como un informe",
          text: "Arriba, de qué card es y cuándo se abrió; enseguida la conclusión, con lo que se consultó y lo que costó, antes "
            + "que la evidencia que la sostiene.",
          target: () => document.querySelector(".ed-verdict"),
          place: "bottom",
          async enter() {
            await guide.showCase();
          },
        },
        {
          id: "bitacora",
          kicker: "Bitácora",
          title: "Una línea por evento",
          text: "Toda la investigación en orden: consultas, notas y conexiones. Al hacer clic en una se abre en su lugar, con su "
            + "resultado completo, sin salir del informe.",
          target: () => document.querySelector("#ed-log"),
          place: "top",
          async enter() {
            await guide.showCase();
            guide.play("opensearch");
            await guide.done("opensearch");
          },
        },
        {
          id: "consulta",
          kicker: "Consultas",
          title: "El detalle, sin cambiar de pantalla",
          text: "La tabla con sus filas y el CSV, la consulta tal como se corrió y sus parámetros. Desde acá se repite, se edita "
            + "y se fija como evidencia.",
          target: entry,
          place: "bottom",
          async enter() {
            await guide.showCase();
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
          target: () => document.querySelector("#ed-log > .card[data-open] .approval:not([hidden])"),
          place: "top",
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
          id: "conclusion",
          kicker: "Conclusión",
          title: "El cierre, listo para copiar",
          text: "Claude deja el borrador para la card; los botones de arriba lo copian con formato para Jira o Slack. Nunca se "
            + "publica solo.",
          target: () => document.querySelector(".ed-verdict"),
          place: "bottom",
          async enter() {
            await guide.showCase();
            await guide.done("cloudwatch");
            guide.play("note");
            guide.play("draft");
            await guide.done("draft");
            await guide.waitFor(() => document.querySelector("#ed-see-draft:not([hidden])"));
          },
        },
        {
          id: "evidencia",
          kicker: "Evidencia clave",
          title: "Lo que sostiene la respuesta",
          text: "Las consultas fijadas quedan arriba, con un adelanto de su tabla: la prueba a mano para volver a ella sin buscar "
            + "en la bitácora.",
          target: () => document.querySelector("#ed-evidence-sec:not([hidden])"),
          place: "bottom",
          async enter() {
            await guide.showCase();
            guide.emit(guide.caseId, "query.pinned", {}, queries.os);
            guide.emit(guide.caseId, "query.pinned", {}, queries.cw);
            await guide.waitFor(() => document.querySelector(".ed-ev-card"));
          },
        },
        {
          id: "estado",
          kicker: "El sistema",
          title: "Slack y las conexiones, a mano",
          text: "Las píldoras de la barra dicen si Slack está vigilando y cómo responden las conexiones; el visor remoto se "
            + "enciende al lado.",
          target: () => document.querySelector("#ed-conn-pop:not([hidden]) .ed-panel"),
          place: "bottom",
          async enter() {
            pillPop($("#ed-conn-pop"), $("#ed-conns"));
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
