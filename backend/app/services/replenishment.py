import math
from datetime import date

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import Product, PurchaseOrder, Supplier
from app.services.inventory_risk import calculate_inventory_risks
from app.services.demand_anomaly import detect_demand_anomalies
from app.services.supplier_ranking import rank_suppliers_for_product


REVIEW_PERIOD_DAYS = 7

OPEN_ORDER_STATUSES = {
    "ordered",
    "in_transit",
    "delayed",
}


def _supplier_summary(ranked_supplier):
    """
    Build a compact, consistent supplier object for the API response.
    """

    details = ranked_supplier["product_supplier_details"]
    performance = ranked_supplier["delivery_performance"]

    overdue_shipments = performance.get("overdue_open_shipments", 0)
    evidence_level = performance.get("evidence_level", "No Evidence")

    warnings = []

    if evidence_level in {"No Evidence", "Low"}:
        warnings.append(
            "Limited completed-delivery history; treat the reliability "
            "estimate cautiously."
        )

    if overdue_shipments:
        warnings.append(
            f"This supplier currently has {overdue_shipments} "
            "overdue open shipment(s)."
        )

    return {
        "supplier_id": ranked_supplier["supplier_id"],
        "supplier_code": ranked_supplier["supplier_code"],
        "supplier_name": ranked_supplier["supplier_name"],
        "rank": ranked_supplier["rank"],
        "ranking_score": ranked_supplier["ranking_score"],
        "unit_cost": details["unit_cost"],
        "lead_time_days": details["lead_time_days"],
        "minimum_order_quantity": details["minimum_order_quantity"],
        "is_preferred": details["is_preferred"],
        "delivery_performance": performance,
        "warnings": warnings,
    }


