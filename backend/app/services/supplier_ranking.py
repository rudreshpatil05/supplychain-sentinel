from sqlalchemy.orm import Session

from app.models import Product, ProductSupplier, Supplier
from app.services.supplier_performance import get_supplier_performance


# Ranking weights. All component scores are on a 0-100 scale.
WEIGHTS = {
    "reliability": 0.40,
    "lead_time": 0.25,
    "cost": 0.25,
    "preferred": 0.05,
    "evidence": 0.05,
}

# Conservative adjustment: observed delivery performance gains
# influence as the number of completed deliveries increases.
EVIDENCE_PRIOR_DELIVERIES = 10


def _lower_is_better_score(value, values):
    """
    Convert a value into a 0-100 score where lower is better.

    Example: a lower lead time or lower unit cost receives
    a higher score relative to the other eligible suppliers.
    """

    lowest = min(values)
    highest = max(values)

    if highest == lowest:
        return 100.0

    return round(
        ((highest - value) / (highest - lowest)) * 100,
        2,
    )


def rank_suppliers_for_product(
    db: Session,
    product_id: int,
):
    """
    Rank active suppliers mapped to one product.

    This function is read-only. It does not create purchase
    orders, change supplier mappings, or modify inventory.
    """

    product = (
        db.query(Product)
        .filter(Product.id == product_id)
        .first()
    )

    if product is None:
        return None

    mappings = (
        db.query(ProductSupplier, Supplier)
        .join(
            Supplier,
            Supplier.id == ProductSupplier.supplier_id,
        )
        .filter(
            ProductSupplier.product_id == product_id,
            ProductSupplier.is_active.is_(True),
            Supplier.id.isnot(None),
        )
        .all()
    )

    if not mappings:
        return {
            "product": {
                "product_id": product.id,
                "sku": product.sku,
                "product_name": product.name,
            },
            "candidate_count": 0,
            "ranking_method": "No active product-supplier mappings found.",
            "weights": WEIGHTS,
            "data": [],
        }

    performance_by_supplier = {
        item["supplier_id"]: item
        for item in get_supplier_performance(db)
    }

    lead_times = [
        mapping.lead_time_days
        for mapping, supplier in mappings
    ]

    costs = [
        float(mapping.unit_cost)
        for mapping, supplier in mappings
    ]

    ranked = []

    for mapping, supplier in mappings:
        performance = performance_by_supplier.get(
            supplier.id,
            {},
        )

        completed = performance.get("completed_deliveries", 0)
        on_time_rate = performance.get("on_time_delivery_rate")
        baseline = float(supplier.reliability_score or 0)

        # Confidence increases with the number of completed deliveries.
        evidence_confidence = (
            completed
            / (completed + EVIDENCE_PRIOR_DELIVERIES)
            * 100
            if completed > 0
            else 0.0
        )

        # If no completed delivery exists, use the baseline score.
        # Otherwise, gradually blend measured performance with baseline.
        if on_time_rate is None:
            reliability_estimate = baseline
        else:
            confidence_ratio = evidence_confidence / 100

            reliability_estimate = (
                float(on_time_rate) * confidence_ratio
                + baseline * (1 - confidence_ratio)
            )

        reliability_estimate = round(reliability_estimate, 2)

        lead_time_score = _lower_is_better_score(
            mapping.lead_time_days,
            lead_times,
        )

        cost_score = _lower_is_better_score(
            float(mapping.unit_cost),
            costs,
        )

        preferred_score = (
            100.0 if mapping.is_preferred else 0.0
        )

        component_scores = {
            "reliability": reliability_estimate,
            "lead_time": lead_time_score,
            "cost": cost_score,
            "preferred": preferred_score,
            "evidence": round(evidence_confidence, 2),
        }

        total_score = round(
            sum(
                component_scores[key] * WEIGHTS[key]
                for key in WEIGHTS
            ),
            2,
        )

        ranked.append(
            {
                "supplier_id": supplier.id,
                "supplier_code": supplier.code,
                "supplier_name": supplier.name,
                "ranking_score": total_score,
                "product_supplier_details": {
                    "unit_cost": round(float(mapping.unit_cost), 2),
                    "lead_time_days": mapping.lead_time_days,
                    "minimum_order_quantity": (
                        mapping.minimum_order_quantity
                    ),
                    "is_preferred": mapping.is_preferred,
                },
                "delivery_performance": {
                    "completed_deliveries": completed,
                    "on_time_delivery_rate": on_time_rate,
                    "average_delay_days": performance.get(
                        "average_delay_days"
                    ),
                    "overdue_open_shipments": performance.get(
                        "overdue_open_shipments",
                        0,
                    ),
                    "baseline_reliability_score": baseline,
                    "adjusted_reliability_estimate": (
                        reliability_estimate
                    ),
                    "evidence_confidence": round(
                        evidence_confidence,
                        2,
                    ),
                    "evidence_level": performance.get(
                        "evidence_level",
                        "No Evidence",
                    ),
                },
                "component_scores": component_scores,
                "ranking_explanation": (
                    "Score combines adjusted reliability, relative "
                    "lead time, relative cost, preferred status, "
                    "and delivery evidence confidence."
                ),
            }
        )

    ranked.sort(
        key=lambda item: (
            -item["ranking_score"],
            item["product_supplier_details"]["unit_cost"],
            item["product_supplier_details"]["lead_time_days"],
        )
    )

    for position, item in enumerate(ranked, start=1):
        item["rank"] = position

    return {
        "product": {
            "product_id": product.id,
            "sku": product.sku,
            "product_name": product.name,
        },
        "candidate_count": len(ranked),
        "ranking_method": (
            "Weighted decision-support score. Cost and lead-time "
            "scores are relative to active mapped suppliers for "
            "this product. Delivery evidence is adjusted for sample size."
        ),
        "weights": WEIGHTS,
        "data": ranked,
    }
