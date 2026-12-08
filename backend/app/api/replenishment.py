from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.replenishment import (
    calculate_replenishment_recommendations,
)


router = APIRouter(
    prefix="/api/v1/replenishment",
    tags=["Replenishment"],
)


@router.get("/recommendations")
def get_replenishment_recommendations(
    period_days: int = Query(
        default=30,
        ge=7,
        le=90,
        description="Historical days used to calculate average demand",
    ),
    db: Session = Depends(get_db),
):
    try:
        return calculate_replenishment_recommendations(
            db,
            period_days=period_days,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc
