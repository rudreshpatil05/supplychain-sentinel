
import math
from datetime import date, timedelta

from sqlalchemy import func

from app.models import (
    DailySale,
    Inventory,
    Product,
    PurchaseOrder,
    Warehouse,
)
from app.services.impact_analysis import (
    calculate_shipment_inventory_impact,
)
from app.services.shipment_disruption import (
    calculate_shipment_disruptions,
)
from app.services.supplier_ranking import (
    rank_suppliers_for_product,
)


def _number(value, default=0.0):
    """Convert numeric database values safely to float."""
    if value is None:
        return default

    return float(value)
def _get_dependable_incoming_stock(
    db,
    product_id,
    warehouse_id,
):
    """
    Calculate incoming stock that can safely be included
    in the planning inventory position.

    Only future-dated or today-dated ordered and in-transit
    purchase orders are included.

    Delayed, overdue, and undated orders are excluded.
    """
    if not product_id or not warehouse_id:
        return 0

    dependable_quantity = (
        db.query(
            func.coalesce(
                func.sum(PurchaseOrder.ordered_quantity),
                0,
            )
        )
        .filter(
            PurchaseOrder.product_id == product_id,
            PurchaseOrder.warehouse_id == warehouse_id,
            func.lower(PurchaseOrder.status).in_(
                ["ordered", "in_transit"]
            ),
            PurchaseOrder.expected_delivery_date >= date.today(),
        )
        .scalar()
    )

    return int(dependable_quantity or 0)

def _get_recipient_shortage(
    available_stock,
    average_daily_demand,
    safety_stock,
    planning_days=7,
):
    """
    Estimate how much stock the receiving warehouse needs.

    The calculation protects safety stock and covers demand during
    the planning window.
    """
    required_stock = (
        average_daily_demand * planning_days
    ) + safety_stock

    return max(
        0,
        math.ceil(required_stock - available_stock),
    )


def _build_wait_scenario(shipment, impact):
    """Build the option of waiting for the delayed shipment."""
    inventory_impact = impact.get("inventory_impact") or {}

    return {
        "strategy": "wait_for_shipment",
        "title": "Wait for delayed shipment",
        "description": (
            "Continue monitoring the existing shipment without "
            "placing a replacement order."
        ),
        "estimated_cost": 0.0,
        "cost_status": "No additional procurement cost estimated",
        "estimated_recovery_days": None,
        "recovery_time_status": (
            "Not reliably available because the shipment is already delayed"
        ),
        "stockout_risk": impact.get(
            "inventory_impact_level",
            "Unknown",
        ),
        "delay_days": shipment.get("delay_days"),
        "projected_stock": inventory_impact.get(
            "projected_stock_after_scenario"
        ),
        "estimated_remaining_days_of_cover": inventory_impact.get(
            "estimated_remaining_days_of_cover"
        ),
        "assumptions": [
            "The existing shipment eventually arrives.",
            "The additional-delay scenario uses the accrued delay "
            "as its assumed extra delay.",
            "No new purchase order is created.",
        ],
        "evidence": [
            "Existing shipment status and delay",
            "Current inventory and estimated daily demand",
            "Existing shipment impact analysis",
        ],
    }


