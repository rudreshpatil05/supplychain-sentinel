
from datetime import date

from sqlalchemy.orm import Session

from app.models import PurchaseOrder, Shipment, Supplier


def get_supplier_performance(db: Session):
    """
    Calculate historical delivery performance for every supplier.

    Only shipments with an actual delivery date are counted
    as completed deliveries.

    Undelivered overdue shipments are reported separately.
    """

    today = date.today()

    # Start with every supplier so suppliers with no purchase
    # orders are also included in the performance report.
    records = (
        db.query(
            Supplier,
            PurchaseOrder,
            Shipment,
        )
        .outerjoin(
            PurchaseOrder,
            PurchaseOrder.supplier_id == Supplier.id,
        )
        .outerjoin(
            Shipment,
            Shipment.purchase_order_id == PurchaseOrder.id,
        )
        .order_by(Supplier.code)
        .all()
    )

    performance = {}

    for supplier, purchase_order, shipment in records:

        if supplier.id not in performance:
            performance[supplier.id] = {
                "supplier_id": supplier.id,
                "supplier_code": supplier.code,
                "supplier_name": supplier.name,
                "baseline_reliability_score": float(
                    supplier.reliability_score
                ),
                "total_purchase_orders": 0,
                "orders_without_shipment": 0,
                "completed_deliveries": 0,
                "on_time_deliveries": 0,
                "late_deliveries": 0,
                "total_completed_delay_days": 0,
                "open_shipments": 0,
                "overdue_open_shipments": 0,
            }

        metrics = performance[supplier.id]

        # A supplier without purchase orders still appears
        # in the report, with zero activity.
        if purchase_order is None:
            continue

        metrics["total_purchase_orders"] += 1

        # A purchase order may not have a shipment record yet.
        if shipment is None:
            metrics["orders_without_shipment"] += 1
            continue

        # An actual delivery date confirms completion.
        if shipment.actual_delivery_date is not None:

            delay_days = max(
                0,
                (
                    shipment.actual_delivery_date
                    - shipment.expected_delivery_date
                ).days,
            )

            metrics["completed_deliveries"] += 1
            metrics["total_completed_delay_days"] += delay_days

            if delay_days == 0:
                metrics["on_time_deliveries"] += 1
            else:
                metrics["late_deliveries"] += 1

        else:
            # No actual date means the shipment is still open.
            metrics["open_shipments"] += 1

            if shipment.expected_delivery_date < today:
                metrics["overdue_open_shipments"] += 1

    results = []

    for metrics in performance.values():

        completed = metrics["completed_deliveries"]
        on_time = metrics["on_time_deliveries"]

        if completed > 0:
            on_time_rate = round(
                (on_time / completed) * 100,
                2,
            )

            average_delay = round(
                metrics["total_completed_delay_days"] / completed,
                2,
            )
        else:
            # None means there is not enough completed-delivery
            # evidence to calculate these metrics.
            on_time_rate = None
            average_delay = None

        # Evidence level describes sample size, not quality.
        if completed == 0:
            evidence_level = "No Evidence"
        elif completed < 5:
            evidence_level = "Low"
        elif completed < 20:
            evidence_level = "Moderate"
        else:
            evidence_level = "Strong"

        results.append(
            {
                "supplier_id": metrics["supplier_id"],
                "supplier_code": metrics["supplier_code"],
                "supplier_name": metrics["supplier_name"],
                "baseline_reliability_score": (
                    metrics["baseline_reliability_score"]
                ),
                "total_purchase_orders": (
                    metrics["total_purchase_orders"]
                ),
                "orders_without_shipment": (
                    metrics["orders_without_shipment"]
                ),
                "completed_deliveries": completed,
                "on_time_deliveries": on_time,
                "late_deliveries": metrics["late_deliveries"],
                "on_time_delivery_rate": on_time_rate,
                "average_delay_days": average_delay,
                "open_shipments": metrics["open_shipments"],
                "overdue_open_shipments": (
                    metrics["overdue_open_shipments"]
                ),
                "evidence_level": evidence_level,
            }
        )

    return results
