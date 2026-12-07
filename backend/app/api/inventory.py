from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.inventory_risk import calculate_inventory_risks


router = APIRouter(
    prefix="/api/v1/inventory",
    tags=["Inventory"],
)


@router.get("/risks")
def get_inventory_risks(
    risk_level: str | None = Query(
        default=None,
        description="Filter by Critical, High, Medium, or Low",
    ),
    db: Session = Depends(get_db),
):
    results = calculate_inventory_risks(db)

    if risk_level:
        results = [
            item
            for item in results
            if item["risk_level"].lower() == risk_level.lower()
        ]

    return {
        "total_records": len(results),
        "risk_summary": {
            "critical": sum(
                item["risk_level"] == "Critical" for item in results
            ),
            "high": sum(
                item["risk_level"] == "High" for item in results
            ),
            "medium": sum(
                item["risk_level"] == "Medium" for item in results
            ),
            "low": sum(
                item["risk_level"] == "Low" for item in results
            ),
        },
        "data": results,
    }
