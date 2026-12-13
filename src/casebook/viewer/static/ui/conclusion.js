// Componente compartido: copiar una conclusión o un borrador con formato (Jira, Slack) y el historial de versiones
// de un borrador (el modal #draft-history-modal de la cáscara).

// El borrador está en markdown: Jira y Slack lo necesitan con formato (HTML) para no mostrar los ** literales.
async function copyDraft(button, text) {
  await (button.dataset.target === "slack" ? richCopy.forSlack(text) : richCopy.forJira(text));
  flash(button, "Copiado");
}

const draftHistory = $("#draft-history-modal");
function renderDraftHistory(draft) {
  $("#draft-history-title").textContent = `Versiones del borrador · ${draft.card}`;
  $(".modal-body", draftHistory).replaceChildren(...draft.versions.toReversed().map((ev, index) => {
    const section = document.createElement("section");
    section.className = "draft-version";
    const heading = document.createElement("h3");
    heading.textContent = `Versión ${draft.versions.length - index}${index === 0 ? " · Actual" : ""} · ${new Date(ev.ts).toLocaleString()}`;
    const text = document.createElement("p");
    text.className = "note-text";
    text.textContent = ev.payload.text;
    section.append(heading, text);
    return section;
  }));
}
function openDraftHistory(draft) {
  draftHistory.dataset.card = draft.card;
  renderDraftHistory(draft);
  draftHistory.showModal();
}
$(".modal-close", draftHistory).addEventListener("click", () => draftHistory.close());
draftHistory.addEventListener("click", (e) => e.target === draftHistory && draftHistory.close());
