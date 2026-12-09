// Componente compartido: las tarjetas de la sesión abierta. Por cada evento ya aplicado al modelo (core/model.js)
// arma o actualiza su tarjeta: consultas (con aprobación, cancelar, ejecuciones, comparación, fijar, repetir y
// editar), notas, borradores, Slack y conexiones. La plantilla decide dónde va cada tarjeta y cómo se ve.
//
// sessionCards.use(host) al montar la plantilla, con:
//   add(el, ev, live)  pone una tarjeta nueva (ya trae data-key, data-kind y data-at)
//   focus(key)         ir a una tarjeta (la consulta de la que salió otra, una ejecución, la recién lanzada)
//   cite(id)           abrir la consulta que cita una nota (en Consola, el modal compartido)
//   health(h)          un estado de conexiones nuevo, en vivo: {ts, checks}
// sessionCards.apply(ev, live) devuelve las tarjetas que tocó, para que la plantilla actualice lo suyo (filas,
// contadores). loop.updated y slack.progress no son tarjetas: los dibuja la plantilla.

const NOTE_CARD = `<li class="card note">
  <div class="card-head">
    <span class="svc-icon" aria-hidden="true"></span>
    <span class="purpose">Nota de Claude</span>
    <time></time>
  </div>
  <p class="note-text"></p>
</li>`;

const DRAFT_CARD = `<li class="card draft">
  <div class="card-head">
    <span class="svc-icon" aria-hidden="true"></span>
    <span class="purpose">Borrador para <span class="draft-card"></span></span>
    <span class="meta">no publicado</span>
    <button class="draft-history" hidden data-cap="draft-history" aria-haspopup="dialog">Editado</button>
    <button class="copy-draft" data-target="jira" data-tip="Copiar con formato para pegar en un comentario de Jira"><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>Jira</span></button>
    <button class="copy-draft" data-target="slack" data-tip="Copiar con formato para pegar en Slack"><span class="btn-icon" data-icon="copy" aria-hidden="true"></span><span>Slack</span></button>
    <time></time>
  </div>
  <p class="note-text"></p>
</li>`;

function cardFrom(markup) {
  const t = document.createElement("template");
  t.innerHTML = markup;
  return t.content.firstElementChild;
}

