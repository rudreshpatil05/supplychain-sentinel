
from app.services.supplier_performance import get_supplier_performance


# Risk component weights. Every component is scored from 0 to 100.
# A higher component score means greater supplier risk.
RISK_WEIGHTS = {
    "baseline_reliability_risk": 0.35,
    "late_delivery_risk": 0.40,
    "overdue_shipment_risk": 0.25,
}

# Evidence confidence uses the same prior sample size as supplier ranking.
EVIDENCE_PRIOR_DELIVERIES = 10

RISK_THRESHOLDS = {
    "low": 25,
    "medium": 40,
    "high": 75,
}


def _clamp_score(value):
    """Keep a risk component between 0 and 100."""
    return round(max(0.0, min(100.0, float(value))), 2)


def _get_risk_level(score):
    """Convert a numeric risk score into a readable risk level."""
    if score >= RISK_THRESHOLDS["high"]:
        return "Critical"

    if score >= RISK_THRESHOLDS["medium"]:
        return "High"

    if score >= RISK_THRESHOLDS["low"]:
        return "Medium"

    return "Low"


def _get_recommended_action(risk_level):
    """Return a practical action based on the supplier's risk level."""
    actions = {
        "Critical": (
            "Immediately review overdue shipments, assess stockout "
            "exposure, and evaluate alternative suppliers."
        ),
        "High": (
            "Prioritize supplier follow-up, monitor open shipments, "
            "and evaluate backup supply options."
        ),
        "Medium": (
            "Monitor delivery performance and review upcoming "
            "purchase orders for potential delays."
        ),
        "Low": (
            "Continue normal supplier monitoring and periodically "
            "review delivery performance."
        ),
    }

    return actions[risk_level]


def _build_supplier_risk(performance):
    """
    Calculate a risk score from existing supplier performance metrics.

    Missing completed-delivery history falls back to the supplier's
    baseline reliability score. Missing history is never treated as
    proof of perfect or failed delivery performance.
    """

    baseline_reliability = _clamp_score(
        performance.get("baseline_reliability_score", 0)
    )

    completed_deliveries = performance.get(
        "completed_deliveries", 0
    )

    on_time_rate = performance.get("on_time_delivery_rate")

    open_shipments = performance.get("open_shipments", 0)

    overdue_open_shipments = performance.get(
        "overdue_open_shipments", 0
    )

    total_purchase_orders = performance.get(
        "total_purchase_orders", 0
    )

    orders_without_shipment = performance.get(
        "orders_without_shipment", 0
    )

    # Component 1: lower baseline reliability means higher risk.
    baseline_reliability_risk = (
        100.0 - baseline_reliability
    )

    # Component 2: use observed delivery performance when available.
    # Otherwise, fall back to baseline reliability.
    if on_time_rate is None:
        late_delivery_risk = baseline_reliability_risk
        delivery_evidence_available = False
    else:
        late_delivery_risk = 100.0 - _clamp_score(on_time_rate)
        delivery_evidence_available = True

    # Component 3: measure the proportion of open shipments that
    # are already overdue. No open shipments means no current
    # overdue-shipment exposure.
    if open_shipments > 0:
        overdue_shipment_risk = _clamp_score(
            overdue_open_shipments / open_shipments * 100
        )
    else:
        overdue_shipment_risk = 0.0

    component_scores = {
        "baseline_reliability_risk": round(
            baseline_reliability_risk, 2
        ),
        "late_delivery_risk": round(
            late_delivery_risk, 2
        ),
        "overdue_shipment_risk": round(
            overdue_shipment_risk, 2
        ),
    }

    risk_score = round(
        sum(
            component_scores[key] * RISK_WEIGHTS[key]
            for key in RISK_WEIGHTS
        ),
        2,
    )

    risk_level = _get_risk_level(risk_score)

    # Evidence confidence is reported separately. It does not
    # artificially lower risk when there is little delivery history.
    evidence_confidence = round(
        completed_deliveries
        / (completed_deliveries + EVIDENCE_PRIOR_DELIVERIES)
        * 100,
        2,
    ) if completed_deliveries > 0 else 0.0

    evidence_level = performance.get(
        "evidence_level", "No Evidence"
    )

    reasons = []

    if baseline_reliability < 70:
        reasons.append(
            "Supplier baseline reliability is below 70."
        )

    if delivery_evidence_available:
        if performance.get("late_deliveries", 0) > 0:
            reasons.append(
                f"{performance['late_deliveries']} completed "
                "delivery or deliveries arrived late."
            )

        if performance.get("on_time_delivery_rate", 0) < 90:
            reasons.append(
                "Observed on-time delivery rate is below 90%."
            )
    else:
        reasons.append(
            "No completed delivery history is available; "
            "baseline reliability is used for delivery risk."
        )

    if overdue_open_shipments > 0:
        reasons.append(
            f"{overdue_open_shipments} open shipment or shipments "
            "are overdue."
        )

    if orders_without_shipment > 0:
        reasons.append(
            f"{orders_without_shipment} purchase order or orders "
            "have no associated shipment record."
        )

    if not reasons:
        reasons.append(
            "No significant supplier risk indicators were found "
            "in the available delivery data."
        )

    return {
        "supplier_id": performance["supplier_id"],
        "supplier_code": performance["supplier_code"],
        "supplier_name": performance["supplier_name"],
        "risk_score": risk_score,
        "risk_level": risk_level,
        "recommended_action": _get_recommended_action(risk_level),
        "component_scores": component_scores,
        "weights": RISK_WEIGHTS,
        "delivery_metrics": {
            "baseline_reliability_score": baseline_reliability,
            "total_purchase_orders": total_purchase_orders,
            "orders_without_shipment": orders_without_shipment,
            "completed_deliveries": completed_deliveries,
            "on_time_deliveries": performance.get(
                "on_time_deliveries", 0
            ),
            "late_deliveries": performance.get(
                "late_deliveries", 0
            ),
            "on_time_delivery_rate": on_time_rate,
            "average_delay_days": performance.get(
                "average_delay_days"
            ),
            "open_shipments": open_shipments,
            "overdue_open_shipments": overdue_open_shipments,
        },
        "evidence": {
            "evidence_level": evidence_level,
            "evidence_confidence": evidence_confidence,
            "delivery_evidence_available": delivery_evidence_available,
        },
        "risk_reasons": reasons,
    }


def get_supplier_risk_intelligence(db):
    """
    Generate a read-only risk assessment for every supplier.

    Uses existing historical supplier performance metrics.
    Does not update suppliers, purchase orders, or shipments.
    """

    performance_records = get_supplier_performance(db)

    results = [
        _build_supplier_risk(performance)
        for performance in performance_records
    ]

    results.sort(
        key=lambda item: (
            -item["risk_score"],
            item["supplier_code"],
        )
    )

    risk_summary = {
        "Critical": 0,
        "High": 0,
        "Medium": 0,
        "Low": 0,
    }

    for item in results:
        risk_summary[item["risk_level"]] += 1

    return {
        "total_suppliers": len(results),
        "risk_level_summary": risk_summary,
        "suppliers_needing_attention": (
            risk_summary["Critical"] + risk_summary["High"]
        ),
        "scoring_method": (
            "Weighted supplier risk score using baseline reliability, "
            "observed late-delivery performance, and overdue open "
            "shipment exposure. Evidence confidence is reported "
            "separately."
        ),
        "weights": RISK_WEIGHTS,
        "read_only": True,
        "data": results,
    }
