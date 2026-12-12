// Plantilla C · Consola: casos como pestañas arriba, la lista de consultas de la sesión elegida a la izquierda y la
// consulta elegida en el inspector de la derecha, actualizado en vivo. ⌘K abre la paleta (casos, búsqueda y
// comandos); la barra de estado de abajo junta conexiones, Slack y «seguir activa». Se registra en el motor
// (core/templates.js): mount arma su marcado en #app y conecta todo; lo que escucha en document o window va por
// lifetime, así unmount no deja nada vivo.

const CONSOLA_MARKUP = `<header class="topbar">
  <a class="logo" href="#/sessions" aria-label="casebook · sesiones"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 22 20H2z" fill="currentColor"/></svg></a>
  <nav class="case-tabs" id="case-tabs" aria-label="Casos abiertos"></nav>
  <button class="tab-add" id="tab-add" aria-label="Abrir otro caso" data-tip="Abrir otro caso (⌘K)"><span class="btn-icon" data-icon="plus" aria-hidden="true"></span></button>
  <span class="grow"></span>
  <button class="cmdk" id="cmdk-open" aria-haspopup="dialog" aria-controls="palette"><span class="btn-icon" data-icon="os" aria-hidden="true"></span><span class="cmdk-text">Ir a caso, consulta o comando…</span><kbd class="cmdk-key">⌘K</kbd></button>
</header>

<nav class="rail" aria-label="Secciones">
  <a href="#/sessions" class="nav-item" data-view="sessions" aria-current="page" data-tip="Sesiones" data-tip-place="right">
    <span class="nav-icon" data-icon="sessions" aria-hidden="true"></span><span class="nav-label">Sesiones</span><span class="nav-count" id="session-count" hidden></span>
  </a>
  <a href="#/knowledge" class="nav-item" data-view="knowledge" data-cap="knowledge" data-tip="Conocimiento" data-tip-place="right">
    <span class="nav-icon" data-icon="db" aria-hidden="true"></span><span class="nav-label">Conocimiento</span>
  </a>
  <a href="#/skills" class="nav-item" data-view="skills" data-cap="skills" data-tip="Skills" data-tip-place="right">
    <span class="nav-icon" data-icon="skills" aria-hidden="true"></span><span class="nav-label">Skills</span><span class="nav-badge" id="skills-badge" hidden></span>
  </a>
  <a href="#/settings" class="nav-item" data-view="settings" data-cap="settings" data-tip="Ajustes" data-tip-place="right">
    <span class="nav-icon" data-icon="settings" aria-hidden="true"></span><span class="nav-label">Ajustes</span>
  </a>
</nav>

<main>
  <section id="onboarding-welcome" class="guide-welcome" aria-labelledby="guide-welcome-title" hidden>
    <div><h2 id="guide-welcome-title">Tu primera investigación, paso a paso</h2>
    <p>Recorre el visor con un caso de ejemplo: cómo llegan las consultas, lo que cuestan y dónde queda la respuesta. Tus sesiones vuelven al terminar.</p></div>
    <button id="onboarding-start" class="primary" data-cap="guide">Empezar guía</button>
    <button id="onboarding-dismiss" class="ghost">Ahora no</button>
  </section>
  <div id="sessions-view" class="console">
    <section class="m-cases" id="m-cases" aria-labelledby="m-cases-title">
      <header class="m-cases-head">
        <svg class="m-logo" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 22 20H2z" fill="currentColor"/></svg>
        <h1 id="m-cases-title">Casos</h1>
        <span class="grow"></span>
        <button class="m-fab" id="m-palette" aria-label="Comandos y búsqueda en todas las sesiones"><span class="btn-icon" data-icon="plus" aria-hidden="true"></span></button>
      </header>
      <label class="m-search"><span class="btn-icon" data-icon="os" aria-hidden="true"></span>
        <input type="search" id="m-search" placeholder="Buscar caso, consulta o nota" aria-label="Buscar caso, consulta o nota" enterkeyhint="search" autocomplete="off" spellcheck="false"></label>
      <div class="m-chips" id="m-chips" role="group" aria-label="Filtrar casos"></div>
      <div class="m-list" id="m-list"></div>
    </section>
    <section class="list-col" aria-label="Consultas de la sesión">
      <div class="m-nav">
        <a class="m-back" href="#/sessions"><span class="btn-icon" data-icon="chevron" aria-hidden="true"></span>Casos</a>
        <span class="grow"></span>
        <button class="m-more" id="m-more" aria-label="Acciones de la sesión" aria-expanded="false">⋯</button>
      </div>
      <header class="session-head" id="session-head">
        <p class="empty">Todavía no hay sesiones. Pídele a Claude que investigue un caso, por ejemplo: «Investiga <span class="card-example">CASO-1234</span>». Aquí verás las consultas y los hallazgos.</p>
      </header>
      <div class="list-scroll" id="list-scroll">
        <div class="th" aria-hidden="true"><span></span><span>svc</span><span>env</span><span>consulta</span><span class="n">filas</span><span class="n">ms</span><span class="n">hora</span></div>
        <p class="filtered-empty" id="filtered-empty" hidden>Ninguna consulta coincide con el filtro.</p>
        <ol class="timeline" id="timeline" aria-label="Consultas y notas"></ol>
      </div>
      <footer class="conclusion" id="conclusion" hidden data-cap="conclusion">
        <div class="conc-head">
          <button class="conc-label link-plain" data-tip="Ver la nota completa"><span>Conclusión</span> · <span class="conc-kind"></span></button>
          <span class="grow"></span>
          <button class="ghost conc-copy" data-target="jira" data-cap="copy-jira" data-tip="Copiar con formato para pegar en un comentario de Jira"><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>jira</span></button>
          <button class="ghost conc-copy" data-target="slack" data-cap="copy-slack" data-tip="Copiar con formato para pegar en Slack"><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>slack</span></button>
        </div>
        <p class="conc-text"></p>
      </footer>
      <button class="primary m-new-query" id="m-new-query"><span class="btn-icon" data-icon="spark" aria-hidden="true"></span><span>Nueva consulta</span></button>
      <div class="col-resize" id="list-resize" role="separator" aria-orientation="vertical" tabindex="0"
           aria-label="Ancho de la lista" data-tip="Arrastra para cambiar el ancho · doble clic: el de siempre" data-tip-place="right"></div>
    </section>
    <section class="inspector" id="inspector" aria-label="Detalle">
      <div class="m-nav">
        <button class="m-back" id="m-back-case"><span class="btn-icon" data-icon="chevron" aria-hidden="true"></span><span class="m-back-label">Caso</span></button>
      </div>
      <div class="inspector-empty" id="inspector-empty"><p class="empty">Elige una consulta de la lista para ver su resultado.</p></div>
      <ul class="cards" id="cards"></ul>
      <aside class="summary" id="summary" aria-label="Resumen de la sesión" hidden>
        <h2 class="summary-title">Resumen de la sesión</h2>
        <section class="panel" id="sum-stats"><h2>Gastos por servicio</h2><div class="stats" aria-label="Llamadas por servicio"></div></section>
        <section class="panel thread-panel" id="sum-thread" hidden>
          <h2><span class="btn-icon" data-icon="slack" aria-hidden="true"></span>Hilo de Slack</h2>
          <p class="thread-hint">Lee las respuestas nuevas del hilo y, si hay algo, las analiza en esta sesión.</p>
          <button class="slack-latest thread-check"><span class="btn-icon" data-icon="slack" aria-hidden="true"></span><span class="label">Revisar respuestas del hilo</span></button>
          <div class="thread-status" aria-live="polite" hidden></div>
        </section>
        <section class="panel" id="sum-notes" hidden>
          <h2>Conclusiones</h2>
          <ul class="sum-notes"></ul>
        </section>
        <section class="panel" id="sum-draft" hidden>
          <h2>Borrador para <span class="draft-card"></span></h2>
          <p class="sum-draft-text"></p>
          <div class="sum-actions">
            <button class="copy-draft" data-target="jira" data-tip="Copiar con formato para pegar en un comentario de Jira"><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>Jira</span></button>
            <button class="copy-draft" data-target="slack" data-tip="Copiar con formato para pegar en Slack"><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>Slack</span></button>
            <button class="ghost see-draft">Ver completo</button>
          </div>
        </section>
        <section class="panel" id="sum-sources" hidden>
          <h2>Fuentes consultadas</h2>
          <ul class="sum-sources"></ul>
        </section>
      </aside>
    </section>
  </div>

</main>

<footer class="statusbar" aria-label="Estado">
  <button class="sb-conns" id="sb-conns" data-cap="connections" aria-expanded="false" aria-controls="conn-pop" data-tip="Estado de las conexiones"></button>
  <button class="sb-msum" id="sb-msum" aria-controls="conn-pop"><span class="sb-dot" aria-hidden="true"></span><span class="sb-msum-text">conexiones</span></button>
  <span class="sb-when"><span id="conn-when"></span><button class="icon-btn" id="recheck" data-cap="recheck" data-tip="Revisar las conexiones ahora" aria-label="Revisar las conexiones ahora"></button></span>
  <span class="grow"></span>
  <button class="sb-item sb-remote" id="sb-remote" data-cap="remote" aria-expanded="false" aria-controls="remote-pop" hidden><span class="sb-dot" aria-hidden="true"></span><span class="sb-remote-text">remoto</span><span class="sb-remote-state"></span></button>
  <button class="sb-item sb-slack" id="sb-slack" data-cap="slack" aria-expanded="false" aria-controls="slack-pop" hidden><span class="sb-dot" aria-hidden="true"></span><span class="sb-slack-text">slack</span></button>
  <label class="sb-item sb-follow" data-tip="Cuando empieza o se retoma una sesión (tuya o de un análisis de Slack), el visor salta a ella.&#10;Desmárcalo para quedarte en la que estás leyendo." data-tip-place="top"><input type="checkbox" id="follow" checked data-cap="follow"><span>seguir activa</span></label>
  <span class="sb-item sb-version"><span class="dot" id="conn" data-cap="live" data-tip="Conexión en vivo con el servidor"></span><span id="version" data-cap="version"></span></span>
</footer>

<div class="popover conn-pop" id="conn-pop" hidden>
  <section class="conn-panel" aria-labelledby="conn-title">
    <div class="conn-head">
      <span class="conn-title" id="conn-title">Conexiones</span>
      <span class="conn-summary" id="conn-summary"></span>
    </div>
    <div class="conn-body" id="conn-body">
      <ul class="conn-list" id="conn-list"><li class="conn-empty">Sin chequeos todavía.</li></ul>
    </div>
  </section>
</div>

<div class="popover remote-pop" id="remote-pop" hidden>
  <section class="conn-panel remote-panel" aria-labelledby="remote-title">
    <div class="conn-head"><span class="conn-title" id="remote-title">Acceso remoto</span><span class="conn-when" id="remote-when"></span></div>
    <p class="remote-status" id="remote-status" aria-live="polite"></p>
    <div class="remote-link" id="remote-link" hidden><code></code></div>
    <p class="remote-warn" id="remote-warn" hidden></p>
    <div class="remote-actions">
      <button class="primary" id="remote-copy" hidden><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>Copiar link</span></button>
      <button class="danger" id="remote-stop" hidden>Apagar</button>
      <button class="primary" id="remote-start" hidden><span class="btn-icon" data-icon="external" aria-hidden="true"></span><span>Encender</span></button>
    </div>
  </section>
</div>

<div class="popover slack-pop" id="slack-pop" hidden>
  <section class="conn-panel slack-panel" id="slack-panel" aria-labelledby="slack-title" hidden>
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
  </section>
</div>

<dialog id="palette" class="palette" aria-label="Ir a caso, consulta o comando">
  <div class="pal-input">
    <span class="btn-icon" data-icon="os" aria-hidden="true"></span>
    <input type="search" id="search" data-cap="global-search" class="search" placeholder="Busca un caso, texto en las sesiones o un comando" aria-label="Buscar casos, consultas y comandos" autocomplete="off" spellcheck="false">
    <kbd>esc</kbd>
  </div>
  <div class="pal-body">
    <ul class="pal-commands" id="pal-commands" aria-label="Comandos"></ul>
    <div class="session-filters" data-cap="session-filter">
      <div class="seg" role="group" aria-label="Origen de la sesión">
        <button class="seg-btn" data-origin="all" aria-pressed="true"><span>Todas</span><span class="count"></span></button>
        <button class="seg-btn" data-origin="card" aria-pressed="false"><span class="label">Cards</span><span class="count"></span></button>
        <button class="seg-btn" data-origin="slack" aria-pressed="false"><span class="btn-icon" data-icon="slack" aria-hidden="true"></span><span>Slack</span><span class="count"></span></button>
      </div>
      <div class="refine" role="group" aria-label="Refinar">
        <button class="chip-toggle" data-refine="errors" aria-pressed="false"><span class="btn-icon" data-icon="warn" aria-hidden="true"></span>Con errores</button>
        <button class="chip-toggle" data-refine="week" aria-pressed="false"><span class="btn-icon" data-icon="clock" aria-hidden="true"></span>Esta semana</button>
      </div>
    </div>
    <nav id="sessions" aria-label="Sesiones" data-cap="session-list"></nav>
    <div class="pager" id="session-pager" hidden>
      <button class="ghost" id="pager-prev" aria-label="Página anterior">‹</button>
      <span id="pager-info" aria-live="polite"></span>
      <button class="ghost" id="pager-next" aria-label="Página siguiente">›</button>
    </div>
    <nav id="search-results" aria-label="Resultados de búsqueda" hidden></nav>
  </div>
  <div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> moverse</span><span><kbd>↵</kbd> abrir</span><span><kbd>esc</kbd> cerrar</span></div>
</dialog>

<dialog id="card-modal" class="card-modal" aria-label="Consulta citada">
  <div class="modal-bar">
    <button class="ghost modal-goto">Ver en el timeline</button>
    <button class="icon-btn modal-close" aria-label="Cerrar" data-icon="close"></button>
  </div>
  <ul class="modal-body"></ul>
</dialog>
<dialog id="slack-enable-modal" class="card-modal slack-enable-modal" aria-labelledby="slack-enable-title">
  <div class="modal-bar">
    <h2 id="slack-enable-title">Activar vigilancia de Slack</h2>
    <button class="icon-btn modal-close" aria-label="Cerrar" data-icon="close"></button>
  </div>
  <div class="modal-body">
    <p class="modal-desc">
      Selecciona desde qué momento deseas comenzar a monitorear los mensajes del canal:
    </p>
    <div class="slack-lookback-options" role="radiogroup" aria-label="Momento de inicio">
      <label class="lookback-option">
        <input type="radio" name="slack-lookback" value="0" checked>
        <div class="option-content">
          <span class="option-title">⚡ Solo tiempo real (Recomendado)</span>
          <span class="option-desc">Analiza únicamente los mensajes nuevos que lleguen a partir de ahora.</span>
        </div>
      </label>
      <label class="lookback-option lookback-option-custom">
        <input type="radio" name="slack-lookback" value="custom">
        <div class="option-content">
          <span class="option-title">🕒 Mensajes anteriores</span>
          <span class="option-desc">
            Analizar mensajes recibidos en las últimas
            <span class="lookback-input-group">
              <input type="number" id="slack-custom-hours" min="1" max="24" value="1" step="1" aria-label="Horas hacia atrás">
              <span class="unit">horas</span>
            </span>
            (mínimo 1 h, máximo 24 h).
          </span>
          <div class="quick-presets">
            <button type="button" class="chip-preset" data-hours="1">1h</button>
            <button type="button" class="chip-preset" data-hours="2">2h</button>
            <button type="button" class="chip-preset" data-hours="3">3h</button>
            <button type="button" class="chip-preset" data-hours="6">6h</button>
            <button type="button" class="chip-preset" data-hours="12">12h</button>
            <button type="button" class="chip-preset" data-hours="24">24h</button>
          </div>
        </div>
      </label>
    </div>
    <div class="modal-actions">
      <button type="button" class="ghost modal-cancel">Cancelar</button>
      <button type="button" class="primary modal-confirm">Activar vigilancia</button>
    </div>
  </div>
</dialog>
<template id="tpl-draft">
  <li class="card draft">
    <div class="card-head">
      <span class="svc-icon" aria-hidden="true"></span>
      <span class="purpose">Borrador para <span class="draft-card"></span></span>
      <span class="meta">no publicado</span>
      <button class="draft-history" hidden data-cap="draft-history" aria-haspopup="dialog">Editado</button>
      <button class="copy-draft" data-target="jira" data-tip="Copiar con formato para pegar en un comentario de Jira"><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>Jira</span></button>
      <button class="copy-draft" data-target="slack" data-tip="Copiar con formato para pegar en Slack"><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>Slack</span></button>
      <time></time>
    </div>
    <p class="note-text"></p>
  </li>
</template>

<template id="tpl-note">
  <li class="card note">
    <div class="card-head">
      <span class="svc-icon" aria-hidden="true"></span>
      <span class="purpose">Nota de Claude</span>
      <time></time>
    </div>
    <p class="note-text"></p>
  </li>
</template>
`;

