// Núcleo: lo que se deriva de los datos sin DOM: de dónde viene una sesión, si pasa el filtro y en qué estado está.
// Funciones puras con argumentos explícitos; las plantillas las usan para la lista de casos.

const selectors = (() => {
  // Una card del equipo: con el prefijo del pack (SUP-123) o, sin pack, cualquier PREFIJO-número.
  function cardPattern(cardPrefix) {
    const prefix = (cardPrefix || "").replace(/[^A-Za-z0-9]/g, "");
    return new RegExp(prefix ? `^${prefix}-\\d+` : "^[A-Z][A-Z0-9]+-\\d+", "i");
  }

  // De dónde viene la sesión: la vigilancia de Slack (tiene eventos de Slack, aunque después le pongan una card),
  // una card del equipo, u otra cosa ("Sin identificar"), que solo aparece en Todas.
  function sessionOrigin(s, cardPrefix) {
    if (s.slack) return "slack";
    const card = cardPattern(cardPrefix);
    if (card.test(s.card || "") || card.test(s.name || "")) return "card";
    return "other";
  }

  // Los refinamientos que se combinan con el origen: con errores, de esta semana.
  function sessionRefined(s, filter, now = Date.now()) {
    if (filter.errors && !(s.errors > 0)) return false;
    if (filter.week && now - new Date(s.last_event_at || s.created_at) >= 7 * 864e5) return false;
    return true;
  }

  function sessionVisible(s, filter, cardPrefix, now = Date.now()) {
    return (filter.origin === "all" || sessionOrigin(s, cardPrefix) === filter.origin) && sessionRefined(s, filter, now);
  }

  // El mismo orden que /api/sessions: actividad más nueva primero.
  function sortSessions(list) {
    return list.sort((a, b) =>
      (b.last_event_at || b.created_at).localeCompare(a.last_event_at || a.created_at) ||
      (b.last_event_id || 0) - (a.last_event_id || 0) || b.id - a.id
    );
  }

  // En curso (la abierta con consultas corriendo, o la que analiza Slack), con errores, cerrada (loop terminado).
  function caseState(s, { running = false } = {}) {
    if (running) return { label: "en curso", tone: "running" };
    if (s.errors) return { label: "con errores", tone: "fail" };
    if (["completed", "stopped"].includes(s.loop?.status)) return { label: "cerrado", tone: "closed" };
    return { label: "", tone: "ok" };
  }

  return { cardPattern, sessionOrigin, sessionRefined, sessionVisible, sortSessions, caseState };
})();
