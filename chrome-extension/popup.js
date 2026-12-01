// Muestra lo que el native host validó por servicio (sin valores de cookies) y permite reenviar cada sesión.
const HOST = "casebook.native_host";

function ago(seconds) {
  const minutes = Math.floor((Date.now() / 1000 - seconds) / 60);
  if (minutes < 1) return "hace un momento";
  if (minutes < 120) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `hace ${hours} h` : `hace ${Math.floor(hours / 24)} días`;
}

// El detalle del host puede ser largo (dominios, la excepción entera): en la fila va la primera frase, sin lo que
// está entre paréntesis; el texto completo queda en el tooltip.
function short(text) {
  const first = String(text || "").split(/\. (?=[A-ZÁÉÍÓÚ¿])/)[0].replace(/\s*\([^)]*\)/g, "").replace(/\.$/, "");
  return first.length > 70 ? first.slice(0, 69) + "…" : first;
}

let targets = {}; // system -> {url, app_host}: para abrir la página de login
let lastPush = {}; // lo último que respondió un envío desde el popup, por servicio
let busy = new Set(); // los que se están enviando
let missingOrigins = []; // dominios de las fuentes sin permiso todavía (los pide «Dar permiso»)
let here = null; // el servicio de la pestaña abierta, si es la página de alguno: su botón va resaltado

// Chrome solo da la URL de la pestaña si la extensión tiene permiso en ese dominio, que es justo el caso que
// interesa (las páginas de las fuentes); en cualquier otra pestaña no hay nada que resaltar.
async function currentSystem() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const host = tab && tab.url ? new URL(tab.url).hostname : "";
    if (!host) return null;
    const match = Object.values(targets).find((t) => t.app_host === host) ||
      Object.values(targets).find((t) => t.cookie_url && new URL(t.cookie_url).hostname === host);
    return match ? match.system : null;
  } catch {
    return null;
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Qué decir de un envío hecho desde el popup. Que Chrome no tenga la cookie no es un error si lo guardado sirve.
function pushNote(pushed, saved) {
  if (!pushed) return null;
  if (pushed.ok) return { cls: "good", text: "Enviada recién." };
  if (pushed.absent) {
    return saved && saved.ok ? null : { cls: "hint", text: "Chrome no tiene la sesión: abre la página e inicia sesión." };
  }
  if (pushed.unchecked) return { cls: "hint", text: `No se pudo validar ahora: ${short(pushed.detail)}.`, full: pushed.detail };
  return { cls: "bad", text: `${short(pushed.detail)}.`, full: pushed.detail };
}

function row(system, label, saved) {
  const li = el("li", (saved ? (saved.ok ? "ok" : "fail") : "") + (system === here ? " here" : ""));
  const main = el("div", "main");
  main.append(el("span", "dot"), el("span", "name", label || system));

  const detail = el("span", "detail");
  if (!saved) detail.textContent = "Sin sesión guardada.";
  else if (saved.ok) detail.textContent = `Guardada ${ago(saved.at)}.`;
  else {
    detail.textContent = `No validó ${ago(saved.at)}: ${short(saved.detail)}.`;
    detail.title = saved.detail;
  }
  main.append(detail);
  if (system === here) main.append(el("span", "detail where", "Estás en esta página."));

  const note = pushNote(lastPush[system], saved);
  if (note) {
    const n = el("span", `detail note ${note.cls}`, note.text);
    if (note.full) n.title = note.full;
    main.append(n);
  }

  const actions = el("div", "actions");
  // Con una página de las fuentes abierta, el único botón lleno es el de ese servicio.
  const send = el("button", here && system !== here ? "small ghost" : "small", busy.has(system) ? "…" : "Enviar");
  send.type = "button";
  send.disabled = busy.has(system);
  send.title = "Manda a casebook la sesión que tiene Chrome para este servicio";
  send.addEventListener("click", () => pushSystems([system]));
  actions.append(send);
  const target = targets[system];
  const needsLogin = !saved || !saved.ok; // con la sesión guardada vigente no hace falta abrir nada
  if (target && target.url && needsLogin) {
    const open = el("button", "small ghost", "Abrir");
    open.type = "button";
    open.title = `Abre ${target.app_host} para iniciar sesión; la sesión se envía sola`;
    open.addEventListener("click", () => chrome.tabs.create({ url: target.url }));
    actions.append(open);
  }
  li.append(main, actions);
  return li;
}

async function loadTargets() {
  try {
    const { targets: all = [] } = await chrome.runtime.sendNativeMessage(HOST, { type: "targets" });
    targets = Object.fromEntries(all.map((t) => [t.system, t]));
    const origins = [...new Set(all.flatMap((t) => t.origins || []))];
    const granted = await Promise.all(origins.map((o) => chrome.permissions.contains({ origins: [o] })));
    missingOrigins = origins.filter((_, i) => !granted[i]);
  } catch {
    missingOrigins = [];
  }
  document.getElementById("perms").hidden = !missingOrigins.length;
  document.getElementById("perms-hosts").textContent =
    missingOrigins.map((o) => o.replace(/^https:\/\//, "").replace(/\/\*$/, "")).join(", ");
}

async function render() {
  const list = document.getElementById("systems");
  const error = document.getElementById("error");
  try {
    const status = await chrome.runtime.sendNativeMessage(HOST, { type: "status" });
    error.hidden = true;
    // Los sistemas y sus nombres salen de config.toml (vía el native host); un host viejo no manda labels.
    const labels = status.labels || Object.fromEntries(Object.keys(status.systems || {}).map((s) => [s, s]));
    list.replaceChildren(...Object.entries(labels).map(([s, label]) => row(s, label, (status.systems || {})[s])));
    const mine = list.querySelector("li.here");
    if (mine && !render.scrolled) {
      mine.scrollIntoView({ block: "nearest" });
      render.scrolled = true;
    }
  } catch {
    list.replaceChildren();
    error.hidden = false;
    error.innerHTML = "No encuentro el programa local. Corre <code>casebook extension</code> " +
      "en tu terminal y vuelve a abrir esta ventana.";
  }
}

// Envía las sesiones de esos servicios (todos si `systems` es null) y actualiza cada fila apenas responde la suya.
async function pushSystems(systems) {
  const all = systems || Object.keys(targets);
  all.forEach((s) => busy.add(s));
  const button = document.getElementById("push");
  button.disabled = true;
  render();
  await Promise.all(all.map(async (system) => {
    try {
      const reply = await chrome.runtime.sendMessage({ type: "push-now", systems: [system] });
      lastPush[system] = ((reply && reply.results) || {})[system];
    } finally {
      busy.delete(system);
      await render();
    }
  }));
  button.disabled = false;
}

// chrome.permissions.request tiene que llamarse directo desde el clic (sin await antes).
document.getElementById("grant").addEventListener("click", () => {
  chrome.permissions.request({ origins: missingOrigins }).then(async (ok) => {
    await loadTargets();
    if (ok) pushSystems(null);
    else render();
  });
});

document.getElementById("push").addEventListener("click", () => pushSystems(null));

loadTargets().then(async () => {
  here = await currentSystem();
  // En la página de un servicio, «Enviar todas» pasa a segundo plano: el botón a apretar es el de esa fila.
  document.getElementById("push").classList.toggle("ghost", Boolean(here));
  render();
});
