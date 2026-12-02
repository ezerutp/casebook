"""La salida en vivo de `casebook doctor`: un spinner con «3/7 título» mientras corren los requisitos y una línea por
sistema que se reescribe en su sitio (⠋ revisando el túnel… → ✓ túnel arriba · sesión vigente).

Sin terminal (un pipe, un log, los tests) no hay spinner ni códigos de escape: cada resultado sale como una línea
normal en cuanto se conoce.
"""

from __future__ import annotations

import os
import shutil
import sys
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import TextIO

from . import doctor
from .doctor import FAIL, INFO, OK, WARN, Check

FRAMES = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏"
MARKS = {OK: "✓", WARN: "!", FAIL: "✗", INFO: "○"}
COLORS = {OK: "32", WARN: "33", FAIL: "31", INFO: "36"}
NAME_WIDTH = 28


class Live:
    """Un bloque de líneas al final de la terminal que un hilo redibuja; lo de arriba ya quedó impreso."""

    def __init__(self, out: TextIO | None = None):
        self.out = out or sys.stdout
        self.tty = self.out.isatty() and os.environ.get("TERM") != "dumb"
        self.color = self.tty and not os.environ.get("NO_COLOR")
        self.lock = threading.RLock()
        self.lines: list[Callable[[str], str]] = []  # cada línea viva recibe el cuadro del spinner
        self.drawn = 0
        self.frame = 0
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    # --- formato ---
    def paint(self, code: str, text: str) -> str:
        return f"\x1b[{code}m{text}\x1b[0m" if self.color else text

    def mark(self, status: str) -> str:
        return self.paint(COLORS[status], MARKS[status])

    def spinner(self, frame: str) -> str:
        return self.paint("36", frame)

    # --- ciclo de vida ---
    def __enter__(self) -> Live:
        if self.tty:
            self.out.write("\x1b[?25l")  # sin cursor parpadeando sobre el spinner
            self._thread = threading.Thread(target=self._spin, daemon=True)
            self._thread.start()
        return self

    def __exit__(self, *exc) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join()
        with self.lock:
            if self.tty:
                self._clear()
                self.out.write("\x1b[?25h")
            self.out.flush()

    def _spin(self) -> None:
        while not self._stop.wait(0.08):
            with self.lock:
                self.frame += 1
                self._draw()

    # --- dibujo ---
    def _clear(self) -> None:
        if self.drawn:
            self.out.write(f"\x1b[{self.drawn}F\x1b[J")  # sube al inicio del bloque y borra hasta el final
            self.drawn = 0

    def _draw(self) -> None:
        if not self.tty:
            return
        width = max(20, shutil.get_terminal_size().columns - 1)
        frame = FRAMES[self.frame % len(FRAMES)]
        self._clear()
        for render in self.lines:
            # Recortadas al ancho: una línea que salta a la siguiente descuadra el «subir N líneas».
            self.out.write(_fit(render(frame), width, self.color) + "\n")
        self.drawn = len(self.lines)
        self.out.flush()

    def print(self, text: str) -> None:
        """Una línea definitiva encima del bloque vivo."""
        with self.lock:
            if self.tty:
                self._clear()
            self.out.write(text + "\n")
            self._draw()
            self.out.flush()

    def set_lines(self, lines: list[Callable[[str], str]]) -> None:
        with self.lock:
            self.lines = lines
            self._draw()


def _fit(text: str, width: int, color: bool) -> str:
    """Recorta al ancho visible sin contar los códigos de color."""
    import re

    visible = re.sub(r"\x1b\[[0-9;]*m", "", text)
    if len(visible) <= width:
        return text
    if not color:
        return text[: width - 1] + "…"
    out, seen, i = [], 0, 0
    while i < len(text) and seen < width - 1:
        m = re.match(r"\x1b\[[0-9;]*m", text[i:])
        if m:
            out.append(m.group())
            i += len(m.group())
            continue
        out.append(text[i])
        seen += 1
        i += 1
    return "".join(out) + "…\x1b[0m"


# --- textos cortos -------------------------------------------------------------------------------------------
# Los chequeos traen el texto completo (el visor y el agente lo usan). En la terminal va una línea por resultado:
# qué falla y qué correr. `--detalle` muestra el texto completo.

def brief(detail: str) -> str:
    """Un detalle de `doctor` en pocas palabras; "" si no aporta nada en la línea (un túnel que ya estaba arriba)."""
    import re

    from .backends import ssh_diag

    low = detail.lower()
    login = re.search(r"`(casebook login [\w-]+)`", detail)
    then = f" → {login.group(1)}" if login else ""
    if low.startswith("túnel arriba"):
        return ""
    if "se levantó de nuevo" in low:
        return "túnel reiniciado" if "colgado" in low else "túnel levantado de nuevo"
    if "sesión vencida" in low:
        return f"sesión vencida{then}"
    if "sin cookie guardada" in low:
        return f"sin sesión{then}"
    if "no respondió a tiempo por el túnel" in low:
        return "OpenSearch no respondió por el túnel; prueba de nuevo"
    if m := re.match(r"servidor SSH (\S+?):? no respondió", detail):
        return f"servidor SSH {m.group(1)} no responde (VPN o IP no permitida)"
    if m := re.match(r"conectado al reader \((MySQL [^,)]+)", detail):
        return f"conectado ({m.group(1)})"
    if ssh := ssh_diag.brief(detail):
        return ssh
    if low.startswith("sesión vigente"):
        return "sesión vigente"
    return re.split(r" → |\. (?=[A-ZÁÉÍÓÚ¿])", detail, maxsplit=1)[0]


