// Componente compartido: el aviso que aparece abajo un momento (#manual-notice, en la cáscara). kind: ok, warn o
// fail (los de error duran más).

let noticeTimer;
function notice(title, text, kind = "ok") {
  const el = $("#manual-notice");
  el.className = `knowledge-notice manual-notice ${kind}`;
  el.innerHTML = `<div class="text"><strong></strong><p></p></div><button class="icon-btn" aria-label="Cerrar">${ICONS.close}</button>`;
  $("strong", el).textContent = title;
  $("p", el).textContent = text || "";
  $("p", el).hidden = !text;
  $("button", el).addEventListener("click", () => (el.hidden = true));
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (el.hidden = true), kind === "fail" ? 9000 : 4000);
}

// El motivo de una respuesta con error, en una línea.
async function errorText(r) {
  try {
    const body = await r.json();
    return typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
  } catch {
    return `HTTP ${r.status}`;
  }
}
