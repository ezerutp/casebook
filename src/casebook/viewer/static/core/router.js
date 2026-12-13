// Núcleo: la dirección del visor (el hash), sin DOM. #/sessions[/<id>[/<tarjeta>]], #/knowledge[/<id>],
// #/skills[/<nombre>] y #/settings[/<sección>]. La tarjeta es el query_id de una consulta, "e<id>" de una nota o
// borrador, o "resumen".

const router = (() => {
  const VIEWS = ["sessions", "knowledge", "skills", "settings"];

  function parse(hash = location.hash) {
    const parts = hash.replace(/^#\/?/, "").split("/");
    const view = VIEWS.includes(parts[0]) ? parts[0] : "sessions";
    const route = { view, session: null, card: null, item: null };
    if (view === "sessions") {
      route.session = /^\d+$/.test(parts[1] || "") ? Number(parts[1]) : null;
      route.card = route.session != null && /^[\w-]+$/.test(parts[2] || "") ? parts[2] : null;
    } else {
      route.item = parts[1] ? decodeURIComponent(parts[1]) : null;
    }
    return route;
  }

  function href({ view = "sessions", session = null, card = null, item = null } = {}) {
    if (view !== "sessions") return `#/${view}${item != null ? `/${encodeURIComponent(item)}` : ""}`;
    if (session == null) return "#/sessions";
    return `#/sessions/${session}${card ? `/${card}` : ""}`;
  }

  return {
    VIEWS,
    parse,
    href,
    current: () => parse(location.hash),
    go: (route) => (location.hash = href(route)),
    // Cambia la dirección sin agregar historial (o con historial, push: true), sin disparar hashchange.
    replace(route, { push = false, state = null } = {}) {
      const next = href(route);
      if (location.hash === next) return false;
      if (push) history.pushState(state, "", next);
      else history.replaceState(state, "", next);
      return true;
    },
    // Devuelve la función que deja de escuchar.
    onChange(fn) {
      const listener = () => fn(parse(location.hash));
      window.addEventListener("hashchange", listener);
      return () => window.removeEventListener("hashchange", listener);
    },
  };
})();
