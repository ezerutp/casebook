// Núcleo: el estado de la sesión abierta y quién se entera de sus cambios. store.apply(evento) actualiza el modelo
// (core/model.js) y encola el cambio; los suscriptores reciben los cambios en lote, una vez por frame, así una
// sesión con cientos de eventos no redibuja cientos de veces. store.flush() los entrega ya (la carga de una sesión,
// la demo de la guía).
//
// Cambios: {kind: "session", id} al abrir otra sesión; {kind: "event", ev, live, summary} por cada evento aplicado.

const store = (() => {
  const state = {
    current: null,           // id de la sesión abierta
    session: model.create(), // su modelo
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
    // Los eventos guardados de la sesión recién abierta (no son en vivo).
    load(events) {
      events.forEach((ev) => apply(ev, false));
    },
  };
})();
