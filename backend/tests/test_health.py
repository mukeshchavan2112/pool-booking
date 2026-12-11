from fastapi.testclient import TestClient

from app.db.session import get_db
from app.main import app


def test_health_endpoint_ok(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_health_endpoint_returns_503_when_db_unavailable() -> None:
    class BrokenSession:
        def execute(self, _stmt):
            raise RuntimeError("postgresql://secret:password@host/db connection failed")

    def _broken_db():
        yield BrokenSession()

    app.dependency_overrides[get_db] = _broken_db
    try:
        with TestClient(app) as broken_client:
            response = broken_client.get("/api/health")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
    assert "password" not in response.text
