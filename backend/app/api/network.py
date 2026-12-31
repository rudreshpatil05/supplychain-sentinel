
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.inventory_network import (
    InventoryNetworkOptimizationResponse,
)
from app.services.inventory_network_optimizer import (
    calculate_inventory_network_optimization,
)


router = APIRouter(
    prefix="/api/v1/network",
    tags=["Inventory Network Optimization"],
)


@router.get(
    "/optimization",
    response_model=InventoryNetworkOptimizationResponse,
)
def get_inventory_network_optimization(
    period_days: int = Query(default=30, ge=7, le=90),
    planning_days: int = Query(default=7, ge=1, le=30),
    db: Session = Depends(get_db),
):
    """
    Analyze inventory across warehouses and recommend safe stock transfers.

    This endpoint is read-only. It does not modify inventory,
    purchase orders, or warehouse records.
    """

    try:
        return calculate_inventory_network_optimization(
            db=db,
            period_days=period_days,
            planning_days=planning_days,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc
