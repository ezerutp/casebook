// Núcleo: el motor de plantillas. Una plantilla (static/templates/<id>/) se registra con
//   casebook.templates.register({ id, mount(root, ctx), unmount(), onEvent(ev), onStatus(status) })
// y el motor la carga (sus estilos y scripts, del manifest), la monta en #app y la desmonta al cambiar a otra, sin
// recargar: el estado (sesión abierta, elegida, stream) vive en el núcleo, fuera de la plantilla.
//
// Lo que la plantilla escucha en document o window, y sus relojes, van por `lifetime` (lifetime.listen,
// lifetime.every, lifetime.onEnd): el motor los corta al desmontarla, así no queda nada vivo.
//
// Qué plantilla: la de config.toml (la trae el JSON de arranque), o ?template= en esta pestaña (gana sobre el aviso
// de los otros visores). En el celular (≤ 760 px), Consola si la elegida no tiene versión mobile; al cruzar el corte
// cambia cuando el ancho se queda quieto 250 ms.

// --- la vida de la plantilla montada ------------------------------------------------------------------------
const lifetime = (() => {
  let ctrl = new AbortController();
  let timers = [];
  let ends = [];
  return {
    get signal() {
      return ctrl.signal;
    },
    listen(target, type, fn, options = {}) {
      target.addEventListener(type, fn, { ...options, signal: ctrl.signal });
    },
    every(fn, ms) {
      const timer = setInterval(fn, ms);
      timers.push(timer);
      return timer;
    },
    onEnd(fn) {
      ends.push(fn);
    },
    // Lo usa el motor al desmontar. Devuelve cuántas cosas cortó (para las pruebas).
    end() {
      const cut = { timers: timers.length, ends: ends.length };
      ctrl.abort();
      timers.forEach(clearInterval);
      for (const fn of ends.splice(0)) {
        try {
          fn();
        } catch (err) {
          console.error(err);
        }
      }
      timers = [];
      ctrl = new AbortController();
      return cut;
    },
    get alive() {
      return { timers: timers.length, ends: ends.length, aborted: ctrl.signal.aborted };
    },
  };
})();