const sessionCards = (() => {
  const cards = new Map();  // query_id -> {el, timer}: la tarjeta de cada consulta
  const drafts = new Map(); // card -> tarjeta del borrador
  let host = { add() {}, focus() {}, cite() {}, health() {} };
  const sess = () => store.state.session;

  const REPEATABLE = new Set(["os_search", "os_count", "db_select", "cw_query"]);
  const RUN_LABEL = { repeat: "repetida", edit: "editada", new: "nueva" };
  const RUN_ICON = { repeat: "refresh", edit: "edit", new: "plus" };

  const self = {
    cards,
    drafts,
    focusNext: null, // la consulta manual recién lanzada: se enfoca al llegar su tarjeta
    use(h) {
      host = { ...host, ...h };
    },
    has: (qid) => cards.has(qid),
    get: (qid) => cards.get(qid),
    reset() {
      cards.forEach((card) => clearInterval(card.timer));
      cards.clear();
      drafts.clear();
      self.focusNext = null;
    },
    apply,
    linkQueries,
    // Terminó de cargar la sesión: las ejecuciones de cada consulta repetida, con todas sus tarjetas ya armadas.
    loaded() {
      sess().runs.forEach((_, root) => renderRuns(root));
    },
    // Ir a la consulta recién lanzada (desde el editor o al repetir): ya, o cuando llegue su tarjeta.
    focusWhenReady(qid) {
      if (cards.has(qid)) host.focus(qid);
      else self.focusNext = qid;
    },
  };

  function apply(ev, live) {
    const s = sess();
    const touched = new Set();
    const add = (el) => {
      el.dataset.at ||= timeFmt.format(new Date(ev.ts));
      host.add(el, ev, live);
      touched.add(el);
    };
    const p = ev.payload;
    const card = ev.query_id ? cards.get(ev.query_id) : null;

    switch (ev.type) {
      case "note": {
        const el = cardFrom(NOTE_CARD);
        el.dataset.key = `e${ev.id}`;
        el.dataset.kind = "note";
        $(".svc-icon", el).innerHTML = ICONS.note;
        $("time", el).textContent = timeFmt.format(new Date(ev.ts));
        linkQueries($(".note-text", el), p.text);
        add(el);
        break;
      }
      case "slack":
        add(slackCard(ev, p, { linkQueries }));
        break;
      case "health": {
        const el = document.createElement("li");
        const failing = p.checks.filter((c) => c.status === "fail").length;
        el.className = `card health${failing ? " has-fail" : ""}`;
        el.dataset.key = `e${ev.id}`;
        el.dataset.kind = "health";
        el.innerHTML = `<div class="card-head"><span class="svc-icon" aria-hidden="true">${ICONS.health}</span>
          <span class="purpose"></span><time></time></div><ul class="checks"></ul>`;
        $(".purpose", el).textContent = failing
          ? `Estado de conexiones: ${failing} con problemas`
          : "Estado de conexiones: todo listo";
        $("time", el).textContent = timeFmt.format(new Date(ev.ts));
        const marks = { ok: "✓", warn: "!", fail: "✗" };
        $(".checks", el).replaceChildren(...p.checks.map((c) => {
          const li = document.createElement("li");
          li.className = `check ${c.status}`;
          li.innerHTML = `<span class="mark"></span><span class="name"></span><span class="detail"></span>`;
          $(".mark", li).textContent = marks[c.status] || "?";
          $(".name", li).textContent = c.name;
          $(".detail", li).textContent = c.detail;
          return li;
        }));
        if (live) host.health({ ts: ev.ts, checks: p.checks });
        add(el);
        break;
      }
      case "draft": {
        const draft = s.drafts.get(p.card.trim().toUpperCase());
        let el = drafts.get(draft.card);
        if (!el) {
          el = cardFrom(DRAFT_CARD);
          el.dataset.key = draft.key;
          el.dataset.kind = "note";
          fillIcons(el);
          $(".svc-icon", el).innerHTML = ICONS.draft;
          $(".draft-card", el).textContent = draft.card;
          drafts.set(draft.card, el);
          el.querySelectorAll(".copy-draft").forEach((button) =>
            button.addEventListener("click", (e) => copyDraft(e.currentTarget, draft.text))
          );
          $(".draft-history", el).addEventListener("click", () => openDraftHistory(draft));
          add(el);
        }
        touched.add(el);
        $("time", el).textContent = timeFmt.format(new Date(ev.ts));
        $(".note-text", el).textContent = draft.text;
        const history = $(".draft-history", el);
        const versions = draft.versions.length;
        history.hidden = versions < 2;
        history.textContent = `Editado · ${versions} versiones`;
        history.setAttribute("aria-label", `Ver historial de ${draft.card}: ${versions} versiones`);
        if (draftHistory.open && draftHistory.dataset.card === draft.card) renderDraftHistory(draft);
        break;
      }
      case "query.started": {
        const el = queryCard(ev, p);
        $(".query-text", el).textContent = p.query || "";
        $(".query-box", el).hidden = !p.query;
        $(".params pre", el).textContent = JSON.stringify(p.params, null, 2);
        setStatus(el, "running", "corriendo");
        if (p.cancellable) {
          const btn = $(".cancel", el);
          btn.hidden = false;
          btn.addEventListener("click", async () => {
            btn.disabled = true;
            const r = await actions.cancel(ev.query_id);
            if (!r.ok) btn.disabled = false;
          });
        }
        cards.set(ev.query_id, { el, timer: null });
        setupRuns(ev.query_id);
        add(el);
        if (self.focusNext === ev.query_id) {
          self.focusNext = null;
          if (live) requestAnimationFrame(() => host.focus(ev.query_id));
        }
        break;
      }
      case "query.progress":
        if (card) addProgress(card.el, ev.ts, p.message);
        break;
      case "query.approval_requested":
        if (!card) break;
        setStatus(card.el, "waiting", "esperando aprobación");
        showApproval(card, ev);
        break;
      case "query.approved":
      case "query.denied": {
        if (!card) break;
        hideApproval(card);
        const approved = ev.type === "query.approved";
        setStatus(card.el, "running", approved ? "corriendo" : "rechazando…");
        addProgress(card.el, ev.ts, approved ? "aprobada en el visor" : "rechazada en el visor");
        break;
      }
      case "query.rejected": {
        const el = queryCard(ev, p);
        $(".query-text", el).textContent = p.params?.sql || p.params?.query || "";
        $(".query-box", el).hidden = !$(".query-text", el).textContent;
        $(".params pre", el).textContent = JSON.stringify(p.params, null, 2);
        setStatus(el, "rejected", "rechazada");
        $(".meta", el).textContent = "bloqueada antes de ejecutarse";
        el.dataset.error = "1";
        const err = $(".error", el);
        err.hidden = false;
        err.textContent = p.reason;
        add(el);
        break;
      }
      case "query.pinned":
      case "query.unpinned":
        if (card) paintPin(card);
        break;
      case "query.cancel_requested":
        if (!card) break;
        setStatus(card.el, "running", "cancelando…");
        $(".cancel", card.el).disabled = true;
        break;
      case "query.finished": {
        if (!card) break;
        hideApproval(card);
        $(".cancel", card.el).hidden = true;
        setStatus(card.el, "ok", "ok");
        $(".meta", card.el).textContent = metaText(p);
        renderKnowledgeLinks(card.el, p.knowledge);
        renderResult(card.el, p.result);
        settleRun(ev.query_id);
        break;
      }
      case "query.failed": {
        if (!card) break;
        hideApproval(card);
        $(".cancel", card.el).hidden = true;
        setStatus(card.el, "failed", "error");
        $(".meta", card.el).textContent = `${p.duration_ms} ms`;
        card.el.dataset.error = "1";
        const err = $(".error", card.el);
        err.hidden = false;
        err.textContent = p.error;
        renderKnowledgeLinks(card.el, p.knowledge);
        settleRun(ev.query_id);
        break;
      }
    }

    if (card) {
      refreshEmailVisibility(card.el);
      touched.add(card.el);
    }
    return touched;
  }

  // --- consultas del ingeniero: repetir, editar y fijar desde la tarjeta ------------------------------------------

  function setupRuns(qid) {
    const q = sess().queries.get(qid);
    const card = cards.get(qid);
    const { el } = card;
    const p = q.p;
    el.dataset.origin = q.origin;
    if (q.origin === "manual") {
      const pill = $(".origin-pill", el);
      pill.hidden = false;
      pill.innerHTML = `<span class="btn-icon" aria-hidden="true">${ICONS[RUN_ICON[q.runMode]] || ICONS.user}</span><span></span>`;
      pill.lastChild.textContent = `Tú · ${RUN_LABEL[q.runMode] || "manual"}`;
      pill.dataset.tip = "La corriste tú desde el visor. El agente la ve como evidencia de la sesión.";
      if (q.parent) {
        const from = $(".run-from", el);
        from.hidden = false;
        from.textContent = `de #${q.parent.slice(0, 6)}`;
        from.dataset.tip = "Ir a la consulta de la que salió";
        from.addEventListener("click", () => host.focus(q.parent));
        const parent = cards.get(q.parent);
        if (parent) parent.el.dataset.hasManual = "1";
      }
    }
    if (q.root) renderRuns(q.root);

    const can = REPEATABLE.has(p.tool);
    el.querySelectorAll(".repeat").forEach((btn) => {
      btn.hidden = !can || (btn.dataset.window === "shift" && p.tool !== "cw_query");
      btn.addEventListener("click", () => repeatQuery(qid, btn.dataset.window, btn));
    });
    if (p.tool === "cw_query") $(".repeat[data-window='same']", el).dataset.tip = "Re-ejecutar con la misma ventana de tiempo";
    const edit = $(".edit-run", el);
    edit.hidden = !can;
    edit.addEventListener("click", () => casebook.ui.manualEditor?.openFrom(qid));
    $(".pin", el).addEventListener("click", (e) => togglePin(qid, e.currentTarget));
    paintPin(card);
  }

  // La consulta terminó (bien o con error): se puede repetir, y se actualizan sus ejecuciones y comparaciones.
  function settleRun(qid) {
    const s = sess();
    const q = s.queries.get(qid);
    cards.get(qid).el.querySelectorAll(".repeat").forEach((b) => (b.disabled = false));
    const root = q.root || (s.runs.has(qid) ? qid : null);
    if (root) renderRuns(root);
    compareWithParent(qid);
    s.runs.get(qid)?.forEach((id) => compareWithParent(id));
  }

  function paintPin(card) {
    const pinned = sess().pinned.has(card.el.dataset.key);
    card.el.dataset.pinned = pinned ? "1" : "";
    const btn = $(".pin", card.el);
    btn.setAttribute("aria-pressed", String(pinned));
    $("span:last-child", btn).textContent = pinned ? "Fijada" : "Fijar";
  }

  // «Ejecuciones» en la original y en cada repetición (ui/runs.js).
  function renderRuns(root) {
    const s = sess();
    const ids = [root, ...(s.runs.get(root) || [])].filter((id) => cards.has(id) && s.queries.has(id));
    if (!s.queries.get(root) || ids.length < 2) return;
    for (const owner of ids) {
      runsView.chips($(".runs", cards.get(owner).el), { ids, owner, query: (id) => s.queries.get(id), pick: host.focus });
    }
  }

  // Contra la consulta de origen (repetida o editada): ui/runs.js.
  function compareWithParent(qid) {
    const s = sess();
    const q = s.queries.get(qid);
    const card = cards.get(qid);
    if (!q?.result || !q.parent || !card) return;
    const parent = s.queries.get(q.parent);
    if (!parent?.result) return;
    runsView.diff($(".run-diff", card.el), { a: parent.result, b: q.result, parentId: q.parent, queryEl: card.el });
  }

  async function repeatQuery(qid, windowMode, btn) {
    btn.disabled = true;
    const r = await actions.repeat(qid, windowMode);
    btn.disabled = false;
    if (!r.ok) return notice("No se pudo repetir", await errorText(r), "fail");
    self.focusWhenReady((await r.json()).query_id);
  }

  async function togglePin(qid, btn) {
    btn.disabled = true;
    const r = await actions.pin(qid, !sess().pinned.has(qid));
    btn.disabled = false;
    if (!r.ok) notice("No se pudo fijar", await errorText(r), "fail");
  }

  function showApproval(card, ev) {
    clearInterval(card.timer);
    card.timer = approvalPanel.show($(".approval", card.el), {
      reason: ev.payload.reason, ts: ev.ts, timeoutS: ev.payload.timeout_s,
      decide: (approve) => actions.approve(ev.query_id, approve),
    });
  }

  function hideApproval(card) {
    approvalPanel.hide($(".approval", card.el), card.timer);
  }

  // Los query_id que Claude cita en una nota se muestran como una pill (servicio, entorno, tool y hash corto) que
  // abre esa consulta (host.cite).
  function linkQueries(el, text) {
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(/\b(?:q\s+)?([0-9a-f]{12})\b/g)) {
      const id = m[1];
      const card = cards.get(id);
      const q = sess().queries.get(id);
      if (!card || !q) continue;
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = `query-ref${q.svc ? ` svc-${q.svc}` : ""}`;
      pill.dataset.tip = `${$(".purpose", card.el).textContent} · ${id}`;
      pill.innerHTML = `<span class="svc-icon" aria-hidden="true">${ICONS[q.svc] || ""}</span><span class="ref-tool"></span><span class="ref-id"></span>`;
      $(".ref-tool", pill).textContent = $(".tool", card.el).textContent;
      $(".ref-id", pill).textContent = id.slice(0, 7);
      // La etiqueta del entorno de la tarjeta (PROD, QA…): una nota que compara entornos tiene que decir de cuál es
      // cada dato.
      const env = $(".env-pill", card.el);
      if (env && !env.hidden) $(".svc-icon", pill).after(env.cloneNode(true));
      pill.addEventListener("click", () => host.cite(id));
      parts.push(text.slice(last, m.index), pill);
      last = m.index + m[0].length;
    }
    parts.push(text.slice(last));
    el.replaceChildren(...parts);
  }

  return self;
})();