// Servicio por prefijo de tool (core/model.js). Los íconos están en core/icons.js.
const { SERVICES, svcOf } = model;

// Lo del visor (meta, sesiones, filtro, pestañas, sesión abierta y tarjeta elegida) vive en core/store.js, que
// avisa cada cambio; state lo expone con el mismo nombre. Lo demás es de cómo dibuja Consola.
const STORE_KEYS = ["meta", "sessions", "sessionFilter", "tabs", "current", "selected", "analyzingSession"];
const state = {
  sessionPage: 0,
  pagedFor: null,     // sesión cuya página ya se mostró, para saltar a la página de la sesión abierta
  // El modelo de la sesión mostrada (consultas, notas, borrador, stats…) vive en core/store.js.
  get session() {
    return store.state.session;
  },
  // Lo que dibuja Consola para esa sesión (el dato vive en state.session):
  cards: new Map(),   // query_id -> {el, timer}: la tarjeta de cada consulta
  draftEls: new Map(), // card -> tarjeta del borrador
  filter: { kind: "all", text: "" },
  focusNext: null,    // la consulta manual recién lanzada: se enfoca al llegar su tarjeta
};
for (const key of STORE_KEYS) {
  Object.defineProperty(state, key, { get: () => store.state[key], set: (value) => store.set(key, value) });
}
const SUMMARY = "resumen";


// --- sesiones --------------------------------------------------------------------------------------------

async function loadSessions() {
  await session.loadSessions();
  renderSessions();
}

// De dónde viene la sesión y si pasa el filtro: core/selectors.js, con el prefijo de cards del pack.
const sessionOrigin = (s) => selectors.sessionOrigin(s, state.meta.card_prefix);
const sessionRefined = (s, f = state.sessionFilter) => selectors.sessionRefined(s, f);
const sessionVisible = (s) => selectors.sessionVisible(s, state.sessionFilter, state.meta.card_prefix);
const sessionRunning = (s) =>
  s.id === state.analyzingSession || (s.id === state.current && model.totals(state.session).running > 0);

state.sessionFilter = prefs.sessionFilter(); // se recuerda en este navegador

function renderSessionFilters() {
  const f = state.sessionFilter;
  // Cada origen cuenta lo que mostraría con los refinamientos activos.
  const refined = state.sessions.filter((s) => sessionRefined(s));
  const counts = { all: refined.length, card: 0, slack: 0 };
  refined.forEach((s) => {
    const o = sessionOrigin(s);
    if (o in counts) counts[o] += 1;
  });
  document.querySelectorAll(".seg-btn").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.origin === f.origin));
    $(".count", b).textContent = counts[b.dataset.origin];
  });
  document.querySelectorAll(".chip-toggle").forEach((b) => b.setAttribute("aria-pressed", String(!!f[b.dataset.refine])));
}

function setSessionFilter(change) {
  state.sessionFilter = { ...state.sessionFilter, ...change };
  state.sessionPage = 0;
  prefs.saveSessionFilter(state.sessionFilter);
  renderSessions();
}

const SESSIONS_PER_PAGE = 20;

function renderSessions() {
  $("#session-count").textContent = state.sessions.length || "";
  renderTabs();
  if (typeof renderMobileCases === "function") renderMobileCases();
  renderSessionFilters();
  const nav = $("#sessions");
  // Mismo orden que /api/sessions, también al recibir actividad por SSE.
  selectors.sortSessions(state.sessions);
  const visible = state.sessions.filter(sessionVisible);
  const pages = Math.max(1, Math.ceil(visible.length / SESSIONS_PER_PAGE));
  if (state.pagedFor !== state.current) {
    const i = visible.findIndex((s) => s.id === state.current);
    if (i >= 0) state.sessionPage = Math.floor(i / SESSIONS_PER_PAGE);
    state.pagedFor = state.current;
  }
  state.sessionPage = Math.min(state.sessionPage, pages - 1);
  const from = state.sessionPage * SESSIONS_PER_PAGE;
  const shown = visible.slice(from, from + SESSIONS_PER_PAGE);
  $("#session-pager").hidden = pages < 2;
  $("#pager-info").textContent = `${from + 1}–${from + shown.length} de ${visible.length}`;
  $("#pager-prev").disabled = state.sessionPage === 0;
  $("#pager-next").disabled = state.sessionPage >= pages - 1;
  if (!shown.length) {
    nav.innerHTML = `<p class="empty">${state.sessions.length ? "Ninguna sesión coincide." : "Sin sesiones."}</p>`;
    return;
  }
  nav.replaceChildren(
    ...shown.map((s) => {
      const a = document.createElement("a");
      a.href = `#/sessions/${s.id}`;
      if (s.id === state.current) a.setAttribute("aria-current", "page");
      a.innerHTML = `<span class="name"><span class="label"></span></span><span class="sub"></span>`;
      $(".label", a).textContent = s.name;
      if (s.id === state.analyzingSession) {
        a.classList.add("analyzing");
        const orb = document.createElement("span");
        orb.className = "run-orb";
        orb.dataset.tip = "El análisis automático está trabajando en esta sesión";
        $(".name", a).prepend(orb);
      }
      if (s.errors) {
        const err = document.createElement("span");
        err.className = "err";
        err.textContent = `${s.errors} ✗`;
        err.dataset.tip = `${s.errors} consulta${s.errors > 1 ? "s" : ""} con error o rechazada${s.errors > 1 ? "s" : ""}`;
        $(".name", a).append(err);
      }
      const card = s.card && s.card !== s.name ? s.card + " · " : "";
      $(".sub", a).textContent = `${card}${s.events} eventos · ${relTime(s.last_event_at || s.created_at)}`;
      a.dataset.tipPlace = "right";
      a.dataset.tip = `Abierta ${dateFmt.format(new Date(s.created_at))}`;
      return a;
    })
  );
}

function goSessionPage(delta) {
  state.sessionPage += delta;
  renderSessions();
  $("#sessions").scrollTop = 0;
}
// La dirección la lee core/router.js: #/sessions/12/<clave> apunta a una tarjeta (el query_id de una consulta o
// "e<id>" de una nota o borrador).
const sessionFromHash = () => router.current().session;
const cardKeyFromHash = () => router.current().card;

// La tarjeta de una clave: un borrador se agrupa bajo la clave de su primera versión.
function cardEl(key) {
  if (!key) return null;
  const grouped = [...state.session.drafts.values()].find((d) => d.versions.some((v) => `e${v.id}` === key));
  return (grouped && state.draftEls.get(grouped.card)) || document.querySelector(`#cards > [data-key="${CSS.escape(key)}"]`)
    || (cardModal.open ? $(`.modal-body > [data-key="${CSS.escape(key)}"]`, cardModal) : null);
}

function focusCard(key) {
  if (!key) return;
  if (key === SUMMARY) return selectCard(SUMMARY);
  const el = cardEl(key);
  if (!el) return;
  const row = rows.get(el);
  if (row?.hidden) {
    const search = $("#session-head .card-search");
    if (search) search.value = "";
    state.filter.text = "";
    setKindFilter("all");
  }
  selectCard(el.dataset.key);
  if (!row) return;
  row.scrollIntoView({ block: "nearest" });
  row.classList.add("highlight");
  setTimeout(() => row.classList.remove("highlight"), 2500);
}