def brief_merge(checks: list[Check], name: str) -> Check:
    """La línea corta de un sistema: si falla, solo lo que falla; si no, lo que pasó («túnel levantado de nuevo ·
    sesión vigente»)."""
    merged = doctor.merge(checks, name)
    shown = [c for c in checks if c.status == FAIL] if merged.status == FAIL else checks
    parts = [b for b in (brief(c.detail) for c in shown) if b]
    return Check(merged.name, merged.status, " · ".join(parts) or merged.detail)


def summary(live: Live, checks: list[Check]) -> str:
    counts = {s: sum(c.status == s for c in checks) for s in (OK, WARN, FAIL, INFO)}
    parts = [live.paint(COLORS[OK], f"✓ {counts[OK]} bien")]
    if counts[INFO]:
        parts.append(live.paint(COLORS[INFO], f"○ {counts[INFO]} {'opcional' if counts[INFO] == 1 else 'opcionales'} sin configurar"))
    if counts[WARN]:
        parts.append(live.paint(COLORS[WARN], f"! {counts[WARN]} {'aviso' if counts[WARN] == 1 else 'avisos'}"))
    parts.append(live.paint(COLORS[FAIL] if counts[FAIL] else "2", f"✗ {counts[FAIL]} con problemas"))
    return "  " + " · ".join(parts)


def run_prereqs(steps: list[tuple[str, Callable[[], list[Check]]]], verbose: bool = False,
                out: TextIO | None = None) -> list[Check]:
    """Un spinner con «n/total título»; deja impresos solo los avisos y problemas (todo con `verbose` o sin
    terminal) y cierra con el contador de lo que estuvo bien y mal."""
    results: list[Check] = []
    with Live(out) as live:
        total = len(steps)
        for i, (title, step) in enumerate(steps, 1):
            live.set_lines([lambda f, i=i, title=title: f"  {live.spinner(f)} {i}/{total} {title}…"])
            try:
                found = step()
            except Exception as exc:  # un paso roto no tapa el resto
                found = [Check("requisitos", FAIL, f"{title}: {exc.__class__.__name__}: {exc}")]
            results += found
            for c in found:
                if verbose or c.status != OK or not live.tty:
                    live.print(f"  {live.mark(c.status)} {c.detail if verbose else brief(c.detail)}")
        live.set_lines([])
        live.print(summary(live, results))
    return results


def run_connections(cfg, verbose: bool = False, out: TextIO | None = None) -> list[Check]:
    """Todos los sistemas a la vez, una línea por sistema que cambia en su sitio hasta su resultado. Sin `verbose`
    cada línea es la versión corta y nunca pasa del ancho de la terminal."""
    from . import systems

    pending = list(systems.all_systems(cfg))
    if not pending:
        return []
    results: list[Check | None] = [None] * len(pending)
    state = [""] * len(pending)
    with Live(out) as live:

        def line(i: int) -> Callable[[str], str]:
            name = pending[i].check

            def render(frame: str) -> str:
                done = results[i]
                if done is not None:
                    return f"  {live.mark(done.status)} {name:<{NAME_WIDTH}} {done.detail}"
                return f"  {live.spinner(frame)} {name:<{NAME_WIDTH}} {live.paint('2', state[i] or 'revisando…')}"
            return render

        lines = [line(i) for i in range(len(pending))]
        live.set_lines(lines)

        def work(i: int) -> Check:
            def report(text: str) -> None:
                with live.lock:
                    state[i] = text
                    live._draw()

            with doctor.reporting(report):
                found = doctor.check_system(cfg, pending[i])
            merged = doctor.merge(found, pending[i].check) if verbose else brief_merge(found, pending[i].check)
            with live.lock:
                results[i] = merged
                if live.tty:
                    live._draw()
            return merged

        with ThreadPoolExecutor(max_workers=min(8, len(pending))) as pool:
            futures = [pool.submit(work, i) for i in range(len(pending))]
            for i, future in enumerate(futures):
                future.result()
                if not live.tty:  # sin terminal: en orden, cada una apenas está lista
                    live.print(lines[i](""))
        if live.tty:
            # Las líneas finales quedan impresas fuera del bloque que se redibuja: con detalle, completas (vivas iban
            # recortadas al ancho); sin detalle, siguen en una línea cada una.
            width = max(20, shutil.get_terminal_size().columns - 1)
            live.set_lines([])
            for render in lines:
                live.print(render("") if verbose else _fit(render(""), width, live.color))
        live.print(summary(live, [r for r in results if r]))
    return [r for r in results if r]