def _build_alternative_supplier_scenarios(
    db,
    shipment,
    period_days,
):
    """Find alternative mapped suppliers for the delayed product."""
    product = shipment.get("product") or {}
    supplier = shipment.get("supplier") or {}
    inventory = shipment.get("inventory_impact") or {}

    product_id = product.get("id")
    current_supplier_id = supplier.get("id")

    if not product_id:
        return []

    ranking = rank_suppliers_for_product(db, product_id)

    if not ranking:
        return []

    available_stock = _number(
    inventory.get("available_stock")
)

    average_daily_demand = _number(
        inventory.get("average_daily_demand")
    )

    warehouse = shipment.get("warehouse") or {}
    warehouse_id = warehouse.get("id")

    dependable_incoming_stock = (
        _get_dependable_incoming_stock(
            db,
            product_id,
            warehouse_id,
        )
    )

    planning_inventory_position = (
        available_stock + dependable_incoming_stock
    )
    # Product safety stock is obtained from the product's inventory
    # risk context when available. The product model stores this value.
    from app.models import Product

    product_record = db.query(Product).filter(
        Product.id == product_id
    ).first()

    if not product_record:
        return []

    safety_stock = _number(product_record.safety_stock)

    scenarios = []

    for candidate in ranking.get("data", []):
        candidate_supplier_id = candidate.get("supplier_id")

        # The current supplier is not an alternative.
        if candidate_supplier_id == current_supplier_id:
            continue

        details = candidate.get("product_supplier_details") or {}

        lead_time = details.get("lead_time_days")

        if lead_time is None:
            continue

        lead_time = int(lead_time)
        unit_cost = _number(details.get("unit_cost"))
        minimum_order_quantity = int(
            details.get("minimum_order_quantity") or 1
        )

        # Protect demand during supplier lead time and the review period.
        target_stock = math.ceil(
            average_daily_demand * (lead_time + 7)
            + safety_stock
        )

        raw_quantity = max(
            0,
            math.ceil(
                target_stock - planning_inventory_position
            ),
        )

        if raw_quantity == 0:
            continue

        recommended_quantity = max(
            raw_quantity,
            minimum_order_quantity,
        )

        estimated_cost = round(
            recommended_quantity * unit_cost,
            2,
        )

        delivery_performance = (
            candidate.get("delivery_performance") or {}
        )

        scenarios.append({
            "strategy": "alternative_supplier",
            "title": (
                f"Order from {candidate.get('supplier_name', 'alternative supplier')}"
            ),
            "description": (
                "Use an existing active product-supplier mapping "
                "to source replacement stock."
            ),
            "supplier": {
                "supplier_id": candidate_supplier_id,
                "supplier_code": candidate.get("supplier_code"),
                "supplier_name": candidate.get("supplier_name"),
                "ranking_score": candidate.get("ranking_score"),
                "rank": candidate.get("rank"),
            },
            "raw_recommended_quantity": raw_quantity,
            "recommended_quantity": recommended_quantity,
            "available_stock": available_stock,
            "dependable_incoming_stock": dependable_incoming_stock,
            "planning_inventory_position": planning_inventory_position,
            "minimum_order_quantity": minimum_order_quantity,
            "moq_applied": recommended_quantity > raw_quantity,
            "estimated_recovery_days": lead_time,
            "recovery_time_status": (
                "Estimated from the configured supplier lead time"
            ),
            "unit_cost": unit_cost,
            "estimated_cost": estimated_cost,
            "cost_status": (
                "Estimated using the mapped supplier unit cost; "
                "excludes freight, taxes, and emergency premiums"
            ),
            "stockout_risk": (
                "Requires review against the supplier lead time"
            ),
            "supplier_evidence": {
                "completed_deliveries": delivery_performance.get(
                    "completed_deliveries"
                ),
                "evidence_level": delivery_performance.get(
                    "evidence_level"
                ),
                "overdue_open_shipments": delivery_performance.get(
                    "overdue_open_shipments"
                ),
            },
            "assumptions": [
                "The alternative supplier can accept a new order.",
                "The configured supplier lead time is achievable.",
                "Demand remains at the current estimated daily rate.",
                "Only future-dated or today-dated ordered and in-transit purchase orders are included as dependable incoming stock.",
                "Delayed, overdue, and undated purchase orders are excluded from the planning inventory position.",
                "The mapped unit cost is not a confirmed emergency quote.",
            ],
            "evidence": [
                "Active product-supplier mapping",
                "Existing supplier ranking",
                "Configured lead time, unit cost, and MOQ",
                "Current available stock and estimated daily demand",
            ],
        })

    return scenarios


