// Núcleo: todos los pedidos del visor a /api pasan por acá. El transporte es intercambiable: el HTTP de siempre, o
// el de la demo de la guía (onboarding.js), que sirve un caso de ejemplo mientras dura. Así la demo no depende de
// reemplazar window.fetch y ningún módulo del visor habla con el servidor por su cuenta.
// (pwa.js queda afuera a propósito: solo pregunta si el servidor está vivo y carga antes que todo.)

const api = (() => {
  const nativeFetch = window.fetch.bind(window);
  const http = (input, init = {}) => nativeFetch(input, init);
  let transport = http;

  // Las acciones que cambian algo llevan este header (viewer/app.py: require_viewer).
  const VIEWER_HEADERS = { "x-casebook-viewer": "1" };

  function request(input, init = {}) {
    return transport(input, init);
  }

  // POST (o el método que se pida) con cuerpo JSON y el header del visor.
  function action(url, body, method = "POST") {
    return request(url, {
      method,
      headers: { ...VIEWER_HEADERS, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  return {
    fetch: request,
    action,
    VIEWER_HEADERS,
    http,
    // null vuelve al HTTP.
    useTransport(next) {
      transport = next || http;
    },
    get transport() {
      return transport === http ? "http" : "custom";
    },
  };
})();
