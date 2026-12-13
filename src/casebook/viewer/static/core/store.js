// Núcleo: el estado de la sesión abierta y quién se entera de sus cambios. store.apply(evento) actualiza el modelo
// (core/model.js) y encola el cambio; los suscriptores reciben los cambios en lote, una vez por frame, así una
// sesión con cientos de eventos no redibuja cientos de veces. store.flush() los entrega ya (la carga de una sesión,
// la demo de la guía).
//
// Cambios: {kind: "session", id} al abrir otra sesión; {kind: "event", ev, live, summary} por cada evento aplicado;
// {kind: "loaded", id} cuando terminó de cargar la sesión abierta; {kind: "view", key} cuando cambia algo del visor que no es de la sesión (store.set / store.touch).

const store = (() => {
  const state = {
    current: null,           // id de la sesión abierta
    session: model.create(), // su modelo
    // Lo del visor, no de la sesión:
    meta: { version: "", jira_base_url: null, systems: [] }, // /api/meta: versión, pack, sistemas
    sessions: [],            // /api/sessions, actualizada en vivo
    sessionFilter: { origin: "all", errors: false, week: false }, // filtro de la lista de sesiones
    tabs: [],                // pestañas de casos abiertos (ids)
    selected: null,          // la tarjeta elegida de la sesión abierta
    analyzingSession: null,  // la sesión que está analizando la vigilancia de Slack
    health: null,            // el último estado de conexiones (/api/health o un evento health)
    template: null,          // (solo aviso: store.touch("template") al montar otra plantilla)
  };
  const subscribers = new Set();
  let pending = [];
  let frame = null;

  function flush() {
    if (frame != null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    if (!pending.length) return;
    const batch = pending;
    pending = [];
    for (const fn of [...subscribers]) fn(batch);
  }

  function emit(change) {
    pending.push(change);
    if (frame == null) frame = requestAnimationFrame(() => {
      frame = null;
      flush();
    });
  }

  function apply(ev, live = true) {
    const change = model.apply(state.session, ev);
    if (!change) return null;
    emit({ kind: "event", ev, live, summary: change.summary });
    return change;
  }

  return {
    state,
    apply,
    flush,
    set(key, value) {
      if (state[key] === value) return;
      state[key] = value;
      emit({ kind: "view", key });
    },
    // Avisa de un cambio hecho en el lugar (una sesión de la lista que recibió actividad, una pestaña nueva).
    touch(key) {
      emit({ kind: "view", key });
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    // Otra sesión: modelo nuevo, y lo pendiente de la anterior ya no se entrega.
    open(id) {
      pending = pending.filter((c) => c.kind !== "event");
      state.current = id;
      state.session = model.create(id);
      emit({ kind: "session", id });
    },
    // Ya se aplicaron todos los eventos guardados de la sesión abierta.
    loaded(id) {
      emit({ kind: "loaded", id });
    },
    // Los eventos guardados de la sesión recién abierta (no son en vivo).
    load(events) {
      events.forEach((ev) => apply(ev, false));
    },
  };
})();
