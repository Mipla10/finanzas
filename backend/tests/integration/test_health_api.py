"""002 T11: /health no toca la BD (RF-3, plan 002 §5.4, §6.7).

El ping externo lo llama para despertar a Render: no debe depender de la BD
ni despertar a Neon.
"""

from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from finanzas.config import Settings
from finanzas.main import API_PREFIX, create_app

# Puerto 1 en localhost: nadie escucha, cualquier conexión falla.
UNREACHABLE_URL = "postgresql+psycopg://demo:demo@127.0.0.1:1/demo"


def test_health_answers_200_with_a_failing_engine() -> None:
    settings = Settings(
        _env_file=None, app_password="clave-de-prueba-12", app_env="local"
    )
    app = create_app(settings)
    app.state.engine = create_engine(UNREACHABLE_URL)
    response = TestClient(app).get(f"{API_PREFIX}/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
