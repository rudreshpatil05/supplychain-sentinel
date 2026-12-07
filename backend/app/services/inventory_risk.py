from datetime import date, timedelta

from sqlalchemy import and_, func
from sqlalchemy.orm import Session

from app.models import Inventory, Product, Warehouse, DailySale


def calculate_inventory_risks(db: Session, period_days: int = 30):
    """
    Calculate inventory risk for every product at every warehouse.

    Available stock = quantity on hand - quantity reserved.
    Average daily demand = sales during the selected period / period days.
    """

    start_date = date.today() - timedelta(days=period_days - 1)

    sales_query = (
        db.query(
            DailySale.product_id.label("product_id"),
            DailySale.warehouse_id.label("warehouse_id"),
            func.sum(DailySale.quantity_sold).label("units_sold"),
        )
        .filter(DailySale.sale_date >= start_date)
        .group_by(
            DailySale.product_id,
            DailySale.warehouse_id,
        )
        .subquery()
    )

    records = (
        db.query(
            Inventory,
            Product,
            Warehouse,
            func.coalesce(sales_query.c.units_sold, 0).label("units_sold"),
        )
        .join(Product, Inventory.product_id == Product.id)
        .join(Warehouse, Inventory.warehouse_id == Warehouse.id)
        .outerjoin(
            sales_query,
            and_(
                Inventory.product_id == sales_query.c.product_id,
                Inventory.warehouse_id == sales_query.c.warehouse_id,
            ),
        )
        .order_by(Product.sku, Warehouse.code)
        .all()
    )

    results = []

    for inventory, product, warehouse, units_sold in records:
        available_stock = (
            inventory.quantity_on_hand - inventory.quantity_reserved
        )

        average_daily_demand = float(units_sold) / period_days

        if average_daily_demand > 0:
            days_of_cover = round(
                available_stock / average_daily_demand, 2
            )
        else:
            days_of_cover = None

        if available_stock <= product.safety_stock:
            risk_level = "Critical"
            reason = "Available stock is at or below safety stock."

        elif available_stock <= product.reorder_point:
            risk_level = "High"
            reason = "Available stock is at or below reorder point."

        elif days_of_cover is not None and days_of_cover <= 7:
            risk_level = "Medium"
            reason = "Inventory covers seven days or less of demand."

        else:
            risk_level = "Low"
            reason = "Inventory is currently above configured risk thresholds."

        results.append(
            {
                "product_id": product.id,
                "sku": product.sku,
                "product_name": product.name,
                "warehouse_id": warehouse.id,
                "warehouse_code": warehouse.code,
                "warehouse_city": warehouse.city,
                "quantity_on_hand": inventory.quantity_on_hand,
                "quantity_reserved": inventory.quantity_reserved,
                "available_stock": available_stock,
                "reorder_point": product.reorder_point,
                "safety_stock": product.safety_stock,
                "units_sold_in_period": int(units_sold),
                "period_days": period_days,
                "average_daily_demand": round(average_daily_demand, 2),
                "days_of_cover": days_of_cover,
                "risk_level": risk_level,
                "risk_reason": reason,
            }
        )

    return results
