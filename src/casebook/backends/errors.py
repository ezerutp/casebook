"""Errores esperados de los backends: se le muestran a Claude con su mensaje."""


class BackendError(RuntimeError):
    """Sesión vencida, túnel caído, error del sistema consultado, etc."""


class SessionExpired(BackendError):
    """La fuente no acepta la sesión o las credenciales. `source`: el id del sistema (para la bitácora de
    sesiones); `logged`: quien la lanza ya la anotó con más detalle (el motivo exacto, los tokens enviados)."""

    def __init__(self, message: str, source: str | None = None, logged: bool = False):
        super().__init__(message)
        self.source = source
        self.logged = logged
