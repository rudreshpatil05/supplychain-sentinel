from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.shipment_disruption import (
    calculate_shipment_disruptions,
)


router = APIRouter(
    prefix="/api/v1/shipments",
    tags=["Shipments"],
)


@router.get("/disruptions")
def get_shipment_disruptions(
    severity: str | None = Query(
        default=None,
        description="Filter by Medium, High, or Critical",
    ),
    period_days: int = Query(
        default=30,
        ge=1,
        le=90,
        description="Number of days used for demand calculations",
    ),
    db: Session = Depends(get_db),
):
    results = calculate_shipment_disruptions(
        db,
        period_days=period_days,
    )

    if severity:
        results = [
            item
            for item in results
            if item["severity"].lower() == severity.lower()
        ]

    return {
        "total_shipments": len(results),
        "disrupted_shipments": sum(
            item["is_disrupted"] for item in results
        ),
        "on_time_or_in_transit": sum(
            not item["is_disrupted"] for item in results
        ),
        "severity_summary": {
            "critical": sum(
                item["severity"] == "Critical" for item in results
            ),
            "high": sum(
                item["severity"] == "High" for item in results
            ),
            "medium": sum(
                item["severity"] == "Medium" for item in results
            ),
            "none": sum(
                item["severity"] == "None" for item in results
            ),
        },
        "data": results,
    }
