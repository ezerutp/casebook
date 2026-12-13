// Núcleo: los datos de sesiones, sin DOM. Cargar la lista, abrir una sesión (sus eventos guardados) y recibir los
// eventos en vivo. Las plantillas dibujan a partir de los cambios del store:
//   {kind: "session", id}  se abrió otra sesión (modelo vacío): limpiar y armar lo fijo;
//   {kind: "event", …}     un evento aplicado (al abrir, live = false);
//   {kind: "loaded", id}   ya están todos los eventos guardados: enfocar lo que pida la dirección.

const session = (() => {
  // La lista de sesiones. Las pestañas de sesiones que ya no existen (se borraron) se van; en la demo de la guía la
  // lista es otra y las pestañas de verdad tienen que volver intactas.
  async function loadSessions() {
    const list = await actions.sessions();
    store.set("sessions", list);
    if (api.transport === "http") {
      const known = new Set(list.map((s) => s.id));
      const tabs = store.state.tabs.filter((id) => known.has(id));
      if (tabs.length !== store.state.tabs.length) {
        store.set("tabs", tabs);
        prefs.saveTabs(tabs);
      }
    }
    return list;
  }

  // Abre una sesión (null: ninguna). Resuelve cuando ya está dibujada (store.flush), o en false si mientras tanto se
  // abrió otra.
  async function open(id) {
    store.open(id);
    if (id != null) {
      const events = await actions.sessionEvents(id);
      if (store.state.current !== id) return false;
      store.load(events);
    }
    store.loaded(id);
    store.flush();
    return true;
  }

  // Un evento en vivo de cualquier sesión: la lista de sesiones lo cuenta y, si es de la abierta, va al modelo.
  // Devuelve true si empezó o se retomó una sesión (la plantilla decide si salta a ella: «seguir activa»).
  async function receive(ev) {
    const started = ev.type === "session.started" || ev.type === "session.resumed";
    if (started) {
      await loadSessions();
    } else {
      const s = store.state.sessions.find((x) => x.id === ev.session_id);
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
        if (ev.type === "draft") s.drafted = 1;
        store.touch("sessions");
      }
    }
    store.apply(ev, true);
    return started;
  }

  return { loadSessions, open, receive };
})();
