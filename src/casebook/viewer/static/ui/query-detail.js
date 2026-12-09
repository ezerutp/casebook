// Componente compartido: la tarjeta de una consulta (cabecera con servicio, entorno y acciones, aprobación, error,
// ejecuciones, y el detalle Resultado / Consulta / Parámetros / JSON). queryCard() la arma; la plantilla decide dónde
// va y conecta sus acciones (repetir, editar, fijar) con el núcleo.

// Servicio por prefijo de tool (core/model.js). Los íconos están en core/icons.js.
const { SERVICES, svcOf } = model;

const QUERY_CARD = `<li class="card query">
  <div class="card-head">
    <span class="svc-icon" aria-hidden="true"></span>
    <span class="tool"></span>
    <span class="env-pill" hidden></span>
    <span class="origin-pill" hidden></span>
    <button class="ghost run-from" hidden></button>
    <span class="grow"></span>
    <div class="card-actions">
      <button class="cancel" hidden data-cap="cancel">Cancelar</button>
      <button class="repeat" hidden disabled data-window="same" data-cap="manual-repeat"><span class="btn-icon" data-icon="refresh" aria-hidden="true"></span><span>Re-ejecutar</span></button>
      <button class="repeat repeat-shift" hidden disabled data-window="shift" data-tip="La misma duración de ventana, terminando ahora"><span class="btn-icon" data-icon="clock" aria-hidden="true"></span><span>Hasta ahora</span></button>
      <button class="edit-run" hidden data-cap="manual-edit" data-tip="Editar y ejecutar"><span class="btn-icon" data-icon="edit" aria-hidden="true"></span><span>Editar</span></button>
      <button class="copy-query" hidden data-cap="copy-query" data-tip="Copiar la consulta"><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>Copiar</span></button>
      <button class="pin" aria-pressed="false" data-cap="pin" data-tip="Fijar arriba: evidencia clave del caso (el agente lo ve)"><span class="btn-icon" data-icon="pin" aria-hidden="true"></span><span>Fijar</span></button>
    </div>
  </div>
  <h2 class="purpose"></h2>
  <div class="meta-line"><span class="status"></span><span class="meta"></span><time></time><button class="ghost toggle-emails" hidden aria-pressed="false">Mostrar correos</button></div>
  <div class="runs" hidden></div>
  <div class="approval" hidden>
    <p class="approval-reason"></p>
    <div class="approval-actions">
      <button class="approve" data-cap="approve">Aprobar y correr</button>
      <button class="deny" data-cap="deny">Rechazar</button>
      <span class="countdown"></span>
    </div>
  </div>
  <div class="error" hidden></div>
  <div class="run-diff" hidden data-cap="manual-compare"></div>
  <div class="insp-tabs" role="tablist" data-cap="query-detail">
    <button role="tab" data-tab="result" aria-selected="true">Resultado</button>
    <button role="tab" data-tab="query" aria-selected="false">Consulta</button>
    <button role="tab" data-tab="params" aria-selected="false">Parámetros</button>
    <button role="tab" data-tab="json" aria-selected="false">JSON</button>
  </div>
  <div class="tab-panel" data-panel="result">
    <div class="result" hidden><div class="tables"></div></div>
    <div class="query-box"><span class="box-label">Consulta</span><pre class="query-text"></pre></div>
  </div>
  <div class="tab-panel" data-panel="query" hidden>
    <pre class="query-full"></pre>
    <p class="box-label progress-label">Avance</p>
    <ul class="progress"></ul>
  </div>
  <div class="tab-panel params" data-panel="params" hidden><pre></pre></div>
  <div class="tab-panel" data-panel="json" hidden><pre class="json">Todavía sin resultado.</pre></div>
</li>`;

function queryCard(ev, p) {
  const el = document.createElement("template");
  el.innerHTML = QUERY_CARD;
  return finishQueryCard(el.content.firstElementChild, ev, p);
}