// Los query_id que Claude cita en una nota se muestran como una pill (servicio, tool y hash corto) que abre la
// tarjeta en un modal, sin mover el scroll de la nota. Solo se enlazan los de consultas de esta sesión, que ya
// están en el timeline porque la nota llega después de la consulta. Se come la "q " que Claude pone delante.
// --- análisis automático en curso -------------------------------------------------------------------------
// El motor deja en la sesión el avance de cada análisis (slack.progress: start, cada paso y end). Aquí se arma una
// tarjeta que lo muestra en vivo: qué está haciendo ahora, el recorrido de pasos y el tiempo; al terminar se pliega.
let runCard = null;
function createRunCard() {
  const ICON = { slack: "slack", skill: "skills", code: "terminal", jira: "link", note: "note", knowledge: "db",
    os: "os", db: "db", cw: "cw", docs: "link", write: "draft", review: "refresh", tool: "terminal" };
  const EFFORT = { low: "bajo", medium: "medio", high: "alto", xhigh: "muy alto", max: "máximo" };
  const STALE_MS = 25 * 60_000; // sin noticias en este tiempo, el análisis se cortó (por ejemplo, se cerró el visor)
  const FOLD_KEY = "casebook.runFolded"; // si la última vez la compactaste, la próxima arranca compacta
  let run = null;

  const prefersFolded = () => {
    try {
      return localStorage.getItem(FOLD_KEY) === "1";
    } catch {
      return false;
    }
  };
  const rememberFolded = (folded) => {
    try {
      localStorage.setItem(FOLD_KEY, folded ? "1" : "0");
    } catch {}
  };

  const clock = (ms) => {
    const s = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  const span = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`);

  function start(ev, p, live) {
    const el = document.createElement("li");
    el.className = "card run running";
    el.dataset.key = `e${ev.id}`;
    el.dataset.kind = "slack";
    el.innerHTML = `<div class="card-head"><span class="run-orb" aria-hidden="true"></span><span class="purpose"></span>
        <span class="run-meta"></span><time class="run-clock"></time>
        <button class="icon-btn run-fold" aria-expanded="true">${ICONS.chevron}</button></div>
      <div class="run-now" aria-live="polite"><span class="run-now-label">Ahora</span><span class="run-now-text"></span>
        <span class="run-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="run-count"></span></div>
      <ol class="run-steps"></ol>
      <button class="link-btn run-toggle" hidden></button>`;
    $(".purpose", el).textContent = `Analizando ${p.follow_up ? "la repregunta" : "el mensaje"} de ${p.author || "Slack"}`;
    $(".run-meta", el).textContent = [p.model, EFFORT[p.effort] && `esfuerzo ${EFFORT[p.effort]}`].filter(Boolean).join(" · ");
    const current = { el };
    const fold = (folded, remember) => {
      el.classList.toggle("folded", folded);
      $(".run-fold", el).setAttribute("aria-expanded", String(!folded));
      $(".run-fold", el).dataset.tip = folded ? "Ver los pasos" : "Compactar";
      // Solo se recuerda lo que eliges mientras corre: el plegado al terminar es automático.
      if (remember && !current.run?.done) rememberFolded(folded);
      if (current.run) toggleLabel(current.run);
    };
    $(".run-fold", el).addEventListener("click", () => fold(!el.classList.contains("folded"), true));
    $(".run-toggle", el).addEventListener("click", () => fold(!el.classList.contains("folded"), true));
    run = current.run = { el, fold, start: Date.parse(ev.ts), last: Date.parse(ev.ts), steps: 0, done: false };
    el.dataset.at = timeFmt.format(new Date(ev.ts));
    fold(prefersFolded(), false);
    now("Leyendo el pedido", true);
    // Al repasar el historial, el reloj de ahora no dice nada de una corrida vieja: sin esto, toda tarjeta de más de
    // 25 min se daba por cortada antes de leer sus pasos y su final.
    if (live) tick();
    prepend(el, live);
  }

  function now(text, thinking) {
    $(".run-now-text", run.el).textContent = text;
    run.el.classList.toggle("thinking", !!thinking);
  }

  function step(ev, p) {
    if (p.icon === "think") return now("Pensando", true);
    const li = document.createElement("li");
    li.className = `run-step i-${p.icon}`;
    li.innerHTML = `<span class="run-ico" aria-hidden="true"></span><span class="txt"></span><time class="at"></time>`;
    $(".run-ico", li).innerHTML = ICONS[ICON[p.icon]] || ICONS.terminal;
    $(".txt", li).textContent = p.text;
    $(".at", li).textContent = clock(run.last - run.start);
    const list = $(".run-steps", run.el);
    $(".now", list)?.classList.remove("now");
    if (!run.done) li.classList.add("now");
    list.append(li);
    list.scrollTop = list.scrollHeight;
    run.steps += 1;
    $(".run-count", run.el).textContent = `${run.steps} ${run.steps === 1 ? "paso" : "pasos"}`;
    now(p.text, false);
  }

  function finish(p) {
    run.done = true;
    const ok = p.status === "done";
    run.el.classList.remove("running", "thinking");
    run.el.classList.add(ok ? "done" : "failed");
    $(".now", run.el)?.classList.remove("now");
    const took = span(p.seconds ?? Math.round((run.last - run.start) / 1000));
    $(".purpose", run.el).textContent = {
      done: `Análisis listo · ${took}`,
      error: `El análisis se cortó a los ${took}`,
      interrupted: "El análisis se interrumpió al cerrar el visor",
      stale: "Sin noticias del análisis: se habrá cortado",
    }[p.status] || `Análisis terminado · ${took}`;
    $(".run-clock", run.el).textContent = `${run.steps} ${run.steps === 1 ? "paso" : "pasos"}`;
    $(".run-toggle", run.el).hidden = !run.steps;
    $(".run-fold", run.el).hidden = !run.steps;
    run.fold(true, false); // terminado, queda plegado: lo que importa ahora es la conclusión
    syncRow(rows.get(run.el));
  }

  function toggleLabel(r) {
    const folded = r.el.classList.contains("folded");
    $(".run-toggle", r.el).textContent = folded ? `Ver los ${r.steps} pasos` : "Ocultar los pasos";
  }

  function tick() {
    if (!run || run.done) return;
    if (Date.now() - run.last > STALE_MS) return finish({ status: "stale" });
    $(".run-clock", run.el).textContent = clock(Date.now() - run.start);
  }
  lifetime.every(tick, 1000);

  return {
    apply(ev, p, live) {
      if (p.phase === "start") return start(ev, p, live);
      if (!run || run.done) return;
      run.last = Date.parse(ev.ts);
      if (p.phase === "step") step(ev, p);
      else if (p.phase === "end") finish(p);
      if (live && !run.done) tick();
    },
    reset() {
      run = null;
    },
    current() {
      return run?.el || null;
    },
    // Mientras corre, la tarjeta queda primera aunque lleguen consultas: es lo que se mira.
    pinned() {
      return run && !run.done ? run.el : null;
    },
  };
}

function linkQueryIds(el, text) {
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(/\b(?:q\s+)?([0-9a-f]{12})\b/g)) {
    const id = m[1];
    const card = state.cards.get(id);
    const q = state.session.queries.get(id);
    if (!card || !q) continue;
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = `query-ref${q.svc ? ` svc-${q.svc}` : ""}`;
    pill.dataset.tip = `${$(".purpose", card.el).textContent} · ${id}`;
    pill.innerHTML = `<span class="svc-icon" aria-hidden="true">${ICONS[q.svc] || ""}</span><span class="ref-tool"></span><span class="ref-id"></span>`;
    $(".ref-tool", pill).textContent = $(".tool", card.el).textContent;
    $(".ref-id", pill).textContent = id.slice(0, 7);
    // La etiqueta del entorno de la tarjeta (PROD, QA…): una nota que compara entornos tiene que decir de cuál es
    // cada dato.
    const env = $(".env-pill", card.el);
    if (env && !env.hidden) $(".svc-icon", pill).after(env.cloneNode(true));
    pill.addEventListener("click", () => openCardModal(id));
    parts.push(text.slice(last, m.index), pill);
    last = m.index + m[0].length;
  }
  parts.push(text.slice(last));
  el.replaceChildren(...parts);
}

// El modal muestra la tarjeta misma (no una copia): sigue recibiendo eventos en vivo y sus tablas conservan
// filtros y orden. Sirve para ver la consulta que cita una nota sin dejar la nota del inspector.
let cardModal = null;
let modalHome = null;

function openCardModal(id) {
  const card = state.cards.get(id);
  if (!card) return;
  if (cardModal.open) closeCardModal();
  if (state.selected === id) return focusCard(id);
  modalHome = document.createComment("tarjeta en el modal");
  card.el.replaceWith(modalHome);
  $(".modal-body", cardModal).replaceChildren(card.el);
  cardModal.dataset.key = id;
  cardModal.showModal();
}

function closeCardModal() {
  const el = $(".modal-body > .card", cardModal);
  if (el && modalHome) modalHome.replaceWith(el);
  modalHome = null;
  if (cardModal.open) cardModal.close();
}

// Las acciones que cambian algo llevan un header propio (el servidor rechaza las que no lo traen).
function action(url, body) {
  return api.action(url, body);
}

function resetSessionState() {
  state.cards.forEach((card) => clearInterval(card.timer));
  state.cards.clear();
  state.draftEls.clear();
  draftHistory.close();
  state.filter = { kind: "all", text: "" };
  state.focusNext = null;
  state.selected = null;
  runCard.reset();
}

// Abrir una sesión: los datos los trae el núcleo (core/session.js); Consola dibuja con los cambios del store
// (sessionShown al abrirse, los eventos, sessionLoaded al terminar). Resuelve cuando ya está dibujada.
async function openSession(id) {
  if (cardModal.open) cardModal.close();
  await session.open(id);
}

// {kind: "session"}: la sesión recién abierta, todavía sin eventos. Se limpia y se arma la cabecera.
function sessionShown(id) {
  syncTitle();
  resetSessionState();
  threadCheck.reset();
  $("#timeline").replaceChildren();
  $("#cards").replaceChildren();
  if (id != null) openTab(id);
  renderSessions();
  renderSummary();
  showInspector();

  const session = state.sessions.find((s) => s.id === id);
  const head = $("#session-head");
  $("#list-scroll").hidden = !session;
  if (!session) {
    head.innerHTML = state.sessions.length
      ? `<p class="empty">No hay ningún caso abierto. Abre uno con <kbd>⌘K</kbd> o con el <b>+</b> de las pestañas.</p>`
      : `<p class="empty">Todavía no hay sesiones. Pídele a Claude que investigue un caso, por ejemplo: «Investiga <span class="card-example"></span>». Aquí verás las consultas y los hallazgos.</p>`;
    $(".card-example", head)?.replaceChildren(state.meta.card_example || "CASO-1234");
    $("#filtered-empty").hidden = true;
    renderConclusion();
    return;
  }
  head.innerHTML = `<div class="head-row">
      <h2><span class="title"></span><span class="badge running" hidden></span></h2>
      <span class="grow"></span>
      <button class="head-stats link-plain" data-tip-place="bottom"></button>
    </div>
    <div class="head-sub">
      <p class="sub"></p>
      <span class="grow"></span>
      <div class="loop-control" data-cap="loop"></div>
      <div class="session-actions">
        <button class="icon-btn show-summary" aria-label="Resumen de la sesión" data-tip="Resumen: gastos, conclusiones, borrador y fuentes"><span class="btn-icon" data-icon="health"></span></button>
        <button class="icon-btn new-query" data-cap="manual-new" aria-label="Nueva consulta" data-tip="Correr una consulta tuya en esta sesión (el agente la ve)"><span class="btn-icon" data-icon="plus"></span></button>
        <a class="icon-btn open-card" target="_blank" rel="noopener" hidden aria-label="Abrir card" data-tip="Abrir la card"><span class="btn-icon" data-icon="external"></span></a>
        <button class="icon-btn copy-md" aria-label="Copiar Markdown" data-tip="Copiar la investigación en Markdown"><span class="btn-icon" data-icon="copy"></span><span class="sr-only">Copiar Markdown</span></button>
        <a class="icon-btn" href="${actions.exportHref(id)}" aria-label="Descargar .md" data-tip="Descargar la investigación (.md)"><span class="btn-icon" data-icon="download"></span></a>
        <span class="session-id" tabindex="0"></span>
      </div>
    </div>
    <div class="filter-row"><div class="card-filters" role="group" aria-label="Filtrar la lista"></div><div class="filter-search"></div></div>`;
  fillIcons(head);
  $(".new-query", head).addEventListener("click", () => casebook.ui.manualEditor?.openNew());
  $(".show-summary", head).addEventListener("click", () => selectCard(state.selected === SUMMARY ? null : SUMMARY));
  $(".head-stats", head).addEventListener("click", () => selectCard(SUMMARY));
  $(".copy-md", head).addEventListener("click", async (e) => {
    const md = await actions.exportMarkdown(id);
    await navigator.clipboard.writeText(md);
    flash(e.currentTarget, "Copiado");
  });
  renderFilters();
  renderHead();
}

// {kind: "loaded"}: ya se dibujaron sus eventos guardados.
function sessionLoaded(id) {
  if (id == null || !currentSession()) return;
  state.session.runs.forEach((_, root) => renderRuns(root));
  // Un análisis que sigue en curso va primero también al abrir la sesión, no solo con los eventos en vivo.
  const running = runCard.pinned();
  if (running) $("#timeline").prepend(rows.get(running));
  renderHead();
  renderSummary();
  applyFilters();
  const key = cardKeyFromHash();
  if (key && cardEl(key)) focusCard(key);
  else if (key === SUMMARY) selectCard(SUMMARY);
  else selectFirst();
  threadCheck.load(id);
}

// «Revisar respuestas del hilo» en una sesión que viene de Slack: lee lo nuevo del hilo y, si hay algo, lo analiza
// en esta misma sesión (las tarjetas llegan por SSE como cualquier evento). Aquí solo su panel de la columna derecha.
let threadCheck = null;
function createThreadCheck() {
  const BUSY = ["searching", "queued"];
  const panel = $("#sum-thread");
  let timer = null;

  function reset() {
    clearTimeout(timer);
    panel.hidden = true;
    $(".thread-status", panel).hidden = true;
  }

  async function load(id) {
    clearTimeout(timer);
    const body = await actions.slackThread(id);
    if (state.current !== id) return;
    panel.hidden = !body?.has_thread;
    syncSummary();
    render(panel, body?.check);
    if (body?.check && BUSY.includes(body.check.status)) timer = setTimeout(() => load(id), 2000);
  }

  async function start(id, force = false) {
    render(panel, { status: "searching", at: Date.now() / 1000 });
    const r = await actions.checkThread(id, force);
    if (!r.ok && r.status !== 409) {
      const body = await r.json().catch(() => ({}));
      render(panel, { status: "error", at: Date.now() / 1000, error: { code: "other", title: "No se pudo revisar el hilo",
        hint: "", detail: typeof body.detail === "string" ? body.detail : `HTTP ${r.status}`, at: Date.now() / 1000 } });
      return;
    }
    load(id);
  }

  function render(where, check) {
    const btn = $(".thread-check", where);
    const box = $(".thread-status", where);
    if (!btn || !box) return;
    const busy = !!check && BUSY.includes(check.status);
    btn.disabled = busy;
    btn.classList.toggle("busy", busy);
    $(".btn-icon", btn).innerHTML = busy ? ICONS.refresh : ICONS.slack;
    $(".label", btn).textContent = busy ? "Revisando el hilo…" : "Revisar respuestas del hilo";
    // El resultado se muestra un rato; las tarjetas nuevas quedan en el timeline.
    if (!check || (!busy && Date.now() / 1000 - check.at > 600)) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.className = "thread-status";
    if (check.status === "error") {
      box.replaceChildren(renderSlackError(check.error));
      return;
    }
    const n = check.count || 0;
    if (check.status === "no_requests") {
      const who = (check.authors || []).join(", ");
      box.replaceChildren(`${n === 1 ? "Hay 1 respuesta nueva" : `Hay ${n} respuestas nuevas`}${who ? ` (${who})` : ""}, `
        + "pero solo agradecen o confirman: no lo analicé. ");
      const again = Object.assign(document.createElement("button"), { className: "link-btn", textContent: "Analizar igual" });
      again.addEventListener("click", () => start(state.current, true));
      box.append(again);
      return;
    }
    const text = {
      searching: "Leyendo las respuestas del hilo…",
      queued: `Analizando ${n === 1 ? "1 respuesta nueva" : `${n} respuestas nuevas`} del hilo en esta sesión…`,
      empty: "No hay respuestas nuevas en el hilo desde el último análisis.",
      existing: check.busy ? "Las respuestas nuevas del hilo ya se están analizando." : "Las respuestas del hilo ya estaban analizadas.",
      done: "Listo: el análisis de las respuestas del hilo quedó en esta sesión.",
      failed: "El análisis de las respuestas falló: el detalle está en el timeline. Puedes volver a revisar el hilo.",
      skipped: "Sin analizar: se alcanzó el tope de análisis del día.",
    }[check.status] || "";
    box.replaceChildren(text);
    if (!busy) box.append(Object.assign(document.createElement("span"), { className: "when", textContent: ` · ${relTime(check.at * 1000)}` }));
  }

  $(".thread-check", panel).addEventListener("click", () => threadCheck.start(state.current));
  return { reset, load, start };
}

// --- cabecera: título, contadores y filtros ---------------------------------------------------------------

function currentSession() {
  return state.sessions.find((s) => s.id === state.current);
}

function renderHead() {
  const head = $("#session-head");
  const session = currentSession();
  if (!session || !$(".head-stats", head)) return;

  // Título: la card (SUP-42) y debajo el nombre; sin card, el nombre y debajo cuándo se abrió.
  const card = session.card && session.card !== session.name ? session.card : null;
  $(".title", head).textContent = card || session.name;
  syncTitle();
  const opened = `abierta ${dateFmt.format(new Date(session.created_at))}`;
  const s = state.session;
  const last = s.lastTs ? ` · última actividad ${relTime(s.lastTs)}` : "";
  $(".sub", head).textContent = card ? session.name : `${opened}${last}`;
  $(".sub", head).dataset.tip = card ? `${opened}${last}` : "";
  // El número sirve para decirle al agente (en el chat) sobre qué sesión trabajar.
  const sid = $(".session-id", head);
  sid.textContent = `#${session.id}`;
  sid.dataset.tip = `Número de la sesión. Úsalo para pedirle al agente que trabaje sobre esta sesión en concreto, `
    + `por ejemplo: «re-analiza la sesión ${session.id} de casebook más a profundidad».`;
  sid.setAttribute("aria-label", `Sesión ${session.id}. ${sid.dataset.tip}`);
  const jiraLink = $(".open-card", head);
  jiraLink.hidden = !(state.meta.jira_base_url && session.card);
  if (!jiraLink.hidden) jiraLink.href = state.meta.jira_base_url + encodeURIComponent(session.card);
  const { total, running, bad } = model.totals(s);
  const badge = $(".badge", head);
  badge.hidden = !running && state.current !== state.analyzingSession;
  badge.textContent = s.waiting ? "esperando aprobación" : running ? "en curso" : "analizando";
  badge.classList.toggle("waiting", !!s.waiting);

  // «5 q · 18 s · 0 err»: lo de cada servicio (y el costo de CloudWatch) en el tooltip y en el resumen.
  const dur = s.lastTs ? shortDuration(session.created_at, s.lastTs) : "—";
  const stats = $(".head-stats", head);
  stats.innerHTML = `<span></span> · <span></span> · <span class="${bad ? "bad" : ""}"></span>`;
  stats.children[0].textContent = `${total} q`;
  stats.children[1].textContent = dur;
  stats.children[2].textContent = `${bad} err`;
  const lines = Object.entries(SERVICES).map(([svc, name]) => {
    const st = s.stats[svc];
    const cost = svc === "cw" && st.cost ? ` · $${st.cost.toFixed(4)}` : "";
    const err = st.error + st.rejected ? ` · ${st.error + st.rejected} con error` : "";
    return `${name}: ${st.total}${cost}${err}`;
  });
  stats.dataset.tip = `${lines.join("\n")}\nDuración: ${s.lastTs ? duration(session.created_at, s.lastTs) : "—"}\nClic: ver el resumen`;
  stats.setAttribute("aria-label", `${total} consultas, ${bad} con error. Ver el resumen de la sesión`);

  const tiles = Object.entries(SERVICES).map(([svc, name]) => {
    const st = s.stats[svc];
    const parts = [`${st.total} ${st.total === 1 ? "consulta" : "consultas"}`];
    if (svc === "cw" && st.cost) parts.push(`$${st.cost.toFixed(4)}`);
    let value = esc(parts.join(" · "));
    if (st.running) value += ` · <span class="running">${st.running} en curso</span>`;
    const errors = st.error + st.rejected;
    if (errors) value += ` · <span class="bad">${errors} ${errors === 1 ? "error" : "errores"}</span>`;
    return statTile(svc, name, value, !st.total);
  });
  tiles.push(statTile("clock", "Duración", esc(s.lastTs ? duration(session.created_at, s.lastTs) : "—"), false));
  $("#sum-stats .stats").replaceChildren(...tiles);
  updateFilterCounts();
  renderLoop();
  renderTabs();
}

function renderLoop() {
  const box = $("#session-head .loop-control");
  const session = currentSession();
  if (!box || !session) return;
  const s = session.loop;
  if (!s) { box.replaceChildren(); return; }
  const terminal = ["completed", "stopped"].includes(s.status);
  const progress = s.current ? `${terminal ? s.completed : s.current}/${s.maximum}` : "";
  // Closed without ever starting a round (loop off at close): it never ran, so it reads as Desactivado.
  const neverRan = terminal && !s.current;
  const label = s.status === "stopping" ? `${progress} · Deteniendo…`
    : neverRan ? "Desactivado"
    : terminal ? `${progress} · ${s.status === "stopped" ? "Detenido" : s.completed < s.maximum ? "Finalizado" : "Completado"}`
    : s.status === "initial" ? (s.enabled ? "Activado" : "Desactivado") : progress;
  const help = s.reason || (s.status === "initial"
    ? `Hasta ${s.maximum} revisiones adicionales al finalizar. Consume más tokens. Apagarlo no interrumpe la investigación inicial.`
    : "Revisiones adicionales, no consultas. Apagarlo solicita detenerse en el próximo punto de control.");
  if (!$(".loop-pill", box)) box.innerHTML = `<div class="loop-pill">
    <span class="svc-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7a8 8 0 0 0-13.7-1.5L3 9m0-6v6h6M4 17a8 8 0 0 0 13.7 1.5L21 15m0 6v-6h-6"/></svg></span>
    <span>Loop</span><span class="loop-progress" aria-live="polite"></span>
    <button class="switch" role="switch" aria-label="Loop para esta investigación"></button></div>`;
  const pill = $(".loop-pill", box), toggle = $("button", box);
  pill.classList.toggle("enabled", s.enabled);
  pill.tabIndex = terminal ? 0 : -1;
  pill.dataset.tip = help;
  $(".loop-progress", box).textContent = label.replace(/^ · /, "");
  toggle.setAttribute("aria-checked", String(s.enabled));
  toggle.setAttribute("aria-label", `Loop para esta investigación. ${label}. ${help}`);
  toggle.disabled = terminal || box.dataset.busy === "1";
  fitFilterRow();
  toggle.onclick = async () => {
    box.querySelectorAll(".loop-error").forEach((el) => el.remove());
    box.dataset.busy = "1";
    toggle.disabled = true;
    try {
      const response = await actions.loop(session.id, !s.enabled, s.revision);
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "No se pudo cambiar el loop");
      if ((session.loop?.revision ?? -1) <= result.revision) session.loop = result;
      box.dataset.busy = "0";
      renderLoop();
    } catch (error) {
      box.dataset.busy = "0";
      await loadSessions();
      renderLoop();
      box.querySelectorAll(".loop-error").forEach((el) => el.remove());
      const message = document.createElement("span");
      message.className = "loop-error"; message.setAttribute("role", "alert");
      message.textContent = error.message; box.append(message);
    }
  };
}