def _build_transfer_scenarios(
    db,
    shipment,
    period_days,
):
    """Find warehouses with stock that may be transferred safely."""
    product = shipment.get("product") or {}
    recipient = shipment.get("warehouse") or {}
    recipient_inventory = shipment.get("inventory_impact") or {}

    product_id = product.get("id")
    recipient_warehouse_id = recipient.get("id")

    if not product_id or not recipient_warehouse_id:
        return []

    from app.models import Product

    product_record = db.query(Product).filter(
        Product.id == product_id
    ).first()

    if not product_record:
        return []

    safety_stock = _number(product_record.safety_stock)
    recipient_available = _number(
        recipient_inventory.get("available_stock")
    )
    recipient_daily_demand = _number(
        recipient_inventory.get("average_daily_demand")
    )

    recipient_need = _get_recipient_shortage(
        recipient_available,
        recipient_daily_demand,
        safety_stock,
    )

    if recipient_need <= 0:
        return []

    start_date = date.today() - timedelta(days=period_days - 1)

    donor_rows = (
        db.query(
            Inventory,
            Warehouse,
        )
        .join(
            Warehouse,
            Warehouse.id == Inventory.warehouse_id,
        )
        .filter(
            Inventory.product_id == product_id,
            Inventory.warehouse_id != recipient_warehouse_id,
        )
        .all()
    )

    scenarios = []

    for donor_inventory, donor_warehouse in donor_rows:
        donor_available = max(
            0,
            _number(donor_inventory.quantity_on_hand)
            - _number(donor_inventory.quantity_reserved),
        )

        sales_total = (
            db.query(
                func.coalesce(func.sum(DailySale.quantity_sold), 0)
            )
            .filter(
                DailySale.product_id == product_id,
                DailySale.warehouse_id == donor_warehouse.id,
                DailySale.sale_date >= start_date,
            )
            .scalar()
        )

        donor_daily_demand = (
            _number(sales_total) / period_days
        )

        # Retain both safety stock and approximately seven days
        # of the donor warehouse's own demand.
        donor_protected_stock = (
            safety_stock
            + math.ceil(donor_daily_demand * 7)
        )

        transferable_surplus = max(
            0,
            math.floor(
                donor_available - donor_protected_stock
            ),
        )

        transfer_quantity = min(
            recipient_need,
            transferable_surplus,
        )

        if transfer_quantity <= 0:
            continue

        scenarios.append({
            "strategy": "warehouse_transfer",
            "title": (
                f"Transfer from {donor_warehouse.code}"
            ),
            "description": (
                "Move available stock from another warehouse "
                "while retaining a demand buffer for the donor."
            ),
            "source_warehouse": {
                "warehouse_id": donor_warehouse.id,
                "warehouse_code": donor_warehouse.code,
                "warehouse_city": donor_warehouse.city,
            },
            "destination_warehouse": {
                "warehouse_id": recipient_warehouse_id,
                "warehouse_code": recipient.get("code"),
                "warehouse_city": recipient.get("city"),
            },
            "recommended_transfer_quantity": transfer_quantity,
            "recipient_estimated_need": recipient_need,
            "donor_available_stock": donor_available,
            "donor_daily_demand": round(
                donor_daily_demand,
                2,
            ),
            "donor_protected_stock": donor_protected_stock,
            "remaining_donor_stock_after_transfer": (
                donor_available - transfer_quantity
            ),
            "estimated_cost": None,
            "cost_status": (
                "Unavailable: warehouse transfer cost data is not stored"
            ),
            "estimated_recovery_days": None,
            "recovery_time_status": (
                "Unavailable: warehouse transfer lead time is not stored"
            ),
            "stockout_risk": (
                "Partial or full coverage depends on transfer execution"
            ),
            "assumptions": [
                "The donor warehouse can release the recommended quantity.",
                "Seven days of donor demand and product safety stock "
                "remain protected.",
                "Transfer logistics and handling costs are not included.",
                "Transfer arrival time has not been estimated.",
            ],
            "evidence": [
                "Donor warehouse inventory after reservations",
                "Donor warehouse sales over the analysis period",
                "Product safety stock",
                "Recipient warehouse estimated demand and available stock",
            ],
        })

    return scenarios


def calculate_recovery_scenarios(
    db,
    period_days=30,
    shipment_id=None,
    product_id=None,
    warehouse_id=None,
):
    """
    Compare recovery strategies for delayed shipments.

    This service is read-only. It does not create purchase orders,
    change inventory, or execute warehouse transfers.
    """
    disruptions = calculate_shipment_disruptions(
        db,
        period_days=period_days,
    )

    impacts = calculate_shipment_inventory_impact(
        db,
        period_days=period_days,
    )

    impact_by_shipment = {
        item.get("shipment_id"): item
        for item in impacts
    }

    results = []

    for shipment in disruptions:
        if shipment.get("shipment_state") != "Delayed":
            continue

        if shipment_id is not None and shipment.get("shipment_id") != shipment_id:
            continue

        product = shipment.get("product") or {}
        warehouse = shipment.get("warehouse") or {}

        if product_id is not None and product.get("id") != product_id:
            continue

        if warehouse_id is not None and warehouse.get("id") != warehouse_id:
            continue

        impact = impact_by_shipment.get(
            shipment.get("shipment_id"),
            {},
        )

        scenarios = [
            _build_wait_scenario(shipment, impact)
        ]

        scenarios.extend(
            _build_alternative_supplier_scenarios(
                db,
                shipment,
                period_days,
            )
        )

        scenarios.extend(
            _build_transfer_scenarios(
                db,
                shipment,
                period_days,
            )
        )

        results.append({
            "shipment_id": shipment.get("shipment_id"),
            "tracking_reference": shipment.get("tracking_reference"),
            "delay_days": shipment.get("delay_days"),
            "severity": shipment.get("severity"),
            "product": product,
            "supplier": shipment.get("supplier"),
            "warehouse": warehouse,
            "current_inventory_impact": impact.get(
                "inventory_impact_level",
                "Unknown",
            ),
            "scenario_count": len(scenarios),
            "scenarios": scenarios,
            "decision_note": (
                "Scenarios are estimates for human review. "
                "They are not confirmed supplier commitments or "
                "automated operational actions."
            ),
        })

    return {
        "period_days": period_days,
        "total_delayed_shipments_analyzed": len(results),
        "total_scenarios": sum(
            item["scenario_count"] for item in results
        ),
        "strategy_summary": {
            "wait_for_shipment": sum(
                scenario["strategy"] == "wait_for_shipment"
                for item in results
                for scenario in item["scenarios"]
            ),
            "alternative_supplier": sum(
                scenario["strategy"] == "alternative_supplier"
                for item in results
                for scenario in item["scenarios"]
            ),
            "warehouse_transfer": sum(
                scenario["strategy"] == "warehouse_transfer"
                for item in results
                for scenario in item["scenarios"]
            ),
        },
        "read_only": True,
        "data": results,
    }
