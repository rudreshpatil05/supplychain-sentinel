import sys
from pathlib import Path
from decimal import Decimal

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import Base, SessionLocal, engine
from app.models import Product, Supplier, ProductSupplier

COST_MULTIPLIERS = [
    Decimal("1.00"),
    Decimal("0.97"),
    Decimal("1.04"),
]

MINIMUM_QUANTITIES = [1, 10, 20]


def seed_product_suppliers():
    Base.metadata.create_all(bind=engine)

    db = SessionLocal()

    try:
        products = db.query(Product).order_by(Product.id).all()
        suppliers = db.query(Supplier).order_by(Supplier.id).all()

        if not products:
            print("No products found.")
            return

        if len(suppliers) < 3:
            print("At least three suppliers are required.")
            return

        existing_pairs = {
            (row.product_id, row.supplier_id)
            for row in db.query(ProductSupplier).all()
        }

        inserted = 0
        skipped = 0

        for product_index, product in enumerate(products):
            selected_suppliers = [
                suppliers[(product_index + offset) % len(suppliers)]
                for offset in range(3)
            ]

            for slot, supplier in enumerate(selected_suppliers):
                pair = (product.id, supplier.id)

                if pair in existing_pairs:
                    skipped += 1
                    continue

                mapping = ProductSupplier(
                    product_id=product.id,
                    supplier_id=supplier.id,
                    unit_cost=(
                        Decimal(str(product.unit_cost))
                        * COST_MULTIPLIERS[slot]
                    ).quantize(Decimal("0.01")),
                    lead_time_days=supplier.lead_time_days,
                    minimum_order_quantity=MINIMUM_QUANTITIES[slot],
                    is_preferred=(slot == 0),
                    is_active=True,
                )

                db.add(mapping)
                existing_pairs.add(pair)
                inserted += 1

        db.commit()

        print("\nProduct-supplier mapping seeding completed.")
        print(f"Products checked: {len(products)}")
        print(f"Suppliers available: {len(suppliers)}")
        print(f"New mappings inserted: {inserted}")
        print(f"Existing mappings skipped: {skipped}")
        print(
            "Total mappings in database:",
            db.query(ProductSupplier).count()
        )

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    seed_product_suppliers()
