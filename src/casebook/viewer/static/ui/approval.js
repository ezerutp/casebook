// Componente compartido: el panel «Aprobar y correr / Rechazar» de una consulta que espera aprobación, con la cuenta
// regresiva hasta que se rechaza sola. decide(approve) hace el pedido y devuelve la Response; si falla, los botones
// vuelven a habilitarse. show() devuelve el reloj de la cuenta regresiva, para pasárselo a hide().

const approvalPanel = {
  show(panel, { reason, ts, timeoutS, decide }) {
    panel.hidden = false;
    $(".approval-reason", panel).textContent = reason;
    const buttons = [$(".approve", panel), $(".deny", panel)];
    buttons.forEach((btn) => {
      btn.disabled = false;
      btn.onclick = async () => {
        buttons.forEach((b) => (b.disabled = true));
        const r = await decide(btn.classList.contains("approve"));
        if (!r.ok) buttons.forEach((b) => (b.disabled = false));
      };
    });
    const deadline = new Date(ts).getTime() + timeoutS * 1000;
    let timer = null;
    const tick = () => {
      const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      $(".countdown", panel).textContent = left ? `se rechaza sola en ${left} s` : "plazo vencido";
      if (!left) clearInterval(timer);
    };
    timer = setInterval(tick, 1000);
    tick();
    return timer;
  },
  hide(panel, timer) {
    clearInterval(timer);
    panel.hidden = true;
  },
};
