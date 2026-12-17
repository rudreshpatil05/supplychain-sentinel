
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

    A pair is analyzed only when every expected calendar date
    has a DailySale record in both comparison windows.

    Missing records are treated as incomplete data, not zero demand.

    This function only reads sales data.
    """

    today = date.today()

    recent_start = today - timedelta(days=recent_days - 1)
    baseline_start = recent_start - timedelta(days=baseline_days)

    baseline_end = recent_start - timedelta(days=1)

    recent_condition = DailySale.sale_date >= recent_start
    baseline_condition = DailySale.sale_date < recent_start

    recent_units_expression = case(
        (recent_condition, DailySale.quantity_sold),
        else_=0,
    )

    baseline_units_expression = case(
        (baseline_condition, DailySale.quantity_sold),
        else_=0,
    )

    recent_date_expression = case(
        (recent_condition, DailySale.sale_date),
        else_=None,
    )

    baseline_date_expression = case(
        (baseline_condition, DailySale.sale_date),
        else_=None,
    )

    # Aggregate sales and coverage for each pair that has records.
    records = (
        db.query(
            DailySale.product_id.label("product_id"),
            DailySale.warehouse_id.label("warehouse_id"),
            func.coalesce(
                func.sum(recent_units_expression), 0
            ).label("recent_units"),
            func.coalesce(
                func.sum(baseline_units_expression), 0
            ).label("baseline_units"),
            func.count(
                func.distinct(recent_date_expression)
            ).label("recent_days_covered"),
            func.count(
                func.distinct(baseline_date_expression)
            ).label("baseline_days_covered"),
            func.max(DailySale.sale_date).label("latest_sale_date"),
        )
        .filter(
            DailySale.sale_date >= baseline_start,
            DailySale.sale_date <= today,
        )
        .group_by(
            DailySale.product_id,
            DailySale.warehouse_id,
        )
        .all()
    )

    # Index the aggregate results for fast pair lookup.
    records_by_pair = {
        (row.product_id, row.warehouse_id): row
        for row in records
    }

    # Build the complete product × warehouse combination list.
    products = db.query(Product).order_by(Product.sku).all()
    warehouses = db.query(Warehouse).order_by(Warehouse.code).all()

    anomalies = []
    incomplete_data = []

    excluded_low_baseline_count = 0
    current_pairs = 0
    stale_pairs = 0
    incomplete_pairs = 0

    latest_overall_sale_date = None

    for product in products:
        for warehouse in warehouses:
            pair_key = (product.id, warehouse.id)
            row = records_by_pair.get(pair_key)

            if row is None:
                recent_units = 0
                baseline_units = 0
                recent_covered = 0
                baseline_covered = 0
                latest_sale_date = None
            else:
                recent_units = int(row.recent_units or 0)
                baseline_units = int(row.baseline_units or 0)
                recent_covered = int(row.recent_days_covered or 0)
                baseline_covered = int(row.baseline_days_covered or 0)
                latest_sale_date = row.latest_sale_date

            if (
                latest_sale_date is not None
                and (
                    latest_overall_sale_date is None
                    or latest_sale_date > latest_overall_sale_date
                )
            ):
                latest_overall_sale_date = latest_sale_date

            # Preserve this metric even when the pair is incomplete.
            if baseline_units < MINIMUM_BASELINE_UNITS:
                excluded_low_baseline_count += 1

            missing_recent_days = max(0, recent_days - recent_covered)
            missing_baseline_days = max(
                0, baseline_days - baseline_covered
            )

            is_complete = (
                missing_recent_days == 0
                and missing_baseline_days == 0
            )

            if not is_complete:
                incomplete_pairs += 1

                # A pair with no record today is considered stale.
                pair_status = (
                    "stale"
                    if latest_sale_date is None or latest_sale_date < today
                    else "incomplete"
                )

                if pair_status == "stale":
                    stale_pairs += 1

                incomplete_data.append(
                    {
                        "product_id": product.id,
                        "sku": product.sku,
                        "product_name": product.name,
                        "warehouse_id": warehouse.id,
                        "warehouse_code": warehouse.code,
                        "warehouse_city": warehouse.city,
                        "status": pair_status,
                        "latest_sale_date": (
                            latest_sale_date.isoformat()
                            if latest_sale_date
                            else None
                        ),
                        "recent_days_expected": recent_days,
                        "recent_days_covered": recent_covered,
                        "missing_recent_days": missing_recent_days,
                        "baseline_days_expected": baseline_days,
                        "baseline_days_covered": baseline_covered,
                        "missing_baseline_days": missing_baseline_days,
                        "reason": (
                            "No sales records found in the comparison "
                            "window."
                            if latest_sale_date is None
                            else (
                                "Latest sales record is not today."
                                if pair_status == "stale"
                                else (
                                    "One or more expected daily sales "
                                    "records are missing."
                                )
                            )
                        ),
                    }
                )

                # Never calculate an anomaly using incomplete coverage.
                continue

            current_pairs += 1

            # Ignore pairs without enough historical demand.
            if baseline_units < MINIMUM_BASELINE_UNITS:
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
                    "product_id": product.id,
                    "sku": product.sku,
                    "product_name": product.name,
                    "warehouse_id": warehouse.id,
                    "warehouse_code": warehouse.code,
                    "warehouse_city": warehouse.city,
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

    days_since_latest = (
        (today - latest_overall_sale_date).days
        if latest_overall_sale_date
        else None
    )

    total_pairs = len(products) * len(warehouses)

    return {
        "baseline_period_days": baseline_days,
        "recent_period_days": recent_days,
        "change_threshold_percentage": change_threshold_pct,
        "minimum_daily_change": min_daily_change,
        "minimum_baseline_units": MINIMUM_BASELINE_UNITS,

        "total_product_warehouse_pairs_analyzed": total_pairs,
        "pairs_used_for_anomaly_analysis": current_pairs,
        "excluded_low_baseline_count": excluded_low_baseline_count,

        "data_freshness": {
            "status": (
                "current"
                if total_pairs > 0 and current_pairs == total_pairs
                else "degraded"
            ),
            "latest_sale_date": (
                latest_overall_sale_date.isoformat()
                if latest_overall_sale_date
                else None
            ),
            "days_since_latest_sale": days_since_latest,
            "recent_days_expected": recent_days,
            "baseline_days_expected": baseline_days,
            "total_pairs": total_pairs,
            "current_pairs": current_pairs,
            "stale_pairs": stale_pairs,
            "incomplete_pairs": incomplete_pairs,
        },

        "total_incomplete_pairs": incomplete_pairs,
        "incomplete_data": incomplete_data,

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
