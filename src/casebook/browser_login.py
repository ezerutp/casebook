"""Login interactivo en Chrome separado; solo las cookies del servicio llegan al keyring.

No usa el perfil habitual, no exporta storage_state ni registra credenciales o respuestas del navegador.

Con `profile`, la ventana usa un perfil persistente solo de casebook: recuerda lo del proveedor de login (usuario y,
si la guardas, la contraseña, cifrada en el keyring del sistema como en Chrome) para no escribirlo cada vez. Las
cookies del servicio no se quedan en ese perfil: se borran al abrir y al cerrar, para que la ventana nunca renueve
la sesión que se guardó en casebook (con rotación de refresh tokens, eso la dejaría revocada).
"""
from __future__ import annotations

import time
from typing import Callable
from urllib.parse import urlsplit

from . import config


def profile_dir(name: str):
    return config.DATA_DIR / "chrome" / name


# Playwright lanza Chrome con las contraseñas sin cifrar (--password-store=basic) y, en macOS, sin el Llavero. En un
# perfil que persiste se quitan: Chrome usa el keyring del sistema (o el Llavero), como tu Chrome normal.
PLAIN_PASSWORD_ARGS = ["--password-store=basic", "--use-mock-keychain"]


class BrowserLoginError(Exception):
    """Error apto para mostrar al usuario, sin detalles del navegador que puedan contener secretos."""


def _forget_service_cookies(context, cookie_url: str) -> None:
    """Borra del perfil las cookies del servicio (y de sus dominios padre), no las del proveedor de login."""
    host = urlsplit(cookie_url).hostname or ""
    for cookie in context.cookies([cookie_url]):
        domain = cookie["domain"].lstrip(".")
        if host == domain or host.endswith("." + domain):
            context.clear_cookies(name=cookie["name"], domain=cookie["domain"], path=cookie["path"])


def capture_session(url: str, cookie_url: str, accept: Callable[[str], bool], timeout_s: int = 300,
                    cancel: Callable[[], bool] | None = None, profile: str | None = None) -> bool:
    """Abre Chrome visible y espera una cookie aceptada; el callback valida y guarda sin exponerla al agente.
    Si `cancel` devuelve True, cierra la ventana y devuelve False. `profile`: el nombre de un perfil persistente
    solo de casebook (ver arriba); sin él, un contexto nuevo que no deja nada."""
    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError:
        raise BrowserLoginError(
            "Falta Playwright. Reinstala con ./install.sh --no-login "
            "(en desarrollo: .venv/bin/python -m pip install -e '.[dev]')."
        ) from None

    try:
        with sync_playwright() as playwright:
            if profile:
                path = profile_dir(profile)
                path.mkdir(parents=True, exist_ok=True)
                context = playwright.chromium.launch_persistent_context(
                    str(path), channel="chrome", headless=False, ignore_default_args=PLAIN_PASSWORD_ARGS,
                    no_viewport=True,
                )
                browser = context.browser
                _forget_service_cookies(context, cookie_url)
            else:
                browser = playwright.chromium.launch(channel="chrome", headless=False)
                context = browser.new_context()
            connected = (lambda: browser.is_connected()) if browser else (lambda: bool(context.pages))
            try:
                page = context.pages[0] if profile and context.pages else context.new_page()
                # La navegación puede seguir a un proveedor de login: no inspeccionamos sus cookies.
                page.goto(url, wait_until="domcontentloaded", timeout=30_000)
                deadline = time.monotonic() + timeout_s
                last_check = 0.0
                while time.monotonic() < deadline:
                    if not connected() or not context.pages or (cancel and cancel()):
                        return False
                    if time.monotonic() - last_check >= 3:
                        cookies = context.cookies([cookie_url])
                        cookie = "; ".join(f"{c['name']}={c['value']}" for c in cookies)
                        last_check = time.monotonic()
                        if cookie and accept(cookie):
                            return True
                    # Bombea eventos de Playwright mientras el usuario completa login/MFA.
                    context.pages[-1].wait_for_timeout(500)
                return False
            finally:
                if profile:
                    try:
                        _forget_service_cookies(context, cookie_url)
                        context.close()
                    except Error:
                        pass  # la ventana ya se cerró: Chrome no deja borrar, pero tampoco vuelve a usarlas
                elif browser.is_connected():
                    browser.close()
    except Error:
        raise BrowserLoginError(
            "No se pudo completar el login en Chrome. Comprueba que Google Chrome esté instalado, "
            "que haya una sesión gráfica y que la página sea accesible. Vuelve a ejecutar el comando para reintentar."
        ) from None
