from sqlalchemy.orm import Session

from app.services.shipment_disruption import (
    calculate_shipment_disruptions,
)


def classify_inventory_impact(
    available_stock,
    average_daily_demand,
    projected_stock,
    remaining_days_of_cover,
):
    """Classify potential inventory exposure during an extended delay."""

    if available_stock is None or average_daily_demand is None:
        return "Unknown"

    if average_daily_demand <= 0:
        return "Unknown"

    if projected_stock is None or remaining_days_of_cover is None:
        return "Unknown"

    if projected_stock <= 0 or remaining_days_of_cover <= 0:
        return "Critical"

    if remaining_days_of_cover <= 3:
        return "High"

    if remaining_days_of_cover <= 7:
        return "Medium"

    return "Low"


def calculate_shipment_inventory_impact(
    db: Session,
    period_days: int = 30,
):
    """
    Estimate inventory exposure caused by currently delayed shipments.

    Assumption:
    Each delayed shipment remains delayed for an additional period
    equal to its already-accrued delay.

    This is a planning scenario, not a confirmed delivery forecast.
    This function does not modify database records.
    """

    shipments = calculate_shipment_disruptions(
        db,
        period_days=period_days,
    )

    results = []

    for shipment in shipments:

        if shipment["shipment_state"] != "Delayed":
            continue

        delay_days = shipment["delay_days"]

        inventory = shipment["inventory_impact"]

        available_stock = inventory["available_stock"]
        average_daily_demand = inventory["average_daily_demand"]
        days_of_cover = inventory["days_of_cover"]

        projected_stock = None
        remaining_days_of_cover = None

        if (
            available_stock is not None
            and average_daily_demand is not None
        ):
            projected_stock = round(
                available_stock
                - (average_daily_demand * delay_days),
                2,
            )

        if days_of_cover is not None:
            remaining_days_of_cover = round(
                days_of_cover - delay_days,
                2,
            )

        impact_level = classify_inventory_impact(
            available_stock=available_stock,
            average_daily_demand=average_daily_demand,
            projected_stock=projected_stock,
            remaining_days_of_cover=remaining_days_of_cover,
        )

        if impact_level == "Critical":
            reason = (
                "The planning scenario indicates that available stock "
                "may be exhausted before the extended delay ends."
            )
        elif impact_level == "High":
            reason = (
                "Inventory cover is low under the extended-delay scenario."
            )
        elif impact_level == "Medium":
            reason = (
                "Inventory has limited buffer under the extended-delay scenario."
            )
        elif impact_level == "Low":
            reason = (
                "Current inventory appears to provide sufficient cover "
                "under the extended-delay scenario."
            )
        else:
            reason = (
                "Insufficient inventory or demand data to estimate "
                "the potential impact."
            )

        results.append(
            {
                "shipment_id": shipment["shipment_id"],
                "tracking_reference": shipment["tracking_reference"],
                "carrier": shipment["carrier"],
                "delay_days": delay_days,
                "severity": shipment["severity"],
                "expected_delivery_date": (
                    shipment["expected_delivery_date"]
                ),
                "purchase_order": shipment["purchase_order"],
                "product": shipment["product"],
                "supplier": shipment["supplier"],
                "warehouse": shipment["warehouse"],
                "inventory_impact_level": impact_level,
                "inventory_impact": {
                    "available_stock": available_stock,
                    "average_daily_demand": average_daily_demand,
                    "current_days_of_cover": days_of_cover,
                    "scenario_additional_delay_days": delay_days,
                    "projected_stock_after_scenario": projected_stock,
                    "estimated_remaining_days_of_cover": (
                        remaining_days_of_cover
                    ),
                },
                "impact_reason": reason,
            }
        )

    return results