def calculate_replenishment_recommendations(
    db: Session,
    period_days: int = 30,
):
    """
    Generate read-only, supplier-aware replenishment recommendations.

    Dependable incoming stock includes only future-dated ordered
    and in-transit purchase orders.

    Each product uses its highest-ranked active mapped supplier.
    Products without active mappings use the average supplier lead
    time and the product's base unit cost as a fallback.

    This function does not create purchase orders or modify inventory.
    """

    inventory_risks = calculate_inventory_risks(
        db,
        period_days=period_days,
    )

    # Detect demand anomalies once, then index demand spikes
    # by product and warehouse for efficient lookup.
    demand_anomaly_result = detect_demand_anomalies(
        db=db,
        recent_days=7,
        baseline_days=28,
    )

    demand_spikes_by_location = {
        (anomaly["product_id"], anomaly["warehouse_id"]): anomaly
        for anomaly in demand_anomaly_result["data"]
        if anomaly["direction"] == "Increase"
    }

    average_supplier_lead_time = (
        db.query(func.avg(Supplier.lead_time_days)).scalar()
    )

    fallback_lead_time_days = (
        max(1, math.ceil(float(average_supplier_lead_time)))
        if average_supplier_lead_time is not None
        else 1
    )

    # Fetch open purchase orders once. Delayed and overdue quantities
    # are disclosed but excluded from dependable incoming stock.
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

        status = (row.status or "").lower()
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

    # Cache product rankings because one product may exist in
    # multiple warehouses. Ranking is the same across locations.
    supplier_ranking_cache = {}
    product_cache = {}

    for item in inventory_risks:
        product_id = item["product_id"]

        if product_id not in product_cache:
            product_cache[product_id] = (
                db.query(Product)
                .filter(Product.id == product_id)
                .first()
            )

        product = product_cache[product_id]

        if product is None:
            continue

        if product_id not in supplier_ranking_cache:
            supplier_ranking_cache[product_id] = (
                rank_suppliers_for_product(
                    db=db,
                    product_id=product_id,
                )
            )

        ranking = supplier_ranking_cache[product_id] or {}
        ranked_suppliers = ranking.get("data", [])

        selected_ranked_supplier = (
            ranked_suppliers[0] if ranked_suppliers else None
        )

        if selected_ranked_supplier is not None:
            selected_supplier = _supplier_summary(
                selected_ranked_supplier
            )

            supplier_details = (
                selected_ranked_supplier["product_supplier_details"]
            )

            estimated_lead_time_days = max(
                1,
                int(supplier_details["lead_time_days"]),
            )

            unit_cost = float(supplier_details["unit_cost"])

            minimum_order_quantity = max(
                1,
                int(supplier_details["minimum_order_quantity"] or 1),
            )

            alternative_suppliers = [
                _supplier_summary(candidate)
                for candidate in ranked_suppliers[1:]
            ]

            supplier_selection_status = (
                "Selected highest-ranked active mapped supplier."
            )

            supplier_selection_method = ranking.get(
                "ranking_method",
                "Weighted supplier ranking.",
            )

        else:
            selected_supplier = None
            alternative_suppliers = []

            estimated_lead_time_days = fallback_lead_time_days
            unit_cost = float(product.unit_cost or 0)
            minimum_order_quantity = 1

            supplier_selection_status = (
                "Fallback used: no active product-supplier mapping "
                "was found for this product."
            )

            supplier_selection_method = (
                "Average supplier lead time and product base unit cost."
            )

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

        baseline_average_daily_demand = float(
            item["average_daily_demand"]
        )

        demand_anomaly = demand_spikes_by_location.get(key)

        # Demand drops do not reduce the replenishment estimate.
        # For demand spikes, use the higher of the 30-day average
        # and the recent 7-day average.
        average_daily_demand = baseline_average_daily_demand

        if demand_anomaly is not None:
            average_daily_demand = max(
                baseline_average_daily_demand,
                float(demand_anomaly["recent_daily_demand"]),
            )

        demand_adjustment_applied = (
            average_daily_demand > baseline_average_daily_demand
        )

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

        # Raw quantity is the inventory gap before supplier MOQ.
        raw_recommended_quantity = max(
            0,
            target_stock - planning_inventory_position,
        )

        # Enforce the selected supplier's minimum order quantity.
        recommended_quantity = (
            max(
                raw_recommended_quantity,
                minimum_order_quantity,
            )
            if raw_recommended_quantity > 0
            else 0
        )

        moq_adjustment_quantity = (
            recommended_quantity - raw_recommended_quantity
        )

        moq_applied = moq_adjustment_quantity > 0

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

        # Priority reflects the inventory position before placing
        # the proposed order, not the MOQ-adjusted order quantity.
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
                "Planning inventory may not cover the selected "
                "supplier's estimated lead time. Immediate replenishment "
                "review is recommended."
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
                "or has limited cover beyond the selected supplier's "
                "estimated lead time."
            )

        else:
            priority = "Medium"
            reason = (
                "Inventory is below the target stock level and "
                "additional replenishment is recommended."
            )

        if demand_adjustment_applied:
            reason += (
                f" Demand spike detected: replenishment demand was "
                f"adjusted from {baseline_average_daily_demand:.2f} "
                f"to {average_daily_demand:.2f} units per day using "
                f"the recent 7-day average."
            )

        estimated_order_cost = round(
            recommended_quantity * unit_cost,
            2,
        )

        if moq_applied:
            reason += (
                f" Supplier MOQ increased the order quantity by "
                f"{moq_adjustment_quantity} units."
            )

        recommendations.append(
            {
                "product_id": product_id,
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
                "average_daily_demand": round(
                    average_daily_demand, 2
                ),
                "baseline_average_daily_demand": round(
                    baseline_average_daily_demand, 2
                ),
                "demand_adjustment_applied": (
                    demand_adjustment_applied
                ),
                "demand_anomaly": (
                    {
                        "anomaly_type": demand_anomaly["anomaly_type"],
                        "severity": demand_anomaly["severity"],
                        "recent_daily_demand": (
                            demand_anomaly["recent_daily_demand"]
                        ),
                        "change_percentage": (
                            demand_anomaly["change_percentage"]
                        ),
                        "reason": demand_anomaly["reason"],
                    }
                    if demand_anomaly is not None
                    else None
                ),
                "estimated_supplier_lead_time_days": (
                    estimated_lead_time_days
                ),
                "review_period_days": REVIEW_PERIOD_DAYS,
                "projected_days_of_cover": projected_days_of_cover,
                "target_stock": target_stock,
                "raw_recommended_quantity": (
                    raw_recommended_quantity
                ),
                "minimum_order_quantity": minimum_order_quantity,
                "moq_applied": moq_applied,
                "moq_adjustment_quantity": moq_adjustment_quantity,
                "recommended_quantity": recommended_quantity,
                "unit_cost": round(unit_cost, 2),
                "estimated_order_cost": estimated_order_cost,
                "selected_supplier": selected_supplier,
                "alternative_suppliers": alternative_suppliers,
                "supplier_selection_status": supplier_selection_status,
                "supplier_selection_method": supplier_selection_method,
                "reason": reason,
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

    mapped_recommendations = sum(
        item["selected_supplier"] is not None
        for item in recommendations
    )

    fallback_recommendations = (
        len(recommendations) - mapped_recommendations
    )

    return {
        "period_days": period_days,
        "review_period_days": REVIEW_PERIOD_DAYS,
        "estimated_supplier_lead_time_days": fallback_lead_time_days,
        "lead_time_method": (
            "Product-specific mapped supplier lead time is used when "
            "an active mapping exists; average supplier lead time is "
            "used only as a fallback."
        ),
        "total_recommendations": len(recommendations),
        "mapped_supplier_recommendations": mapped_recommendations,
        "fallback_supplier_recommendations": fallback_recommendations,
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
            "Mapped products use the selected supplier's product-specific lead time and mapped unit cost.",
            "Products without active supplier mappings use average supplier lead time and product base unit cost.",
            "Supplier delivery performance is supplier-wide, not product-specific.",
            "Supplier ranking is a heuristic decision-support score, not a guaranteed future delivery prediction.",
            "Minimum order quantity can increase the recommended quantity above the calculated inventory gap.",
            "Synthetic supplier costs, lead times, and preferences must be verified before real purchasing decisions.",
        ],
        "data": recommendations,
    }
