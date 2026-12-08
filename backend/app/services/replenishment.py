import math
from datetime import date

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import Product, PurchaseOrder, Supplier
from app.services.inventory_risk import calculate_inventory_risks


REVIEW_PERIOD_DAYS = 7

OPEN_ORDER_STATUSES = {
    "ordered",
    "in_transit",
    "delayed",
}


def calculate_replenishment_recommendations(
    db: Session,
    period_days: int = 30,
):
    """
    Generate read-only replenishment recommendations.

    Delayed and overdue/unconfirmed purchase orders are disclosed
    separately and excluded from dependable incoming stock.

    Supplier lead time is estimated using the average lead time
    across all suppliers because products are not mapped to suppliers.
    """

    inventory_risks = calculate_inventory_risks(
        db,
        period_days=period_days,
    )

    average_supplier_lead_time = (
        db.query(func.avg(Supplier.lead_time_days)).scalar()
    )

    if average_supplier_lead_time is None:
        raise ValueError(
            "Cannot calculate replenishment: no supplier lead-time data exists."
        )

    estimated_lead_time_days = max(
        1,
        math.ceil(float(average_supplier_lead_time)),
    )

    # Fetch individual open purchase orders so their delivery dates
    # can be checked before counting them as dependable incoming stock.
    purchase_order_rows = (
        db.query(
            PurchaseOrder.product_id,
            PurchaseOrder.warehouse_id,
            PurchaseOrder.status,
            PurchaseOrder.expected_delivery_date,
            PurchaseOrder.ordered_quantity,
        )
        .filter(
            func.lower(PurchaseOrder.status).in_(
                OPEN_ORDER_STATUSES
            )
        )
        .all()
    )

    incoming_by_location = {}

    for row in purchase_order_rows:
        key = (row.product_id, row.warehouse_id)

        if key not in incoming_by_location:
            incoming_by_location[key] = {
                "ordered": 0,
                "in_transit": 0,
                "delayed": 0,
                "overdue_unconfirmed": 0,
            }

        status = row.status.lower()
        quantity = int(row.ordered_quantity or 0)
        expected_date = row.expected_delivery_date

        if status == "delayed":
            category = "delayed"

        elif expected_date is None or expected_date < date.today():
            category = "overdue_unconfirmed"

        elif status == "ordered":
            category = "ordered"

        elif status == "in_transit":
            category = "in_transit"

        else:
            continue

        incoming_by_location[key][category] += quantity

    recommendations = []

    for item in inventory_risks:
        key = (
            item["product_id"],
            item["warehouse_id"],
        )

        incoming = incoming_by_location.get(
            key,
            {
                "ordered": 0,
                "in_transit": 0,
                "delayed": 0,
                "overdue_unconfirmed": 0,
            },
        )

        available_stock = item["available_stock"]

        ordered_quantity = incoming["ordered"]
        in_transit_quantity = incoming["in_transit"]
        delayed_quantity = incoming["delayed"]
        overdue_unconfirmed_quantity = incoming["overdue_unconfirmed"]

        dependable_incoming = (
            ordered_quantity + in_transit_quantity
        )

        total_outstanding = (
            dependable_incoming
            + delayed_quantity
            + overdue_unconfirmed_quantity
        )

        planning_inventory_position = (
            available_stock + dependable_incoming
        )

        average_daily_demand = item["average_daily_demand"]

        target_stock = math.ceil(
            (
                average_daily_demand
                * (
                    estimated_lead_time_days
                    + REVIEW_PERIOD_DAYS
                )
            )
            + item["safety_stock"]
        )

        recommended_quantity = max(
            0,
            target_stock - planning_inventory_position,
        )

        if average_daily_demand > 0:
            projected_days_of_cover = round(
                planning_inventory_position
                / average_daily_demand,
                2,
            )
        else:
            projected_days_of_cover = None

        if recommended_quantity == 0:
            continue

        if (
            planning_inventory_position <= item["safety_stock"]
            or (
                projected_days_of_cover is not None
                and projected_days_of_cover
                <= estimated_lead_time_days
            )
        ):
            priority = "Critical"
            reason = (
                "Planning inventory may not cover estimated supplier "
                "lead time. Immediate replenishment review is recommended."
            )

        elif (
            planning_inventory_position <= item["reorder_point"]
            or (
                projected_days_of_cover is not None
                and projected_days_of_cover
                <= estimated_lead_time_days + 3
            )
        ):
            priority = "High"
            reason = (
                "Inventory position is near the replenishment threshold "
                "or has limited cover beyond estimated supplier lead time."
            )

        else:
            priority = "Medium"
            reason = (
                "Inventory is below the target stock level and "
                "additional replenishment is recommended."
            )

        unit_cost_value = (
            db.query(Product.unit_cost)
            .filter(Product.id == item["product_id"])
            .scalar()
        )

        unit_cost = float(unit_cost_value or 0)

        estimated_order_cost = round(
            recommended_quantity * unit_cost,
            2,
        )

        recommendations.append(
            {
                "product_id": item["product_id"],
                "sku": item["sku"],
                "product_name": item["product_name"],
                "warehouse_id": item["warehouse_id"],
                "warehouse_code": item["warehouse_code"],
                "warehouse_city": item["warehouse_city"],
                "priority": priority,
                "current_risk_level": item["risk_level"],
                "available_stock": available_stock,
                "incoming_stock": {
                    "ordered": ordered_quantity,
                    "in_transit": in_transit_quantity,
                    "delayed": delayed_quantity,
                    "overdue_unconfirmed": overdue_unconfirmed_quantity,
                    "total_outstanding": total_outstanding,
                    "dependable_incoming": dependable_incoming,
                },
                "planning_inventory_position": (
                    planning_inventory_position
                ),
                "average_daily_demand": average_daily_demand,
                "estimated_supplier_lead_time_days": (
                    estimated_lead_time_days
                ),
                "review_period_days": REVIEW_PERIOD_DAYS,
                "projected_days_of_cover": projected_days_of_cover,
                "target_stock": target_stock,
                "recommended_quantity": recommended_quantity,
                "unit_cost": round(unit_cost, 2),
                "estimated_order_cost": estimated_order_cost,
                "reason": reason,
                "supplier_selection_status": (
                    "Not assigned: product-supplier mapping is not "
                    "available in the current database."
                ),
            }
        )

    priority_order = {
        "Critical": 0,
        "High": 1,
        "Medium": 2,
    }

    recommendations.sort(
        key=lambda item: (
            priority_order[item["priority"]],
            -item["estimated_order_cost"],
        )
    )

    return {
        "period_days": period_days,
        "review_period_days": REVIEW_PERIOD_DAYS,
        "estimated_supplier_lead_time_days": (
            estimated_lead_time_days
        ),
        "lead_time_method": (
            "Average lead time across all suppliers; "
            "not a product-specific supplier commitment."
        ),
        "total_recommendations": len(recommendations),
        "priority_summary": {
            "critical": sum(
                item["priority"] == "Critical"
                for item in recommendations
            ),
            "high": sum(
                item["priority"] == "High"
                for item in recommendations
            ),
            "medium": sum(
                item["priority"] == "Medium"
                for item in recommendations
            ),
        },
        "total_estimated_order_cost": round(
            sum(
                item["estimated_order_cost"]
                for item in recommendations
            ),
            2,
        ),
        "scenario_notes": [
            "This is a planning recommendation, not an automatically approved purchase order.",
            "Delayed purchase orders are excluded from dependable incoming stock.",
            "Overdue or undated open purchase orders are excluded until their status or delivery date is confirmed.",
            "Only future-dated ordered and in-transit quantities are included in the planning inventory position.",
            "Supplier lead time is an average across all suppliers.",
        ],
        "data": recommendations,
    }
