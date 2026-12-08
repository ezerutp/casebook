// Componente compartido: la tabla de resultados de una consulta (orden por columna, filtro, copiar CSV) y los
// correos ocultos hasta pedirlos. Sin disposición: la usan todas las plantillas dentro de su detalle de consulta.
// La tarjeta (queryEl) es la que decide si los correos se ven (data-emails-visible) y tiene el botón que los alterna.

// La ocultación es visual: los originales se conservan en el historial y para el agente.
const emailText = new WeakMap();
function emailDisplay(el, text) {
  return el.dataset.emailsVisible === "true" ? text : maskEmails(text);
}
function refreshEmailVisibility(el) {
  const button = $(".toggle-emails", el);
  if (!button) return;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node, hasEmails = false;
  while ((node = walker.nextNode())) {
    if (node.parentElement.closest("button")) continue;
    const previous = emailText.get(node);
    const raw = previous && node.nodeValue === previous.shown ? previous.raw : node.nodeValue;
    const shown = emailDisplay(el, raw);
    if (maskEmails(raw) !== raw) hasEmails = true;
    emailText.set(node, { raw, shown });
    if (node.nodeValue !== shown) node.nodeValue = shown;
  }
  button.hidden = !hasEmails;
  const visible = el.dataset.emailsVisible === "true";
  button.textContent = visible ? "Ocultar correos" : "Mostrar correos";
  button.setAttribute("aria-pressed", String(visible));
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

function renderResult(el, data) {
  $(".result", el).hidden = false;
  const tables = [{ name: data.tables?.length ? "resultado" : "", columns: data.columns, rows: data.rows }, ...(data.tables || [])];
  const raw = data.raw ?? data.rows.map((r) => Object.fromEntries(data.columns.map((c, i) => [c, r[i]])));
  $(".json", el).textContent = JSON.stringify(raw, null, 2);
  $(".tables", el).replaceChildren(...tables.filter((t) => t.columns.length).map((table) => tableBlock(table, el)));
}

function tableBlock({ name, columns, rows }, queryEl) {
  const block = document.createElement("section");
  block.className = "table-block";
  block.innerHTML = `<div class="result-bar"><h3 class="table-name"></h3><span class="table-count"></span>
      <input type="search" class="filter" placeholder="Filtrar filas"><button class="copy-csv">Copiar CSV</button></div>
    <div class="table-wrap"><table><thead></thead><tbody></tbody></table></div>`;
  $(".table-name", block).textContent = name;
  $(".table-count", block).textContent = name ? `${rows.length} filas` : "";

  const numeric = columns.map((_, i) => rows.length > 0 && rows.every((r) => r[i] == null || isNumeric(r[i])));
  const view = { sortCol: null, dir: 1, filter: "" };

  const thead = $("thead", block);
  const tr = document.createElement("tr");
  columns.forEach((c, i) => {
    const th = document.createElement("th");
    th.textContent = c;
    th.addEventListener("click", () => {
      view.dir = view.sortCol === i ? -view.dir : 1;
      view.sortCol = i;
      thead.querySelectorAll("th").forEach((h) => h.removeAttribute("data-sort"));
      th.dataset.sort = view.dir === 1 ? "asc" : "desc";
      draw();
    });
    tr.append(th);
  });
  thead.replaceChildren(tr);

  $(".filter", block).addEventListener("input", (e) => {
    view.filter = e.target.value.toLowerCase();
    draw();
  });
  $(".copy-csv", block).addEventListener("click", async (e) => {
    const button = e.currentTarget;
    await navigator.clipboard.writeText(emailDisplay(queryEl, toCsv(columns, visibleRows())));
    flash(button, "Copiado");
  });

  function visibleRows() {
    let out = rows;
    if (view.filter) out = out.filter((r) => r.some((v) => cell(v).toLowerCase().includes(view.filter)));
    if (view.sortCol != null) {
      const i = view.sortCol;
      out = [...out].sort((a, b) => compare(a[i], b[i]) * view.dir);
    }
    return out;
  }

  function draw() {
    $("tbody", block).replaceChildren(
      ...visibleRows().map((r) => {
        const row = document.createElement("tr");
        r.forEach((v, i) => {
          const td = document.createElement("td");
          td.textContent = cell(v);
          td.dataset.col = columns[i];
          if (numeric[i]) td.className = "num";
          row.append(td);
        });
        return row;
      })
    );
    refreshEmailVisibility(queryEl);
  }
  draw();
  return block;
}

// Cambia el texto del botón un momento (respeta el ícono si lo tiene).
function flash(btn, text) {
  const label = btn.querySelector("span:last-child") || btn;
  const original = label.textContent;
  label.textContent = text;
  setTimeout(() => (label.textContent = original), 1200);
}

function cell(v) {
  if (v == null) return "";
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}

// CloudWatch devuelve los números como texto ("51877").
function isNumeric(v) {
  return typeof v === "number" || (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v));
}

function compare(a, b) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  if (isNumeric(a) && isNumeric(b)) return Number(a) - Number(b);
  return cell(a).localeCompare(cell(b), undefined, { numeric: true });
}

function toCsv(columns, rows) {
  const q = (v) => {
    const s = cell(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return [columns.map(q).join(","), ...rows.map((r) => r.map(q).join(","))].join("\n");
}
