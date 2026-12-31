
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from app.api import network
from app.api import forecast

from app.api import alerts
from app.api import audits
from app.core.config import settings
from app.core.database import check_database_connection

from app.api.inventory import router as inventory_router
from app.api.shipments import router as shipments_router
from app.api.impact import router as impact_router
from app.api.replenishment import router as replenishment_router
from app.api.suppliers import router as suppliers_router
from app.api.demand import router as demand_router
from app.api import recovery

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "AI-powered supply chain disruption and "
        "replenishment decision-support copilot."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(inventory_router)
app.include_router(shipments_router)
app.include_router(impact_router)
app.include_router(replenishment_router)
app.include_router(suppliers_router)
app.include_router(demand_router)
app.include_router(recovery.router)
app.include_router(alerts.router)
app.include_router(forecast.router)
app.include_router(audits.router)
app.include_router(network.router)


@app.get("/")
def root():
    return {
        "application": settings.app_name,
        "version": settings.app_version,
        "status": "running",
    }


@app.get("/api/v1/health")
def health():
    return {
        "status": "healthy",
        "service": "SupplyChain Sentinel API",
    }


@app.get("/api/v1/health/database")
def database_health():
    try:
        check_database_connection()
        return {
            "status": "healthy",
            "database": "connected",
        }
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Database connection failed",
        ) from exc
