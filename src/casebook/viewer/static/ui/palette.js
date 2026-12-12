// Componente compartido: la paleta de comandos (⌘K / Ctrl K). Busca texto en todas las sesiones, corre comandos y
// se mueve con ↑ ↓ ↵. La abre el atajo o lo que la plantilla quiera (palette.open()).
//
// createPalette({slot, commands, extra, onOpen, onSearching}) arma el <dialog> en `slot`:
// - commands: [{label, icon, when?, run}] o una función que los devuelve (paletteCommands trae los de todas).
// - extra: marcado que va entre los comandos y los resultados (Consola pone ahí la lista de sesiones). Sus links
//   dentro de un <nav> se recorren con ↑ ↓ y cierran la paleta al abrirse.
// - onOpen(): antes de mostrarse (refrescar lo de `extra`). onSearching(bool): empieza o termina una búsqueda.
// Devuelve {open, close, setQuery(q), query, shortcut, el}.

// La paleta de la plantilla montada (la guía la usa con este nombre).
let palette = null;

// Lo que encuentra la búsqueda, en palabras.
const SEARCH_KIND = {
  note: "nota",
  slack: "slack",
  draft: "borrador",
  "query.started": "consulta",
  "query.finished": "resultado",
  "query.failed": "error",
  "query.rejected": "rechazada",
};

// Marca la primera aparición de q en el texto.
function highlight(el, text, q) {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) {
    el.textContent = text;
    return;
  }
  const mark = document.createElement("mark");
  mark.textContent = text.slice(i, i + q.length);
  el.replaceChildren(text.slice(0, i), mark, text.slice(i + q.length));
}

// Los comandos que sirven en cualquier plantilla. La plantilla arma su lista con estos y los suyos.
const paletteCommands = {
  newQuery: { label: "Nueva consulta en esta sesión", icon: "plus", when: () => store.state.current != null,
    run: () => casebook.ui.manualEditor?.openNew() },
  copyMarkdown: { label: "Copiar la sesión en Markdown", icon: "copy", when: () => store.state.current != null,
    run: async () => {
      const md = await actions.exportMarkdown(store.state.current);
      await navigator.clipboard.writeText(md);
      notice("Copiado", "La investigación quedó en el portapapeles en Markdown.");
    } },
  knowledge: { label: "Conocimiento", icon: "db", run: () => router.go({ view: "knowledge" }) },
  skills: { label: "Skills", icon: "skills", run: () => router.go({ view: "skills" }) },
  settings: { label: "Ajustes", icon: "settings", run: () => router.go({ view: "settings" }) },
};

