import random
import sys
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import func

from app.core.database import SessionLocal
from app.models import Product, Warehouse, DailySale


TODAY = date.today()
RNG = random.Random(42)


def backfill_recent_sales():
    db = SessionLocal()

    try:
        latest_date = db.query(func.max(DailySale.sale_date)).scalar()

        if latest_date is None:
            print("No existing sales records found. Backfill cancelled.")
            return

        if latest_date >= TODAY:
            print(f"Sales are already current. Latest date: {latest_date}")
            return

        start_date = latest_date + timedelta(days=1)

        products = db.query(Product).order_by(Product.id).all()
        warehouses = db.query(Warehouse).order_by(Warehouse.id).all()

        if not products or not warehouses:
            print("Products or warehouses are missing. Backfill cancelled.")
            return

        existing_rows = (
            db.query(
                DailySale.product_id,
                DailySale.warehouse_id,
                DailySale.sale_date,
            )
            .filter(
                DailySale.sale_date >= start_date,
                DailySale.sale_date <= TODAY,
            )
            .all()
        )

        existing_keys = {
            (row.product_id, row.warehouse_id, row.sale_date)
            for row in existing_rows
        }

        new_sales = []

        current_date = start_date

        while current_date <= TODAY:
            days_ago = (TODAY - current_date).days

            for product in products:
                for warehouse in warehouses:
                    key = (
                        product.id,
                        warehouse.id,
                        current_date,
                    )

                    if key in existing_keys:
                        continue

                    quantity = RNG.randint(2, 18)

                    # Preserve the original synthetic demand-spike pattern.
                    if (
                        product.sku in ("SKU-0003", "SKU-0012")
                        and days_ago < 7
                    ):
                        quantity *= 3

                    new_sales.append(
                        DailySale(
                            product_id=product.id,
                            warehouse_id=warehouse.id,
                            sale_date=current_date,
                            quantity_sold=quantity,
                            revenue=(
                                Decimal(quantity)
                                * product.selling_price
                            ),
                        )
                    )

            current_date += timedelta(days=1)

        if not new_sales:
            print("No missing sales records found.")
            return

        db.add_all(new_sales)
        db.commit()

        print("\nSales backfill completed successfully.")
        print(f"Previous latest date: {latest_date}")
        print(f"New latest date: {TODAY}")
        print(f"New records inserted: {len(new_sales)}")
        print(f"Backfilled date range: {start_date} to {TODAY}")

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    backfill_recent_sales()