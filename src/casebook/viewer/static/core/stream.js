// Núcleo: los eventos en vivo. Por SSE (/api/stream) y, si no llegan (un proxy que no deja pasar Server-Sent
// Events: entrega los headers y se guarda el resto), pidiéndolos cada poco a /api/events: lo mismo, más lento.
// Lo que cuenta es el «hello» que el servidor manda al abrir, no onopen: onopen llega igual con el stream retenido.
//
// stream.start({after, onEvent, onStatus}): onEvent(evento) por cada evento de cualquier sesión, en orden;
// onStatus("live" | "polling" | "lost") cuando cambia la conexión. stream.on(nombre, fn) escucha eventos SSE con
// nombre (que no son de la tabla events).

const stream = (() => {
  const SSE_GRACE_MS = 8000;
  const POLL_MS = 1500;
  let cursor = 0;
  let onEvent = async () => {};
  let onStatus = () => {};
  const named = new Map(); // nombre -> [fn]
  let lastTemplate = null;

  async function deliver(ev) {
    if (ev.id > cursor) cursor = ev.id;
    await onEvent(ev);
  }

  function connect() {
    const src = new EventSource(`/api/stream?after=${cursor}`);
    let opened = false;
    const fallback = setTimeout(() => {
      if (opened) return;
      src.close();
      poll();
    }, SSE_GRACE_MS);
    src.addEventListener("hello", () => {
      opened = true;
      clearTimeout(fallback);
      onStatus("live");
    });
    for (const [name, fns] of named) {
      src.addEventListener(name, (msg) => fns.forEach((fn) => fn(JSON.parse(msg.data))));
    }
    src.onopen = () => opened && onStatus("live");
    src.onerror = () => onStatus("lost");
    src.onmessage = (msg) => deliver(JSON.parse(msg.data));
  }

  async function poll() {
    onStatus("polling");
    for (;;) {
      try {
        const r = await api.fetch(`/api/events?after=${cursor}`);
        if (!r.ok) throw r;
        // Sin SSE, el aviso de plantilla llega en este header: se avisa solo cuando cambia.
        const template = r.headers.get("x-casebook-template");
        if (template && template !== lastTemplate) {
          lastTemplate = template;
          (named.get("template") || []).forEach((fn) => fn({ template }));
        }
        const events = await r.json();
        onStatus("polling");
        for (const ev of events) await deliver(ev);
      } catch {
        onStatus("lost");
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  return {
    start(options) {
      cursor = options.after || 0;
      onEvent = options.onEvent || onEvent;
      onStatus = options.onStatus || onStatus;
      connect();
    },
    on(name, fn) {
      if (!named.has(name)) named.set(name, []);
      named.get(name).push(fn);
    },
    get cursor() {
      return cursor;
    },
  };
})();
