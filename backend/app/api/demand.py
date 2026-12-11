from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.demand_anomaly import detect_demand_anomalies


router = APIRouter(
    prefix="/api/v1/demand",
    tags=["Demand Analysis"],
)


@router.get("/anomalies")
def get_demand_anomalies(
    recent_days: int = Query(default=7, ge=1, le=30),
    baseline_days: int = Query(default=28, ge=7, le=90),
    change_threshold_pct: float = Query(default=30.0, gt=0, le=500),
    min_daily_change: float = Query(default=0.5, ge=0),
    db: Session = Depends(get_db),
):
    """
    Detect unusual demand increases and decreases
    across products and warehouses.
    """

    return detect_demand_anomalies(
        db=db,
        recent_days=recent_days,
        baseline_days=baseline_days,
        change_threshold_pct=change_threshold_pct,
        min_daily_change=min_daily_change,
    )
