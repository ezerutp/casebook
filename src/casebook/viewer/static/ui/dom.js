// Componentes compartidos: ayudas mínimas de DOM.

const $ = (sel, root = document) => root.querySelector(sel);

// Rellena los <span data-icon> que vienen en el HTML.
function fillIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = ICONS[el.dataset.icon] || ""));
}

// Las acciones que cambian algo llevan un header propio (el servidor rechaza las que no lo traen).
function action(url, body) {
  return api.action(url, body);
}
