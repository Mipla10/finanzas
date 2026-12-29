"""Punto de entrada: arma la app según la configuración (plan §1.2, §5.6)."""

from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from finanzas import __version__
from finanzas.api.deps import require_access
from finanzas.api.errors import install_error_handlers
from finanzas.api.routers import (
    accounts,
    balances,
    categories,
    health,
    merchants,
    movements,
    sessions,
)
from finanzas.api.schemas.errors import error_responses
from finanzas.config import Settings
from finanzas.db.base import make_engine
from finanzas.domain.dates import SystemClock
from finanzas.domain.login_throttle import LoginThrottle
from finanzas.services.bootstrap import ensure_initial_user

API_PREFIX = "/api/v1"

# Routers de recursos (cuentas, movimientos…). Todos nacen protegidos.
PROTECTED_ROUTERS: list[APIRouter] = [
    accounts.router,
    categories.router,
    movements.router,
    balances.router,
    merchants.router,
    sessions.router,
]


def create_app(
    settings: Settings | None = None,
    protected_routers: Sequence[APIRouter] | None = None,
) -> FastAPI:
    """Fábrica de la app. Sin configuración válida, no arranca (RNF-4)."""
    settings = settings or Settings()
    is_local = settings.app_env == "local"

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        """Al arrancar: conecta a la BD y siembra el usuario inicial (RF-3)."""
        engine = make_engine(settings.database_url, pooled=is_local)
        app.state.engine = engine
        with Session(engine) as session:
            app.state.owner_id = ensure_initial_user(session, SystemClock())
        yield
        engine.dispose()

    app = FastAPI(
        title="finanzas — núcleo",
        version=__version__,
        lifespan=lifespan,
        # Documentación pública solo en local; desactivada en producción.
        docs_url="/docs" if is_local else None,
        redoc_url=None,
        openapi_url="/openapi.json" if is_local else None,
    )
    app.state.settings = settings
    # En memoria: una sola instancia en Render (plan 002 §5.2).
    app.state.login_throttle = LoginThrottle()
    install_error_handlers(app)
    # Solo la web propia puede llamar desde un navegador (plan 002 §5.1).
    # No reemplaza la contraseña: curl llama igual.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,  # lista exacta; sin regex
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        allow_credentials=False,  # la contraseña va en una cabecera, no en cookies
        max_age=600,  # el navegador recuerda el permiso 10 min
    )

    # Público: /health y la puerta de entrada.
    for public in (health.router, sessions.login_router):
        app.include_router(public, prefix=API_PREFIX, responses=error_responses(500))

    # Protegido: todo lo demás exige una sesión.
    protected = APIRouter(
        dependencies=[Depends(require_access)],
        responses=error_responses(401, 429, 500),
    )
    for router in PROTECTED_ROUTERS if protected_routers is None else protected_routers:
        protected.include_router(router)
    app.include_router(protected, prefix=API_PREFIX)
    return app


app = create_app()
