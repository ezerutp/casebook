// Service worker del visor instalado como app (PWA). Guarda el visor (HTML, JS, CSS, íconos) en el teléfono:
// con casebook encendido se revalida contra el servidor (un 304 si no cambió), y apagado abre igual desde la copia,
// al instante, para mostrar «casebook está apagado». Los datos (/api/...) nunca se guardan: siempre van al servidor.
// Se sirve en /sw.js para que su alcance sea todo el sitio. Solo se registra fuera de la máquina local (pwa.js).

// El servidor (viewer/templates.py) pone la versión y los archivos de las plantillas: la versión cambia si cambia
// cualquier archivo de la copia, así el navegador instala un worker nuevo y el activate borra la copia anterior.
const VERSION = "__VERSION__";
const CACHE = `casebook-shell-${VERSION}`;
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/static/base.css",
  "__TEMPLATE_FILES__",
  "/static/pwa.js",
  "/static/core/api.js",
  "/static/core/prefs.js",
  "/static/core/icons.js",
  "/static/core/format.js",
  "/static/core/model.js",
  "/static/core/selectors.js",
  "/static/core/store.js",
  "/static/core/stream.js",
  "/static/core/router.js",
  "/static/core/actions.js",
  "/static/core/session.js",
  "/static/core/capabilities.js",
  "/static/core/casebook.js",
  "/static/tooltip.js",
  "/static/rich-copy.js",
  "/static/ui/dom.js",
  "/static/ui/result-table.js",
  "/static/ui/notice.js",
  "/static/ui/approval.js",
  "/static/ui/query-detail.js",
  "/static/ui/runs.js",
  "/static/ui/conclusion.js",
  "/static/ui/slack-card.js",
  "/static/ui/popover.js",
  "/static/ui/card-modal.js",
  "/static/ui/palette.js",
  "/static/ui/slack-panel.js",
  "/static/ui/session-cards.js",
  "/static/manual.js",
  "/static/settings.js",
  "/static/skills.js",
  "/static/knowledge.js",
  "/static/slack.js",
  "/static/vendor/gsap.min.js",
  "/static/onboarding.js",
  "/static/core/templates.js",
  "/static/start.js",
  "/static/favicon.svg",
  "/static/apple-touch-icon.png",
  "/static/icon-192.png",
  "/static/icon-512.png",
  "/static/icon-maskable-512.png",
  "/static/badge-96.png",
];
// Si el servidor no responde en este tiempo (Tailscale sin conexión, por ejemplo), se usa la copia.
const NETWORK_TIMEOUT_MS = 3000;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: "no-cache" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return; // datos y el propio worker: directo
  // Cualquier navegación es el visor: las rutas van en el hash (#/sessions/5).
  const key = req.mode === "navigate" ? "/" : url.pathname;
  event.respondWith(networkFirst(req, key));
});

async function networkFirst(req, key) {
  const cache = await caches.open(CACHE);
  try {
    const res = await withTimeout(fetch(req), NETWORK_TIMEOUT_MS);
    if (res.ok) {
      await cache.put(key, res.clone());
      return res;
    }
    // 502/503: Tailscale Serve quedó encendido pero casebook no responde. Un 401 (otra cuenta) se muestra tal cual.
    if (res.status >= 500) return (await cache.match(key)) || res;
    return res;
  } catch {
    // Sin conexión con el servidor: casebook o el remoto están apagados, o el teléfono no está en Tailscale.
    const hit = await cache.match(key);
    if (hit) return hit;
    throw new Error("sin conexión y sin copia guardada");
  }
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

// --- avisos al celular (Web Push): los manda el visor mientras el remoto está encendido (push.py) ---------------

self.addEventListener("push", (event) => {
  let msg = {};
  try {
    msg = event.data ? event.data.json() : {};
  } catch {
    msg = { body: event.data?.text() };
  }
  event.waitUntil(self.registration.showNotification(msg.title || "casebook", {
    body: msg.body || "",
    tag: msg.tag, // el mismo tag reemplaza al aviso anterior en vez de apilarlo
    icon: "/static/icon-192.png",
    badge: "/static/badge-96.png", // silueta monocroma: Android la pinta en la barra de estado
    data: { url: msg.url || "/" },
  }));
});

// Tocar el aviso abre la sesión: en la ventana del visor si ya hay una, o en una nueva.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const win of wins) {
      if (new URL(win.url).origin !== self.location.origin) continue;
      await win.focus();
      if ("navigate" in win) await win.navigate(url);
      return;
    }
    await self.clients.openWindow(url);
  })());
});
