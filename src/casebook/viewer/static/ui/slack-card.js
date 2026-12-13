// Componente compartido: lo que deja la vigilancia de Slack en una sesión (el mensaje del canal, su análisis o
// por qué no se analizó) y el aviso de error de la vigilancia (también lo usa el panel de Slack).
// linkQueries(el, texto): cómo enlaza la plantilla los query_id citados en la evidencia (por defecto, texto).

// Un error de la vigilancia de Slack: título corto, qué hacer y el detalle técnico plegado. Acepta el formato viejo
// (un texto) para estados y eventos guardados antes. `retry` agrega el botón «Reintentar».
function slackErrorInfo(err) {
  if (!err) return null;
  if (typeof err === "string") return { code: "other", title: "No se pudo leer Slack", hint: "", detail: err, count: 1 };
  return { count: 1, hint: "", detail: "", ...err };
}

function renderSlackError(err, { retry } = {}) {
  const e = slackErrorInfo(err);
  const box = document.createElement("div");
  box.className = "slack-alert";
  box.setAttribute("role", "alert");
  box.dataset.key = `${e.code}|${e.at}|${e.count}`;
  box.innerHTML = `<div class="slack-alert-head"><span class="slack-alert-icon" aria-hidden="true">${ICONS.warn}</span>
    <strong></strong><span class="slack-alert-count"></span></div>`;
  $("strong", box).textContent = e.title;
  const count = $(".slack-alert-count", box);
  count.textContent = e.count > 1 ? `×${e.count}` : "";
  count.dataset.tip = e.count > 1 ? `Pasó ${e.count} veces seguidas` : "";
  if (e.hint) {
    const hint = document.createElement("p");
    hint.className = "slack-alert-hint";
    hint.textContent = e.hint;
    box.append(hint);
  }
  if (e.detail) {
    const details = document.createElement("details");
    details.innerHTML = "<summary>Ver detalle</summary><pre></pre>";
    $("pre", details).textContent = e.detail;
    box.append(details);
  }
  if (retry || e.at) {
    const actions = document.createElement("div");
    actions.className = "slack-alert-actions";
    if (e.at) actions.append(Object.assign(document.createElement("span"), { textContent: relTime(e.at * 1000) }));
    if (retry) {
      const b = document.createElement("button");
      b.className = "ghost";
      b.innerHTML = `<span class="btn-icon" aria-hidden="true">${ICONS.refresh}</span><span>Reintentar</span>`;
      b.addEventListener("click", () => retry(b));
      actions.append(b);
    }
    box.append(actions);
  }
  return box;
}

// Lo que deja la vigilancia de Slack. El mensaje del canal (y una repregunta) es la entrada del caso y va en el
// filtro Slack; el análisis es la conclusión, como una nota de Claude, y va en Notas; un análisis que falló o quedó
// sin hacer por el tope sigue en Slack.
const SLACK_TITLES = { analysis: "Conclusión del análisis de Slack", skipped: "Sin analizar", error: "El análisis automático falló" };