function fitFilterRow() {}

function statTile(icon, label, valueHtml, idle) {
  const el = document.createElement("div");
  el.className = `stat${idle ? " idle" : ""}`;
  el.innerHTML = `<span class="svc-icon" aria-hidden="true">${ICONS[icon]}</span>
    <span><span class="stat-label"></span><span class="stat-value">${valueHtml}</span></span>`;
  $(".stat-label", el).textContent = label;
  return el;
}

// Filtros de la lista, cortos como en la consola. Slack y errores aparecen solo si hay.
const KINDS = [
  { kind: "all", label: "all", name: "Todo" },
  { kind: "os", label: "os", name: "OpenSearch" },
  { kind: "cw", label: "cw", name: "CloudWatch" },
  { kind: "db", label: "db", name: "MySQL" },
  { kind: "slack", label: "slack", name: "Slack", optional: true },
  { kind: "note", label: "note", name: "Notas y borradores" },
  { kind: "err", label: "err", name: "Con error o rechazadas", optional: true },
  { kind: "manual", label: "mine", name: "Tuyas y fijadas" },
];

function renderFilters() {
  const box = $("#session-head .card-filters");
  box.replaceChildren(
    ...KINDS.map(({ kind, label, name }) => {
      const b = document.createElement("button");
      b.className = `chip-filter svc-${kind}`;
      b.dataset.kind = kind;
      if (kind === "manual") b.dataset.cap = "mine";
      b.dataset.tip = name;
      b.setAttribute("aria-pressed", String(state.filter.kind === kind));
      b.innerHTML = `<span class="chip-label"></span> <span class="count"></span>`;
      b.firstChild.textContent = label;
      b.addEventListener("click", () => setKindFilter(state.filter.kind === kind ? "all" : kind));
      return b;
    })
  );
  const input = document.createElement("input");
  input.type = "search";
  input.className = "card-search";
  input.placeholder = "/ filtrar";
  input.setAttribute("aria-label", "Filtrar las consultas de esta sesión (atajo: /)");
  input.addEventListener("input", () => {
    state.filter.text = input.value.trim().toLowerCase();
    applyFilters();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      input.value = "";
      state.filter.text = "";
      applyFilters();
      input.blur();
    }
  });
  $("#session-head .filter-search").replaceChildren(input);
  renderLoop();
  updateFilterCounts();
}

function setKindFilter(kind) {
  state.filter.kind = kind;
  document.querySelectorAll(".chip-filter").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === kind)));
  applyFilters();
}

function updateFilterCounts() {
  const list = [...$("#timeline").children];
  const count = (pred) => list.filter(pred).length;
  const counts = {
    all: list.length,
    os: count((c) => c.dataset.kind === "os"),
    cw: count((c) => c.dataset.kind === "cw"),
    db: count((c) => c.dataset.kind === "db"),
    slack: count((c) => c.dataset.kind === "slack"),
    note: count((c) => c.dataset.kind === "note"),
    err: count((c) => c.dataset.error === "1"),
    manual: count((c) => c.dataset.origin === "manual" || c.dataset.pinned === "1"),
  };
  document.querySelectorAll(".chip-filter").forEach((b) => {
    const n = counts[b.dataset.kind];
    $(".count", b).textContent = n;
    const optional = KINDS.find((k) => k.kind === b.dataset.kind)?.optional;
    b.hidden = optional && !n && state.filter.kind !== b.dataset.kind;
  });
}

// Se filtran las filas de la lista; el texto se busca en toda la tarjeta (resultado incluido).
function cardMatches(row) {
  const { kind, text } = state.filter;
  if (kind === "err" && row.dataset.error !== "1") return false;
  // Tuyas: las manuales, las fijadas y, atenuadas, las originales de las que salieron (para comparar).
  if (kind === "manual" && !(row.dataset.origin === "manual" || row.dataset.pinned === "1" || row.dataset.hasManual === "1")) return false;
  if (!["all", "err", "manual"].includes(kind) && row.dataset.kind !== kind) return false;
  return !text || (row.card || row).textContent.toLowerCase().includes(text);
}

function applyFilters() {
  $("#timeline").dataset.filter = state.filter.kind;
  const list = [...$("#timeline").children];
  list.forEach((row) => (row.hidden = !cardMatches(row)));
  $("#filtered-empty").hidden = !list.length || list.some((row) => !row.hidden);
}

// --- resumen ---------------------------------------------------------------------------------------------

function renderSummary() {
  const s = state.session;
  const notes = $("#sum-notes");
  notes.hidden = !s.notes.length;
  $(".sum-notes", notes).replaceChildren(
    ...s.notes.map((n) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `#/sessions/${state.current}/${n.key}`;
      a.textContent = n.text.length > 220 ? n.text.slice(0, 220) + "…" : n.text;
      li.append(a);
      return li;
    })
  );

  const draft = $("#sum-draft");
  draft.hidden = !s.draft;
  if (s.draft) {
    $(".draft-card", draft).textContent = s.draft.card;
    $(".sum-draft-text", draft).textContent = s.draft.text;
  }

  const sources = $("#sum-sources");
  sources.hidden = !s.sources.size;
  $(".sum-sources", sources).replaceChildren(
    ...[...s.sources.values()].map((src) => {
      const li = document.createElement("li");
      li.className = `svc-${src.svc}`;
      li.innerHTML = `<span class="svc-icon" aria-hidden="true">${ICONS[src.svc]}</span><span class="src"></span><span class="n"></span>`;
      $(".src", li).textContent = src.name;
      $(".src", li).dataset.tip = src.name;
      $(".n", li).innerHTML = src.errors ? `${src.total} · <span class="bad">${src.errors} ✗</span>` : String(src.total);
      return li;
    })
  );
  renderConclusion();
}

// El resumen se ve en el inspector cuando se elige (botón de la cabecera); los paneles se muestran si tienen algo.
function syncSummary() {}

// Al pie de la lista, fija: la conclusión de la sesión. Es la nota más nueva de session_finish («Conclusión…») o el
// borrador más nuevo, el que sea más reciente; si no hay ninguno, la última nota.
function conclusionNow() {
  return model.conclusion(state.session);
}

function renderConclusion() {
  const box = $("#conclusion");
  const c = state.current == null ? null : conclusionNow();
  box.hidden = !c;
  if (!c) return;
  box.dataset.key = c.key;
  box.dataset.kind = c.kind === "provisional" || c.kind === "final" ? c.kind : "other";
  $(".conc-kind", box).textContent = c.kind;
  $(".conc-text", box).textContent = c.text;
  box.conclusion = c.text;
}

