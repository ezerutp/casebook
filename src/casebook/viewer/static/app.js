// Visor sin build («Consola»): casos como pestañas arriba, la lista de consultas de la sesión elegida a la izquierda
// y la consulta elegida en el inspector de la derecha, actualizado por SSE. ⌘K abre la paleta (casos, búsqueda y
// comandos); la barra de estado de abajo junta conexiones, Slack y «seguir activa».

const $ = (sel, root = document) => root.querySelector(sel);

// Tema elegido en Ajustes (solo este navegador). Sin elección, oscuro: el de la Consola. «Sistema» sigue al modo
// claro u oscuro del sistema operativo. data-theme siempre dice el modo efectivo ("dark" o "light"), también con
// «Sistema»: así cada paleta se escribe una sola vez en el CSS. El script del <head> lo pone antes del primer pintado.
const THEME_KEY = "casebook-theme";
const THEME_COLORS = { light: "#f6f6f7", dark: "#0a0a0b" };
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
function effectiveTheme(theme) {
  return theme === "light" || theme === "dark" ? theme : systemDark.matches ? "dark" : "light";
}
function applyTheme(theme) {
  const forced = theme === "light" || theme === "dark";
  document.documentElement.dataset.theme = effectiveTheme(theme);
  // La barra del sistema en el teléfono: el color del tema elegido, o el de cada modo si sigue al sistema.
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    const mode = /dark/.test(meta.media) ? "dark" : "light";
    meta.content = THEME_COLORS[forced ? theme : mode];
  });
}
systemDark.addEventListener("change", () => applyTheme(storedTheme()));
function storedTheme() {
  try {
    const theme = localStorage.getItem(THEME_KEY);
    return ["system", "light", "dark"].includes(theme) ? theme : "dark";
  } catch {
    return "dark";
  }
}
applyTheme(storedTheme());

// Íconos simples (trazo con currentColor) y servicio por prefijo de tool.
const svg = (body) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICONS = {
  os: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
  cw: svg('<path d="M17.5 19a4.5 4.5 0 0 0 .5-8.97A6 6 0 0 0 6.34 9.5 4 4 0 0 0 6.5 19z"/><path d="M9 15h6M9 12.5h4"/>'),
  db: svg('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'),
  note: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
  draft: svg('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
  health: svg('<path d="M3 12h4l3-7 4 14 3-7h4"/>'),
  sessions: svg('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>'),
  copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>'),
  refresh: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  warn: svg('<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17.5v.5"/>'),
  external: svg('<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v6H4V6h6"/>'),
  download: svg('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>'),
  upload: svg('<path d="M12 16V5M7 9.5l5-5 5 5M5 20h14"/>'),
  team: svg('<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5"/><path d="M16 5.5a3 3 0 0 1 0 5M18 14c1.8.6 3 2.4 3 5"/>'),
  settings: svg('<path d="M4 7h16M4 17h16"/><circle cx="15" cy="7" r="2.5" fill="var(--panel)"/><circle cx="9" cy="17" r="2.5" fill="var(--panel)"/>'),
  terminal: svg('<path d="m5 7 5 5-5 5M12 17h7"/>'),
  skills: svg('<path d="M13 2 4 14h8l-1 8 9-12h-8z"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  trash: svg('<path d="M4 7h16M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  slack: svg('<path d="M10 3 8 21M16 3l-2 18M4 8.5h16M3.5 15.5h16"/>'),
  ok: svg('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.7 2.7L16 9.8"/>'),
  fail: svg('<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>'),
  unknown: svg('<circle cx="12" cy="12" r="9"/><path d="M9.6 9.5a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2-2.4 3.5M12 17h.01"/>'),
  chevron: svg('<path d="m9 6 6 6-6 6"/>'),
  pin: svg('<path d="M9 4h6l-1 6 4 4H6l4-4z"/><path d="M12 14v7"/>'),
  edit: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>'),
  spark: svg('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>'),
};
const SERVICES = { os: "OpenSearch", cw: "CloudWatch", db: "MySQL" };
const svcOf = (tool) => ({ os_: "os", cw_: "cw", db_: "db" })[tool?.slice(0, 3)] || null;
const emptyStats = () => Object.fromEntries(Object.keys(SERVICES).map((k) => [k, { total: 0, running: 0, error: 0, rejected: 0, cost: 0 }]));

const state = {
  meta: { version: "", jira_base_url: null, systems: [] },
  sessions: [],
  // Origen (todas, cards o Slack) y refinamientos que se combinan con él. Se recuerda en este navegador.
  sessionFilter: { origin: "all", errors: false, week: false },
  sessionPage: 0,
  pagedFor: null,     // sesión cuya página ya se mostró, para saltar a la página de la sesión abierta
  current: null,      // id de la sesión mostrada
  cards: new Map(),   // query_id -> {el, data, svc, sources}
  stats: emptyStats(), // llamadas por servicio en la sesión actual
  lastEventId: 0,     // último evento aplicado de la sesión actual
  lastTs: null,       // hora del último evento de la sesión actual
  waiting: 0,         // consultas esperando aprobación
  notes: [],          // {key, text}
  drafts: new Map(),
  draft: null,        // el borrador más nuevo {key, card, text}
  sources: new Map(), // "svc|nombre" -> {svc, name, total, errors}
  filter: { kind: "all", text: "" },
  runs: new Map(),    // query_id original -> [query_id de sus repeticiones], en orden
  pinned: new Set(),  // consultas fijadas en el visor
  manual: [],         // consultas del ingeniero, en orden
  focusNext: null,    // la consulta manual recién lanzada: se enfoca al llegar su tarjeta
  selected: null,     // clave de la tarjeta que muestra el inspector, o SUMMARY para el resumen de la sesión
};
const SUMMARY = "resumen";

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" });
const hourFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

// "hace 3 min", "ayer 17:05", "10 oct"
function relTime(ts) {
  const d = new Date(ts);
  const secs = (Date.now() - d.getTime()) / 1000;
  if (secs < 60) return "recién";
  if (secs < 3600) return `hace ${Math.floor(secs / 60)} min`;
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return `hoy ${hourFmt.format(d)}`;
  if (d.toDateString() === yesterday.toDateString()) return `ayer ${hourFmt.format(d)}`;
  return dayFmt.format(d);
}

function duration(fromTs, toTs) {
  const s = Math.max(0, Math.round((new Date(toTs) - new Date(fromTs)) / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

// Rellena los <span data-icon> que vienen en el HTML.
function fillIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = ICONS[el.dataset.icon] || ""));
}

// --- sesiones --------------------------------------------------------------------------------------------

async function loadSessions() {
  state.sessions = await fetch("/api/sessions").then((r) => r.json());
  // Las pestañas de sesiones que ya no existen (se borraron) se van. Solo con la lista real: en la demo de la guía
  // la lista es otra y las pestañas de verdad tienen que volver intactas.
  if (typeof onboarding === "undefined" || !onboarding.demo) {
    const known = new Set(state.sessions.map((s) => s.id));
    if (state.tabs.some((id) => !known.has(id))) {
      state.tabs = state.tabs.filter((id) => known.has(id));
      saveTabs();
    }
  }
  renderSessions();
}

// De dónde viene la sesión: la vigilancia de Slack (tiene eventos de Slack, aunque después le pongan una card),
// una card del equipo (con el prefijo del pack, o cualquiera si no hay), u otra cosa ("Sin identificar"), que solo
// aparece en Todas.
function cardPattern() {
  const prefix = (state.meta.card_prefix || "").replace(/[^A-Za-z0-9]/g, "");
  return new RegExp(prefix ? `^${prefix}-\\d+` : "^[A-Z][A-Z0-9]+-\\d+", "i");
}

function sessionOrigin(s) {
  if (s.slack) return "slack";
  const card = cardPattern();
  if (card.test(s.card || "") || card.test(s.name || "")) return "card";
  return "other";
}

function sessionRefined(s, f = state.sessionFilter) {
  if (f.errors && !(s.errors > 0)) return false;
  if (f.week && Date.now() - new Date(s.last_event_at || s.created_at) >= 7 * 864e5) return false;
  return true;
}

function sessionVisible(s) {
  const { origin } = state.sessionFilter;
  return (origin === "all" || sessionOrigin(s) === origin) && sessionRefined(s);
}

const FILTER_KEY = "casebook-session-filter";
try {
  const saved = JSON.parse(localStorage.getItem(FILTER_KEY) || "null");
  if (saved && ["all", "card", "slack"].includes(saved.origin)) {
    state.sessionFilter = { origin: saved.origin, errors: !!saved.errors, week: !!saved.week };
  }
} catch {
  // sin almacenamiento: queda el filtro por defecto
}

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
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify(state.sessionFilter));
  } catch {
    // sin almacenamiento: el filtro vale solo para esta pestaña
  }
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
  state.sessions.sort((a, b) =>
    (b.last_event_at || b.created_at).localeCompare(a.last_event_at || a.created_at) ||
    (b.last_event_id || 0) - (a.last_event_id || 0) || b.id - a.id
  );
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

