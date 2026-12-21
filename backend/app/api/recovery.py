
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.recovery_scenarios import (
    calculate_recovery_scenarios,
)


router = APIRouter(
    prefix="/api/v1/recovery",
    tags=["Recovery Scenarios"],
)


@router.get("/scenarios")
def get_recovery_scenarios(
    period_days: int = Query(default=30, ge=7, le=90),
    shipment_id: int | None = Query(default=None, ge=1),
    product_id: int | None = Query(default=None, ge=1),
    warehouse_id: int | None = Query(default=None, ge=1),
    db: Session = Depends(get_db),
):
    """
    Compare wait, alternative supplier, and warehouse transfer
    strategies for delayed shipments.
    """
    return calculate_recovery_scenarios(
        db=db,
        period_days=period_days,
        shipment_id=shipment_id,
        product_id=product_id,
        warehouse_id=warehouse_id,
    )
