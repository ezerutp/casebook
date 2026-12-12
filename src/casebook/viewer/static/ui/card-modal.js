// Componente compartido: el modal de la consulta citada. Muestra la tarjeta misma (no una copia): sigue recibiendo
// eventos en vivo y sus tablas conservan filtros y orden. Al cerrarse, la tarjeta vuelve a su lugar.
//
// createCardModal({slot, onGoto(key)}) arma el <dialog> en `slot` y devuelve {show(el, key), close(), find(key),
// open, key}. `onGoto` es «Ver en el timeline»: la plantilla decide qué significa (elegir la tarjeta, desplegarla…).

// El modal de la plantilla montada.
let cardModal = null;
function createCardModal({ slot, onGoto }) {
  const dialog = document.createElement("dialog");
  dialog.id = "card-modal";
  dialog.className = "card-modal";
  dialog.setAttribute("aria-label", "Consulta citada");
  dialog.innerHTML = `<div class="modal-bar">
    <button class="ghost modal-goto">Ver en el timeline</button>
    <button class="icon-btn modal-close" aria-label="Cerrar" data-icon="close"></button>
  </div>
  <ul class="modal-body"></ul>`;
  slot.append(dialog);
  fillIcons(dialog);
  const body = $(".modal-body", dialog);
  let home = null; // el comentario que guarda el lugar de la tarjeta mientras está en el modal

  function restore() {
    const el = body.firstElementChild;
    if (el && home) home.replaceWith(el);
    home = null;
  }

  function show(el, key) {
    if (dialog.open) close();
    home = document.createComment("tarjeta en el modal");
    el.replaceWith(home);
    body.replaceChildren(el);
    dialog.dataset.key = key;
    dialog.showModal();
  }

  function close() {
    restore();
    if (dialog.open) dialog.close();
  }

  dialog.addEventListener("close", restore);
  // Clic en el fondo (fuera del contenido) cierra.
  dialog.addEventListener("click", (e) => e.target === dialog && dialog.close());
  $(".modal-close", dialog).addEventListener("click", () => dialog.close());
  $(".modal-goto", dialog).addEventListener("click", () => {
    const key = dialog.dataset.key;
    // El evento close llega después: la tarjeta tiene que volver a su lugar antes de buscarla.
    close();
    onGoto?.(key);
  });

  return {
    show,
    close,
    // La tarjeta de esa clave, si es la que está en el modal.
    find: (key) => (dialog.open ? $(`.modal-body > [data-key="${CSS.escape(key)}"]`, dialog) : null),
    get open() { return dialog.open; },
    get key() { return dialog.open ? dialog.dataset.key : null; },
    el: dialog,
  };
}