function slackCard(ev, p, { linkQueries = (el, text) => (el.textContent = text) } = {}) {
  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const analysis = p.kind === "analysis";
  const el = node("li", `card ${analysis ? "note" : "slack"} slack-${p.kind}`);
  el.dataset.key = `e${ev.id}`;
  el.dataset.kind = analysis ? "note" : "slack";
  if (p.kind === "error") el.dataset.error = "1";
  el.innerHTML = `<div class="card-head"><span class="svc-icon" aria-hidden="true">${analysis ? ICONS.note : ICONS.slack}</span>
    <span class="purpose"></span><time></time></div>`;
  $("time", el).textContent = timeFmt.format(new Date(ev.ts));
  const purpose = $(".purpose", el);
  const body = node("div", "slack-body");
  el.append(body);

  if (p.kind === "message") {
    const grouped = (p.covers?.length || 0) > 1;
    purpose.textContent = grouped ? `Respuestas nuevas en el hilo (${p.covers.length})`
      : `${p.follow_up ? "Repregunta" : "Mensaje"} de ${p.author} en Slack`;
    body.append(node("blockquote", "slack-quote", p.text));
    if (p.files?.length) {
      const files = node("div", "slack-files");
      p.files.forEach((f) => {
        const chip = node("span", "slack-file", f.name || f.id);
        chip.dataset.tip = [f.id, f.mimetype].filter(Boolean).join(" · ");
        files.append(chip);
      });
      body.append(files);
    }
    return el;
  }
  if (p.error) {
    purpose.textContent = SLACK_TITLES[p.kind] || "Slack";
    body.append(renderSlackError(p.error));
    return el;
  }
  if (p.kind !== "analysis" || !p.result) {
    purpose.textContent = SLACK_TITLES[p.kind] || "Slack";
    body.append(node("p", "note-text", p.text));
    return el;
  }
  const r = p.result;
  purpose.textContent = SLACK_TITLES.analysis;
  const escalation = !!p.escalation;
  const badge = node("span", `slack-outcome outcome-${p.outcome}${escalation ? " escalation" : ""}`, p.outcome_label || p.outcome);
  purpose.after(badge);
  if (r.category) body.append(node("p", "slack-category", r.category));
  if (r.summary) body.append(node("p", "slack-summary", r.summary));
  const field = (label, text) => {
    if (!text) return;
    const row = node("p", "slack-field");
    row.append(node("strong", null, `${label}: `), text);
    body.append(row);
  };
  field("Hipótesis", r.hypothesis);
  field("Confianza", { high: "alta", medium: "media", low: "baja" }[r.confidence] || r.confidence);
  field("Falta", r.missing_data);
  const list = (label, items, cls) => {
    if (!items?.length) return null;
    body.append(node("p", "slack-label", label));
    const ul = node("ul", cls);
    body.append(ul);
    return ul;
  };
  const evidence = list("Evidencia", r.evidence, "slack-steps");
  r.evidence?.forEach((e) => {
    const li = node("li");
    linkQueries(li, e?.query_id ? `${e.finding} (q ${e.query_id})` : String(e?.finding || ""));
    if (e?.ref) li.append(" ", node("code", "slack-ref", e.ref));
    evidence.append(li);
  });
  const discarded = list("Descartado", r.discarded, "slack-steps");
  r.discarded?.forEach((d) => discarded.append(node("li", null, d)));
  const similar = list("Cards similares", r.similar_cards, "slack-steps");
  r.similar_cards?.forEach((c) => similar.append(node("li", null, c)));
  if (r.steps?.length) {
    body.append(node("p", "slack-label", "Pasos"));
    const ol = node("ol", "slack-steps");
    r.steps.forEach((s) => ol.append(node("li", null, s)));
    body.append(ol);
  }
  // Los análisis guardados con una versión anterior traían la card en un campo «<algo>_card».
  const card = r.card || Object.entries(r).find(([k, v]) => k.endsWith("_card") && typeof v === "string")?.[1];
  if (card) {
    body.append(node("p", "slack-label", p.card_label || "Card"));
    body.append(node("p", "slack-card", card));
  }
  if (r.attachments_reviewed?.length) {
    body.append(node("p", "slack-label", `Adjuntos revisados (${r.attachments_reviewed.length})`));
    const ul = node("ul", "slack-attachments");
    r.attachments_reviewed.forEach((a) => {
      const li = node("li");
      li.append(node("code", null, a.file_id), ` ${a.description}`);
      ul.append(li);
    });
    body.append(ul);
  }
  if (r.attachments_missing?.length) {
    body.append(node("p", "slack-warning", `El análisis no dice haber revisado ${r.attachments_missing.length === 1
      ? "un adjunto" : `${r.attachments_missing.length} adjuntos`} del mensaje (${r.attachments_missing.join(", ")}): `
      + "tómalo con cuidado o reintenta."));
  }
  if (r.suggested_reply) {
    const reply = node("div", "slack-reply");
    const head = node("div", "slack-reply-head");
    head.append(node("span", "slack-label", "Respuesta sugerida"));
    const copy = node("button", "ghost");
    copy.innerHTML = `<span class="btn-icon" aria-hidden="true">${ICONS.copy}</span><span>Copiar</span>`;
    copy.addEventListener("click", async () => {
      await navigator.clipboard.writeText(r.suggested_reply);
      flash(copy, "Copiado");
    });
    head.append(copy);
    reply.append(head, node("pre", null, r.suggested_reply));
    body.append(reply);
  }
  return el;
}