function createPalette({ slot, commands, extra = "", onOpen, onSearching }) {
  const dialog = document.createElement("dialog");
  dialog.id = "palette";
  dialog.className = "palette";
  dialog.setAttribute("aria-label", "Ir a caso, consulta o comando");
  dialog.innerHTML = `<div class="pal-input">
    <span class="btn-icon" data-icon="os" aria-hidden="true"></span>
    <input type="search" id="search" data-cap="global-search" class="search" placeholder="Busca un caso, texto en las sesiones o un comando" aria-label="Buscar casos, consultas y comandos" autocomplete="off" spellcheck="false">
    <kbd>esc</kbd>
  </div>
  <div class="pal-body">
    <ul class="pal-commands" id="pal-commands" aria-label="Comandos"></ul>
    ${extra}
    <nav id="search-results" aria-label="Resultados de búsqueda" hidden></nav>
  </div>
  <div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> moverse</span><span><kbd>↵</kbd> abrir</span><span><kbd>esc</kbd> cerrar</span></div>`;
  slot.append(dialog);
  fillIcons(dialog);
  const input = $("#search", dialog);
  const list = $("#pal-commands", dialog);
  const results = $("#search-results", dialog);
  const all = () => (typeof commands === "function" ? commands() : commands);

  function renderCommands() {
    const q = input.value.trim().toLowerCase();
    const shown = all().filter((c) => (!c.when || c.when()) && (!q || c.label.toLowerCase().includes(q)));
    list.replaceChildren(...shown.map((c) => {
      const b = document.createElement("button");
      b.className = "pal-cmd";
      b.innerHTML = `<span class="btn-icon" aria-hidden="true">${ICONS[c.icon] || ""}</span><span></span>`;
      b.lastChild.textContent = c.label;
      b.addEventListener("click", () => {
        close();
        c.run();
      });
      const li = document.createElement("li");
      li.append(b);
      return li;
    }));
    list.hidden = !shown.length;
  }

  // Buscar texto en todas las sesiones (desde 2 letras).
  let timer;
  async function search(q) {
    const searching = q.length >= 2;
    onSearching?.(searching);
    results.hidden = !searching;
    if (!searching) return;
    const hits = await actions.search(q);
    if (input.value.trim() !== q) return; // llegó tarde: ya se escribió otra cosa
    if (!hits.length) {
      results.innerHTML = `<p class="empty">Sin resultados.</p>`;
      return;
    }
    results.replaceChildren(...hits.map((h) => {
      const a = document.createElement("a");
      a.href = `#/sessions/${h.session_id}/${h.query_id || "e" + h.event_id}`;
      a.innerHTML = `<span class="name"></span><span class="snippet"></span>`;
      $(".name", a).textContent = `${h.session} `;
      const kind = document.createElement("span");
      kind.className = "kind";
      kind.textContent = `· ${SEARCH_KIND[h.type] || h.type} · ${dateFmt.format(new Date(h.ts))}`;
      $(".name", a).append(kind);
      highlight($(".snippet", a), h.snippet, q);
      return a;
    }));
  }

  // Lo que se recorre con ↑ ↓: los comandos y los links de los <nav> visibles.
  function items() {
    return [...dialog.querySelectorAll(".pal-cmd, .pal-body nav:not([hidden]) > a")]
      .filter((el) => el.offsetParent !== null);
  }

  function setActive(el) {
    dialog.querySelectorAll(".pal-active").forEach((x) => x.classList.remove("pal-active"));
    if (!el) return;
    el.classList.add("pal-active");
    el.scrollIntoView({ block: "nearest" });
  }

  function open() {
    if (dialog.open) return input.focus();
    renderCommands();
    onOpen?.();
    dialog.showModal();
    input.select();
    // Primero, lo que está abierto (la sesión en la lista): así ↓ ya está en lo siguiente.
    setActive(items().find((el) => el.getAttribute("aria-current") === "page") || items()[0]);
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  input.addEventListener("input", () => {
    renderCommands();
    requestAnimationFrame(() => setActive(items()[0]));
    clearTimeout(timer);
    timer = setTimeout(() => search(input.value.trim()), 250);
  });
  input.addEventListener("keydown", (e) => {
    const shown = items();
    const i = shown.findIndex((el) => el.classList.contains("pal-active"));
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive(shown[(i + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length]);
    } else if (e.key === "Enter") {
      e.preventDefault();
      (shown[i] || shown[0])?.click();
    }
  });
  // Ir a una sesión o a un resultado cierra la paleta.
  dialog.addEventListener("click", (e) => {
    if (e.target === dialog) return close();
    if (e.target.closest(".pal-body nav a")) close();
  });
  lifetime.listen(document, "keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (dialog.open) close();
      else if (!document.querySelector("dialog[open]")) open();
    }
  });
  lifetime.onEnd(() => clearTimeout(timer));

  // En Mac el atajo es ⌘K; en el resto, Ctrl K.
  const shortcut = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘K" : "Ctrl K";
  // Poner un texto en la búsqueda y buscarlo ya, sin abrir la paleta (la guía lo limpia y lo devuelve).
  function setQuery(q) {
    input.value = q;
    clearTimeout(timer);
    renderCommands();
    return search(q.trim());
  }

  return { open, close, setQuery, get query() { return input.value; }, shortcut, el: dialog };
}
