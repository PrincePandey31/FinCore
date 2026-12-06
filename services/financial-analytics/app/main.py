from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="FinCore Financial Analytics", version="0.1.0")

class Health(BaseModel):
    status: str
    service: str
    mode: str

@app.get("/health", response_model=Health)
def health():
    return Health(status="healthy", service="fincore-analytics", mode="simulation")

@app.get("/ready")
def ready():
    return {"status": "ready", "scope": "process-only", "dependencies": []}