document.querySelectorAll(".seg-btn").forEach((btn) =>
  btn.addEventListener("click", () => setSessionFilter({ origin: btn.dataset.origin }))
);
document.querySelectorAll(".chip-toggle").forEach((btn) =>
  btn.addEventListener("click", () => setSessionFilter({ [btn.dataset.refine]: !state.sessionFilter[btn.dataset.refine] }))
);

function goSessionPage(delta) {
  state.sessionPage += delta;
  renderSessions();
  $("#sessions").scrollTop = 0;
}
$("#pager-prev").addEventListener("click", () => goSessionPage(-1));
$("#pager-next").addEventListener("click", () => goSessionPage(1));

function sessionFromHash() {
  const m = location.hash.match(/^#\/sessions\/(\d+)/);
  return m ? Number(m[1]) : null;
}

// #/sessions/12/<clave> apunta a una tarjeta: el query_id de una consulta o "e<id>" de una nota o borrador.
function cardKeyFromHash() {
  const m = location.hash.match(/^#\/sessions\/\d+\/([\w-]+)/);
  return m ? m[1] : null;
}

// La tarjeta de una clave: un borrador se agrupa bajo la clave de su primera versión.
function cardEl(key) {
  if (!key) return null;
  const grouped = [...state.drafts.values()].find((d) => d.versions.some((v) => `e${v.id}` === key));
  return grouped?.el || document.querySelector(`#cards > [data-key="${CSS.escape(key)}"]`)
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
// Un error de la vigilancia de Slack: título corto, qué hacer y el detalle técnico plegado. Acepta el formato viejo
// (un texto) para estados y eventos guardados antes. `retry` agrega el botón «Reintentar».
function slackErrorInfo(err) {
  if (!err) return null;
  if (typeof err === "string") return { code: "other", title: "No se pudo leer Slack", hint: "", detail: err, count: 1 };
  return { count: 1, hint: "", detail: "", ...err };
}

function renderSlackError(err, { retry } = {}) {
  const e = slackErrorInfo(err);
  const box = document.createElement("div");
  box.className = "slack-alert";
  box.setAttribute("role", "alert");
  box.dataset.key = `${e.code}|${e.at}|${e.count}`;
  box.innerHTML = `<div class="slack-alert-head"><span class="slack-alert-icon" aria-hidden="true">${ICONS.warn}</span>
    <strong></strong><span class="slack-alert-count"></span></div>`;
  $("strong", box).textContent = e.title;
  const count = $(".slack-alert-count", box);
  count.textContent = e.count > 1 ? `×${e.count}` : "";
  count.dataset.tip = e.count > 1 ? `Pasó ${e.count} veces seguidas` : "";
  if (e.hint) {
    const hint = document.createElement("p");
    hint.className = "slack-alert-hint";
    hint.textContent = e.hint;
    box.append(hint);
  }
  if (e.detail) {
    const details = document.createElement("details");
    details.innerHTML = "<summary>Ver detalle</summary><pre></pre>";
    $("pre", details).textContent = e.detail;
    box.append(details);
  }
  if (retry || e.at) {
    const actions = document.createElement("div");
    actions.className = "slack-alert-actions";
    if (e.at) actions.append(Object.assign(document.createElement("span"), { textContent: relTime(e.at * 1000) }));
    if (retry) {
      const b = document.createElement("button");
      b.className = "ghost";
      b.innerHTML = `<span class="btn-icon" aria-hidden="true">${ICONS.refresh}</span><span>Reintentar</span>`;
      b.addEventListener("click", () => retry(b));
      actions.append(b);
    }
    box.append(actions);
  }
  return box;
}

// Lo que deja la vigilancia de Slack. El mensaje del canal (y una repregunta) es la entrada del caso y va en el
// filtro Slack; el análisis es la conclusión, como una nota de Claude, y va en Notas; un análisis que falló o quedó
// sin hacer por el tope sigue en Slack.
// --- análisis automático en curso -------------------------------------------------------------------------
// El motor deja en la sesión el avance de cada análisis (slack.progress: start, cada paso y end). Aquí se arma una
// tarjeta que lo muestra en vivo: qué está haciendo ahora, el recorrido de pasos y el tiempo; al terminar se pliega.
const runCard = (() => {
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
  setInterval(tick, 1000);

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
})();

const SLACK_TITLES = { analysis: "Conclusión del análisis de Slack", skipped: "Sin analizar", error: "El análisis automático falló" };

function slackCard(ev, p) {
  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const analysis = p.kind === "analysis";
  const el = node("li", `card ${analysis ? "note" : "slack"} slack-${p.kind}`);
  el.dataset.key = `e${ev.id}`;
  el.dataset.kind = analysis ? "note" : "slack";
  if (p.kind === "error") el.dataset.error = "1";
  el.innerHTML = `<div class="card-head"><span class="svc-icon" aria-hidden="true">${analysis ? ICONS.note : ICONS.slack}</span>
    <span class="purpose"></span><time></time></div>`;
  $("time", el).textContent = timeFmt.format(new Date(ev.ts));
  const purpose = $(".purpose", el);
  const body = node("div", "slack-body");
  el.append(body);

  if (p.kind === "message") {
    const grouped = (p.covers?.length || 0) > 1;
    purpose.textContent = grouped ? `Respuestas nuevas en el hilo (${p.covers.length})`
      : `${p.follow_up ? "Repregunta" : "Mensaje"} de ${p.author} en Slack`;
    body.append(node("blockquote", "slack-quote", p.text));
    if (p.files?.length) {
      const files = node("div", "slack-files");
      p.files.forEach((f) => {
        const chip = node("span", "slack-file", f.name || f.id);
        chip.dataset.tip = [f.id, f.mimetype].filter(Boolean).join(" · ");
        files.append(chip);
      });
      body.append(files);
    }
    return el;
  }
  if (p.error) {
    purpose.textContent = SLACK_TITLES[p.kind] || "Slack";
    body.append(renderSlackError(p.error));
    return el;
  }
  if (p.kind !== "analysis" || !p.result) {
    purpose.textContent = SLACK_TITLES[p.kind] || "Slack";
    body.append(node("p", "note-text", p.text));
    return el;
  }
  const r = p.result;
  purpose.textContent = SLACK_TITLES.analysis;
  const escalation = !!p.escalation;
  const badge = node("span", `slack-outcome outcome-${p.outcome}${escalation ? " escalation" : ""}`, p.outcome_label || p.outcome);
  purpose.after(badge);
  if (r.category) body.append(node("p", "slack-category", r.category));
  if (r.summary) body.append(node("p", "slack-summary", r.summary));
  const field = (label, text) => {
    if (!text) return;
    const row = node("p", "slack-field");
    row.append(node("strong", null, `${label}: `), text);
    body.append(row);
  };
  field("Hipótesis", r.hypothesis);
  field("Confianza", { high: "alta", medium: "media", low: "baja" }[r.confidence] || r.confidence);
  field("Falta", r.missing_data);
  const list = (label, items, cls) => {
    if (!items?.length) return null;
    body.append(node("p", "slack-label", label));
    const ul = node("ul", cls);
    body.append(ul);
    return ul;
  };
  const evidence = list("Evidencia", r.evidence, "slack-steps");
  r.evidence?.forEach((e) => {
    const li = node("li");
    linkQueryIds(li, e?.query_id ? `${e.finding} (q ${e.query_id})` : String(e?.finding || ""));
    if (e?.ref) li.append(" ", node("code", "slack-ref", e.ref));
    evidence.append(li);
  });
  const discarded = list("Descartado", r.discarded, "slack-steps");
  r.discarded?.forEach((d) => discarded.append(node("li", null, d)));
  const similar = list("Cards similares", r.similar_cards, "slack-steps");
  r.similar_cards?.forEach((c) => similar.append(node("li", null, c)));
  if (r.steps?.length) {
    body.append(node("p", "slack-label", "Pasos"));
    const ol = node("ol", "slack-steps");
    r.steps.forEach((s) => ol.append(node("li", null, s)));
    body.append(ol);
  }
  // Los análisis guardados con una versión anterior traían la card en un campo «<algo>_card».
  const card = r.card || Object.entries(r).find(([k, v]) => k.endsWith("_card") && typeof v === "string")?.[1];
  if (card) {
    body.append(node("p", "slack-label", p.card_label || "Card"));
    body.append(node("p", "slack-card", card));
  }
  if (r.attachments_reviewed?.length) {
    body.append(node("p", "slack-label", `Adjuntos revisados (${r.attachments_reviewed.length})`));
    const ul = node("ul", "slack-attachments");
    r.attachments_reviewed.forEach((a) => {
      const li = node("li");
      li.append(node("code", null, a.file_id), ` ${a.description}`);
      ul.append(li);
    });
    body.append(ul);
  }
  if (r.attachments_missing?.length) {
    body.append(node("p", "slack-warning", `El análisis no dice haber revisado ${r.attachments_missing.length === 1
      ? "un adjunto" : `${r.attachments_missing.length} adjuntos`} del mensaje (${r.attachments_missing.join(", ")}): `
      + "tómalo con cuidado o reintenta."));
  }
  if (r.suggested_reply) {
    const reply = node("div", "slack-reply");
    const head = node("div", "slack-reply-head");
    head.append(node("span", "slack-label", "Respuesta sugerida"));
    const copy = node("button", "ghost");
    copy.innerHTML = `<span class="btn-icon" aria-hidden="true">${ICONS.copy}</span><span>Copiar</span>`;
    copy.addEventListener("click", async () => {
      await navigator.clipboard.writeText(r.suggested_reply);
      flash(copy, "Copiado");
    });
    head.append(copy);
    reply.append(head, node("pre", null, r.suggested_reply));
    body.append(reply);
  }
  return el;
}

function linkQueryIds(el, text) {
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(/\b(?:q\s+)?([0-9a-f]{12})\b/g)) {
    const id = m[1];
    const card = state.cards.get(id);
    if (!card) continue;
    const pill = document.createElement("button");
    pill.type = "button";
    pill.className = `query-ref${card.svc ? ` svc-${card.svc}` : ""}`;
    pill.dataset.tip = `${$(".purpose", card.el).textContent} · ${id}`;
    pill.innerHTML = `<span class="svc-icon" aria-hidden="true">${ICONS[card.svc] || ""}</span><span class="ref-tool"></span><span class="ref-id"></span>`;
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
const cardModal = $("#card-modal");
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

cardModal.addEventListener("close", closeCardModal);
// Clic en el fondo (fuera del contenido) cierra.
cardModal.addEventListener("click", (e) => e.target === cardModal && cardModal.close());
$(".modal-close", cardModal).addEventListener("click", () => cardModal.close());
$(".modal-goto", cardModal).addEventListener("click", () => {
  // El evento close llega después: la tarjeta tiene que volver al timeline antes de buscarla.
  closeCardModal();
  focusCard(cardModal.dataset.key);
});

const draftHistory = $("#draft-history-modal");
function renderDraftHistory(draft) {
  $("#draft-history-title").textContent = `Versiones del borrador · ${draft.card}`;
  $(".modal-body", draftHistory).replaceChildren(...draft.versions.toReversed().map((ev, index) => {
    const section = document.createElement("section");
    section.className = "draft-version";
    const heading = document.createElement("h3");
    heading.textContent = `Versión ${draft.versions.length - index}${index === 0 ? " · Actual" : ""} · ${new Date(ev.ts).toLocaleString()}`;
    const text = document.createElement("p");
    text.className = "note-text";
    text.textContent = ev.payload.text;
    section.append(heading, text);
    return section;
  }));
}
function openDraftHistory(draft) {
  draftHistory.dataset.card = draft.card;
  renderDraftHistory(draft);
  draftHistory.showModal();
}
$(".modal-close", draftHistory).addEventListener("click", () => draftHistory.close());
draftHistory.addEventListener("click", (e) => e.target === draftHistory && draftHistory.close());

// Las acciones que cambian algo llevan un header propio (el servidor rechaza las que no lo traen).
function action(url, body) {
  return fetch(url, {
    method: "POST",
    headers: { "x-casebook-viewer": "1", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function resetSessionState() {
  state.cards.clear();
  state.lastEventId = 0;
  state.lastTs = null;
  state.waiting = 0;
  state.stats = emptyStats();
  state.notes = [];
  state.draft = null;
  state.drafts.clear();
  draftHistory.close();
  state.sources = new Map();
  state.filter = { kind: "all", text: "" };
  state.runs = new Map();
  state.pinned = new Set();
  state.manual = [];
  state.focusNext = null;
  state.selected = null;
  runCard.reset();
}

async function openSession(id) {
  if (cardModal.open) cardModal.close();
  state.current = id;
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
      <div class="loop-control"></div>
      <div class="session-actions">
        <button class="icon-btn show-summary" aria-label="Resumen de la sesión" data-tip="Resumen: gastos, conclusiones, borrador y fuentes"><span class="btn-icon" data-icon="health"></span></button>
        <button class="icon-btn new-query" aria-label="Nueva consulta" data-tip="Correr una consulta tuya en esta sesión (el agente la ve)"><span class="btn-icon" data-icon="plus"></span></button>
        <a class="icon-btn open-card" target="_blank" rel="noopener" hidden aria-label="Abrir card" data-tip="Abrir la card"><span class="btn-icon" data-icon="external"></span></a>
        <button class="icon-btn copy-md" aria-label="Copiar Markdown" data-tip="Copiar la investigación en Markdown"><span class="btn-icon" data-icon="copy"></span><span class="sr-only">Copiar Markdown</span></button>
        <a class="icon-btn" href="/api/sessions/${id}/export.md?download=true" aria-label="Descargar .md" data-tip="Descargar la investigación (.md)"><span class="btn-icon" data-icon="download"></span></a>
        <span class="session-id" tabindex="0"></span>
      </div>
    </div>
    <div class="filter-row"><div class="card-filters" role="group" aria-label="Filtrar la lista"></div><div class="filter-search"></div></div>`;
  fillIcons(head);
  $(".new-query", head).addEventListener("click", () => window.manualEditor?.openNew());
  $(".show-summary", head).addEventListener("click", () => selectCard(state.selected === SUMMARY ? null : SUMMARY));
  $(".head-stats", head).addEventListener("click", () => selectCard(SUMMARY));
  $(".copy-md", head).addEventListener("click", async (e) => {
    const md = await fetch(`/api/sessions/${id}/export.md`).then((r) => r.text());
    await navigator.clipboard.writeText(md);
    flash(e.currentTarget, "Copiado");
  });
  renderFilters();
  renderHead();

  const events = await fetch(`/api/sessions/${id}/events`).then((r) => r.json());
  if (state.current !== id) return;
  events.forEach((ev) => applyEvent(ev, false));
  state.runs.forEach((_, root) => renderRuns(root));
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
const threadCheck = (() => {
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
    const body = await fetch(`/api/slack/thread/${id}`).then((r) => (r.ok ? r.json() : null), () => null);
    if (state.current !== id) return;
    panel.hidden = !body?.has_thread;
    syncSummary();
    render(panel, body?.check);
    if (body?.check && BUSY.includes(body.check.status)) timer = setTimeout(() => load(id), 2000);
  }

  async function start(id, force = false) {
    render(panel, { status: "searching", at: Date.now() / 1000 });
    const r = await action(`/api/slack/thread/${id}/check${force ? "?force=true" : ""}`);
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
})();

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
  const last = state.lastTs ? ` · última actividad ${relTime(state.lastTs)}` : "";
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
  const running = Object.values(state.stats).reduce((n, st) => n + st.running, 0);
  const badge = $(".badge", head);
  badge.hidden = !running && state.current !== state.analyzingSession;
  badge.textContent = state.waiting ? "esperando aprobación" : running ? "en curso" : "analizando";
  badge.classList.toggle("waiting", !!state.waiting);

  // «5 q · 18 s · 0 err»: lo de cada servicio (y el costo de CloudWatch) en el tooltip y en el resumen.
  const total = Object.values(state.stats).reduce((n, st) => n + st.total, 0);
  const bad = Object.values(state.stats).reduce((n, st) => n + st.error + st.rejected, 0);
  const dur = state.lastTs ? shortDuration(session.created_at, state.lastTs) : "—";
  const stats = $(".head-stats", head);
  stats.innerHTML = `<span></span> · <span></span> · <span class="${bad ? "bad" : ""}"></span>`;
  stats.children[0].textContent = `${total} q`;
  stats.children[1].textContent = dur;
  stats.children[2].textContent = `${bad} err`;
  const lines = Object.entries(SERVICES).map(([svc, name]) => {
    const st = state.stats[svc];
    const cost = svc === "cw" && st.cost ? ` · $${st.cost.toFixed(4)}` : "";
    const err = st.error + st.rejected ? ` · ${st.error + st.rejected} con error` : "";
    return `${name}: ${st.total}${cost}${err}`;
  });
  stats.dataset.tip = `${lines.join("\n")}\nDuración: ${state.lastTs ? duration(session.created_at, state.lastTs) : "—"}\nClic: ver el resumen`;
  stats.setAttribute("aria-label", `${total} consultas, ${bad} con error. Ver el resumen de la sesión`);

  const tiles = Object.entries(SERVICES).map(([svc, name]) => {
    const st = state.stats[svc];
    const parts = [`${st.total} ${st.total === 1 ? "consulta" : "consultas"}`];
    if (svc === "cw" && st.cost) parts.push(`$${st.cost.toFixed(4)}`);
    let value = esc(parts.join(" · "));
    if (st.running) value += ` · <span class="running">${st.running} en curso</span>`;
    const errors = st.error + st.rejected;
    if (errors) value += ` · <span class="bad">${errors} ${errors === 1 ? "error" : "errores"}</span>`;
    return statTile(svc, name, value, !st.total);
  });
  tiles.push(statTile("clock", "Duración", esc(state.lastTs ? duration(session.created_at, state.lastTs) : "—"), false));
  $("#sum-stats .stats").replaceChildren(...tiles);
  updateFilterCounts();
  renderLoop();
  renderTabs();
}

// «18 s», «4 min», «2 h»: la duración en la cabecera, corta.
function shortDuration(fromTs, toTs) {
  const s = Math.max(0, Math.round((new Date(toTs) - new Date(fromTs)) / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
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
      const response = await fetch(`/api/sessions/${session.id}/loop`, {method: "PUT",
        headers: {"Content-Type": "application/json", "x-casebook-viewer": "1"},
        body: JSON.stringify({enabled: !s.enabled, revision: s.revision})});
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

// De dónde leyó una consulta: índice, log group o tablas. Para db_select se sacan las tablas del SQL.
// La consulta trae params.env: va en el nombre (salvo «default», el de una fuente sin `environment`), así `lead`
// de prod y `lead` de qa no se suman como si fueran la misma tabla.
function sourcesOf(p) {
  const svc = svcOf(p.tool);
  const params = p.params || {};
  const where = (name) => (svc !== "os" && params.env && params.env !== "default" ? `${name} (${params.env})` : name);
  if (svc === "os" && params.index) return [{ svc, name: params.index }];
  if (svc === "cw" && params.log_group) return [{ svc, name: where(params.log_group) }];
  if (p.tool === "db_describe" && params.table) return [{ svc, name: where(params.table) }];
  if (p.tool === "db_select") {
    const sql = p.query || params.sql || "";
    const names = new Set([...sql.matchAll(/\b(?:from|join)\s+`?([\w$.]+)`?/gi)].map((m) => m[1]));
    return [...names].map((name) => ({ svc, name: where(name) }));
  }
  return [];
}

function addSources(list) {
  for (const s of list) {
    const key = `${s.svc}|${s.name}`;
    const entry = state.sources.get(key) || { ...s, total: 0, errors: 0 };
    entry.total += 1;
    state.sources.set(key, entry);
  }
}

function markSourceErrors(list) {
  for (const s of list) {
    const entry = state.sources.get(`${s.svc}|${s.name}`);
    if (entry) entry.errors += 1;
  }
}

function renderSummary() {
  const notes = $("#sum-notes");
  notes.hidden = !state.notes.length;
  $(".sum-notes", notes).replaceChildren(
    ...state.notes.map((n) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `#/sessions/${state.current}/${n.key}`;
      a.textContent = n.text.length > 220 ? n.text.slice(0, 220) + "…" : n.text;
      li.append(a);
      return li;
    })
  );

  const draft = $("#sum-draft");
  draft.hidden = !state.draft;
  if (state.draft) {
    $(".draft-card", draft).textContent = state.draft.card;
    $(".sum-draft-text", draft).textContent = state.draft.text;
  }

  const sources = $("#sum-sources");
  sources.hidden = !state.sources.size;
  $(".sum-sources", sources).replaceChildren(
    ...[...state.sources.values()].map((s) => {
      const li = document.createElement("li");
      li.className = `svc-${s.svc}`;
      li.innerHTML = `<span class="svc-icon" aria-hidden="true">${ICONS[s.svc]}</span><span class="src"></span><span class="n"></span>`;
      $(".src", li).textContent = s.name;
      $(".src", li).dataset.tip = s.name;
      $(".n", li).innerHTML = s.errors ? `${s.total} · <span class="bad">${s.errors} ✗</span>` : String(s.total);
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
  const FINISH = /^Conclusi[oó]n( provisional)?[ \t]*\n/;
  const finals = state.notes.filter((n) => FINISH.test(n.text));
  const last = (list) => list.at(-1) || null;
  const fin = last(finals);
  const draft = state.draft;
  const keyId = (k) => Number(String(k).replace(/^e/, "")) || 0;
  if (fin && (!draft || keyId(fin.key) > (draft.versions.at(-1)?.id || 0))) {
    const provisional = FINISH.exec(fin.text)[1] != null;
    return { key: fin.key, kind: provisional ? "provisional" : "final", text: fin.text.replace(FINISH, "").trim() };
  }
  if (draft) return { key: draft.key, kind: `borrador para ${draft.card}`, text: draft.text };
  const note = last(state.notes);
  return note ? { key: note.key, kind: "última nota", text: note.text } : null;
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

$("#conclusion .conc-label").addEventListener("click", () => focusCard($("#conclusion").dataset.key));
$("#conclusion .conc-text").addEventListener("click", () => focusCard($("#conclusion").dataset.key));
document.querySelectorAll("#conclusion .conc-copy").forEach((button) =>
  button.addEventListener("click", (e) => $("#conclusion").conclusion && copyDraft(e.currentTarget, $("#conclusion").conclusion))
);

// El borrador está en markdown: Jira y Slack lo necesitan con formato (HTML) para no mostrar los ** literales.
async function copyDraft(button, text) {
  await (button.dataset.target === "slack" ? richCopy.forSlack(text) : richCopy.forJira(text));
  flash(button, "Copiado");
}

document.querySelectorAll("#sum-draft .copy-draft").forEach((button) =>
  button.addEventListener("click", (e) => state.draft && copyDraft(e.currentTarget, state.draft.text))
);
$("#sum-draft .see-draft").addEventListener("click", () => state.draft && focusCard(state.draft.key));

// --- eventos ---------------------------------------------------------------------------------------------

function applyEvent(ev, live = true) {
  if (ev.session_id !== state.current || ev.id <= state.lastEventId) return;
  const touched = new Set();
  const add = (el) => {
    el.dataset.at ||= timeFmt.format(new Date(ev.ts));
    prepend(el, live);
    touched.add(el);
  };
  state.lastEventId = ev.id;
  state.lastTs = ev.ts;
  const p = ev.payload;
  let summary = false;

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
      state.notes.push({ key: el.dataset.key, text: p.text });
      summary = true;
      add(el);
      break;
    }
    case "slack.progress":
      runCard.apply(ev, p, live);
      if (runCard.current()) touched.add(runCard.current());
      break;
    case "slack": {
      const el = slackCard(ev, p);
      // El análisis es la conclusión de la sesión, como una nota de Claude: va al panel de Conclusiones.
      if (p.kind === "analysis") {
        const r = p.result || {};
        const text = [p.outcome_label, r.summary].filter(Boolean).join(" · ") || p.text;
        state.notes.push({ key: el.dataset.key, text });
        summary = true;
      }
      add(el);
      break;
    }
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
      const card = p.card.trim().toUpperCase();
      let draft = state.drafts.get(card);
      if (!draft) {
        const el = $("#tpl-draft").content.firstElementChild.cloneNode(true);
        el.dataset.key = `e${ev.id}`;
        el.dataset.kind = "note";
        fillIcons(el);
        $(".svc-icon", el).innerHTML = ICONS.draft;
        $(".draft-card", el).textContent = card;
        draft = { el, key: el.dataset.key, card, versions: [], text: "" };
        state.drafts.set(card, draft);
        el.querySelectorAll(".copy-draft").forEach((button) =>
          button.addEventListener("click", (e) => copyDraft(e.currentTarget, draft.text))
        );
        $(".draft-history", el).addEventListener("click", () => openDraftHistory(draft));
        add(el);
      }
      draft.versions.push(ev);
      draft.text = p.text;
      touched.add(draft.el);
      $("time", draft.el).textContent = timeFmt.format(new Date(ev.ts));
      $(".note-text", draft.el).textContent = p.text;
      const history = $(".draft-history", draft.el);
      history.hidden = draft.versions.length < 2;
      history.textContent = `Editado · ${draft.versions.length} versiones`;
      history.setAttribute("aria-label", `Ver historial de ${card}: ${draft.versions.length} versiones`);
      if (draftHistory.open && draftHistory.dataset.card === card) renderDraftHistory(draft);
      state.draft = draft;
      summary = true;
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
          const r = await action(`/api/queries/${ev.query_id}/cancel`);
          if (!r.ok) btn.disabled = false;
        });
      }
      const svc = svcOf(p.tool);
      const sources = sourcesOf(p);
      addSources(sources);
      const card = { el, data: null, svc, sources, p, ts: ev.ts, rows: null, status: "running" };
      state.cards.set(ev.query_id, card);
      setupRuns(card, ev.query_id, p);
      bump(svc, { total: 1, running: 1 });
      summary = true;
      add(el);
      if (state.focusNext === ev.query_id) {
        state.focusNext = null;
        if (live) requestAnimationFrame(() => focusCard(ev.query_id));
      }
      break;
    }
    case "query.progress": {
      const card = state.cards.get(ev.query_id);
      if (!card) break;
      addProgress(card, ev.ts, p.message);
      break;
    }
    case "query.approval_requested": {
      const card = state.cards.get(ev.query_id);
      if (!card) break;
      setStatus(card.el, "waiting", "esperando aprobación");
      card.waiting = true;
      state.waiting += 1;
      showApproval(card, ev);
      break;
    }
    case "query.approved":
    case "query.denied": {
      const card = state.cards.get(ev.query_id);
      if (!card) break;
      hideApproval(card);
      const approved = ev.type === "query.approved";
      setStatus(card.el, "running", approved ? "corriendo" : "rechazando…");
      addProgress(card, ev.ts, approved ? "aprobada en el visor" : "rechazada en el visor");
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
      bump(svcOf(p.tool), { total: 1, rejected: 1 });
      const sources = sourcesOf({ ...p, query: p.params?.sql });
      addSources(sources);
      markSourceErrors(sources);
      summary = true;
      add(el);
      break;
    }
    case "query.pinned":
    case "query.unpinned": {
      if (ev.type === "query.pinned") state.pinned.add(ev.query_id);
      else state.pinned.delete(ev.query_id);
      const card = state.cards.get(ev.query_id);
      if (card) paintPin(card);
      break;
    }
    case "query.cancel_requested": {
      const card = state.cards.get(ev.query_id);
      if (!card) break;
      setStatus(card.el, "running", "cancelando…");
      $(".cancel", card.el).disabled = true;
      break;
    }
    case "query.finished": {
      const card = state.cards.get(ev.query_id);
      if (!card) break;
      hideApproval(card);
      $(".cancel", card.el).hidden = true;
      bump(card.svc, { running: -1, cost: Number(p.meta?.cost_usd || 0) });
      setStatus(card.el, "ok", "ok");
      card.ms = p.duration_ms;
      $(".meta", card.el).textContent = metaText(p);
      renderKnowledgeLinks(card.el, p.knowledge);
      card.data = p.result;
      renderResult(card);
      settleRun(card, ev.query_id, "ok", p.rows, live);
      break;
    }
    case "query.failed": {
      const card = state.cards.get(ev.query_id);
      if (!card) break;
      hideApproval(card);
      $(".cancel", card.el).hidden = true;
      bump(card.svc, { running: -1, error: 1 });
      setStatus(card.el, "failed", "error");
      card.ms = p.duration_ms;
      $(".meta", card.el).textContent = `${p.duration_ms} ms`;
      card.el.dataset.error = "1";
      const err = $(".error", card.el);
      err.hidden = false;
      err.textContent = p.error;
      renderKnowledgeLinks(card.el, p.knowledge);
      markSourceErrors(card.sources);
      settleRun(card, ev.query_id, "failed", null, live);
      summary = true;
      break;
    }
  }

  const emailCard = state.cards.get(ev.query_id);
  if (emailCard) {
    refreshEmailVisibility(emailCard.el);
    touched.add(emailCard.el);
  }
  touched.forEach((el) => syncRow(rows.get(el)));

  if (live) {
    renderHead();
    if (summary) renderSummary();
    applyFilters();
  }
}

// --- consultas del ingeniero: repetir, editar y fijar desde la tarjeta ------------------------------------------

const REPEATABLE = new Set(["os_search", "os_count", "db_select", "cw_query"]);
const RUN_LABEL = { repeat: "repetida", edit: "editada", new: "nueva" };
const RUN_ICON = { repeat: "refresh", edit: "edit", new: "plus" };

function setupRuns(card, qid, p) {
  const { el } = card;
  const manual = p.origin === "manual";
  el.dataset.origin = manual ? "manual" : "agent";
  if (manual) {
    const pill = $(".origin-pill", el);
    pill.hidden = false;
    pill.innerHTML = `<span class="btn-icon" aria-hidden="true">${ICONS[RUN_ICON[p.run_mode]] || ICONS.user}</span><span></span>`;
    pill.lastChild.textContent = `Tú · ${RUN_LABEL[p.run_mode] || "manual"}`;
    pill.dataset.tip = "La corriste tú desde el visor. El agente la ve como evidencia de la sesión.";
    if (p.parent_query_id) {
      const from = $(".run-from", el);
      from.hidden = false;
      from.textContent = `de #${p.parent_query_id.slice(0, 6)}`;
      from.dataset.tip = "Ir a la consulta de la que salió";
      from.addEventListener("click", () => focusCard(p.parent_query_id));
      const parent = state.cards.get(p.parent_query_id);
      if (parent) parent.el.dataset.hasManual = "1";
    }
    state.manual.push(qid);
  }
  // Las repeticiones se agrupan bajo la original (las ediciones son otra consulta: solo la enlazan).
  card.root = manual && p.run_mode === "repeat" && p.parent_query_id ? p.parent_query_id : null;
  if (card.root) {
    if (!state.runs.has(card.root)) state.runs.set(card.root, []);
    state.runs.get(card.root).push(qid);
    renderRuns(card.root);
  }

  const can = REPEATABLE.has(p.tool);
  el.querySelectorAll(".repeat").forEach((btn) => {
    btn.hidden = !can || (btn.dataset.window === "shift" && p.tool !== "cw_query");
    btn.addEventListener("click", () => repeatQuery(qid, btn.dataset.window, btn));
  });
  if (p.tool === "cw_query") $(".repeat[data-window='same']", el).dataset.tip = "Re-ejecutar con la misma ventana de tiempo";
  const edit = $(".edit-run", el);
  edit.hidden = !can;
  edit.addEventListener("click", () => window.manualEditor?.openFrom(qid));
  $(".pin", el).addEventListener("click", (e) => togglePin(qid, e.currentTarget));
  paintPin(card);
}

function settleRun(card, qid, status, rows, live) {
  card.status = status;
  card.rows = rows;
  card.el.querySelectorAll(".repeat").forEach((b) => (b.disabled = false));
  const root = card.root || (state.runs.has(qid) ? qid : null);
  if (root) renderRuns(root);
  compareWithParent(card);
  state.runs.get(qid)?.forEach((id) => compareWithParent(state.cards.get(id)));
}

function paintPin(card) {
  const pinned = state.pinned.has(card.el.dataset.key);
  card.el.dataset.pinned = pinned ? "1" : "";
  const btn = $(".pin", card.el);
  btn.setAttribute("aria-pressed", String(pinned));
  $("span:last-child", btn).textContent = pinned ? "Fijada" : "Fijar";
}

function deltaText(rows, base) {
  if (rows == null || base == null) return "";
  const d = rows - base;
  return d === 0 ? "=" : d > 0 ? `+${d}` : `−${-d}`;
}

// «Ejecuciones» en la original y en cada repetición: quién, cuándo, cuántas filas y la diferencia con la primera.
function renderRuns(root) {
  const base = state.cards.get(root);
  const ids = [root, ...(state.runs.get(root) || [])].filter((id) => state.cards.has(id));
  if (!base || ids.length < 2) return;
  for (const owner of ids) {
    const box = $(".runs", state.cards.get(owner).el);
    box.hidden = false;
    const label = document.createElement("span");
    label.className = "runs-label";
    label.textContent = "Ejecuciones";
    box.replaceChildren(label, ...ids.map((id, i) => {
      const c = state.cards.get(id);
      const chip = document.createElement("button");
      chip.className = `run-chip ${c.status}`;
      chip.setAttribute("aria-current", String(id === owner));
      const who = c.p.origin === "manual" ? "tú" : "agente";
      const result = c.status === "running" ? "corriendo" : c.status === "failed" ? "error" : `${c.rows} filas`;
      const delta = i && c.status === "ok" && base.status === "ok" ? deltaText(c.rows, base.rows) : "";
      chip.innerHTML = `<b></b><span class="run-meta"></span>${delta ? '<span class="run-delta"></span>' : ""}`;
      chip.children[0].textContent = String(i + 1);
      chip.children[1].textContent = `${who} · ${hourFmt.format(new Date(c.ts))} · ${result}`;
      if (delta) {
        chip.children[2].textContent = delta;
        chip.children[2].dataset.sign = delta === "=" ? "0" : delta[0] === "+" ? "up" : "down";
      }
      chip.dataset.tip = id === owner ? "Esta ejecución" : "Ir a esta ejecución";
      chip.addEventListener("click", () => id !== owner && focusCard(id));
      return chip;
    }));
  }
}

// Contra la consulta de origen (repetida o editada): qué filas son nuevas y cuáles ya no están. La clave de fila
// es _id (OpenSearch), id (MySQL) o @ptr (CloudWatch) si están en las dos; si no, la fila entera.
function compareWithParent(card) {
  if (!card?.data || !card.p.parent_query_id) return;
  const parent = state.cards.get(card.p.parent_query_id);
  if (!parent?.data) return;
  const box = $(".run-diff", card.el);
  const a = parent.data, b = card.data;
  const short = `#${card.p.parent_query_id.slice(0, 6)}`;
  box.hidden = false;
  // Un solo número (un conteo): «7 → 9».
  if (a.rows.length === 1 && b.rows.length === 1 && a.columns.length === 1 && b.columns.length === 1 &&
      isNumeric(a.rows[0][0]) && isNumeric(b.rows[0][0])) {
    const d = Number(b.rows[0][0]) - Number(a.rows[0][0]);
    box.innerHTML = `<span class="diff-title"></span>`;
    box.firstChild.textContent = d ? `${a.rows[0][0]} → ${b.rows[0][0]} (${d > 0 ? "+" : "−"}${Math.abs(d)}) respecto de ${short}`
      : `Mismo valor que ${short}: ${b.rows[0][0]}`;
    box.dataset.changed = d ? "1" : "0";
    return;
  }
  const keyCol = ["_id", "id", "@ptr"].find((k) => a.columns.includes(k) && b.columns.includes(k));
  const keyOf = (data) => {
    const i = keyCol ? data.columns.indexOf(keyCol) : -1;
    return (r) => (i >= 0 ? String(r[i]) : JSON.stringify(r));
  };
  const ka = keyOf(a), kb = keyOf(b);
  const before = new Map(a.rows.map((r) => [ka(r), r]));
  const after = new Map(b.rows.map((r) => [kb(r), r]));
  const added = b.rows.filter((r) => !before.has(kb(r)));
  const removed = a.rows.filter((r) => !after.has(ka(r)));
  const same = b.rows.length - added.length;
  box.dataset.changed = added.length || removed.length ? "1" : "0";
  if (!added.length && !removed.length) {
    box.innerHTML = `<span class="diff-title"></span>`;
    box.firstChild.textContent = `Mismas filas que ${short} (${same})` + (keyCol ? ` · comparadas por ${keyCol}` : "");
    return;
  }
  box.innerHTML = `<span class="diff-title"></span><span class="diff-counts"><b class="diff-add"></b> · <b class="diff-del"></b> · <span class="diff-same"></span></span>
    <button class="ghost diff-show" aria-expanded="false">Ver diferencias</button><div class="diff-tables" hidden></div>`;
  $(".diff-title", box).textContent = `Comparada con ${short}` + (keyCol ? ` por ${keyCol}` : "") + ":";
  $(".diff-add", box).textContent = `+${added.length} nuevas`;
  $(".diff-del", box).textContent = `−${removed.length} ya no están`;
  $(".diff-same", box).textContent = `${same} iguales`;
  const tables = $(".diff-tables", box);
  const btn = $(".diff-show", box);
  btn.addEventListener("click", () => {
    const open = tables.hidden;
    tables.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    btn.textContent = open ? "Ocultar diferencias" : "Ver diferencias";
    if (open && !tables.childElementCount) {
      if (added.length) tables.append(tableBlock({ name: "Nuevas", columns: b.columns, rows: added }, card.el));
      if (removed.length) tables.append(tableBlock({ name: `Ya no están (estaban en ${short})`, columns: a.columns, rows: removed }, card.el));
      refreshEmailVisibility(card.el);  // las tablas se agregan después de dibujarse: también ocultan correos
    }
  });
}

async function repeatQuery(qid, windowMode, btn) {
  btn.disabled = true;
  const r = await action(`/api/queries/${qid}/repeat`, { window: windowMode });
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
  const r = await action(`/api/queries/${qid}/pin`, { pinned: !state.pinned.has(qid) });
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

let noticeTimer;
function notice(title, text, kind = "ok") {
  const el = $("#manual-notice");
  el.className = `knowledge-notice manual-notice ${kind}`;
  el.innerHTML = `<div class="text"><strong></strong><p></p></div><button class="icon-btn" aria-label="Cerrar">${ICONS.close}</button>`;
  $("strong", el).textContent = title;
  $("p", el).textContent = text || "";
  $("p", el).hidden = !text;
  $("button", el).addEventListener("click", () => (el.hidden = true));
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (el.hidden = true), kind === "fail" ? 9000 : 4000);
}

function addProgress(card, ts, message) {
  const li = document.createElement("li");
  li.textContent = `${timeFmt.format(new Date(ts))} · ${message}`;
  $(".progress", card.el).append(li);
}

function showApproval(card, ev) {
  const panel = $(".approval", card.el);
  panel.hidden = false;
  $(".approval-reason", panel).textContent = ev.payload.reason;
  const buttons = [$(".approve", panel), $(".deny", panel)];
  buttons.forEach((btn) => {
    btn.disabled = false;
    btn.onclick = async () => {
      buttons.forEach((b) => (b.disabled = true));
      const r = await action(`/api/queries/${ev.query_id}/approval`, { approve: btn.classList.contains("approve") });
      if (!r.ok) buttons.forEach((b) => (b.disabled = false));
    };
  });
  const deadline = new Date(ev.ts).getTime() + ev.payload.timeout_s * 1000;
  const tick = () => {
    const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
    $(".countdown", panel).textContent = left ? `se rechaza sola en ${left} s` : "plazo vencido";
    if (!left) clearInterval(card.timer);
  };
  clearInterval(card.timer);
  card.timer = setInterval(tick, 1000);
  tick();
}

function hideApproval(card) {
  clearInterval(card.timer);
  $(".approval", card.el).hidden = true;
  if (card.waiting) {
    card.waiting = false;
    state.waiting -= 1;
  }
}

function queryCard(ev, p) {
  const el = $("#tpl-query").content.firstElementChild.cloneNode(true);
  fillIcons(el);
  wireResult(el);
  const svc = svcOf(p.tool);
  el.dataset.key = ev.query_id;
  el.dataset.kind = svc || "other";
  if (svc) {
    el.classList.add(`svc-${svc}`);
    $(".svc-icon", el).innerHTML = ICONS[svc];
    $(".svc-icon", el).dataset.tip = SERVICES[svc];
  }
  $(".tool", el).textContent = p.tool;
  const env = p.params?.env;
  if (env && env !== "default") {  // «default»: una fuente sin `environment`, no dice nada
    const pill = $(".env-pill", el);
    pill.hidden = false;
    pill.textContent = env.toUpperCase();
    pill.dataset.tone = envTone(env);
    pill.dataset.tip = `Entorno ${env}`;
  }
  $(".purpose", el).textContent = p.purpose || "consulta";
  $("time", el).textContent = timeFmt.format(new Date(ev.ts));
  const text = p.query || p.params?.sql || p.params?.query;
  if (text) {
    const btn = $(".copy-query", el);
    btn.hidden = false;
    btn.addEventListener("click", async (e) => {
      const button = e.currentTarget;
      await navigator.clipboard.writeText(emailDisplay(el, text));
      flash(button, "Copiada");
    });
  }
  return el;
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

const msText = (ms) => (ms == null ? "" : ms >= 1000 ? `${(ms / 1000).toFixed(ms >= 10000 ? 0 : 1)}k` : String(ms));

function syncRow(row) {
  if (!row) return;
  const el = row.card;
  for (const k of ["kind", "error", "origin", "pinned", "hasManual"]) {
    if (el.dataset[k] !== undefined) row.dataset[k] = el.dataset[k];
    else delete row.dataset[k];
  }
  const q = state.cards.get(el.dataset.key);
  const cls = el.classList;
  let st = "ok", svc = el.dataset.kind || "", env = "", text = "", rowsN = "", ms = "", meta = "";
  if (q) {
    st = el.dataset.status || q.status;
    svc = q.svc || q.p.tool;
    env = q.p.params?.env && q.p.params.env !== "default" ? q.p.params.env : "";
    text = q.p.purpose || q.p.tool;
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
    const hash = `#/sessions/${state.current}${state.selected ? `/${state.selected}` : ""}`;
    if (location.hash !== hash) {
      if (isMobile() && state.selected) history.pushState({ mobile: true }, "", hash);
      else history.replaceState(null, "", hash);
    }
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

document.addEventListener("keydown", (e) => {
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

function bump(svc, delta) {
  if (!svc) return;
  const st = state.stats[svc];
  for (const [k, v] of Object.entries(delta)) st[k] += v;
}

function setStatus(el, cls, label) {
  el.dataset.status = cls;
  const s = $(".status", el);
  s.className = `status ${cls}`;
  s.textContent = label;
}

// El color de la etiqueta del entorno (va después del ícono del servicio): prod (y prod-archive, production…) en rojo, para que se note; los nombres
// conocidos con su color y cualquier otro, siempre el mismo de una paleta fija.
const ENV_TONES = ["note", "ok"];  // sin azul ni naranja (MySQL y CloudWatch) ni rosa (se confunde con prod)
function envTone(env) {
  const name = env.toLowerCase();
  if (/^(prod|prd|production|live)\b/.test(name)) return "prod";
  if (/^(qa|test|testing|uat)\b/.test(name)) return "qa";
  if (/^(staging|stage|stg|preprod|pre)\b/.test(name)) return "staging";
  if (/^(dev|develop|development|local|lab|sandbox)\b/.test(name)) return "dev";
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ENV_TONES[h % ENV_TONES.length];
}

function metaText(p) {
  const parts = [`${p.rows} filas`, `${p.duration_ms} ms`];
  if (p.meta?.cost_usd != null) parts.push(`$${Number(p.meta.cost_usd).toFixed(4)}`);
  else if (p.meta?.estimated_cost_usd != null) parts.push(`estimado $${Number(p.meta.estimated_cost_usd).toFixed(4)}`);
  if (p.meta?.total_hits != null) parts.push(`${p.meta.total_hits} hits totales`);
  if (p.meta?.truncated) parts.push("truncado");
  return parts.join(" · ");
}

function esc(text) {
  const d = document.createElement("div");
  d.textContent = text;
  return d.innerHTML;
}

// --- tabla de resultados ---------------------------------------------------------------------------------

// La ocultación es visual: los originales se conservan en el historial y para el agente.
const emailText = new WeakMap();
function maskEmails(text) {
  return text.replace(/\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, "$1***@$2");
}
function emailDisplay(el, text) {
  return el.dataset.emailsVisible === "true" ? text : maskEmails(text);
}
function refreshEmailVisibility(el) {
  const button = $(".toggle-emails", el);
  if (!button) return;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node, hasEmails = false;
  while ((node = walker.nextNode())) {
    if (node.parentElement.closest("button")) continue;
    const previous = emailText.get(node);
    const raw = previous && node.nodeValue === previous.shown ? previous.raw : node.nodeValue;
    const shown = emailDisplay(el, raw);
    if (maskEmails(raw) !== raw) hasEmails = true;
    emailText.set(node, { raw, shown });
    if (node.nodeValue !== shown) node.nodeValue = shown;
  }
  button.hidden = !hasEmails;
  const visible = el.dataset.emailsVisible === "true";
  button.textContent = visible ? "Ocultar correos" : "Mostrar correos";
  button.setAttribute("aria-pressed", String(visible));
}

function wireResult(el) {
  $(".toggle-emails", el).addEventListener("click", () => {
    el.dataset.emailsVisible = String(el.dataset.emailsVisible !== "true");
    refreshEmailVisibility(el);
  });
  el.querySelectorAll(".insp-tabs button").forEach((btn) =>
    btn.addEventListener("click", () => {
      el.querySelectorAll(".insp-tabs button").forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
      el.querySelectorAll(".tab-panel").forEach((panel) => (panel.hidden = panel.dataset.panel !== btn.dataset.tab));
      if (btn.dataset.tab === "query") {
        $(".query-full", el).textContent = $(".query-text", el).textContent || "Sin texto de consulta: mira los parámetros.";
        $(".progress-label", el).hidden = !$(".progress", el).childElementCount;
        refreshEmailVisibility(el);
      }
    })
  );
}

function renderResult(card) {
  const { el, data } = card;
  $(".result", el).hidden = false;
  const tables = [{ name: data.tables?.length ? "resultado" : "", columns: data.columns, rows: data.rows }, ...(data.tables || [])];
  const raw = data.raw ?? data.rows.map((r) => Object.fromEntries(data.columns.map((c, i) => [c, r[i]])));
  $(".json", el).textContent = JSON.stringify(raw, null, 2);
  $(".tables", el).replaceChildren(...tables.filter((t) => t.columns.length).map((table) => tableBlock(table, el)));
}

function tableBlock({ name, columns, rows }, queryEl) {
  const block = $("#tpl-table").content.firstElementChild.cloneNode(true);
  $(".table-name", block).textContent = name;
  $(".table-count", block).textContent = name ? `${rows.length} filas` : "";

  const numeric = columns.map((_, i) => rows.length > 0 && rows.every((r) => r[i] == null || isNumeric(r[i])));
  const view = { sortCol: null, dir: 1, filter: "" };

  const thead = $("thead", block);
  const tr = document.createElement("tr");
  columns.forEach((c, i) => {
    const th = document.createElement("th");
    th.textContent = c;
    th.addEventListener("click", () => {
      view.dir = view.sortCol === i ? -view.dir : 1;
      view.sortCol = i;
      thead.querySelectorAll("th").forEach((h) => h.removeAttribute("data-sort"));
      th.dataset.sort = view.dir === 1 ? "asc" : "desc";
      draw();
    });
    tr.append(th);
  });
  thead.replaceChildren(tr);

  $(".filter", block).addEventListener("input", (e) => {
    view.filter = e.target.value.toLowerCase();
    draw();
  });
  $(".copy-csv", block).addEventListener("click", async (e) => {
    const button = e.currentTarget;
    await navigator.clipboard.writeText(emailDisplay(queryEl, toCsv(columns, visibleRows())));
    flash(button, "Copiado");
  });

  function visibleRows() {
    let out = rows;
    if (view.filter) out = out.filter((r) => r.some((v) => cell(v).toLowerCase().includes(view.filter)));
    if (view.sortCol != null) {
      const i = view.sortCol;
      out = [...out].sort((a, b) => compare(a[i], b[i]) * view.dir);
    }
    return out;
  }

  function draw() {
    $("tbody", block).replaceChildren(
      ...visibleRows().map((r) => {
        const row = document.createElement("tr");
        r.forEach((v, i) => {
          const td = document.createElement("td");
          td.textContent = cell(v);
          td.dataset.col = columns[i];
          if (numeric[i]) td.className = "num";
          row.append(td);
        });
        return row;
      })
    );
    refreshEmailVisibility(queryEl);
  }
  draw();
  return block;
}

// Cambia el texto del botón un momento (respeta el ícono si lo tiene).
function flash(btn, text) {
  const label = btn.querySelector("span:last-child") || btn;
  const original = label.textContent;
  label.textContent = text;
  setTimeout(() => (label.textContent = original), 1200);
}

function cell(v) {
  if (v == null) return "";
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

// CloudWatch devuelve los números como texto ("51877").
function isNumeric(v) {
  return typeof v === "number" || (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v));
}

function compare(a, b) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  if (isNumeric(a) && isNumeric(b)) return Number(a) - Number(b);
  return cell(a).localeCompare(cell(b), undefined, { numeric: true });
}

function toCsv(columns, rows) {
  const q = (v) => {
    const s = cell(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [columns.map(q).join(","), ...rows.map((r) => r.map(q).join(","))].join("\n");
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

// Popovers de la barra de estado (conexiones y Slack): se abren arriba del botón y se cierran con Esc o clic afuera.
const popovers = (() => {
  let open = null;
  function show(pop, button) {
    if (open && open.pop !== pop) hide();
    pop.hidden = false;
    button.setAttribute("aria-expanded", "true");
    const r = button.getBoundingClientRect();
    const w = pop.offsetWidth;
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`;
    pop.style.bottom = `${window.innerHeight - r.top + 6}px`;
    open = { pop, button };
  }
  function hide() {
    if (!open) return;
    open.pop.hidden = true;
    open.button.setAttribute("aria-expanded", "false");
    open = null;
  }
  function toggle(pop, button) {
    if (open?.pop === pop) hide();
    else show(pop, button);
  }
  document.addEventListener("click", (e) => {
    if (!open || open.pop.contains(e.target) || open.button.contains(e.target)) return;
    // Un clic en un diálogo abierto desde el popover (elegir un mensaje de Slack) no lo cierra.
    if (e.target.closest?.("dialog")) return;
    hide();
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && open && !document.querySelector("dialog[open]") && hide());
  return { show, hide, toggle, isOpen: (pop) => open?.pop === pop };
})();

// El resumen del popover de conexiones. expand() lo abre (lo usa la guía).
const connPanel = (() => {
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
})();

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
      const r = await action("/api/health");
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
$("#recheck").innerHTML = ICONS.refresh;
$("#recheck").addEventListener("click", recheckHealth);

// --- en vivo ---------------------------------------------------------------------------------------------

// En vivo por SSE. Si los eventos no llegan (un proxy que no deja pasar Server-Sent Events: entrega los headers y se
// guarda el resto), se piden cada poco a /api/events: lo mismo, más lento.
// Lo que cuenta es el «hello» que el servidor manda al abrir, no onopen: onopen llega igual con el stream retenido.
const SSE_GRACE_MS = 8000;
const POLL_MS = 1500;
let streamCursor = 0;

function connect(after) {
  streamCursor = after;
  const src = new EventSource(`/api/stream?after=${after}`);
  let opened = false;
  const fallback = setTimeout(() => {
    if (opened) return;
    src.close();
    poll();
  }, SSE_GRACE_MS);
  src.addEventListener("hello", () => {
    opened = true;
    clearTimeout(fallback);
    $("#conn").classList.add("live");
  });
  src.onopen = () => opened && $("#conn").classList.add("live");
  src.onerror = () => {
    $("#conn").classList.remove("live");
    void pwa.lost();
  };
  src.onmessage = (msg) => handleStreamEvent(JSON.parse(msg.data));
}

async function poll() {
  const conn = $("#conn");
  conn.dataset.tip = "En vivo por consultas periódicas (el SSE no conecta)";
  for (;;) {
    try {
      const events = await fetch(`/api/events?after=${streamCursor}`).then((r) => (r.ok ? r.json() : Promise.reject(r)));
      conn.classList.add("live");
      for (const ev of events) await handleStreamEvent(ev);
    } catch {
      conn.classList.remove("live");
      void pwa.lost();
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

async function handleStreamEvent(ev) {
  if (ev.id > streamCursor) streamCursor = ev.id;
  // En la demo de la guía no se pinta nada real; al salir se recarga todo.
  if (typeof onboarding !== "undefined" && onboarding.demo) return;
  if (ev.type === "session.started" || ev.type === "session.resumed") {
    await loadSessions();
    if ($("#follow").checked || state.current == null) {
      // En Ajustes no se cambia de pantalla: la sesión nueva queda lista para cuando vuelva.
      if (currentView() === "sessions") location.hash = `#/sessions/${ev.session_id}`;
      else await openSession(ev.session_id);
      return;
    }
  } else {
    const s = state.sessions.find((x) => x.id === ev.session_id);
    if (s) {
      if (ev.type === "loop.updated" && (!s.loop || s.loop.revision <= ev.payload.loop.revision)) s.loop = ev.payload.loop;
      if (ev.type === "session.updated") {
        s.name = ev.payload.name;
        s.card = ev.payload.card;
      }
      if (ev.type !== "slack.progress") s.events += 1;
      s.last_event_at = ev.ts;
      s.last_event_id = ev.id;
      if (ev.type === "query.failed" || ev.type === "query.rejected") s.errors += 1;
      if (ev.type === "slack") s.slack = 1;
    }
    if (ev.type === "health" && ev.session_id !== state.current) renderHealth({ ts: ev.ts, checks: ev.payload.checks });
  }
  applyEvent(ev, true);
  renderSessions();
}

// --- pantallas: #/sessions/<id>[/<tarjeta>] y #/settings ------------------------------------------------

function currentView() {
  if (location.hash.startsWith("#/settings")) return "settings";
  if (location.hash.startsWith("#/knowledge")) return "knowledge";
  if (location.hash.startsWith("#/skills")) return "skills";
  return "sessions";
}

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
    if (state.current != null && !isMobile()) history.replaceState(null, "", `#/sessions/${state.current}`);
    return;
  }
  if (id !== state.current) openSession(id);
  else if (cardKeyFromHash()) focusCard(cardKeyFromHash());
}

window.addEventListener("hashchange", route);

// Los "hace X min" envejecen solos.
setInterval(() => {
  renderSessions();
  renderHead();
  if (health && !rechecking && !recheckFailed) $("#conn-when").textContent = `revisado ${relTime(health.ts)}`;
}, 30_000);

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
$("#search").addEventListener("input", (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => runSearch(e.target.value.trim()), 250);
});

async function runSearch(q) {
  const results = $("#search-results");
  const searching = q.length >= 2;
  $("#sessions").hidden = searching;
  $(".session-filters").hidden = searching;
  if (searching) $("#session-pager").hidden = true;
  else renderSessions();
  results.hidden = !searching;
  if (!searching) return;
  const hits = await fetch(`/api/search?q=${encodeURIComponent(q)}`).then((r) => r.json());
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
const remoteView = (() => {
  const bar = $("#sb-remote");
  const pop = $("#remote-pop");
  let st = null;
  let busy = false; // encendiendo: un refresco a mitad de camino no pisa el «Encendiendo…» ni el error

  async function refresh() {
    if (busy) return;
    const q = state.current != null ? `?session_id=${state.current}` : "";
    const fresh = await fetch(`/api/remote${q}`).then((r) => (r.ok ? r.json() : null), () => null);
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
    const r = await action("/api/remote/start", { session_id: state.current }).catch(() => null);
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
    const r = await action("/api/remote/stop");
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
  setInterval(refresh, 15_000);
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
})();

// --- pestañas de casos ------------------------------------------------------------------------------------
// Los casos abiertos, en el orden en que se abrieron. Se recuerdan en este navegador; abrir una sesión (a mano o
// porque «seguir activa» saltó a ella) le agrega su pestaña.
const TABS_KEY = "casebook-tabs";
const MAX_TABS = 8;
state.tabs = (() => {
  try {
    const ids = JSON.parse(localStorage.getItem(TABS_KEY) || "[]");
    return Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
  } catch {
    return [];
  }
})();

function saveTabs() {
  try {
    localStorage.setItem(TABS_KEY, JSON.stringify(state.tabs));
  } catch {}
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
  if (next != null) location.hash = `#/sessions/${next}`;
  else {
    history.replaceState(null, "", "#/sessions");
    openSession(null);
  }
}

// El punto de la pestaña: ámbar si está en curso o analizándose, rojo si tuvo errores, verde si no.
function tabTone(s) {
  if (s.id === state.analyzingSession) return "running";
  if (s.id === state.current && Object.values(state.stats).some((st) => st.running)) return "running";
  return s.errors ? "fail" : "ok";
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

$("#tab-add").addEventListener("click", () => palette.open());

// --- paleta de comandos (⌘K) -----------------------------------------------------------------------------
// Ir a un caso (la lista de sesiones con sus filtros), buscar texto en todas las sesiones y correr un comando.
const palette = (() => {
  const dialog = $("#palette");
  const input = $("#search");
  const COMMANDS = [
    { label: "Nueva consulta en esta sesión", icon: "plus", when: () => state.current != null, run: () => window.manualEditor?.openNew() },
    { label: "Resumen de la sesión", icon: "health", when: () => state.current != null, run: () => { location.hash = `#/sessions/${state.current}`; selectCard(SUMMARY); } },
    { label: "Copiar la sesión en Markdown", icon: "copy", when: () => state.current != null, run: async () => {
      const md = await fetch(`/api/sessions/${state.current}/export.md`).then((r) => r.text());
      await navigator.clipboard.writeText(md);
      notice("Copiado", "La investigación quedó en el portapapeles en Markdown.");
    } },
    { label: "Revisar las conexiones", icon: "refresh", run: () => { recheckHealth(); connPanel.expand(); } },
    { label: "Encender el visor remoto", icon: "external", when: () => !remoteView.active, run: () => remoteView.start() },
    { label: "Visor remoto: link y apagar", icon: "external", when: () => remoteView.active, run: () => popovers.show($("#remote-pop"), $("#sb-remote")) },
    { label: "Slack: vigilancia y análisis", icon: "slack", when: () => !$("#sb-slack").hidden, run: () => popovers.show($("#slack-pop"), $("#sb-slack")) },
    { label: "Conocimiento", icon: "db", run: () => (location.hash = "#/knowledge") },
    { label: "Skills", icon: "skills", run: () => (location.hash = "#/skills") },
    { label: "Ajustes", icon: "settings", run: () => (location.hash = "#/settings") },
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
  document.addEventListener("keydown", (e) => {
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
})();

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
mobileQuery.addEventListener("change", () => {
  setMobileScreen();
  renderMobileCases();
});

// «‹ SUP-42»: si se llegó desde el caso, atrás; si se abrió el link directo, al caso.
$("#m-back-case").addEventListener("click", () => {
  if (history.state?.mobile) history.back();
  else location.hash = `#/sessions/${state.current}`;
});
$("#m-new-query").addEventListener("click", () => window.manualEditor?.openNew());
$("#m-palette").addEventListener("click", () => palette.open());
// «⋯» del caso: muestra las acciones de la sesión (resumen, consulta, card, Markdown) y el loop.
$("#m-more").addEventListener("click", (e) => {
  const open = !$(".list-col").classList.contains("menu-open");
  $(".list-col").classList.toggle("menu-open", open);
  e.currentTarget.setAttribute("aria-expanded", String(open));
});

// La lista de casos: filtros propios (todos, cards, slack, errores), búsqueda y agrupada por día.
const mobileCases = { filter: "all", text: "", hits: [] };
const M_FILTERS = [
  { key: "all", label: "todos", test: () => true },
  { key: "card", label: "cards", test: (s) => sessionOrigin(s) === "card" },
  { key: "slack", label: "slack", test: (s) => sessionOrigin(s) === "slack" },
  { key: "errors", label: "errores", test: (s) => s.errors > 0 },
];

function caseState(s) {
  if (s.id === state.analyzingSession || (s.id === state.current && Object.values(state.stats).some((st) => st.running)))
    return { label: "en curso", tone: "running" };
  if (s.errors) return { label: "con errores", tone: "fail" };
  if (["completed", "stopped"].includes(s.loop?.status)) return { label: "cerrado", tone: "closed" };
  return { label: "", tone: "ok" };
}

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
$("#m-search").addEventListener("input", (e) => {
  mobileCases.text = e.target.value.trim();
  renderMobileCases();
  clearTimeout(mobileSearchTimer);
  mobileSearchTimer = setTimeout(async () => {
    const q = mobileCases.text;
    mobileCases.hits = q.length >= 2 ? await fetch(`/api/search?q=${encodeURIComponent(q)}`).then((r) => r.json(), () => []) : [];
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
  window.addEventListener("resize", show);
})();

(async function main() {
  fillIcons();
  await pwa.waitForServer(); // desde afuera, si casebook está apagado: lo dice y espera a que vuelva
  // Se fija el cursor antes de cargar, así no se pierde nada entre la carga y la conexión SSE.
  // meta y health pueden faltar si el servidor es de una versión anterior (el estático se lee del disco).
  const optional = (url, fallback) => fetch(url).then((r) => (r.ok ? r.json() : fallback), () => fallback);
  const [{ latest_event_id }, meta, lastHealth] = await Promise.all([
    fetch("/api/state").then((r) => r.json()),
    optional("/api/meta", state.meta),
    optional("/api/health", null),
  ]);
  state.meta = meta;
  // Textos del pack: el filtro de cards y el ejemplo de la ayuda.
  $('.seg-btn[data-origin="card"] .label').textContent = meta.card_prefix || "Cards";
  document.querySelectorAll(".card-example").forEach((el) => (el.textContent = meta.card_example || "CASO-1234"));
  $("#version").textContent = meta.version ? `v${meta.version}` : "";
  renderHealth(lastHealth);
  void recheckHealth();
  await loadSessions();
  const id = sessionFromHash() ?? state.sessions[0]?.id ?? null;
  if (id != null && currentView() === "sessions" && sessionFromHash() == null && !isMobile()) {
    history.replaceState(null, "", `#/sessions/${id}`);
  }
  showView(currentView());
  await openSession(id);
  if (currentView() === "settings") settingsView.show();
  skillsView.init(); // el aviso en el ícono de Skills si una skill del repo no está bien instalada
  if (currentView() === "skills") skillsView.show();
  if (currentView() === "knowledge") knowledgeView.show();
  connect(latest_event_id);
  remoteView.refresh();
})();
