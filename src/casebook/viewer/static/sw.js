// Service worker del visor instalado como app (PWA). Guarda el visor (HTML, JS, CSS, íconos) en el teléfono:
// con casebook encendido se revalida contra el servidor (un 304 si no cambió), y apagado abre igual desde la copia,
// al instante, para mostrar «casebook está apagado». Los datos (/api/...) nunca se guardan: siempre van al servidor.
// Se sirve en /sw.js para que su alcance sea todo el sitio. Solo se registra fuera de la máquina local (pwa.js).

const CACHE = "casebook-shell";
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/static/styles.css",
  "/static/pwa.js",
  "/static/tooltip.js",
  "/static/rich-copy.js",
  "/static/app.js",
  "/static/manual.js",
  "/static/settings.js",
  "/static/skills.js",
  "/static/knowledge.js",
  "/static/slack.js",
  "/static/vendor/gsap.min.js",
  "/static/onboarding.js",
  "/static/favicon.svg",
  "/static/apple-touch-icon.png",
  "/static/icon-192.png",
  "/static/icon-512.png",
  "/static/icon-maskable-512.png",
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