// --- el motor -----------------------------------------------------------------------------------------------
const templates = (() => {
  const DEFAULT = "consola";
  const MOBILE = window.matchMedia("(max-width: 760px)");
  const registry = new Map(); // id -> definición registrada
  const waiting = new Map(); // id -> resolve de su register()
  let boot = { template: DEFAULT, chosen: DEFAULT, templates: [] };
  try {
    boot = JSON.parse(document.getElementById("templates").textContent);
  } catch {
    // sin JSON de arranque (index.html servido tal cual): solo Consola
  }
  if (!boot.templates?.length) boot.templates = [{ id: DEFAULT, mobile: true, css: [], js: [], themeColor: { dark: "#0a0a0b", light: "#f6f6f7" } }];
  const asked = new URLSearchParams(location.search).get("template");
  let chosen = boot.template;
  let current = null; // {id, def}
  let mounted = null; // el id cuando su mount() terminó
  let switching = Promise.resolve();

  const info = (id) => boot.templates.find((t) => t.id === id);

  // La que corresponde ahora: ?template=, o la elegida; Consola si no existe o si es celular y no tiene mobile.
  function effective() {
    let id = asked && info(asked) ? asked : chosen;
    if (!info(id) || (MOBILE.matches && !info(id).mobile)) id = info(DEFAULT) ? DEFAULT : boot.templates[0].id;
    return id;
  }

  function register(def) {
    registry.set(def.id, def);
    waiting.get(def.id)?.();
  }

  // Sus scripts (del manifest), una vez. Resuelve cuando la plantilla se registró.
  async function load(id) {
    if (registry.has(id)) return;
    const registered = new Promise((resolve) => waiting.set(id, resolve));
    for (const src of info(id)?.js || []) {
      if (document.querySelector(`script[data-template-js="${id}"][src="${src}"]`)) continue;
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.dataset.templateJs = id;
        script.onload = resolve;
        script.onerror = () => reject(new Error(`no se pudo cargar ${src}`));
        document.body.append(script);
      });
    }
    await Promise.race([registered, new Promise((_, reject) => setTimeout(() => reject(new Error(`${id} no se registró`)), 5000))]);
  }

  // Sus estilos: los nuevos se agregan y se espera a que carguen; los de la anterior se quitan después de montar.
  async function addCss(id) {
    const links = [];
    for (const href of info(id)?.css || []) {
      let link = document.querySelector(`link[data-template-css][href="${href}"]`);
      if (!link) {
        link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = href;
        link.dataset.templateCss = "";
        document.head.append(link);
        await new Promise((resolve) => {
          link.onload = resolve;
          link.onerror = resolve;
        });
      }
      links.push(link);
    }
    return links;
  }

  function themeColor() {
    return info(current?.id || effective())?.themeColor || { dark: "#0a0a0b", light: "#f6f6f7" };
  }

  async function mountNow(id) {
    if (current?.id === id) return;
    await load(id);
    const keep = new Set(await addCss(id));
    const root = document.getElementById("app");
    mounted = null;
    if (current) {
      current.def.unmount?.();
      lifetime.end();
      root.replaceChildren();
    }
    document.querySelectorAll("link[data-template-css]").forEach((link) => keep.has(link) || link.remove());
    document.documentElement.dataset.template = id;
    current = { id, def: registry.get(id) };
    prefs.applyTheme(); // el color de la barra del sistema es el de la plantilla
    await current.def.mount(root, ctx);
    mounted = id;
    store.touch("template");
  }

  // Cambia a la plantilla que corresponda ahora (o a `id`), una a la vez.
  function mount(id = effective()) {
    switching = switching.then(() => mountNow(id)).catch((err) => {
      console.error(err);
      if (id !== DEFAULT) return mountNow(DEFAULT); // una plantilla que no carga: Consola
    });
    return switching;
  }

  // Otra pestaña o dispositivo guardó otra plantilla (o este visor, desde Ajustes). Con ?template=, se ignora.
  async function chosenChanged(id) {
    if (id === chosen) return;
    if (!info(id)) {
      // Una carpeta nueva después de abrir la página: se piden las válidas de nuevo.
      const fresh = await api.fetch("/api/templates").then((r) => (r.ok ? r.json() : null), () => null);
      if (fresh) boot.templates = fresh.templates.map(({ id: tid, mobile, css, js, themeColor: colors }) => ({ id: tid, mobile, css, js, themeColor: colors }));
    }
    chosen = id;
    if (!asked) await mount();
  }

  const ctx = {
    store, actions, router, session, api, prefs, model, selectors, lifetime,
    get ui() {
      return casebook.ui;
    },
  };

  // El arranque del visor: los datos, la plantilla y el stream.
  async function start() {
    await pwa.waitForServer(); // desde afuera, si casebook está apagado: lo dice y espera a que vuelva
    // Se fija el cursor antes de cargar, así no se pierde nada entre la carga y la conexión.
    const [{ latest_event_id }, meta, health] = await Promise.all([actions.state(), actions.meta(store.state.meta), actions.health()]);
    store.set("meta", meta);
    store.set("health", health);
    await session.loadSessions();
    await mount();
    stream.on("template", ({ template }) => chosenChanged(template));
    stream.start({
      after: latest_event_id,
      onEvent: (ev) => (current?.def.onEvent ? current.def.onEvent(ev) : session.receive(ev)),
      onStatus: (status) => current?.def.onStatus?.(status),
    });
    let resize = null;
    MOBILE.addEventListener("change", () => {
      clearTimeout(resize);
      resize = setTimeout(() => mount(), 250);
    });
  }

  return {
    register,
    mount,
    start,
    chosenChanged,
    effective,
    themeColor,
    get current() {
      return current?.id || null;
    },
    // La definición registrada de la plantilla montada (la guía le pide su tour()).
    get def() {
      return current?.def || null;
    },
    // La plantilla ya montada (su mount() terminó); null mientras cambia.
    get mounted() {
      return mounted;
    },
    get chosen() {
      return chosen;
    },
    get asked() {
      return asked && info(asked) ? asked : null;
    },
    list: () => boot.templates,
  };
})();

casebook.templates = templates;
