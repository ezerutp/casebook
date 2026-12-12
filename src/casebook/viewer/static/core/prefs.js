// Núcleo: las preferencias de este navegador (localStorage). El modo (Sistema / Claro / Oscuro), el filtro de la
// lista de sesiones y las pestañas de casos abiertos. Sin almacenamiento, todo funciona con los valores por defecto
// hasta recargar.

const prefs = (() => {
  const read = (key, fallback) => {
    try {
      const value = localStorage.getItem(key);
      return value == null ? fallback : value;
    } catch {
      return fallback;
    }
  };
  const write = (key, value) => {
    try {
      if (value == null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // sin almacenamiento: vale solo para esta pestaña
    }
  };
  const readJson = (key, fallback) => {
    try {
      return JSON.parse(read(key, "null")) ?? fallback;
    } catch {
      return fallback;
    }
  };

  // --- modo ------------------------------------------------------------------------------------------------
  // Sin elección, oscuro: el de la Consola. «Sistema» sigue al modo claro u oscuro del sistema operativo.
  // data-theme siempre dice el modo efectivo ("dark" o "light"), también con «Sistema»: así cada paleta se escribe
  // una sola vez en el CSS. El script del <head> lo pone antes del primer pintado; esto lo mantiene al día.
  const THEME_KEY = "casebook-theme";
  const THEME_COLORS = { light: "#f6f6f7", dark: "#0a0a0b" };
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

  function storedTheme() {
    const theme = read(THEME_KEY, "dark");
    return ["system", "light", "dark"].includes(theme) ? theme : "dark";
  }
  function effectiveTheme(theme = storedTheme()) {
    return theme === "light" || theme === "dark" ? theme : systemDark.matches ? "dark" : "light";
  }
  function applyTheme(theme = storedTheme()) {
    const forced = theme === "light" || theme === "dark";
    document.documentElement.dataset.theme = effectiveTheme(theme);
    // La barra del sistema en el teléfono: el color del tema elegido, o el de cada modo si sigue al sistema.
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      const mode = /dark/.test(meta.media) ? "dark" : "light";
      // El color de la plantilla montada (core/templates.js); antes de que exista, el de Consola.
      const colors = typeof casebook !== "undefined" && casebook.templates ? casebook.templates.themeColor() : THEME_COLORS;
      meta.content = colors[forced ? theme : mode];
    });
  }
  function setTheme(theme) {
    write(THEME_KEY, theme);
    applyTheme(theme);
  }
  systemDark.addEventListener("change", () => applyTheme());
  applyTheme();

  // --- filtro de la lista de sesiones ------------------------------------------------------------------------
  const FILTER_KEY = "casebook-session-filter";
  function sessionFilter() {
    const saved = readJson(FILTER_KEY, null);
    if (saved && ["all", "card", "slack"].includes(saved.origin)) {
      return { origin: saved.origin, errors: !!saved.errors, week: !!saved.week };
    }
    return { origin: "all", errors: false, week: false };
  }

  // --- pestañas de casos -------------------------------------------------------------------------------------
  const TABS_KEY = "casebook-tabs";
  function tabs() {
    const ids = readJson(TABS_KEY, []);
    return Array.isArray(ids) ? ids.filter(Number.isInteger) : [];
  }

  return {
    read,
    write,
    theme: storedTheme,
    effectiveTheme,
    applyTheme,
    setTheme,
    sessionFilter,
    saveSessionFilter: (filter) => write(FILTER_KEY, JSON.stringify(filter)),
    tabs,
    saveTabs: (ids) => write(TABS_KEY, JSON.stringify(ids)),
  };
})();
