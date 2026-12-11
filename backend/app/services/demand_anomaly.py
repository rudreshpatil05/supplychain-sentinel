from datetime import date, timedelta

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.models import DailySale, Product, Warehouse


DEFAULT_RECENT_DAYS = 7
DEFAULT_BASELINE_DAYS = 28
DEFAULT_CHANGE_THRESHOLD_PCT = 30.0
DEFAULT_MIN_DAILY_CHANGE = 0.5
MINIMUM_BASELINE_UNITS = 7


def detect_demand_anomalies(
    db: Session,
    recent_days: int = DEFAULT_RECENT_DAYS,
    baseline_days: int = DEFAULT_BASELINE_DAYS,
    change_threshold_pct: float = DEFAULT_CHANGE_THRESHOLD_PCT,
    min_daily_change: float = DEFAULT_MIN_DAILY_CHANGE,
):
    """
    Detect unusual demand increases and decreases for each
    product at each warehouse.

    Recent demand is compared against the preceding baseline period.
    This function only reads sales data; it does not modify the database.
    """

    today = date.today()

    recent_start = today - timedelta(days=recent_days - 1)
    baseline_start = recent_start - timedelta(days=baseline_days)

    recent_units_expression = case(
        (
            DailySale.sale_date >= recent_start,
            DailySale.quantity_sold,
        ),
        else_=0,
    )

    baseline_units_expression = case(
        (
            DailySale.sale_date < recent_start,
            DailySale.quantity_sold,
        ),
        else_=0,
    )

    records = (
        db.query(
            Product.id.label("product_id"),
            Product.sku,
            Product.name.label("product_name"),
            Warehouse.id.label("warehouse_id"),
            Warehouse.code.label("warehouse_code"),
            Warehouse.city.label("warehouse_city"),
            func.coalesce(
                func.sum(recent_units_expression), 0
            ).label("recent_units"),
            func.coalesce(
                func.sum(baseline_units_expression), 0
            ).label("baseline_units"),
        )
        .join(Product, DailySale.product_id == Product.id)
        .join(Warehouse, DailySale.warehouse_id == Warehouse.id)
        .filter(
            DailySale.sale_date >= baseline_start,
            DailySale.sale_date <= today,
        )
        .group_by(
            Product.id,
            Product.sku,
            Product.name,
            Warehouse.id,
            Warehouse.code,
            Warehouse.city,
        )
        .order_by(Product.sku, Warehouse.code)
        .all()
    )

    anomalies = []
    excluded_low_baseline_count = 0

    for row in records:
        recent_units = int(row.recent_units or 0)
        baseline_units = int(row.baseline_units or 0)

        # Ignore products without enough historical demand.
        if baseline_units < MINIMUM_BASELINE_UNITS:
            excluded_low_baseline_count += 1
            continue

        baseline_daily_demand = baseline_units / baseline_days
        recent_daily_demand = recent_units / recent_days

        if baseline_daily_demand <= 0:
            continue

        change_pct = (
            (recent_daily_demand - baseline_daily_demand)
            / baseline_daily_demand
        ) * 100

        absolute_daily_change = abs(
            recent_daily_demand - baseline_daily_demand
        )

        # Ignore small changes to avoid noisy alerts.
        if (
            abs(change_pct) < change_threshold_pct
            or absolute_daily_change < min_daily_change
        ):
            continue

        if change_pct > 0:
            anomaly_type = "Demand Spike"
            direction = "Increase"
        else:
            anomaly_type = "Demand Drop"
            direction = "Decrease"

        absolute_change_pct = abs(change_pct)

        if absolute_change_pct >= 100:
            severity = "Critical"
        elif absolute_change_pct >= 50:
            severity = "High"
        else:
            severity = "Medium"

        if direction == "Increase":
            reason = (
                f"Recent average demand increased by "
                f"{absolute_change_pct:.2f}% compared with "
                f"the previous {baseline_days}-day baseline."
            )
        else:
            reason = (
                f"Recent average demand decreased by "
                f"{absolute_change_pct:.2f}% compared with "
                f"the previous {baseline_days}-day baseline."
            )

        anomalies.append(
            {
                "product_id": row.product_id,
                "sku": row.sku,
                "product_name": row.product_name,
                "warehouse_id": row.warehouse_id,
                "warehouse_code": row.warehouse_code,
                "warehouse_city": row.warehouse_city,
                "anomaly_type": anomaly_type,
                "direction": direction,
                "severity": severity,
                "baseline_period_days": baseline_days,
                "recent_period_days": recent_days,
                "baseline_units_sold": baseline_units,
                "recent_units_sold": recent_units,
                "baseline_daily_demand": round(
                    baseline_daily_demand, 2
                ),
                "recent_daily_demand": round(
                    recent_daily_demand, 2
                ),
                "change_percentage": round(change_pct, 2),
                "absolute_daily_change": round(
                    absolute_daily_change, 2
                ),
                "reason": reason,
            }
        )

    severity_order = {
        "Critical": 0,
        "High": 1,
        "Medium": 2,
    }

    anomalies.sort(
        key=lambda item: (
            severity_order[item["severity"]],
            -abs(item["change_percentage"]),
        )
    )

    return {
        "baseline_period_days": baseline_days,
        "recent_period_days": recent_days,
        "change_threshold_percentage": change_threshold_pct,
        "minimum_daily_change": min_daily_change,
        "minimum_baseline_units": MINIMUM_BASELINE_UNITS,
        "total_product_warehouse_pairs_analyzed": len(records),
        "excluded_low_baseline_count": excluded_low_baseline_count,
        "total_anomalies": len(anomalies),
        "anomaly_summary": {
            "demand_spikes": sum(
                item["direction"] == "Increase"
                for item in anomalies
            ),
            "demand_drops": sum(
                item["direction"] == "Decrease"
                for item in anomalies
            ),
            "critical": sum(
                item["severity"] == "Critical"
                for item in anomalies
            ),
            "high": sum(
                item["severity"] == "High"
                for item in anomalies
            ),
            "medium": sum(
                item["severity"] == "Medium"
                for item in anomalies
            ),
        },
        "data": anomalies,
    }
