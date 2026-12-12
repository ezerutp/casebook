// Núcleo: el modelo de la sesión abierta, dato puro. model.apply(session, evento) lo actualiza y dice qué cambió;
// no toca el DOM. La interfaz (hoy la de Consola, en app.js) dibuja a partir de esto y guarda sus elementos aparte.

const model = (() => {
  const SERVICES = { os: "OpenSearch", cw: "CloudWatch", db: "MySQL" };
  const svcOf = (tool) => ({ os_: "os", cw_: "cw", db_: "db" })[tool?.slice(0, 3)] || null;
  const emptyStats = () =>
    Object.fromEntries(Object.keys(SERVICES).map((k) => [k, { total: 0, running: 0, error: 0, rejected: 0, cost: 0 }]));

  // De dónde leyó una consulta: índice, log group o tablas. Para db_select se sacan las tablas del SQL.
  // La consulta trae params.env: va en el nombre (salvo «default», el de una fuente sin `environment`), así `lead`
  // de prod y `lead` de qa no se suman como si fueran la misma tabla.
  function sourcesOf(p) {
    const svc = svcOf(p.tool);
    const params = p.params || {};
    const where = (name) => (svc !== "os" && params.env && params.env !== "default" ? `${name} (${params.env})` : name);
    if (svc === "os" && params.index) return [{ svc, name: params.index }];
    if (svc === "cw" && params.log_group) return [{ svc, name: where(params.log_group) }];
    if (p.tool === "db_describe" && params.table) return [{ svc, name: where(params.table) }];
    if (p.tool === "db_select") {
      const sql = p.query || params.sql || "";
      const names = new Set([...sql.matchAll(/\b(?:from|join)\s+`?([\w$.]+)`?/gi)].map((m) => m[1]));
      return [...names].map((name) => ({ svc, name: where(name) }));
    }
    return [];
  }

  function create(id = null) {
    return {
      id,
      lastEventId: 0,   // último evento aplicado
      lastTs: null,     // hora del último evento
      queries: new Map(), // query_id -> consulta (ver query())
      rejected: new Map(), // query_id -> consulta bloqueada antes de ejecutarse
      notes: [],        // {key, text}: notas de Claude y conclusiones de análisis de Slack, en orden
      drafts: new Map(), // card -> {key, card, versions: [evento], text}
      draft: null,      // el borrador más nuevo
      stats: emptyStats(), // llamadas por servicio
      waiting: 0,       // consultas esperando aprobación
      sources: new Map(), // "svc|nombre" -> {svc, name, total, errors}
      runs: new Map(),  // query_id original -> [query_id de sus repeticiones], en orden
      pinned: new Set(),
      manual: [],       // consultas del ingeniero, en orden
      loop: null,
    };
  }

  function query(ev, p) {
    const svc = svcOf(p.tool);
    const manual = p.origin === "manual";
    return {
      id: ev.query_id,
      p,                // el payload de query.started tal cual
      tool: p.tool,
      svc,
      env: p.params?.env && p.params.env !== "default" ? p.params.env : null,
      purpose: p.purpose || null,
      ts: ev.ts,
      status: "running", // running, waiting, ok, failed
      rows: null,
      ms: null,
      cost: 0,
      result: null,
      error: null,
      knowledge: null,
      progress: [],     // {ts, message}
      approval: null,   // {reason, timeout_s, ts} mientras espera
      decision: null,   // approved, denied, cancel_requested
      cancellable: !!p.cancellable,
      origin: manual ? "manual" : "agent",
      runMode: manual ? p.run_mode || null : null,
      parent: manual ? p.parent_query_id || null : null,
      // Las repeticiones se agrupan bajo la original (las ediciones son otra consulta: solo la enlazan).
      root: manual && p.run_mode === "repeat" && p.parent_query_id ? p.parent_query_id : null,
      hasManual: false, // salió de ella una consulta tuya
      sources: sourcesOf(p),
    };
  }

  function addSources(s, list) {
    for (const src of list) {
      const key = `${src.svc}|${src.name}`;
      const entry = s.sources.get(key) || { ...src, total: 0, errors: 0 };
      entry.total += 1;
      s.sources.set(key, entry);
    }
  }

  function markSourceErrors(s, list) {
    for (const src of list) {
      const entry = s.sources.get(`${src.svc}|${src.name}`);
      if (entry) entry.errors += 1;
    }
  }

  function bump(s, svc, delta) {
    if (!svc) return;
    const st = s.stats[svc];
    for (const [k, v] of Object.entries(delta)) st[k] += v;
  }

  function clearApproval(s, q) {
    if (q.status === "waiting") s.waiting -= 1;
    q.approval = null;
  }

  // Aplica un evento. Devuelve null si no es de esta sesión o ya se aplicó; si no, {summary} (si cambió algo del
  // resumen: notas, borrador, fuentes, errores).
  function apply(s, ev) {
    if (ev.session_id !== s.id || ev.id <= s.lastEventId) return null;
    s.lastEventId = ev.id;
    s.lastTs = ev.ts;
    const p = ev.payload || {};
    const q = ev.query_id ? s.queries.get(ev.query_id) : null;
    let summary = false;

    switch (ev.type) {
      case "loop.updated":
        s.loop = p.loop;
        break;
      case "note":
        s.notes.push({ key: `e${ev.id}`, text: p.text });
        summary = true;
        break;
      case "slack":
        // El análisis es la conclusión de la sesión, como una nota de Claude.
        if (p.kind === "analysis") {
          const r = p.result || {};
          s.notes.push({ key: `e${ev.id}`, text: [p.outcome_label, r.summary].filter(Boolean).join(" · ") || p.text });
          summary = true;
        }
        break;
      case "draft": {
        const card = p.card.trim().toUpperCase();
        let draft = s.drafts.get(card);
        if (!draft) {
          draft = { key: `e${ev.id}`, card, versions: [], text: "" };
          s.drafts.set(card, draft);
        }
        draft.versions.push(ev);
        draft.text = p.text;
        s.draft = draft;
        summary = true;
        break;
      }
      case "query.started": {
        const nq = query(ev, p);
        s.queries.set(ev.query_id, nq);
        addSources(s, nq.sources);
        bump(s, nq.svc, { total: 1, running: 1 });
        if (nq.origin === "manual") {
          s.manual.push(nq.id);
          const parent = nq.parent && s.queries.get(nq.parent);
          if (parent) parent.hasManual = true;
        }
        if (nq.root) {
          if (!s.runs.has(nq.root)) s.runs.set(nq.root, []);
          s.runs.get(nq.root).push(nq.id);
        }
        summary = true;
        break;
      }
      case "query.progress":
        if (q) q.progress.push({ ts: ev.ts, message: p.message });
        break;
      case "query.approval_requested":
        if (!q) break;
        if (q.status !== "waiting") s.waiting += 1;
        q.status = "waiting";
        q.approval = { reason: p.reason, timeout_s: p.timeout_s, ts: ev.ts };
        break;
      case "query.approved":
      case "query.denied":
        if (!q) break;
        clearApproval(s, q);
        q.status = "running";
        q.decision = ev.type === "query.approved" ? "approved" : "denied";
        q.progress.push({ ts: ev.ts, message: q.decision === "approved" ? "aprobada en el visor" : "rechazada en el visor" });
        break;
      case "query.cancel_requested":
        if (q) q.decision = "cancel_requested";
        break;
      case "query.rejected": {
        const rq = { ...query(ev, p), status: "rejected", error: p.reason };
        rq.sources = sourcesOf({ ...p, query: p.params?.sql });
        s.rejected.set(ev.query_id, rq);
        bump(s, rq.svc, { total: 1, rejected: 1 });
        addSources(s, rq.sources);
        markSourceErrors(s, rq.sources);
        summary = true;
        break;
      }
      case "query.pinned":
        s.pinned.add(ev.query_id);
        break;
      case "query.unpinned":
        s.pinned.delete(ev.query_id);
        break;
      case "query.finished":
        if (!q) break;
        clearApproval(s, q);
        bump(s, q.svc, { running: -1, cost: Number(p.meta?.cost_usd || 0) });
        Object.assign(q, { status: "ok", ms: p.duration_ms, rows: p.rows, cost: Number(p.meta?.cost_usd || 0),
                           result: p.result, meta: p.meta || {}, knowledge: p.knowledge || null });
        break;
      case "query.failed":
        if (!q) break;
        clearApproval(s, q);
        bump(s, q.svc, { running: -1, error: 1 });
        Object.assign(q, { status: "failed", ms: p.duration_ms, error: p.error, knowledge: p.knowledge || null });
        markSourceErrors(s, q.sources);
        summary = true;
        break;
    }
    return { summary };
  }

  // --- selectores ----------------------------------------------------------------------------------------------

  // La conclusión de la sesión: la nota más nueva de session_finish («Conclusión…») o el borrador más nuevo, el que
  // sea más reciente; si no hay ninguno, la última nota.
  function conclusion(s) {
    const FINISH = /^Conclusi[oó]n( provisional)?[ \t]*\n/;
    const fin = s.notes.filter((n) => FINISH.test(n.text)).at(-1) || null;
    const draft = s.draft;
    const keyId = (k) => Number(String(k).replace(/^e/, "")) || 0;
    if (fin && (!draft || keyId(fin.key) > (draft.versions.at(-1)?.id || 0))) {
      const provisional = FINISH.exec(fin.text)[1] != null;
      return { key: fin.key, kind: provisional ? "provisional" : "final", text: fin.text.replace(FINISH, "").trim() };
    }
    if (draft) return { key: draft.key, kind: `borrador para ${draft.card}`, text: draft.text };
    const note = s.notes.at(-1);
    return note ? { key: note.key, kind: "última nota", text: note.text } : null;
  }

  const totals = (s) => {
    const all = Object.values(s.stats);
    return {
      total: all.reduce((n, st) => n + st.total, 0),
      running: all.reduce((n, st) => n + st.running, 0),
      bad: all.reduce((n, st) => n + st.error + st.rejected, 0),
    };
  };

  return { SERVICES, svcOf, emptyStats, sourcesOf, create, apply, conclusion, totals };
})();
