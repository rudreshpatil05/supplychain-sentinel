
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.supplier_performance import (
    get_supplier_performance,
)
from app.services.supplier_risk_intelligence import (
    get_supplier_risk_intelligence,
)


router = APIRouter(
    prefix="/api/v1/suppliers",
    tags=["Suppliers"],
)


@router.get("/performance")
def get_supplier_performance_report(
    db: Session = Depends(get_db),
):
    """
    Return historical delivery performance for all suppliers.
    """

    results = get_supplier_performance(db)

    return {
        "total_suppliers": len(results),
        "suppliers_with_orders": sum(
            item["total_purchase_orders"] > 0
            for item in results
        ),
        "suppliers_with_completed_deliveries": sum(
            item["completed_deliveries"] > 0
            for item in results
        ),
        "total_completed_deliveries": sum(
            item["completed_deliveries"]
            for item in results
        ),
        "total_overdue_open_shipments": sum(
            item["overdue_open_shipments"]
            for item in results
        ),
        "data": results,
    }

from fastapi import HTTPException

from app.services.supplier_ranking import rank_suppliers_for_product


@router.get("/{product_id}/ranking")
def get_product_supplier_ranking(
    product_id: int,
    db: Session = Depends(get_db),
):
    """
    Rank active suppliers eligible to supply a product.
    """

    result = rank_suppliers_for_product(
        db=db,
        product_id=product_id,
    )

    if result is None:
        raise HTTPException(
            status_code=404,
            detail=f"Product with ID {product_id} was not found.",
        )

    return result

@router.get("/risk")
def get_supplier_risk_report(
    db: Session = Depends(get_db),
):
    """
    Return risk assessments for all suppliers.
    This endpoint is read-only.
    """

    return get_supplier_risk_intelligence(db)