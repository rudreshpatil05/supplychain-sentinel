from datetime import date, timedelta

from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from app.models import (
    DailySale,
    Inventory,
    Product,
    PurchaseOrder,
    Shipment,
    Supplier,
    Warehouse,
)


def classify_delay(delay_days: int) -> str:
    """Classify shipment delay severity."""
    if delay_days <= 0:
        return "None"
    if delay_days <= 2:
        return "Medium"
    if delay_days <= 6:
        return "High"
    return "Critical"


def calculate_shipment_disruptions(
    db: Session,
    period_days: int = 30,
):
    """
    Detect shipment delays and identify their inventory impact.

    Delay is calculated from expected and actual delivery dates.
    For undelivered shipments, today's date is used.
    """

    today = date.today()
    sales_start_date = today - timedelta(days=period_days - 1)

    sales_query = (
        db.query(
            DailySale.product_id.label("product_id"),
            DailySale.warehouse_id.label("warehouse_id"),
            func.sum(DailySale.quantity_sold).label("units_sold"),
        )
        .filter(DailySale.sale_date >= sales_start_date)
        .group_by(
            DailySale.product_id,
            DailySale.warehouse_id,
        )
        .subquery()
    )

    records = (
        db.query(
            Shipment,
            PurchaseOrder,
            Product,
            Supplier,
            Warehouse,
            Inventory,
            func.coalesce(
                sales_query.c.units_sold, 0
            ).label("units_sold"),
        )
        .join(
            PurchaseOrder,
            Shipment.purchase_order_id == PurchaseOrder.id,
        )
        .join(
            Product,
            PurchaseOrder.product_id == Product.id,
        )
        .join(
            Supplier,
            PurchaseOrder.supplier_id == Supplier.id,
        )
        .join(
            Warehouse,
            PurchaseOrder.warehouse_id == Warehouse.id,
        )
        .outerjoin(
            Inventory,
            and_(
                Inventory.product_id == PurchaseOrder.product_id,
                Inventory.warehouse_id == PurchaseOrder.warehouse_id,
            ),
        )
        .outerjoin(
            sales_query,
            and_(
                PurchaseOrder.product_id == sales_query.c.product_id,
                PurchaseOrder.warehouse_id == sales_query.c.warehouse_id,
            ),
        )
        .order_by(Shipment.expected_delivery_date)
        .all()
    )

    results = []

    for (
        shipment,
        purchase_order,
        product,
        supplier,
        warehouse,
        inventory,
        units_sold,
    ) in records:

        expected_date = shipment.expected_delivery_date
        actual_date = shipment.actual_delivery_date

        if actual_date is not None:
            delay_days = max(
                0,
                (actual_date - expected_date).days,
            )

            shipment_state = (
                "Delivered Late" if delay_days > 0
                else "Delivered On Time"
            )

        elif expected_date < today:
            delay_days = (today - expected_date).days
            shipment_state = "Delayed"

        else:
            delay_days = 0
            shipment_state = "In Transit"

        severity = classify_delay(delay_days)
        is_disrupted = delay_days > 0

        available_stock = None
        average_daily_demand = round(
            float(units_sold) / period_days, 2
        )
        days_of_cover = None

        if inventory is not None:
            available_stock = (
                inventory.quantity_on_hand
                - inventory.quantity_reserved
            )

            if average_daily_demand > 0:
                days_of_cover = round(
                    available_stock / average_daily_demand,
                    2,
                )

        results.append(
            {
                "shipment_id": shipment.id,
                "tracking_reference": shipment.tracking_reference,
                "carrier": shipment.carrier,
                "shipment_state": shipment_state,
                "is_disrupted": is_disrupted,
                "delay_days": delay_days,
                "severity": severity,
                "expected_delivery_date": expected_date.isoformat(),
                "actual_delivery_date": (
                    actual_date.isoformat()
                    if actual_date else None
                ),
                "purchase_order": {
                    "id": purchase_order.id,
                    "po_number": purchase_order.po_number,
                    "ordered_quantity": purchase_order.ordered_quantity,
                    "status": purchase_order.status,
                },
                "product": {
                    "id": product.id,
                    "sku": product.sku,
                    "name": product.name,
                },
                "supplier": {
                    "id": supplier.id,
                    "code": supplier.code,
                    "name": supplier.name,
                    "reliability_score": float(
                        supplier.reliability_score
                    ),
                },
                "warehouse": {
                    "id": warehouse.id,
                    "code": warehouse.code,
                    "city": warehouse.city,
                },
                "inventory_impact": {
                    "available_stock": available_stock,
                    "average_daily_demand": average_daily_demand,
                    "days_of_cover": days_of_cover,
                },
            }
        )

    return results