function finishQueryCard(el, ev, p) {
  fillIcons(el);
  wireResult(el);
  const svc = svcOf(p.tool);
  el.dataset.key = ev.query_id;
  el.dataset.kind = svc || "other";
  if (svc) {
    el.classList.add(`svc-${svc}`);
    $(".svc-icon", el).innerHTML = ICONS[svc];
    $(".svc-icon", el).dataset.tip = SERVICES[svc];
  }
  $(".tool", el).textContent = p.tool;
  const env = p.params?.env;
  if (env && env !== "default") {  // «default»: una fuente sin `environment`, no dice nada
    const pill = $(".env-pill", el);
    pill.hidden = false;
    pill.textContent = env.toUpperCase();
    pill.dataset.tone = envTone(env);
    pill.dataset.tip = `Entorno ${env}`;
  }
  $(".purpose", el).textContent = p.purpose || "consulta";
  $("time", el).textContent = timeFmt.format(new Date(ev.ts));
  const text = p.query || p.params?.sql || p.params?.query;
  if (text) {
    const btn = $(".copy-query", el);
    btn.hidden = false;
    btn.addEventListener("click", async (e) => {
      const button = e.currentTarget;
      await navigator.clipboard.writeText(emailDisplay(el, text));
      flash(button, "Copiada");
    });
  }
  return el;
}

function wireResult(el) {
  $(".toggle-emails", el).addEventListener("click", () => {
    el.dataset.emailsVisible = String(el.dataset.emailsVisible !== "true");
    refreshEmailVisibility(el);
  });
  el.querySelectorAll(".insp-tabs button").forEach((btn) =>
    btn.addEventListener("click", () => {
      el.querySelectorAll(".insp-tabs button").forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
      el.querySelectorAll(".tab-panel").forEach((panel) => (panel.hidden = panel.dataset.panel !== btn.dataset.tab));
      if (btn.dataset.tab === "query") {
        $(".query-full", el).textContent = $(".query-text", el).textContent || "Sin texto de consulta: mira los parámetros.";
        $(".progress-label", el).hidden = !$(".progress", el).childElementCount;
        refreshEmailVisibility(el);
      }
    })
  );
}

function addProgress(el, ts, message) {
  const li = document.createElement("li");
  li.textContent = `${timeFmt.format(new Date(ts))} · ${message}`;
  $(".progress", el).append(li);
}

function setStatus(el, cls, label) {
  el.dataset.status = cls;
  const s = $(".status", el);
  s.className = `status ${cls}`;
  s.textContent = label;
}

// El color de la etiqueta del entorno (va después del ícono del servicio): prod (y prod-archive, production…) en rojo, para que se note; los nombres
// conocidos con su color y cualquier otro, siempre el mismo de una paleta fija.
const ENV_TONES = ["note", "ok"];  // sin azul ni naranja (MySQL y CloudWatch) ni rosa (se confunde con prod)
function envTone(env) {
  const name = env.toLowerCase();
  if (/^(prod|prd|production|live)\b/.test(name)) return "prod";
  if (/^(qa|test|testing|uat)\b/.test(name)) return "qa";
  if (/^(staging|stage|stg|preprod|pre)\b/.test(name)) return "staging";
  if (/^(dev|develop|development|local|lab|sandbox)\b/.test(name)) return "dev";
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return ENV_TONES[h % ENV_TONES.length];
}

function metaText(p) {
  const parts = [`${p.rows} filas`, `${p.duration_ms} ms`];
  if (p.meta?.cost_usd != null) parts.push(`$${Number(p.meta.cost_usd).toFixed(4)}`);
  else if (p.meta?.estimated_cost_usd != null) parts.push(`estimado $${Number(p.meta.estimated_cost_usd).toFixed(4)}`);
  if (p.meta?.total_hits != null) parts.push(`${p.meta.total_hits} hits totales`);
  if (p.meta?.truncated) parts.push("truncado");
  return parts.join(" · ");
}
