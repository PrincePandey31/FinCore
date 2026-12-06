from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["mode"] == "simulation"

def test_ready():
    assert client.get("/ready").json()["scope"] == "process-only"

def test_missing():
    assert client.get("/missing").status_code == 404
