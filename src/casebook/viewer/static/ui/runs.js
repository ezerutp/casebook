// Componente compartido: las ejecuciones de una consulta repetida (quién, cuándo, cuántas filas y la diferencia con
// la primera) y la comparación de una consulta con la de origen (qué filas son nuevas y cuáles ya no están).

function deltaText(rows, base) {
  if (rows == null || base == null) return "";
  const d = rows - base;
  return d === 0 ? "=" : d > 0 ? `+${d}` : `−${-d}`;
}

const runsView = {
  // chips(box, {ids, owner, query, pick}): ids en orden (la original primero), owner la consulta de esta tarjeta,
  // query(id) su modelo (core/model.js), pick(id) va a otra ejecución.
  chips(box, { ids, owner, query, pick }) {
    const base = query(ids[0]);
    box.hidden = false;
    const label = document.createElement("span");
    label.className = "runs-label";
    label.textContent = "Ejecuciones";
    box.replaceChildren(label, ...ids.map((id, i) => {
      const c = query(id);
      const chip = document.createElement("button");
      chip.className = `run-chip ${c.status}`;
      chip.setAttribute("aria-current", String(id === owner));
      const who = c.origin === "manual" ? "tú" : "agente";
      const result = c.status === "running" ? "corriendo" : c.status === "failed" ? "error" : `${c.rows} filas`;
      const delta = i && c.status === "ok" && base.status === "ok" ? deltaText(c.rows, base.rows) : "";
      chip.innerHTML = `<b></b><span class="run-meta"></span>${delta ? '<span class="run-delta"></span>' : ""}`;
      chip.children[0].textContent = String(i + 1);
      chip.children[1].textContent = `${who} · ${hourFmt.format(new Date(c.ts))} · ${result}`;
      if (delta) {
        chip.children[2].textContent = delta;
        chip.children[2].dataset.sign = delta === "=" ? "0" : delta[0] === "+" ? "up" : "down";
      }
      chip.dataset.tip = id === owner ? "Esta ejecución" : "Ir a esta ejecución";
      chip.addEventListener("click", () => id !== owner && pick(id));
      return chip;
    }));
  },

  // diff(box, {a, b, parentId, queryEl}): a (la de origen) y b (esta) son {columns, rows}. La clave de fila es _id
  // (OpenSearch), id (MySQL) o @ptr (CloudWatch) si están en las dos; si no, la fila entera. queryEl es la tarjeta
  // (decide si se ven los correos de las tablas de diferencias).
  diff(box, { a, b, parentId, queryEl }) {
    const short = `#${parentId.slice(0, 6)}`;
    box.hidden = false;
    // Un solo número (un conteo): «7 → 9».
    if (a.rows.length === 1 && b.rows.length === 1 && a.columns.length === 1 && b.columns.length === 1 &&
        isNumeric(a.rows[0][0]) && isNumeric(b.rows[0][0])) {
      const d = Number(b.rows[0][0]) - Number(a.rows[0][0]);
      box.innerHTML = `<span class="diff-title"></span>`;
      box.firstChild.textContent = d ? `${a.rows[0][0]} → ${b.rows[0][0]} (${d > 0 ? "+" : "−"}${Math.abs(d)}) respecto de ${short}`
        : `Mismo valor que ${short}: ${b.rows[0][0]}`;
      box.dataset.changed = d ? "1" : "0";
      return;
    }
    const keyCol = ["_id", "id", "@ptr"].find((k) => a.columns.includes(k) && b.columns.includes(k));
    const keyOf = (data) => {
      const i = keyCol ? data.columns.indexOf(keyCol) : -1;
      return (r) => (i >= 0 ? String(r[i]) : JSON.stringify(r));
    };
    const ka = keyOf(a), kb = keyOf(b);
    const before = new Map(a.rows.map((r) => [ka(r), r]));
    const after = new Map(b.rows.map((r) => [kb(r), r]));
    const added = b.rows.filter((r) => !before.has(kb(r)));
    const removed = a.rows.filter((r) => !after.has(ka(r)));
    const same = b.rows.length - added.length;
    box.dataset.changed = added.length || removed.length ? "1" : "0";
    if (!added.length && !removed.length) {
      box.innerHTML = `<span class="diff-title"></span>`;
      box.firstChild.textContent = `Mismas filas que ${short} (${same})` + (keyCol ? ` · comparadas por ${keyCol}` : "");
      return;
    }
    box.innerHTML = `<span class="diff-title"></span><span class="diff-counts"><b class="diff-add"></b> · <b class="diff-del"></b> · <span class="diff-same"></span></span>
      <button class="ghost diff-show" aria-expanded="false">Ver diferencias</button><div class="diff-tables" hidden></div>`;
    $(".diff-title", box).textContent = `Comparada con ${short}` + (keyCol ? ` por ${keyCol}` : "") + ":";
    $(".diff-add", box).textContent = `+${added.length} nuevas`;
    $(".diff-del", box).textContent = `−${removed.length} ya no están`;
    $(".diff-same", box).textContent = `${same} iguales`;
    const tables = $(".diff-tables", box);
    const btn = $(".diff-show", box);
    btn.addEventListener("click", () => {
      const open = tables.hidden;
      tables.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
      btn.textContent = open ? "Ocultar diferencias" : "Ver diferencias";
      if (open && !tables.childElementCount) {
        if (added.length) tables.append(tableBlock({ name: "Nuevas", columns: b.columns, rows: added }, queryEl));
        if (removed.length) tables.append(tableBlock({ name: `Ya no están (estaban en ${short})`, columns: a.columns, rows: removed }, queryEl));
        refreshEmailVisibility(queryEl);  // las tablas se agregan después de dibujarse: también ocultan correos
      }
    });
  },
};
