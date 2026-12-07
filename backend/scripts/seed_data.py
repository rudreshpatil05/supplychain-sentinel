import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func

from app.core.database import Base, SessionLocal, engine
from app.models import (
    Warehouse, Supplier, Product, Inventory,
    DailySale, PurchaseOrder, Shipment,
)

random.seed(42)
TODAY = date.today()


def seed_database():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    try:
        existing = db.query(func.count(Product.id)).scalar()

        if existing:
            print("Products already exist. No data inserted.")
            return

        warehouses = [
            Warehouse(code="WH-MUM", name="Mumbai Central Warehouse",
                      city="Mumbai", state="Maharashtra"),
            Warehouse(code="WH-PUN", name="Pune Distribution Center",
                      city="Pune", state="Maharashtra"),
            Warehouse(code="WH-NAG", name="Nagpur Regional Warehouse",
                      city="Nagpur", state="Maharashtra"),
        ]
        db.add_all(warehouses)
        db.flush()

        suppliers = [
            Supplier(
                code=f"SUP-{i:03}",
                name=f"Supplier {i:02}",
                lead_time_days=random.randint(5, 18),
                reliability_score=Decimal(str(random.randint(65, 99))),
                contact_email=f"supplier{i}@example.com",
            )
            for i in range(1, 9)
        ]
        db.add_all(suppliers)
        db.flush()

        categories = [
            "Electronics", "Home Appliances",
            "Accessories", "Components",
        ]

        products = []
        for i in range(1, 21):
            cost = Decimal(random.randint(200, 5000))
            products.append(
                Product(
                    sku=f"SKU-{i:04}",
                    name=f"Product {i:02}",
                    category=categories[(i - 1) % len(categories)],
                    unit_cost=cost,
                    selling_price=cost * Decimal("1.35"),
                    reorder_point=random.randint(35, 100),
                    safety_stock=random.randint(15, 40),
                )
            )

        db.add_all(products)
        db.flush()

        inventory_rows = []
        for product in products:
            for warehouse in warehouses:
                quantity = random.randint(20, 220)

                if (
                    product.sku in ("SKU-0003", "SKU-0008")
                    and warehouse.code == "WH-MUM"
                ):
                    quantity = 12

                inventory_rows.append(
                    Inventory(
                        product_id=product.id,
                        warehouse_id=warehouse.id,
                        quantity_on_hand=quantity,
                        quantity_reserved=random.randint(
                            0, min(10, quantity)
                        ),
                        updated_at=datetime.utcnow(),
                    )
                )

        db.add_all(inventory_rows)

        sales_rows = []
        for product in products:
            for warehouse in warehouses:
                for offset in range(89, -1, -1):
                    sale_date = TODAY - timedelta(days=offset)
                    quantity = random.randint(2, 18)

                    if (
                        product.sku in ("SKU-0003", "SKU-0012")
                        and offset < 7
                    ):
                        quantity *= 3

                    sales_rows.append(
                        DailySale(
                            product_id=product.id,
                            warehouse_id=warehouse.id,
                            sale_date=sale_date,
                            quantity_sold=quantity,
                            revenue=Decimal(quantity) * product.selling_price,
                        )
                    )

        db.add_all(sales_rows)

        purchase_orders = []
        for i in range(1, 31):
            product = products[(i - 1) % len(products)]
            warehouse = warehouses[(i - 1) % len(warehouses)]
            supplier = suppliers[(i - 1) % len(suppliers)]

            order_date = TODAY - timedelta(days=random.randint(5, 45))
            expected_date = order_date + timedelta(days=random.randint(7, 18))

            purchase_orders.append(
                PurchaseOrder(
                    po_number=f"PO-{TODAY.year}-{i:04}",
                    supplier_id=supplier.id,
                    product_id=product.id,
                    warehouse_id=warehouse.id,
                    order_date=order_date,
                    expected_delivery_date=expected_date,
                    ordered_quantity=random.randint(50, 300),
                    unit_cost=product.unit_cost,
                    status="ordered",
                )
            )

        db.add_all(purchase_orders)
        db.flush()

        shipments = []
        carriers = ["BlueDart", "Delhivery", "DTDC", "XpressBees"]

        for i, po in enumerate(purchase_orders[:20], start=1):
            shipped_date = po.order_date + timedelta(days=1)

            if i % 5 == 0:
                expected_date = TODAY - timedelta(days=random.randint(3, 8))
                status = "delayed"
                actual_date = None
                delay_days = (TODAY - expected_date).days
            elif po.expected_delivery_date <= TODAY:
                expected_date = po.expected_delivery_date
                status = "delivered"
                actual_date = expected_date
                delay_days = 0
            else:
                expected_date = po.expected_delivery_date
                status = "in_transit"
                actual_date = None
                delay_days = 0

            po.status = status

            shipments.append(
                Shipment(
                    purchase_order_id=po.id,
                    carrier=carriers[(i - 1) % len(carriers)],
                    tracking_reference=f"TRK-{TODAY.year}-{i:05}",
                    shipped_date=shipped_date,
                    expected_delivery_date=expected_date,
                    actual_delivery_date=actual_date,
                    status=status,
                    delay_days=delay_days,
                    is_disrupted=(status == "delayed"),
                )
            )

        db.add_all(shipments)
        db.commit()

        print("\nSupplyChain Sentinel data created successfully.")
        print(f"Warehouses: {len(warehouses)}")
        print(f"Suppliers: {len(suppliers)}")
        print(f"Products: {len(products)}")
        print(f"Inventory records: {len(inventory_rows)}")
        print(f"Daily sales records: {len(sales_rows)}")
        print(f"Purchase orders: {len(purchase_orders)}")
        print(f"Shipments: {len(shipments)}")

    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    seed_database()

