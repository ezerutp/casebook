// Componente compartido: un popover a la vez, anclado a su botón (arriba de él), que se cierra con un clic
// afuera o con Escape.

// Popovers de la barra de estado (conexiones y Slack): se abren arriba del botón y se cierran con Esc o clic afuera.
const popovers = (() => {
  let open = null;
  function show(pop, button) {
    if (open && open.pop !== pop) hide();
    pop.hidden = false;
    button.setAttribute("aria-expanded", "true");
    const r = button.getBoundingClientRect();
    const w = pop.offsetWidth;
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`;
    pop.style.bottom = `${window.innerHeight - r.top + 6}px`;
    open = { pop, button };
  }
  function hide() {
    if (!open) return;
    open.pop.hidden = true;
    open.button.setAttribute("aria-expanded", "false");
    open = null;
  }
  function toggle(pop, button) {
    if (open?.pop === pop) hide();
    else show(pop, button);
  }
  document.addEventListener("click", (e) => {
    if (!open || open.pop.contains(e.target) || open.button.contains(e.target)) return;
    // Un clic en un diálogo abierto desde el popover (elegir un mensaje de Slack) no lo cierra.
    if (e.target.closest?.("dialog")) return;
    hide();
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && open && !document.querySelector("dialog[open]") && hide());
  return { show, hide, toggle, isOpen: (pop) => open?.pop === pop };
})();
