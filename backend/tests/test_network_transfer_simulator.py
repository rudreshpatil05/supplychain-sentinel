
from datetime import date, timedelta

import pytest

from app.models.entities import DailySale, Inventory, Product, Warehouse
from app.services.network_transfer_simulator import simulate_inventory_transfer


def create_test_network(db):
    """Create two warehouses with inventory and 30 days of sales."""

    product = Product(
        sku="SIM-001",
        name="Transfer Simulation Product",
        category="Testing",
        unit_cost=100,
        selling_price=150,
        reorder_point=50,
        safety_stock=10,
    )

    source = Warehouse(
        code="SIM-SRC",
        name="Simulation Source Warehouse",
        city="Mumbai",
        state="Maharashtra",
    )

    destination = Warehouse(
        code="SIM-DEST",
        name="Simulation Destination Warehouse",
        city="Pune",
        state="Maharashtra",
    )

    db.add_all([product, source, destination])
    db.flush()

    # Source warehouse: 200 on hand, 10 reserved.
    db.add(
        Inventory(
            product_id=product.id,
            warehouse_id=source.id,
            quantity_on_hand=200,
            quantity_reserved=10,
        )
    )

    # Destination warehouse: 20 on hand, nothing reserved.
    db.add(
        Inventory(
            product_id=product.id,
            warehouse_id=destination.id,
            quantity_on_hand=20,
            quantity_reserved=0,
        )
    )

    # Add 30 days of sales for both warehouses.
    sales = []

    for day in range(30):
        sale_date = date.today() - timedelta(days=day)

        sales.append(
            DailySale(
                product_id=product.id,
                warehouse_id=source.id,
                sale_date=sale_date,
                quantity_sold=2,
                revenue=300,
            )
        )

        sales.append(
            DailySale(
                product_id=product.id,
                warehouse_id=destination.id,
                sale_date=sale_date,
                quantity_sold=5,
                revenue=750,
            )
        )

    db.add_all(sales)
    db.commit()

    return product, source, destination


def test_safe_transfer_is_feasible(db):
    product, source, destination = create_test_network(db)

    result = simulate_inventory_transfer(
        db=db,
        product_id=product.id,
        source_warehouse_id=source.id,
        destination_warehouse_id=destination.id,
        proposed_quantity=100,
        period_days=30,
        planning_days=7,
    )

    assert result["feasible"] is True
    assert result["proposed_quantity"] == 100

    assert result["donor_available_stock_before"] == 190
    assert result["donor_protected_stock"] == 24
    assert result["donor_transferable_surplus"] == 166
    assert result["donor_available_stock_after"] == 90
    assert result["donor_protected_stock_shortfall"] == 0

    assert result["recipient_available_stock_before"] == 20
    assert result["recipient_original_shortage"] == 25
    assert result["recipient_available_stock_after"] == 120
    assert result["recipient_remaining_shortage"] == 0

    assert result["estimated_transfer_inventory_value"] == 10000
    assert result["read_only"] is True
    assert len(result["feasibility_reasons"]) == 1
    assert (
        result["feasibility_reasons"][0]
        == "Transfer quantity is within the donor's safe transferable surplus."
    )

def test_transfer_below_protected_stock_is_infeasible(db):
    product, source, destination = create_test_network(db)

    result = simulate_inventory_transfer(
        db=db,
        product_id=product.id,
        source_warehouse_id=source.id,
        destination_warehouse_id=destination.id,
        proposed_quantity=170,
        period_days=30,
        planning_days=7,
    )

    assert result["feasible"] is False
    assert result["donor_available_stock_after"] == 20
    assert result["donor_protected_stock"] == 24
    assert result["donor_protected_stock_shortfall"] == 4
    assert result["feasibility_reasons"]


def test_transfer_exceeding_available_stock_is_infeasible(db):
    product, source, destination = create_test_network(db)

    result = simulate_inventory_transfer(
        db=db,
        product_id=product.id,
        source_warehouse_id=source.id,
        destination_warehouse_id=destination.id,
        proposed_quantity=200,
        period_days=30,
        planning_days=7,
    )

    assert result["feasible"] is False
    assert result["donor_available_stock_before"] == 190
    assert result["donor_available_stock_after"] == -10
    assert result["feasibility_reasons"]


def test_missing_product_raises_lookup_error(db):
    _, source, destination = create_test_network(db)

    with pytest.raises(LookupError):
        simulate_inventory_transfer(
            db=db,
            product_id=999999,
            source_warehouse_id=source.id,
            destination_warehouse_id=destination.id,
            proposed_quantity=10,
            period_days=30,
            planning_days=7,
        )


def test_missing_destination_inventory_raises_lookup_error(db):
    product, source, _ = create_test_network(db)

    missing_warehouse = Warehouse(
        code="SIM-MISSING",
        name="Warehouse Without Product Inventory",
        city="Nashik",
        state="Maharashtra",
    )
    db.add(missing_warehouse)
    db.commit()
    db.refresh(missing_warehouse)

    with pytest.raises(LookupError):
        simulate_inventory_transfer(
            db=db,
            product_id=product.id,
            source_warehouse_id=source.id,
            destination_warehouse_id=missing_warehouse.id,
            proposed_quantity=10,
            period_days=30,
            planning_days=7,
        )


def test_same_source_and_destination_is_rejected(db):
    product, source, _ = create_test_network(db)

    with pytest.raises(ValueError):
        simulate_inventory_transfer(
            db=db,
            product_id=product.id,
            source_warehouse_id=source.id,
            destination_warehouse_id=source.id,
            proposed_quantity=10,
            period_days=30,
            planning_days=7,
        )
