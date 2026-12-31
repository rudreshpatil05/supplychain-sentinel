
import math
from datetime import date, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import Inventory, Product, Warehouse, DailySale, PurchaseOrder


DEFAULT_PERIOD_DAYS = 30
DEFAULT_PLANNING_DAYS = 7

DEPENDABLE_ORDER_STATUSES = {
    "ordered",
    "in_transit",
}


def calculate_inventory_network_optimization(
    db: Session,
    period_days: int = DEFAULT_PERIOD_DAYS,
    planning_days: int = DEFAULT_PLANNING_DAYS,
):
    """
    Analyze inventory across warehouses and recommend safe stock transfers.

    This function is read-only. It does not modify inventory or create
    warehouse transfer orders.

    A donor must retain:
        Product safety stock + planning_days of its own demand.

    A recipient's dependable incoming purchase orders reduce its shortage.
    """

    if period_days < 1:
        raise ValueError("period_days must be at least 1.")

    if planning_days < 1:
        raise ValueError("planning_days must be at least 1.")

    today = date.today()
    start_date = today - timedelta(days=period_days - 1)

    # ---------------------------------------------------------
    # 1. Aggregate historical demand by product and warehouse.
    # ---------------------------------------------------------

    sales_rows = (
        db.query(
            DailySale.product_id,
            DailySale.warehouse_id,
            func.sum(DailySale.quantity_sold).label("units_sold"),
        )
        .filter(DailySale.sale_date >= start_date)
        .group_by(
            DailySale.product_id,
            DailySale.warehouse_id,
        )
        .all()
    )

    sales_by_location = {
        (row.product_id, row.warehouse_id): int(row.units_sold or 0)
        for row in sales_rows
    }

    # ---------------------------------------------------------
    # 2. Aggregate dependable incoming purchase orders.
    #
    # Only future-dated ordered and in-transit orders count.
    # Delayed and overdue quantities are deliberately excluded.
    # ---------------------------------------------------------

    purchase_order_rows = (
        db.query(
            PurchaseOrder.product_id,
            PurchaseOrder.warehouse_id,
            func.sum(PurchaseOrder.ordered_quantity).label(
                "incoming_quantity"
            ),
        )
        .filter(
            func.lower(PurchaseOrder.status).in_(
                DEPENDABLE_ORDER_STATUSES
            ),
            PurchaseOrder.expected_delivery_date >= today,
        )
        .group_by(
            PurchaseOrder.product_id,
            PurchaseOrder.warehouse_id,
        )
        .all()
    )

    incoming_by_location = {
        (row.product_id, row.warehouse_id): int(
            row.incoming_quantity or 0
        )
        for row in purchase_order_rows
    }

    # ---------------------------------------------------------
    # 3. Fetch all product-warehouse inventory records.
    # ---------------------------------------------------------

    inventory_rows = (
        db.query(
            Inventory,
            Product,
            Warehouse,
        )
        .join(
            Product,
            Product.id == Inventory.product_id,
        )
        .join(
            Warehouse,
            Warehouse.id == Inventory.warehouse_id,
        )
        .order_by(
            Product.sku,
            Warehouse.code,
        )
        .all()
    )

    # Build a location-level record for every inventory row.
    products = {}

    for inventory, product, warehouse in inventory_rows:

        key = (product.id, warehouse.id)

        available_stock = max(
            0,
            int(inventory.quantity_on_hand or 0)
            - int(inventory.quantity_reserved or 0),
        )

        units_sold = sales_by_location.get(key, 0)

        average_daily_demand = (
            units_sold / period_days
        )

        dependable_incoming = incoming_by_location.get(key, 0)

        protected_stock = (
            int(product.safety_stock)
            + math.ceil(
                average_daily_demand * planning_days
            )
        )

        planning_inventory_position = (
            available_stock + dependable_incoming
        )

        target_stock = protected_stock

        transferable_surplus = max(
            0,
            available_stock - protected_stock,
        )

        recipient_shortage = max(
            0,
            target_stock - planning_inventory_position,
        )

        days_of_cover = (
            round(
                available_stock / average_daily_demand,
                2,
            )
            if average_daily_demand > 0
            else None
        )

        location = {
            "warehouse_id": warehouse.id,
            "warehouse_code": warehouse.code,
            "warehouse_city": warehouse.city,
            "quantity_on_hand": int(
                inventory.quantity_on_hand or 0
            ),
            "quantity_reserved": int(
                inventory.quantity_reserved or 0
            ),
            "available_stock": available_stock,
            "units_sold_in_period": units_sold,
            "average_daily_demand": round(
                average_daily_demand,
                2,
            ),
            "days_of_cover": days_of_cover,
            "safety_stock": int(product.safety_stock),
            "protected_stock": protected_stock,
            "dependable_incoming_stock": dependable_incoming,
            "planning_inventory_position": (
                planning_inventory_position
            ),
            "transferable_surplus": transferable_surplus,
            "recipient_shortage": recipient_shortage,
        }

        if product.id not in products:
            products[product.id] = {
                "product_id": product.id,
                "sku": product.sku,
                "product_name": product.name,
                "unit_cost": float(product.unit_cost or 0),
                "warehouses": [],
            }

        products[product.id]["warehouses"].append(location)

    # ---------------------------------------------------------
    # 4. Match donor surplus with recipient shortages.
    # ---------------------------------------------------------

    product_results = []
    all_recommendations = []

    for product_data in products.values():

        warehouses = product_data["warehouses"]

        donors = [
            {
                **location,
                "transferred_quantity": 0,
            }
            for location in warehouses
            if location["transferable_surplus"] > 0
        ]

        recipients = [
            dict(location)
            for location in warehouses
            if location["recipient_shortage"] > 0
        ]

        # Prioritize recipients with the lowest stock cover.
        # Warehouses with no demand are placed after demand-driven
        # shortages because their days of cover is undefined.
        recipients.sort(
            key=lambda item: (
                item["days_of_cover"] is None,
                item["days_of_cover"]
                if item["days_of_cover"] is not None
                else float("inf"),
                -item["recipient_shortage"],
                item["warehouse_code"],
            )
        )

        # Prefer donors with the largest transferable surplus.
        donors.sort(
            key=lambda item: (
                -item["transferable_surplus"],
                item["warehouse_code"],
            )
        )

        product_recommendations = []

        for recipient in recipients:

            remaining_need = recipient["recipient_shortage"]

            for donor in donors:

                if remaining_need <= 0:
                    break

                remaining_surplus = donor["transferable_surplus"]

                if remaining_surplus <= 0:
                    continue

                transfer_quantity = min(
                    remaining_need,
                    remaining_surplus,
                )

                if transfer_quantity <= 0:
                    continue

                donor["transferable_surplus"] -= transfer_quantity
                donor["transferred_quantity"] += transfer_quantity

                remaining_need -= transfer_quantity

                remaining_donor_stock = (
                    donor["available_stock"] - donor["transferred_quantity"]
                )

                recommendation = {
                    "product_id": product_data["product_id"],
                    "sku": product_data["sku"],
                    "product_name": product_data["product_name"],
                    "source_warehouse": {
                        "warehouse_id": donor["warehouse_id"],
                        "warehouse_code": donor["warehouse_code"],
                        "warehouse_city": donor["warehouse_city"],
                    },
                    "destination_warehouse": {
                        "warehouse_id": recipient["warehouse_id"],
                        "warehouse_code": recipient["warehouse_code"],
                        "warehouse_city": recipient["warehouse_city"],
                    },
                    "recommended_transfer_quantity": (
                        transfer_quantity
                    ),
                    "donor_available_stock": (
                        donor["available_stock"]
                    ),
                    "donor_protected_stock": (
                        donor["protected_stock"]
                    ),
                    "remaining_donor_stock_after_transfer": (
                        remaining_donor_stock
                    ),
                    "recipient_available_stock": (
                        recipient["available_stock"]
                    ),
                    "recipient_dependable_incoming_stock": (
                        recipient["dependable_incoming_stock"]
                    ),
                    "recipient_original_shortage": (
                        recipient["recipient_shortage"]
                    ),
                    "recipient_remaining_shortage": remaining_need,
                    "donor_daily_demand": (
                        donor["average_daily_demand"]
                    ),
                    "recipient_daily_demand": (
                        recipient["average_daily_demand"]
                    ),
                    "estimated_transfer_value": round(
                        transfer_quantity * product_data["unit_cost"],
                        2,
                    ),
                    "transfer_cost_status": (
                        "Product inventory value estimate only; "
                        "transport and handling costs are unavailable."
                    ),
                    "assumptions": [
                        "Donor stock is available for transfer.",
                        "Donor safety stock and planning-period demand "
                        "remain protected.",
                        "Recipient dependable incoming stock arrives "
                        "as expected.",
                        "Transfer execution and arrival time are "
                        "not guaranteed.",
                    ],
                    "evidence": [
                        "Warehouse on-hand and reserved inventory",
                        "Historical warehouse demand",
                        "Product safety stock",
                        "Future-dated ordered and in-transit purchase orders",
                    ],
                }

                product_recommendations.append(recommendation)
                all_recommendations.append(recommendation)

            recipient["recipient_remaining_shortage"] = remaining_need

        total_network_available = sum(
            location["available_stock"]
            for location in warehouses
        )

        total_network_incoming = sum(
            location["dependable_incoming_stock"]
            for location in warehouses
        )

        total_network_shortage = sum(
            location["recipient_shortage"]
            for location in warehouses
        )

        total_network_surplus = sum(
            location["transferable_surplus"]
            for location in warehouses
        )

        remaining_shortage = sum(
            item["recipient_remaining_shortage"]
            for item in recipients
        )

        product_results.append(
            {
                "product_id": product_data["product_id"],
                "sku": product_data["sku"],
                "product_name": product_data["product_name"],
                "warehouse_count": len(warehouses),
                "total_available_stock": total_network_available,
                "total_dependable_incoming_stock": (
                    total_network_incoming
                ),
                "total_transferable_surplus": (
                    total_network_surplus
                ),
                "total_recipient_shortage": (
                    total_network_shortage
                ),
                "uncovered_shortage_after_recommendations": (
                    remaining_shortage
                ),
                "warehouses": warehouses,
                "recommendations": product_recommendations,
            }
        )

    # ---------------------------------------------------------
    # 5. Build the network-wide summary.
    # ---------------------------------------------------------

    total_transfer_units = sum(
        item["recommended_transfer_quantity"]
        for item in all_recommendations
    )

    return {
        "period_days": period_days,
        "planning_days": planning_days,

        "total_products_analyzed": len(product_results),

        "total_warehouses_analyzed": len({
            location["warehouse_id"]
            for product_data in product_results
            for location in product_data["warehouses"]
        }),

        "total_product_warehouse_records_analyzed": len(inventory_rows),

        "total_transfer_recommendations": len(
            all_recommendations
        ),

        "total_recommended_transfer_units": total_transfer_units,

        "total_estimated_transfer_inventory_value": round(
            sum(
                item["estimated_transfer_value"]
                for item in all_recommendations
            ),
            2,
        ),

        "read_only": True,

        "optimization_method": (
            "Deterministic greedy allocation: prioritize recipients "
            "by days of cover and allocate from largest safe donor surplus."
        ),

        "data": product_results,
        "recommendations": all_recommendations,

        "limitations": [
            "Transfer transport and handling costs are not available.",
            "Transfer lead times are not available.",
            "Supplier and shipment disruption probabilities are not modeled.",
            "Product safety stock is shared across warehouses.",
            "The allocation is heuristic and is not a globally optimal "
            "transportation solution.",
            "Recommendations do not create or execute warehouse transfers.",
        ],
    }