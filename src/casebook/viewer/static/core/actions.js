// Núcleo: lo que el visor le pide al servidor sobre sesiones y consultas. Una plantilla no arma URLs ni hace
// pedidos por su cuenta: llama a estas funciones. Las que cambian algo devuelven la Response (el que llama decide
// cómo mostrar un error con su detalle); las de lectura devuelven el JSON ya leído.
// Las vistas compartidas (Ajustes, Conocimiento, Skills, el editor de consultas) hablan con api.js directamente.

const actions = (() => {
  const enc = encodeURIComponent;
  const json = (r) => r.json();
  const orNull = (r) => (r.ok ? r.json() : null);

  return {
    // --- lectura ---------------------------------------------------------------------------------------------
    state: () => api.fetch("/api/state").then(json),
    meta: (fallback) => api.fetch("/api/meta").then((r) => (r.ok ? r.json() : fallback), () => fallback),
    health: () => api.fetch("/api/health").then(orNull, () => null),
    sessions: () => api.fetch("/api/sessions").then(json),
    sessionEvents: (id) => api.fetch(`/api/sessions/${id}/events`).then(json),
    exportMarkdown: (id) => api.fetch(`/api/sessions/${id}/export.md`).then((r) => r.text()),
    exportHref: (id) => `/api/sessions/${id}/export.md?download=true`,
    search: (q) => api.fetch(`/api/search?q=${enc(q)}`).then(json),
    remote: (sessionId) =>
      api.fetch(`/api/remote${sessionId != null ? `?session_id=${sessionId}` : ""}`).then(orNull, () => null),
    slackThread: (id) => api.fetch(`/api/slack/thread/${id}`).then(orNull, () => null),

    // --- acciones --------------------------------------------------------------------------------------------
    approve: (queryId, approve = true) => api.action(`/api/queries/${queryId}/approval`, { approve }),
    cancel: (queryId) => api.action(`/api/queries/${queryId}/cancel`),
    repeat: (queryId, window = "same") => api.action(`/api/queries/${queryId}/repeat`, { window }),
    pin: (queryId, pinned) => api.action(`/api/queries/${queryId}/pin`, { pinned }),
    loop: (sessionId, enabled, revision) => api.action(`/api/sessions/${sessionId}/loop`, { enabled, revision }, "PUT"),
    recheckHealth: () => api.action("/api/health"),
    remoteStart: (sessionId) => api.action("/api/remote/start", { session_id: sessionId }),
    remoteStop: () => api.action("/api/remote/stop"),
    checkThread: (sessionId, force = false) =>
      api.action(`/api/slack/thread/${sessionId}/check${force ? "?force=true" : ""}`),
  };
})();