// --- eventos ---------------------------------------------------------------------------------------------

// Un evento de la sesión va al store (core/store.js), que actualiza el modelo; Consola lo dibuja cuando el store le
// entrega el lote (renderBatch).
function applyEvent(ev, live = true) {
  store.apply(ev, live);
}


function renderBatch(batch) {
  let live = false;
  let summary = false;
  for (const change of batch) {
    if (change.kind === "session") sessionShown(change.id);
    if (change.kind === "loaded" && change.id === state.current) sessionLoaded(change.id);
    if (change.kind !== "event" || change.ev.session_id !== state.current) continue;
    renderEvent(change.ev, change.live);
    if (change.live) {
      live = true;
      summary ||= change.summary;
    }
  }
  if (live) {
    renderHead();
    if (summary) renderSummary();
    applyFilters();
  }
}

// Lo que dibuja Consola por un evento ya aplicado al modelo. El modelo puede ir adelantado (el lote trae eventos
// posteriores): lo que depende del momento del evento sale de su payload.
function renderEvent(ev, live) {
  const s = state.session;
  const touched = new Set();
  const add = (el) => {
    el.dataset.at ||= timeFmt.format(new Date(ev.ts));
    prepend(el, live);
    touched.add(el);
  };
  const p = ev.payload;
  const card = ev.query_id ? state.cards.get(ev.query_id) : null;

  switch (ev.type) {
    case "loop.updated": {
      const session = currentSession();
      if (session && (!session.loop || session.loop.revision <= p.loop.revision)) session.loop = p.loop;
      renderLoop();
      break;
    }
    case "note": {
      const el = $("#tpl-note").content.firstElementChild.cloneNode(true);
      el.dataset.key = `e${ev.id}`;
      el.dataset.kind = "note";
      $(".svc-icon", el).innerHTML = ICONS.note;
      $("time", el).textContent = timeFmt.format(new Date(ev.ts));
      linkQueryIds($(".note-text", el), p.text);
      add(el);
      break;
    }
    case "slack.progress":
      runCard.apply(ev, p, live);
      if (runCard.current()) touched.add(runCard.current());
      break;
    case "slack":
      add(slackCard(ev, p, { linkQueries: linkQueryIds }));
      break;
    case "health": {
      const el = document.createElement("li");
      const failing = p.checks.filter((c) => c.status === "fail").length;
      el.className = `card health${failing ? " has-fail" : ""}`;
      el.dataset.key = `e${ev.id}`;
      el.dataset.kind = "health";
      el.innerHTML = `<div class="card-head"><span class="svc-icon" aria-hidden="true">${ICONS.health}</span>
        <span class="purpose"></span><time></time></div><ul class="checks"></ul>`;
      $(".purpose", el).textContent = failing
        ? `Estado de conexiones: ${failing} con problemas`
        : "Estado de conexiones: todo listo";
      $("time", el).textContent = timeFmt.format(new Date(ev.ts));
      const marks = { ok: "✓", warn: "!", fail: "✗" };
      $(".checks", el).replaceChildren(
        ...p.checks.map((c) => {
          const li = document.createElement("li");
          li.className = `check ${c.status}`;
          li.innerHTML = `<span class="mark"></span><span class="name"></span><span class="detail"></span>`;
          $(".mark", li).textContent = marks[c.status] || "?";
          $(".name", li).textContent = c.name;
          $(".detail", li).textContent = c.detail;
          return li;
        })
      );
      if (live) renderHealth({ ts: ev.ts, checks: p.checks });
      add(el);
      break;
    }
    case "draft": {
      const draft = s.drafts.get(p.card.trim().toUpperCase());
      let el = state.draftEls.get(draft.card);
      if (!el) {
        el = $("#tpl-draft").content.firstElementChild.cloneNode(true);
        el.dataset.key = draft.key;
        el.dataset.kind = "note";
        fillIcons(el);
        $(".svc-icon", el).innerHTML = ICONS.draft;
        $(".draft-card", el).textContent = draft.card;
        state.draftEls.set(draft.card, el);
        el.querySelectorAll(".copy-draft").forEach((button) =>
          button.addEventListener("click", (e) => copyDraft(e.currentTarget, draft.text))
        );
        $(".draft-history", el).addEventListener("click", () => openDraftHistory(draft));
        add(el);
      }
      touched.add(el);
      $("time", el).textContent = timeFmt.format(new Date(ev.ts));
      $(".note-text", el).textContent = draft.text;
      const history = $(".draft-history", el);
      const versions = draft.versions.length;
      history.hidden = versions < 2;
      history.textContent = `Editado · ${versions} versiones`;
      history.setAttribute("aria-label", `Ver historial de ${draft.card}: ${versions} versiones`);
      if (draftHistory.open && draftHistory.dataset.card === draft.card) renderDraftHistory(draft);
      break;
    }
    case "query.started": {
      const el = queryCard(ev, p);
      $(".query-text", el).textContent = p.query || "";
      $(".query-box", el).hidden = !p.query;
      $(".params pre", el).textContent = JSON.stringify(p.params, null, 2);
      setStatus(el, "running", "corriendo");
      if (p.cancellable) {
        const btn = $(".cancel", el);
        btn.hidden = false;
        btn.addEventListener("click", async () => {
          btn.disabled = true;
          const r = await actions.cancel(ev.query_id);
          if (!r.ok) btn.disabled = false;
        });
      }
      state.cards.set(ev.query_id, { el, timer: null });
      setupRuns(ev.query_id);
      add(el);
      if (state.focusNext === ev.query_id) {
        state.focusNext = null;
        if (live) requestAnimationFrame(() => focusCard(ev.query_id));
      }
      break;
    }
    case "query.progress":
      if (card) addProgress(card.el, ev.ts, p.message);
      break;
    case "query.approval_requested":
      if (!card) break;
      setStatus(card.el, "waiting", "esperando aprobación");
      showApproval(card, ev);
      break;
    case "query.approved":
    case "query.denied": {
      if (!card) break;
      hideApproval(card);
      const approved = ev.type === "query.approved";
      setStatus(card.el, "running", approved ? "corriendo" : "rechazando…");
      addProgress(card.el, ev.ts, approved ? "aprobada en el visor" : "rechazada en el visor");
      break;
    }
    case "query.rejected": {
      const el = queryCard(ev, p);
      $(".query-text", el).textContent = p.params?.sql || p.params?.query || "";
      $(".query-box", el).hidden = !$(".query-text", el).textContent;
      $(".params pre", el).textContent = JSON.stringify(p.params, null, 2);
      setStatus(el, "rejected", "rechazada");
      $(".meta", el).textContent = "bloqueada antes de ejecutarse";
      el.dataset.error = "1";
      const err = $(".error", el);
      err.hidden = false;
      err.textContent = p.reason;
      add(el);
      break;
    }
    case "query.pinned":
    case "query.unpinned":
      if (card) paintPin(card);
      break;
    case "query.cancel_requested":
      if (!card) break;
      setStatus(card.el, "running", "cancelando…");
      $(".cancel", card.el).disabled = true;
      break;
    case "query.finished": {
      if (!card) break;
      hideApproval(card);
      $(".cancel", card.el).hidden = true;
      setStatus(card.el, "ok", "ok");
      $(".meta", card.el).textContent = metaText(p);
      renderKnowledgeLinks(card.el, p.knowledge);
      renderResult(card.el, p.result);
      settleRun(ev.query_id);
      break;
    }
    case "query.failed": {
      if (!card) break;
      hideApproval(card);
      $(".cancel", card.el).hidden = true;
      setStatus(card.el, "failed", "error");
      $(".meta", card.el).textContent = `${p.duration_ms} ms`;
      card.el.dataset.error = "1";
      const err = $(".error", card.el);
      err.hidden = false;
      err.textContent = p.error;
      renderKnowledgeLinks(card.el, p.knowledge);
      settleRun(ev.query_id);
      break;
    }
  }

  if (card) {
    refreshEmailVisibility(card.el);
    touched.add(card.el);
  }
  touched.forEach((el) => syncRow(rows.get(el)));
}

// --- consultas del ingeniero: repetir, editar y fijar desde la tarjeta ------------------------------------------

const REPEATABLE = new Set(["os_search", "os_count", "db_select", "cw_query"]);
const RUN_LABEL = { repeat: "repetida", edit: "editada", new: "nueva" };
const RUN_ICON = { repeat: "refresh", edit: "edit", new: "plus" };

function setupRuns(qid) {
  const q = state.session.queries.get(qid);
  const card = state.cards.get(qid);
  const { el } = card;
  const p = q.p;
  el.dataset.origin = q.origin;
  if (q.origin === "manual") {
    const pill = $(".origin-pill", el);
    pill.hidden = false;
    pill.innerHTML = `<span class="btn-icon" aria-hidden="true">${ICONS[RUN_ICON[q.runMode]] || ICONS.user}</span><span></span>`;
    pill.lastChild.textContent = `Tú · ${RUN_LABEL[q.runMode] || "manual"}`;
    pill.dataset.tip = "La corriste tú desde el visor. El agente la ve como evidencia de la sesión.";
    if (q.parent) {
      const from = $(".run-from", el);
      from.hidden = false;
      from.textContent = `de #${q.parent.slice(0, 6)}`;
      from.dataset.tip = "Ir a la consulta de la que salió";
      from.addEventListener("click", () => focusCard(q.parent));
      const parent = state.cards.get(q.parent);
      if (parent) parent.el.dataset.hasManual = "1";
    }
  }
  if (q.root) renderRuns(q.root);

  const can = REPEATABLE.has(p.tool);
  el.querySelectorAll(".repeat").forEach((btn) => {
    btn.hidden = !can || (btn.dataset.window === "shift" && p.tool !== "cw_query");
    btn.addEventListener("click", () => repeatQuery(qid, btn.dataset.window, btn));
  });
  if (p.tool === "cw_query") $(".repeat[data-window='same']", el).dataset.tip = "Re-ejecutar con la misma ventana de tiempo";
  const edit = $(".edit-run", el);
  edit.hidden = !can;
  edit.addEventListener("click", () => casebook.ui.manualEditor?.openFrom(qid));
  $(".pin", el).addEventListener("click", (e) => togglePin(qid, e.currentTarget));
  paintPin(card);
}

// La consulta terminó (bien o con error): se puede repetir, y se actualizan sus ejecuciones y comparaciones.
function settleRun(qid) {
  const s = state.session;
  const q = s.queries.get(qid);
  state.cards.get(qid).el.querySelectorAll(".repeat").forEach((b) => (b.disabled = false));
  const root = q.root || (s.runs.has(qid) ? qid : null);
  if (root) renderRuns(root);
  compareWithParent(qid);
  s.runs.get(qid)?.forEach((id) => compareWithParent(id));
}

function paintPin(card) {
  const pinned = state.session.pinned.has(card.el.dataset.key);
  card.el.dataset.pinned = pinned ? "1" : "";
  const btn = $(".pin", card.el);
  btn.setAttribute("aria-pressed", String(pinned));
  $("span:last-child", btn).textContent = pinned ? "Fijada" : "Fijar";
}

// «Ejecuciones» en la original y en cada repetición (ui/runs.js).
function renderRuns(root) {
  const s = state.session;
  const ids = [root, ...(s.runs.get(root) || [])].filter((id) => state.cards.has(id) && s.queries.has(id));
  if (!s.queries.get(root) || ids.length < 2) return;
  for (const owner of ids) {
    runsView.chips($(".runs", state.cards.get(owner).el), { ids, owner, query: (id) => s.queries.get(id), pick: focusCard });
  }
}

// Contra la consulta de origen (repetida o editada): ui/runs.js.
function compareWithParent(qid) {
  const s = state.session;
  const q = s.queries.get(qid);
  const card = state.cards.get(qid);
  if (!q?.result || !q.parent || !card) return;
  const parent = s.queries.get(q.parent);
  if (!parent?.result) return;
  runsView.diff($(".run-diff", card.el), { a: parent.result, b: q.result, parentId: q.parent, queryEl: card.el });
}

async function repeatQuery(qid, windowMode, btn) {
  btn.disabled = true;
  const r = await actions.repeat(qid, windowMode);
  btn.disabled = false;
  if (!r.ok) return notice("No se pudo repetir", await errorText(r), "fail");
  state.focusNext = (await r.json()).query_id;
  if (state.cards.has(state.focusNext)) {
    focusCard(state.focusNext);
    state.focusNext = null;
  }
}

async function togglePin(qid, btn) {
  btn.disabled = true;
  const r = await actions.pin(qid, !state.session.pinned.has(qid));
  btn.disabled = false;
  if (!r.ok) notice("No se pudo fijar", await errorText(r), "fail");
}

async function errorText(r) {
  try {
    const body = await r.json();
    return typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
  } catch {
    return `HTTP ${r.status}`;
  }
}


function showApproval(card, ev) {
  clearInterval(card.timer);
  card.timer = approvalPanel.show($(".approval", card.el), {
    reason: ev.payload.reason, ts: ev.ts, timeoutS: ev.payload.timeout_s,
    decide: (approve) => actions.approve(ev.query_id, approve),
  });
}

function hideApproval(card) {
  approvalPanel.hide($(".approval", card.el), card.timer);
}

// --- lista e inspector ------------------------------------------------------------------------------------
// Cada tarjeta (consulta, nota, borrador, Slack, conexiones) vive en el inspector (#cards) y se ve solo la elegida;
// en la lista (#timeline) la representa una fila compacta que copia sus datos (servicio, estado, filtros).
const rows = new WeakMap(); // tarjeta -> fila

