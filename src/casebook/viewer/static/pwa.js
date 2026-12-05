// El visor como app (PWA): registra el service worker y muestra «casebook está apagado» cuando el servidor no
// responde. La app no levanta nada: casebook y el remoto los enciende el agente. Si no responde, se dice y se
// reintenta solo; cuando vuelve, se recarga.
// En la máquina local no hay service worker ni pantalla de apagado: el visor se comporta como siempre.

const pwa = (() => {
  const LOCAL_HOSTS = ["127.0.0.1", "localhost", "[::1]", "::1"];
  const RETRY_MS = 5000;
  const local = LOCAL_HOSTS.includes(location.hostname);
  const screen = document.getElementById("down");
  const TEXTS = {
    down: ["casebook está apagado",
      "No responde en esta dirección. Pídele al agente que levante casebook y active el remoto. Si ya lo hizo, revisa que Tailscale esté conectado en este dispositivo."],
    denied: ["Sin acceso",
      "Este visor solo abre con la cuenta de Tailscale dueña de la máquina donde corre casebook. Entra a Tailscale con esa cuenta en este dispositivo."],
  };

  if (!local && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {}); // sin worker, el visor funciona igual (sin copia)
  }

  // ok, denied (otra cuenta de Tailscale) o down (no responde: apagado, o este dispositivo fuera de Tailscale).
  async function ping() {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      return r.ok ? "ok" : r.status === 401 ? "denied" : "down";
    } catch {
      return "down";
    }
  }

  function show(kind) {
    const [title, text] = TEXTS[kind];
    document.getElementById("down-title").textContent = title;
    document.getElementById("down-text").textContent = text;
    document.getElementById("down-hint").textContent = `Reintento automático cada ${RETRY_MS / 1000} s.`;
    screen.hidden = false;
  }

  // Espera el próximo intento: el plazo, el botón, volver a la app o recuperar la red.
  function nextTry() {
    return new Promise((resolve) => {
      const btn = document.getElementById("down-retry");
      const done = () => {
        clearTimeout(timer);
        btn.removeEventListener("click", done);
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("online", done);
        resolve();
      };
      const onVisible = () => document.visibilityState === "visible" && done();
      const timer = setTimeout(done, RETRY_MS);
      btn.addEventListener("click", done);
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("online", done);
    });
  }

  // Al abrir: no sigue hasta que el servidor responde.
  async function waitForServer() {
    for (;;) {
      if (!screen.hidden) document.getElementById("down-hint").textContent = "Reintentando…";
      const status = await ping();
      if (status === "ok") {
        screen.hidden = true;
        return;
      }
      show(status);
      await nextTry();
    }
  }

  // Se cortó el en vivo: si el servidor no responde, pantalla de apagado y, cuando vuelve, se recarga todo.
  let checking = false;
  async function lost() {
    if (local || checking) return;
    checking = true;
    try {
      if ((await ping()) === "ok") return;
      await waitForServer();
      location.reload();
    } finally {
      checking = false;
    }
  }

  return { waitForServer, lost };
})();
