
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.demand_forecast import (
    generate_demand_forecasts,
)


router = APIRouter(
    prefix="/api/v1/forecast",
    tags=["Demand Forecasting"],
)


@router.get("/demand")
def get_demand_forecasts(
    forecast_days: int = Query(
        default=7,
        ge=1,
        le=30,
        description="Number of future days to forecast.",
    ),
    product_id: int | None = Query(
        default=None,
        ge=1,
        description="Optional product ID filter.",
    ),
    warehouse_id: int | None = Query(
        default=None,
        ge=1,
        description="Optional warehouse ID filter.",
    ),
    db: Session = Depends(get_db),
):
    """
    Generate SKU–warehouse demand forecasts.

    Supports optional product and warehouse filters.
    Forecasting is read-only.
    """

    return generate_demand_forecasts(
        db=db,
        forecast_days=forecast_days,
        product_id=product_id,
        warehouse_id=warehouse_id,
    )