function makeRow(el) {
  const row = document.createElement("li");
  row.className = "row";
  row.card = el;
  row.dataset.key = el.dataset.key;
  row.setAttribute("role", "option");
  row.setAttribute("aria-selected", "false");
  row.tabIndex = -1;
  row.innerHTML = `<span class="r-st" aria-hidden="true"></span><span class="r-svc"></span><span class="r-env"></span>
    <span class="r-q"><span class="r-pin" aria-hidden="true" hidden>${ICONS.pin}</span><span class="r-text"></span></span>
    <span class="r-rows n"></span><span class="r-ms n"></span><time class="r-time n"></time>
    <span class="r-meta"><span class="r-meta-text"></span><span class="r-tag" hidden>tuya</span></span>`;
  row.addEventListener("click", () => selectCard(row.dataset.key));
  rows.set(el, row);
  return row;
}


function syncRow(row) {
  if (!row) return;
  const el = row.card;
  for (const k of ["kind", "error", "origin", "pinned", "hasManual"]) {
    if (el.dataset[k] !== undefined) row.dataset[k] = el.dataset[k];
    else delete row.dataset[k];
  }
  const q = state.session.queries.get(el.dataset.key);
  const cls = el.classList;
  let st = "ok", svc = el.dataset.kind || "", env = "", text = "", rowsN = "", ms = "", meta = "";
  if (q) {
    st = el.dataset.status || q.status;
    svc = q.svc || q.tool;
    env = q.env || "";
    text = q.purpose || q.tool;
    rowsN = q.status === "ok" && q.rows != null ? String(q.rows) : "";
    ms = msText(q.ms);
    const secs = q.ms == null ? "" : q.ms >= 1000 ? `${(q.ms / 1000).toFixed(1)} s` : `${q.ms} ms`;
    const label = { running: "corriendo", failed: "error", waiting: "esperando aprobación", rejected: "rechazada" }[st];
    meta = [label || (rowsN && `${rowsN} ${rowsN === "1" ? "fila" : "filas"}`), secs].filter(Boolean).join(" · ");
    row.dataset.tone = env ? envTone(env) : "";
  } else if (cls.contains("run")) {
    st = cls.contains("running") ? "running" : cls.contains("failed") ? "failed" : "ok";
    svc = "auto";
    meta = "análisis de Slack";
    text = $(".purpose", el).textContent;
  } else if (cls.contains("health")) {
    st = cls.contains("has-fail") ? "failed" : "ok";
    svc = "conn";
    meta = "estado de conexiones";
    text = $(".purpose", el).textContent;
  } else if (cls.contains("draft")) {
    st = "note";
    svc = "draft";
    meta = "para copiar";
    text = $(".purpose", el).textContent;
  } else if (cls.contains("note")) {
    st = "note";
    svc = "note";
    meta = cls.contains("slack-analysis") ? "conclusión del análisis" : "nota de Claude";
    // Las consultas citadas son pills (servicio, entorno, tool, hash): en la fila basta con «#hash».
    const note = $(".note-text", el)?.cloneNode(true);
    note?.querySelectorAll(".query-ref").forEach((ref) => ref.replaceWith(`#${$(".ref-id", ref).textContent}`));
    text = note?.textContent || $(".slack-summary", el)?.textContent || $(".purpose", el).textContent;
    row.classList.add("is-note");
  } else {
    st = el.dataset.error === "1" ? "failed" : "slack";
    svc = "slack";
    meta = "mensaje del canal";
    text = $(".slack-quote", el)?.textContent || $(".purpose", el).textContent;
  }
  row.dataset.st = st;
  row.dataset.svc = svc;
  $(".r-svc", row).textContent = svc;
  $(".r-env", row).textContent = env || "–";
  $(".r-env", row).classList.toggle("none", !env);
  $(".r-text", row).textContent = text.replace(/\s+/g, " ").trim();
  $(".r-pin", row).hidden = el.dataset.pinned !== "1";
  $(".r-rows", row).textContent = rowsN || (q ? "–" : "");
  $(".r-ms", row).textContent = ms;
  $(".r-time", row).textContent = el.dataset.at || $("time", el)?.textContent || "";
  $(".r-meta-text", row).textContent = meta;
  $(".r-tag", row).hidden = el.dataset.origin !== "manual";
  const label = { running: "corriendo", ok: "ok", failed: "error", waiting: "esperando aprobación", rejected: "rechazada" }[st];
  row.title = [label, text].filter(Boolean).join(" · ");
}

// Lo más nuevo va arriba. Si el ingeniero está leyendo más abajo de la lista, se compensa el scroll.
function prepend(el, live) {
  $("#cards").prepend(el);
  const row = rows.get(el) || makeRow(el);
  syncRow(row);
  row.hidden = !cardMatches(row);
  const list = $("#list-scroll");
  const reading = list.scrollTop > 60;
  const before = list.scrollHeight;
  const timeline = $("#timeline");
  timeline.prepend(row);
  const running = runCard.pinned();
  if (live && running && running !== el) timeline.prepend(rows.get(running));
  if (reading) list.scrollTop += list.scrollHeight - before;
  if (live) {
    row.classList.add("fresh");
    if (state.selected == null) selectCard(el.dataset.key, { quiet: true });
  }
}

// Muestra en el inspector la tarjeta de la clave (o el resumen con SUMMARY; null, nada). Recuerda la elección en la
// dirección sin agregar historial, así un link copiado abre lo mismo.
function selectCard(key, { quiet = false } = {}) {
  const prev = state.selected;
  if (prev && prev !== SUMMARY) {
    const old = cardEl(prev);
    old?.classList.remove("selected");
    const r = old && rows.get(old);
    if (r) {
      r.classList.remove("selected");
      r.setAttribute("aria-selected", "false");
    }
  }
  const el = key && key !== SUMMARY ? cardEl(key) : null;
  state.selected = key === SUMMARY ? SUMMARY : el ? el.dataset.key : null;
  if (el) {
    el.classList.add("selected");
    const r = rows.get(el);
    if (r) {
      r.classList.add("selected");
      r.setAttribute("aria-selected", "true");
    }
  }
  showInspector();
  if (state.selected !== prev) $("#inspector").scrollTop = 0;
  if (!quiet && state.current != null && currentView() === "sessions") {
    const push = isMobile() && !!state.selected;
    router.replace({ session: state.current, card: state.selected }, { push, state: push ? { mobile: true } : null });
    setMobileScreen();
  }
}

function selectFirst() {
  const first = [...$("#timeline").children].find((r) => !r.hidden);
  selectCard(first?.dataset.key ?? null, { quiet: true });
}

function showInspector() {
  const summary = state.selected === SUMMARY;
  $("#summary").hidden = !summary || state.current == null;
  $("#inspector-empty").hidden = summary || (state.selected != null && !!cardEl(state.selected)) || state.current == null;
  $("#session-head .show-summary")?.setAttribute("aria-pressed", String(summary));
}

// Teclado en la lista: ↑/↓ (o j/k) cambian la consulta elegida; «/» va al filtro.
function moveSelection(delta) {
  const visible = [...$("#timeline").children].filter((r) => !r.hidden);
  if (!visible.length) return;
  const i = visible.findIndex((r) => r.dataset.key === state.selected);
  const next = visible[Math.max(0, Math.min(visible.length - 1, i < 0 ? 0 : i + delta))];
  selectCard(next.dataset.key);
  next.scrollIntoView({ block: "nearest" });
}

// --- conexiones ------------------------------------------------------------------------------------------

// Los sistemas (y su nombre corto) llegan en /api/meta, desde config.toml.
const connName = (check) => (state.meta.systems || []).find((s) => s.check === check)?.short || check;
const RANK = { ok: 0, warn: 1, fail: 2 };
let health = null;

function renderHealth(h) {
  health = h;
  const list = $("#conn-list");
  // Un sistema puede tener varios chequeos (túnel y sesión): se muestra el peor.
  const worst = new Map();
  for (const c of h?.checks || []) {
    const prev = worst.get(c.name);
    if (!prev) worst.set(c.name, { ...c, details: [c.detail] });
    else {
      prev.details.push(c.detail);
      if (RANK[c.status] > RANK[prev.status]) Object.assign(prev, { status: c.status, detail: c.detail });
    }
  }
  // Los chequeos históricos pueden ser anteriores a la incorporación de un servicio.
  for (const { check: name } of state.meta.systems || []) {
    if (!worst.has(name)) worst.set(name, {
      name, status: "unknown", details: ["Sin chequear. Actualiza el estado de conexiones."],
    });
  }
  const words = { ok: "ok", warn: "aviso", fail: "falla", unknown: "sin chequear" };
  const icons = { ok: ICONS.ok, warn: ICONS.warn, fail: ICONS.fail, unknown: ICONS.unknown };
  const items = [...worst.values()];
  list.replaceChildren(
    ...items.map((c) => {
      const li = document.createElement("li");
      li.className = c.status;
      li.innerHTML = `<span class="conn-icon" aria-hidden="true"></span><span class="name"></span><span class="state"></span><span class="detail"></span>`;
      $(".conn-icon", li).innerHTML = icons[c.status] || ICONS.unknown;
      $(".name", li).textContent = connName(c.name);
      $(".state", li).textContent = words[c.status] || c.status;
      if (c.status === "ok") $(".state", li).classList.add("sr-only");
      $(".detail", li).textContent = c.details.filter(Boolean).join("\n");
      return li;
    })
  );
  // En la barra: un punto del color del estado y el nombre corto de cada sistema.
  const bar = $("#sb-conns");
  bar.replaceChildren(...(items.length ? items : [{ name: "conexiones", status: "unknown", details: [] }]).map((c) => {
    const span = document.createElement("span");
    span.className = `sb-conn ${c.status}`;
    span.innerHTML = `<span class="sb-dot" aria-hidden="true"></span><span></span>`;
    span.lastChild.textContent = connName(c.name);
    return span;
  }));
  const bad = items.filter((c) => c.status !== "ok");
  const failing = items.filter((c) => c.status === "fail").length;
  const msum = $("#sb-msum");
  msum.dataset.state = !items.length ? "unknown" : failing ? "fail" : bad.length ? "warn" : "ok";
  $(".sb-msum-text", msum).textContent = !items.length ? "conexiones sin revisar"
    : failing ? `${failing} ${failing === 1 ? "conexión falla" : "conexiones fallan"}`
    : bad.length ? `${bad.length} con aviso` : "conexiones ok";
  bar.dataset.tip = items.length
    ? (bad.length ? bad.map((c) => `${connName(c.name)}: ${words[c.status]}`).join("\n") + "\nClic: ver el detalle" : "Todo ok. Clic: ver el detalle")
    : "Sin chequeos todavía";
  connPanel.update(items);
  setConnWhen(h ? `revisado ${relTime(h.ts)}` : "", h ? `Último chequeo: ${dateFmt.format(new Date(h.ts))}` : "");
  if (typeof settingsView !== "undefined") settingsView.onHealth(h);
}

function setConnWhen(text, tip = "") {
  $("#conn-when").textContent = text;
  $("#conn-when").dataset.tip = tip;
}


// El resumen del popover de conexiones. expand() lo abre (lo usa la guía).
let connPanel = null;
function createConnPanel() {
  const summary = $("#conn-summary");
  $("#sb-conns").addEventListener("click", () => popovers.toggle($("#conn-pop"), $("#sb-conns")));
  $("#sb-msum").addEventListener("click", () => popovers.toggle($("#conn-pop"), $("#sb-msum")));
  function update(items) {
    const count = (st) => items.filter((c) => c.status === st).length;
    const bad = count("fail"), warn = count("warn"), unknown = count("unknown"), ok = count("ok");
    const parts = [];
    if (bad) parts.push(`<span class="sum fail">${ICONS.fail}${bad}</span>`);
    if (warn) parts.push(`<span class="sum warn">${ICONS.warn}${warn}</span>`);
    if (unknown) parts.push(`<span class="sum unknown">${ICONS.unknown}${unknown}</span>`);
    if (ok) parts.push(`<span class="sum ok">${ICONS.ok}${ok}</span>`);
    summary.innerHTML = parts.join("");
  }
  return { update, expand: () => popovers.show($("#conn-pop"), isMobile() ? $("#sb-msum") : $("#sb-conns")) };
}

// Corre doctor en el servidor (sin reparar túneles). Lo usan el panel lateral y Ajustes.
let rechecking = null;
let recheckFailed = false; // el reloj de «hace N min» no pisa el «falló»
function recheckHealth() {
  if (rechecking) return rechecking;
  const btn = $("#recheck");
  btn.disabled = true;
  btn.classList.add("spinning");
  setConnWhen("revisando…");
  rechecking = (async () => {
    let failed = null;
    try {
      const r = await actions.recheckHealth();
      if (r.ok) renderHealth(await r.json());
      else failed = `el servidor respondió HTTP ${r.status}`;
    } catch (err) {
      failed = `no hubo respuesta del visor (${err.message || err})`;
    } finally {
      btn.disabled = false;
      btn.classList.remove("spinning");
      rechecking = null;
    }
    recheckFailed = Boolean(failed);
    if (failed) {
      // Sin esto el panel se quedaba con el chequeo viejo y parecía que el botón no hacía nada.
      renderHealth(health);
      setConnWhen("revisión fallida", `No se pudo revisar: ${failed}`);
    }
  })();
  return rechecking;
}
// --- en vivo ---------------------------------------------------------------------------------------------

// En vivo: core/stream.js (SSE, o por pedidos si el SSE no llega). Aquí solo el punto de la barra de estado.
function streamStatus(status) {
  const conn = $("#conn");
  if (status === "polling") conn.dataset.tip = "En vivo por consultas periódicas (el SSE no conecta)";
  conn.classList.toggle("live", status !== "lost");
  if (status === "lost") void pwa.lost();
}

