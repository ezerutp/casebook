// Núcleo: formatos de fecha, duración y texto, sin DOM de ninguna plantilla.

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" });
const hourFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

// "hace 3 min", "ayer 17:05", "10 oct"
function relTime(ts) {
  const d = new Date(ts);
  const secs = (Date.now() - d.getTime()) / 1000;
  if (secs < 60) return "recién";
  if (secs < 3600) return `hace ${Math.floor(secs / 60)} min`;
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return `hoy ${hourFmt.format(d)}`;
  if (d.toDateString() === yesterday.toDateString()) return `ayer ${hourFmt.format(d)}`;
  return dayFmt.format(d);
}

function duration(fromTs, toTs) {
  const s = Math.max(0, Math.round((new Date(toTs) - new Date(fromTs)) / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

// «18 s», «4 min», «2 h»: la duración en la cabecera, corta.
function shortDuration(fromTs, toTs) {
  const s = Math.max(0, Math.round((new Date(toTs) - new Date(fromTs)) / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
}

function esc(text) {
  const d = document.createElement("div");
  d.textContent = text;
  return d.innerHTML;
}

// Los correos se muestran ocultos hasta pedirlos (es visual: los originales quedan para el agente y el historial).
function maskEmails(text) {
  return text.replace(/\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, "$1***@$2");
}

// «412», «1.8k», «60k»: milisegundos cortos para la columna de la lista.
const msText = (ms) => (ms == null ? "" : ms >= 1000 ? `${(ms / 1000).toFixed(ms >= 10000 ? 0 : 1)}k` : String(ms));
