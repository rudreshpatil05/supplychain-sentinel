from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.impact_analysis import (
    calculate_shipment_inventory_impact,
)


router = APIRouter(
    prefix="/api/v1/impact",
    tags=["Impact Analysis"],
)


@router.get("/shipment-inventory")
def get_shipment_inventory_impact(
    period_days: int = Query(
        default=30,
        ge=1,
        le=90,
        description="Number of historical days used for demand calculations",
    ),
    db: Session = Depends(get_db),
):
    results = calculate_shipment_inventory_impact(
        db,
        period_days=period_days,
    )

    impact_summary = {
        "critical": sum(
            item["inventory_impact_level"] == "Critical"
            for item in results
        ),
        "high": sum(
            item["inventory_impact_level"] == "High"
            for item in results
        ),
        "medium": sum(
            item["inventory_impact_level"] == "Medium"
            for item in results
        ),
        "low": sum(
            item["inventory_impact_level"] == "Low"
            for item in results
        ),
        "unknown": sum(
            item["inventory_impact_level"] == "Unknown"
            for item in results
        ),
    }

    return {
        "total_delayed_shipments_analyzed": len(results),
        "impact_summary": impact_summary,
        "scenario_assumption": (
            "Each currently delayed shipment is assumed to remain "
            "delayed for an additional number of days equal to its "
            "already-accrued delay. This is a planning scenario, "
            "not a confirmed delivery forecast."
        ),
        "data": results,
    }