async function handleStreamEvent(ev) {
  // En la demo de la guía no se pinta nada real; al salir se recarga todo.
  if (onboarding?.demo) return;
  const started = await session.receive(ev); // la lista de sesiones y el modelo (core/session.js)
  if (started && ($("#follow").checked || state.current == null)) {
    // En Ajustes no se cambia de pantalla: la sesión nueva queda lista para cuando vuelva.
    if (currentView() === "sessions") router.go({ session: ev.session_id });
    else await openSession(ev.session_id);
    return;
  }
  if (ev.type === "health" && ev.session_id !== state.current) renderHealth({ ts: ev.ts, checks: ev.payload.checks });
  renderSessions();
}

// --- pantallas: #/sessions/<id>[/<tarjeta>] y #/settings ------------------------------------------------

const currentView = () => router.current().view;

function showView(view) {
  $("#sessions-view").hidden = view !== "sessions";
  document.body.dataset.view = view;
  setMobileScreen();
  $("#settings-view").hidden = view !== "settings";
  $("#skills-view").hidden = view !== "skills";
  $("#knowledge-view").hidden = view !== "knowledge";
  document.querySelectorAll(".nav-item").forEach((a) =>
    a.dataset.view === view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")
  );
  syncTitle();
}

// El título de la pestaña: la vista, o el caso abierto (cambia al pasar a otro caso o al renombrarlo).
function syncTitle() {
  const view = currentView();
  const titles = { knowledge: "Conocimiento · ", settings: "Ajustes · ", skills: "Skills · " };
  const session = view === "sessions" ? currentSession() : null;
  document.title = `${titles[view] || (session ? `${session.card || session.name} · ` : "")}casebook`;
}

function route() {
  const view = currentView();
  showView(view);
  if (view === "settings") {
    settingsView.show();
    return;
  }
  if (view === "knowledge") {
    knowledgeView.show();
    return;
  }
  if (view === "skills") {
    skillsView.show();
    return;
  }
  const id = sessionFromHash();
  setMobileScreen();
  if (id == null) {
    // "#/sessions" a secas (el link del rail): en escritorio vuelve a la sesión abierta; en mobile es la lista.
    if (state.current != null && !isMobile()) router.replace({ session: state.current });
    return;
  }
  if (id !== state.current) openSession(id);
  else if (cardKeyFromHash()) focusCard(cardKeyFromHash());
}


// Los "hace X min" envejecen solos.
// --- búsqueda entre sesiones -----------------------------------------------------------------------------

const KIND = {
  note: "nota",
  slack: "slack",
  draft: "borrador",
  "query.started": "consulta",
  "query.finished": "resultado",
  "query.failed": "error",
  "query.rejected": "rechazada",
};

let searchTimer;
async function runSearch(q) {
  const results = $("#search-results");
  const searching = q.length >= 2;
  $("#sessions").hidden = searching;
  $(".session-filters").hidden = searching;
  if (searching) $("#session-pager").hidden = true;
  else renderSessions();
  results.hidden = !searching;
  if (!searching) return;
  const hits = await actions.search(q);
  if ($("#search").value.trim() !== q) return; // llegó tarde: ya se escribió otra cosa
  if (!hits.length) {
    results.innerHTML = `<p class="empty">Sin resultados.</p>`;
    return;
  }
  results.replaceChildren(
    ...hits.map((h) => {
      const a = document.createElement("a");
      a.href = `#/sessions/${h.session_id}/${h.query_id || "e" + h.event_id}`;
      a.innerHTML = `<span class="name"></span><span class="snippet"></span>`;
      $(".name", a).textContent = `${h.session} `;
      const kind = document.createElement("span");
      kind.className = "kind";
      kind.textContent = `· ${KIND[h.type] || h.type} · ${dateFmt.format(new Date(h.ts))}`;
      $(".name", a).append(kind);
      highlight($(".snippet", a), h.snippet, q);
      return a;
    })
  );
}

function highlight(el, text, q) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) {
    el.textContent = text;
    return;
  }
  const mark = document.createElement("mark");
  mark.textContent = text.slice(i, i + q.length);
  el.replaceChildren(text.slice(0, i), mark, text.slice(i + q.length));
}

// --- visor remoto: estado en la barra, link, copiar y apagar ------------------------------------------------------
// Lo enciende el agente (remote_start) o `casebook remote start`; aquí se ve, se copia el link y se apaga.
let remoteView = null;
function createRemoteView() {
  const bar = $("#sb-remote");
  const pop = $("#remote-pop");
  let st = null;
  let busy = false; // encendiendo: un refresco a mitad de camino no pisa el «Encendiendo…» ni el error

  async function refresh() {
    if (busy) return;
    const fresh = await actions.remote(state.current);
    if (busy) return;
    // Un error de encendido se queda a la vista hasta el próximo intento, aunque el servidor no lo guarde.
    st = fresh && !fresh.active && !fresh.error && st?.error ? { ...fresh, error: st.error } : fresh;
    render();
  }

  function render() {
    // Sin remoto (o un servidor de una versión anterior) no se muestra; apagado con motivo, sí: el ingeniero lo ve.
    bar.hidden = !st || (!st.active && !st.error);
    if (!st) return;
    bar.dataset.state = st.active ? "on" : "off";
    $(".sb-remote-state", bar).textContent = st.active ? ": activo" : ": apagado";
    bar.dataset.tip = st.active ? "Visor remoto encendido (Tailscale). Clic: link y apagar." : st.error || "";
    $("#remote-status").textContent = st.active
      ? `Encendido por Tailscale en ${st.url}.`
      : st.error ? `Apagado: ${st.error}` : "Apagado.";
    $("#remote-when").textContent = st.active && st.since ? relTime(st.since * 1000) : "";
    $("#remote-link").hidden = $("#remote-warn").hidden = $("#remote-copy").hidden = $("#remote-stop").hidden = !st.active;
    $("#remote-start").hidden = st.active;
    if (st.active) $("#remote-link code").textContent = st.link;
    $("#remote-warn").textContent = st.active
      ? `Solo abre desde los dispositivos de Tailscale de ${st.login}, hasta que lo apagues.` : "";
  }

  async function start() {
    const btn = $("#remote-start");
    btn.disabled = true;
    busy = true;
    $("#remote-status").textContent = "Encendiendo Tailscale Serve…";
    const r = await actions.remoteStart(state.current).catch(() => null);
    busy = false;
    btn.disabled = false;
    if (!r) {
      st = { active: false, error: "el visor no respondió" };
      render();
      return;
    }
    if (!r.ok) {
      st = { active: false, error: await errorText(r) };
      render();
      return;
    }
    st = await r.json();
    render();
    popovers.show(pop, bar);
  }

  async function stop() {
    const r = await actions.remoteStop();
    st = r.ok ? await r.json() : st;
    render();
    popovers.hide();
    if (r.ok) notice("Remoto apagado", "El link dejó de abrir y las pestañas de afuera se desconectaron.");
  }

  bar.addEventListener("click", () => {
    refresh();
    popovers.toggle(pop, bar);
  });
  $("#remote-copy").addEventListener("click", async (e) => {
    await navigator.clipboard.writeText(st.link);
    flash(e.currentTarget, "Copiado");
  });
  $("#remote-stop").addEventListener("click", stop);
  $("#remote-start").addEventListener("click", start);
  lifetime.every(refresh, 15_000);
  return {
    refresh,
    start: () => {
      bar.hidden = false;
      popovers.show(pop, bar);
      start();
    },
    stop,
    get active() {
      return !!st?.active;
    },
  };
}

// --- pestañas de casos ------------------------------------------------------------------------------------
// Los casos abiertos, en el orden en que se abrieron. Se recuerdan en este navegador; abrir una sesión (a mano o
// porque «seguir activa» saltó a ella) le agrega su pestaña.
const MAX_TABS = 8;
state.tabs = prefs.tabs();

function saveTabs() {
  prefs.saveTabs(state.tabs);
  store.touch("tabs");
}

function openTab(id) {
  if (state.tabs.includes(id)) return;
  state.tabs.push(id);
  // Sin lugar: se va la pestaña más vieja que no sea la abierta.
  while (state.tabs.length > MAX_TABS) state.tabs.splice(state.tabs.findIndex((t) => t !== id), 1);
  saveTabs();
}

function closeTab(id) {
  const i = state.tabs.indexOf(id);
  if (i < 0) return;
  state.tabs.splice(i, 1);
  saveTabs();
  if (id !== state.current) return renderTabs();
  const next = state.tabs[i] ?? state.tabs[i - 1];
  if (next != null) router.go({ session: next });
  else {
    router.replace({});
    openSession(null);
  }
}

// El punto de la pestaña: ámbar si está en curso o analizándose, rojo si tuvo errores, verde si no.
function tabTone(s) {
  return sessionRunning(s) ? "running" : s.errors ? "fail" : "ok";
}

function tabLabel(s) {
  return s.card || s.name;
}

function renderTabs() {
  const nav = $("#case-tabs");
  if (!nav) return;
  const tabs = state.tabs.map((id) => state.sessions.find((s) => s.id === id)).filter(Boolean);
  nav.replaceChildren(...tabs.map((s) => {
    const a = document.createElement("a");
    a.className = "case-tab";
    a.href = `#/sessions/${s.id}`;
    a.dataset.tone = tabTone(s);
    if (s.id === state.current) a.setAttribute("aria-current", "page");
    a.innerHTML = `<span class="tab-dot" aria-hidden="true"></span><span class="tab-label"></span>
      <button class="tab-close" aria-label="Cerrar">${ICONS.close}</button>`;
    $(".tab-label", a).textContent = tabLabel(s);
    a.dataset.tip = [s.name !== tabLabel(s) ? s.name : "", s.errors ? `${s.errors} con error` : "",
      `#${s.id} · ${relTime(s.last_event_at || s.created_at)}`].filter(Boolean).join("\n");
    a.dataset.tipPlace = "bottom";
    $(".tab-close", a).setAttribute("aria-label", `Cerrar ${tabLabel(s)}`);
    $(".tab-close", a).addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeTab(s.id);
    });
    // Clic del medio: cerrar, como en el navegador.
    a.addEventListener("auxclick", (e) => {
      if (e.button !== 1) return;
      e.preventDefault();
      closeTab(s.id);
    });
    return a;
  }));
}

// --- paleta de comandos (⌘K) -----------------------------------------------------------------------------
// Ir a un caso (la lista de sesiones con sus filtros), buscar texto en todas las sesiones y correr un comando.
let palette = null;
function createPalette() {
  const dialog = $("#palette");
  const input = $("#search");
  const COMMANDS = [
    { label: "Nueva consulta en esta sesión", icon: "plus", when: () => state.current != null, run: () => casebook.ui.manualEditor?.openNew() },
    { label: "Resumen de la sesión", icon: "health", when: () => state.current != null, run: () => { router.go({ session: state.current }); selectCard(SUMMARY); } },
    { label: "Copiar la sesión en Markdown", icon: "copy", when: () => state.current != null, run: async () => {
      const md = await actions.exportMarkdown(state.current);
      await navigator.clipboard.writeText(md);
      notice("Copiado", "La investigación quedó en el portapapeles en Markdown.");
    } },
    { label: "Revisar las conexiones", icon: "refresh", run: () => { recheckHealth(); connPanel.expand(); } },
    { label: "Encender el visor remoto", icon: "external", when: () => !remoteView.active, run: () => remoteView.start() },
    { label: "Visor remoto: link y apagar", icon: "external", when: () => remoteView.active, run: () => popovers.show($("#remote-pop"), $("#sb-remote")) },
    { label: "Slack: vigilancia y análisis", icon: "slack", when: () => !$("#sb-slack").hidden, run: () => popovers.show($("#slack-pop"), $("#sb-slack")) },
    { label: "Conocimiento", icon: "db", run: () => router.go({ view: "knowledge" }) },
    { label: "Skills", icon: "skills", run: () => router.go({ view: "skills" }) },
    { label: "Ajustes", icon: "settings", run: () => router.go({ view: "settings" }) },
  ];

  function renderCommands() {
    const q = input.value.trim().toLowerCase();
    const list = COMMANDS.filter((c) => (!c.when || c.when()) && (!q || c.label.toLowerCase().includes(q)));
    $("#pal-commands").replaceChildren(...list.map((c) => {
      const b = document.createElement("button");
      b.className = "pal-cmd";
      b.innerHTML = `<span class="btn-icon" aria-hidden="true">${ICONS[c.icon] || ""}</span><span></span>`;
      b.lastChild.textContent = c.label;
      b.addEventListener("click", () => {
        close();
        c.run();
      });
      const li = document.createElement("li");
      li.append(b);
      return li;
    }));
    $("#pal-commands").hidden = !list.length;
  }

  function items() {
    return [...dialog.querySelectorAll(".pal-cmd, #sessions:not([hidden]) > a, #search-results:not([hidden]) > a")]
      .filter((el) => el.offsetParent !== null);
  }

  function setActive(el) {
    dialog.querySelectorAll(".pal-active").forEach((x) => x.classList.remove("pal-active"));
    if (!el) return;
    el.classList.add("pal-active");
    el.scrollIntoView({ block: "nearest" });
  }

  function open() {
    if (dialog.open) return input.focus();
    renderCommands();
    renderSessions();
    dialog.showModal();
    input.select();
    // Primero, la sesión abierta en la lista: así ↓ ya está en la siguiente.
    setActive(items().find((el) => el.getAttribute("aria-current") === "page") || items()[0]);
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  input.addEventListener("input", () => {
    renderCommands();
    requestAnimationFrame(() => setActive(items()[0]));
  });
  input.addEventListener("keydown", (e) => {
    const list = items();
    const i = list.findIndex((el) => el.classList.contains("pal-active"));
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length];
      setActive(next);
    } else if (e.key === "Enter") {
      e.preventDefault();
      (list[i] || list[0])?.click();
    }
  });
  // Ir a una sesión o a un resultado cierra la paleta.
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) return close();
    if (e.target.closest("#sessions a, #search-results a")) close();
  });
  $("#cmdk-open").addEventListener("click", open);
  lifetime.listen(document, "keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (dialog.open) close();
      else if (!document.querySelector("dialog[open]")) open();
    }
  });
  // En Mac se muestra ⌘K; en el resto, Ctrl K.
  if (!/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) {
    $(".cmdk-key").textContent = "Ctrl K";
    $("#tab-add").dataset.tip = "Abrir otro caso (Ctrl K)";
  }
  return { open, close };
}

