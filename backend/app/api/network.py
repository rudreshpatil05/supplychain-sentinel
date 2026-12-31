

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db

from app.schemas.inventory_network import (
    InventoryNetworkOptimizationResponse,
)

from app.schemas.network_simulation import (
    InventoryTransferSimulationRequest,
    InventoryTransferSimulationResponse,
)

from app.services.inventory_network_optimizer import (
    calculate_inventory_network_optimization,
)

from app.services.network_transfer_simulator import (
    simulate_inventory_transfer,
)


router = APIRouter(
    prefix="/api/v1/network",
    tags=["Inventory Network"],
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

    This endpoint is read-only.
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


@router.post(
    "/simulate-transfer",
    response_model=InventoryTransferSimulationResponse,
)
def post_inventory_transfer_simulation(
    payload: InventoryTransferSimulationRequest,
    db: Session = Depends(get_db),
):
    """
    Simulate a proposed warehouse inventory transfer.

    This endpoint does not update inventory or create transfer orders.
    """

    try:
        return simulate_inventory_transfer(
            db=db,
            product_id=payload.product_id,
            source_warehouse_id=payload.source_warehouse_id,
            destination_warehouse_id=payload.destination_warehouse_id,
            proposed_quantity=payload.proposed_quantity,
            period_days=payload.period_days,
            planning_days=payload.planning_days,
        )

    except LookupError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc
