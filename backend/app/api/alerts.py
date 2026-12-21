from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.alert_engine import generate_control_tower_alerts


router = APIRouter(
    prefix="/api/v1/alerts",
    tags=["Control Tower Alerts"],
)


@router.get("")
def get_control_tower_alerts(
    period_days: int = Query(default=30, ge=7, le=90),
    severity: str | None = Query(default=None),
    category: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    result = generate_control_tower_alerts(
        db=db,
        period_days=period_days,
    )

    filtered_data = result["data"]

    if severity:
        filtered_data = [
            item
            for item in filtered_data
            if item["severity"].lower() == severity.lower()
        ]

    if category:
        filtered_data = [
            item
            for item in filtered_data
            if item["category"].lower() == category.lower()
        ]

    result["data"] = filtered_data
    result["total_alerts"] = len(filtered_data)

    return result