// --- mobile: tres pantallas, Casos → Caso → Consulta ----------------------------------------------------------
// La pantalla sale de la dirección: #/sessions (casos), #/sessions/<id> (el caso), #/sessions/<id>/<clave> (la
// consulta). Así el «atrás» del teléfono vuelve un paso. Debajo de 760 px; en escritorio no cambia nada.
const mobileQuery = window.matchMedia("(max-width: 760px)");
const isMobile = () => mobileQuery.matches;

function setMobileScreen() {
  const view = currentView();
  const id = view === "sessions" ? sessionFromHash() : null;
  document.body.dataset.mscreen = view !== "sessions" ? "other" : id == null ? "cases" : cardKeyFromHash() ? "query" : "case";
  const session = currentSession();
  $(".m-back-label").textContent = session ? session.card || session.name : "Caso";
  $(".list-col").classList.remove("menu-open");
  $("#m-more").setAttribute("aria-expanded", "false");
}
// «‹ SUP-42»: si se llegó desde el caso, atrás; si se abrió el link directo, al caso.
// «⋯» del caso: muestra las acciones de la sesión (resumen, consulta, card, Markdown) y el loop.
// La lista de casos: filtros propios (todos, cards, slack, errores), búsqueda y agrupada por día.
const mobileCases = { filter: "all", text: "", hits: [] };
const M_FILTERS = [
  { key: "all", label: "todos", test: () => true },
  { key: "card", label: "cards", test: (s) => sessionOrigin(s) === "card" },
  { key: "slack", label: "slack", test: (s) => sessionOrigin(s) === "slack" },
  { key: "errors", label: "errores", test: (s) => s.errors > 0 },
];

const caseState = (s) => selectors.caseState(s, { running: sessionRunning(s) });

function dayLabel(ts) {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "hoy";
  if (d.toDateString() === yesterday.toDateString()) return "ayer";
  return dayFmt.format(d);
}

function renderMobileCases() {
  const list = $("#m-list");
  if (!list || !isMobile()) return;
  const text = mobileCases.text.toLowerCase();
  const byText = state.sessions.filter((s) => !text || `${s.card || ""} ${s.name}`.toLowerCase().includes(text));
  $("#m-chips").replaceChildren(...M_FILTERS.map((f) => {
    const b = document.createElement("button");
    b.className = `m-chip m-chip-${f.key}`;
    b.setAttribute("aria-pressed", String(mobileCases.filter === f.key));
    b.textContent = `${f.label} ${byText.filter(f.test).length}`;
    b.addEventListener("click", () => {
      mobileCases.filter = f.key;
      renderMobileCases();
    });
    return b;
  }));
  const test = M_FILTERS.find((f) => f.key === mobileCases.filter).test;
  const shown = byText.filter(test);
  const parts = [];
  let day = null;
  for (const s of shown) {
    const label = dayLabel(s.last_event_at || s.created_at);
    if (label !== day) {
      day = label;
      parts.push(Object.assign(document.createElement("p"), { className: "m-day", textContent: label }));
    }
    const st = caseState(s);
    const a = document.createElement("a");
    a.className = "m-case";
    a.href = `#/sessions/${s.id}`;
    a.dataset.tone = st.tone;
    if (s.id === state.current) a.setAttribute("aria-current", "page");
    a.innerHTML = `<span class="m-dot" aria-hidden="true"></span><span class="m-case-body">
        <span class="m-case-top"><span class="m-case-card"></span><span class="m-case-state"></span></span>
        <span class="m-case-name"></span><span class="m-case-sub"></span></span>
      <span class="m-chev" aria-hidden="true">${ICONS.chevron}</span>`;
    const top = s.card || (s.slack ? "slack" : `#${s.id}`);
    $(".m-case-card", a).textContent = top;
    $(".m-case-state", a).textContent = st.label;
    $(".m-case-name", a).textContent = s.name !== top ? s.name : "";
    const err = s.errors ? ` · ${s.errors} err` : "";
    $(".m-case-sub", a).textContent = `${s.events} ${s.events === 1 ? "evento" : "eventos"} · ${relTime(s.last_event_at || s.created_at)}${err}`;
    parts.push(a);
  }
  if (!shown.length) parts.push(Object.assign(document.createElement("p"), { className: "empty m-empty",
    textContent: state.sessions.length ? "Ningún caso coincide." : "Todavía no hay casos. Pídele a Claude que investigue uno." }));
  // Lo que encuentra la búsqueda dentro de las sesiones (notas, consultas, resultados).
  if (mobileCases.hits.length) {
    parts.push(Object.assign(document.createElement("p"), { className: "m-day", textContent: "en las sesiones" }));
    for (const h of mobileCases.hits) {
      const a = document.createElement("a");
      a.className = "m-hit";
      a.href = `#/sessions/${h.session_id}/${h.query_id || "e" + h.event_id}`;
      a.innerHTML = `<span class="m-hit-name"></span><span class="m-hit-snippet"></span>`;
      $(".m-hit-name", a).textContent = `${h.session} · ${KIND[h.type] || h.type}`;
      highlight($(".m-hit-snippet", a), h.snippet, mobileCases.text);
      parts.push(a);
    }
  }
  list.replaceChildren(...parts);
}

let mobileSearchTimer;

// --- montar y desmontar ------------------------------------------------------------------------------------

casebook.templates.register({
  id: "consola",
  async mount(root) {
    root.innerHTML = CONSOLA_MARKUP;
    fillIcons(root);
    palette = createPalette();
    remoteView = createRemoteView();
    connPanel = createConnPanel();
    threadCheck = createThreadCheck();
    runCard = createRunCard();
    document.querySelectorAll(".seg-btn").forEach((btn) =>
      btn.addEventListener("click", () => setSessionFilter({ origin: btn.dataset.origin }))
    );
    document.querySelectorAll(".chip-toggle").forEach((btn) =>
      btn.addEventListener("click", () => setSessionFilter({ [btn.dataset.refine]: !state.sessionFilter[btn.dataset.refine] }))
    );
    $("#pager-prev").addEventListener("click", () => goSessionPage(-1));
    $("#pager-next").addEventListener("click", () => goSessionPage(1));
    cardModal = $("#card-modal");
    cardModal.addEventListener("close", closeCardModal);
    // Clic en el fondo (fuera del contenido) cierra.
    cardModal.addEventListener("click", (e) => e.target === cardModal && cardModal.close());
    $(".modal-close", cardModal).addEventListener("click", () => cardModal.close());
    $(".modal-goto", cardModal).addEventListener("click", () => {
      // El evento close llega después: la tarjeta tiene que volver al timeline antes de buscarla.
      closeCardModal();
      focusCard(cardModal.dataset.key);
    });
    $("#conclusion .conc-label").addEventListener("click", () => focusCard($("#conclusion").dataset.key));
    $("#conclusion .conc-text").addEventListener("click", () => focusCard($("#conclusion").dataset.key));
    document.querySelectorAll("#conclusion .conc-copy").forEach((button) =>
      button.addEventListener("click", (e) => $("#conclusion").conclusion && copyDraft(e.currentTarget, $("#conclusion").conclusion))
    );
    document.querySelectorAll("#sum-draft .copy-draft").forEach((button) =>
      button.addEventListener("click", (e) => state.session.draft && copyDraft(e.currentTarget, state.session.draft.text))
    );
    $("#sum-draft .see-draft").addEventListener("click", () => state.session.draft && focusCard(state.session.draft.key));
    lifetime.onEnd(store.subscribe(renderBatch));
    lifetime.listen(document, "keydown", (e) => {
      if (currentView() !== "sessions" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest?.("input, textarea, select, [contenteditable], dialog")) return;
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); moveSelection(1); }
      else if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); moveSelection(-1); }
      else if (e.key === "/") {
        const input = $("#session-head .card-search");
        if (input) { e.preventDefault(); input.focus(); }
      }
    });
    $("#recheck").innerHTML = ICONS.refresh;
    $("#recheck").addEventListener("click", recheckHealth);
    lifetime.onEnd(router.onChange(route));
    lifetime.every(() => {
      renderSessions();
      renderHead();
      if (health && !rechecking && !recheckFailed) $("#conn-when").textContent = `revisado ${relTime(health.ts)}`;
    }, 30_000);
    $("#search").addEventListener("input", (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => runSearch(e.target.value.trim()), 250);
    });
    $("#tab-add").addEventListener("click", () => palette.open());
    lifetime.listen(mobileQuery, "change", () => {
      setMobileScreen();
      renderMobileCases();
    });
    $("#m-back-case").addEventListener("click", () => {
      if (history.state?.mobile) history.back();
      else router.go({ session: state.current });
    });
    $("#m-new-query").addEventListener("click", () => casebook.ui.manualEditor?.openNew());
    $("#m-palette").addEventListener("click", () => palette.open());
    $("#m-more").addEventListener("click", (e) => {
      const open = !$(".list-col").classList.contains("menu-open");
      $(".list-col").classList.toggle("menu-open", open);
      e.currentTarget.setAttribute("aria-expanded", String(open));
    });
    $("#m-search").addEventListener("input", (e) => {
      mobileCases.text = e.target.value.trim();
      renderMobileCases();
      clearTimeout(mobileSearchTimer);
      mobileSearchTimer = setTimeout(async () => {
        const q = mobileCases.text;
        mobileCases.hits = q.length >= 2 ? await actions.search(q).catch(() => []) : [];
        if (q === mobileCases.text) renderMobileCases();
      }, 250);
    });
    // --- ancho de la lista: el borde con el inspector se arrastra (o ←/→ con el foco), doble clic vuelve al de siempre ---
    (() => {
      const KEY = "casebook-list-w", MIN = 360, MIN_INSPECTOR = 420;
      const handle = $("#list-resize"), consoleEl = $("#sessions-view"), list = $(".list-col");
      if (!handle || !consoleEl || !list) return;
      let wanted = null; // el ancho que eligió; si la ventana se achica se ajusta, pero vuelve a este al agrandarla
      try { wanted = Number(localStorage.getItem(KEY)) || null; } catch {}
      const max = () => Math.max(MIN, consoleEl.getBoundingClientRect().width - MIN_INSPECTOR);
      const show = () => {
        if (wanted == null) { consoleEl.style.removeProperty("--list-w"); return; }
        const px = Math.round(Math.min(max(), Math.max(MIN, wanted)));
        consoleEl.style.setProperty("--list-w", `${px}px`);
        handle.setAttribute("aria-valuenow", String(px));
      };
      const set = (w, save = true) => {
        wanted = Math.round(Math.min(max(), Math.max(MIN, w)));
        show();
        if (save) try { localStorage.setItem(KEY, String(wanted)); } catch {}
      };
      const width = () => list.getBoundingClientRect().width;
      handle.setAttribute("aria-valuemin", String(MIN));
      show();

      handle.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        const startX = e.clientX, startW = width();
        document.body.classList.add("resizing-cols");
        const move = (ev) => set(startW + ev.clientX - startX, false);
        const up = () => {
          handle.removeEventListener("pointermove", move);
          handle.removeEventListener("pointerup", up);
          handle.removeEventListener("pointercancel", up);
          document.body.classList.remove("resizing-cols");
          set(width());
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", up);
        handle.addEventListener("pointercancel", up);
      });
      const reset = () => {
        wanted = null;
        show();
        handle.removeAttribute("aria-valuenow");
        try { localStorage.removeItem(KEY); } catch {}
      };
      handle.addEventListener("dblclick", reset);
      handle.addEventListener("keydown", (e) => {
        const step = e.shiftKey ? 64 : 16;
        if (e.key === "ArrowLeft") set(width() - step);
        else if (e.key === "ArrowRight") set(width() + step);
        else if (e.key === "Home") reset();
        else return;
        e.preventDefault();
      });
      lifetime.listen(window, "resize", show);
    })();
    // Las vistas compartidas y las piezas que viven en el marcado de Consola.
    const main = $("main", root);
    settingsView = createSettingsView(main);
    skillsView = createSkillsView(main);
    knowledgeView = createKnowledgeView(main);
    slackPanel = createSlackPanel();
    $("#slack-pick").addEventListener("click", () => slackPick.open()); // el elegidor de mensajes es compartido
    onboarding = createOnboarding();
    fillIcons(root);
    const meta = state.meta;
    // Textos del pack: el filtro de cards y el ejemplo de la ayuda.
    $('.seg-btn[data-origin="card"] .label').textContent = meta.card_prefix || "Cards";
    document.querySelectorAll(".card-example").forEach((el) => (el.textContent = meta.card_example || "CASO-1234"));
    $("#version").textContent = meta.version ? `v${meta.version}` : "";
    renderHealth(store.state.health);
    void recheckHealth();
    renderSessions();
    const id = sessionFromHash() ?? state.sessions[0]?.id ?? null;
    if (id != null && currentView() === "sessions" && sessionFromHash() == null && !isMobile()) {
      router.replace({ session: id });
    }
    showView(currentView());
    await openSession(id);
    if (currentView() === "settings") settingsView.show();
    skillsView.init(); // el aviso en el ícono de Skills si una skill del repo no está bien instalada
    if (currentView() === "skills") skillsView.show();
    if (currentView() === "knowledge") knowledgeView.show();
    remoteView.refresh();
  },
  unmount() {
    if (cardModal?.open) cardModal.close();
    resetSessionState();
  },
  onEvent: handleStreamEvent,
  onStatus: streamStatus,
});
