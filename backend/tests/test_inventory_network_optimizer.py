
from datetime import date, timedelta

import pytest

from app.models import (
    DailySale,
    Inventory,
    Product,
    Warehouse,
)
from app.schemas.inventory_network import (
    InventoryNetworkOptimizationResponse,
)
from app.services.inventory_network_optimizer import (
    calculate_inventory_network_optimization,
)


def _create_product(db):
    """Create a product used by inventory network tests."""

    product = Product(
        sku="NET-001",
        name="Network Test Product",
        category="Testing",
        unit_cost=100,
        selling_price=150,
        reorder_point=50,
        safety_stock=10,
    )

    db.add(product)
    db.commit()
    db.refresh(product)

    return product


def _create_warehouse(db, code, city):
    """Create a warehouse for network testing."""

    warehouse = Warehouse(
        code=code,
        name=f"{code} Test Warehouse",
        city=city,
        state="Maharashtra",
    )

    db.add(warehouse)
    db.commit()
    db.refresh(warehouse)

    return warehouse


def _add_inventory(
    db,
    product_id,
    warehouse_id,
    on_hand,
    reserved=0,
):
    """Add inventory for a product at a warehouse."""

    inventory = Inventory(
        product_id=product_id,
        warehouse_id=warehouse_id,
        quantity_on_hand=on_hand,
        quantity_reserved=reserved,
    )

    db.add(inventory)


def _add_daily_sales(
    db,
    product_id,
    warehouse_id,
    daily_quantity,
):
    """Create 30 days of consistent historical demand."""

    sales = [
        DailySale(
            product_id=product_id,
            warehouse_id=warehouse_id,
            sale_date=date.today() - timedelta(days=day),
            quantity_sold=daily_quantity,
            revenue=daily_quantity * 150,
        )
        for day in range(30)
    ]

    db.add_all(sales)


def test_network_summary_counts_products_and_warehouses(db):
    """Verify network-wide product and warehouse counts."""

    product = _create_product(db)

    warehouses = [
        _create_warehouse(db, "WH-A", "Mumbai"),
        _create_warehouse(db, "WH-B", "Pune"),
        _create_warehouse(db, "WH-C", "Nagpur"),
    ]

    for warehouse in warehouses:
        _add_inventory(
            db,
            product.id,
            warehouse.id,
            on_hand=100,
        )

    db.commit()

    result = calculate_inventory_network_optimization(
        db,
        period_days=30,
        planning_days=7,
    )

    assert result["total_products_analyzed"] == 1
    assert result["total_warehouses_analyzed"] == 3
    assert result["total_product_warehouse_records_analyzed"] == 3
    assert result["read_only"] is True


def test_transfer_protects_donor_stock(db):
    """Verify that a donor retains its protected inventory."""

    product = _create_product(db)

    donor = _create_warehouse(db, "WH-DON", "Mumbai")
    recipient = _create_warehouse(db, "WH-REC", "Pune")

    _add_inventory(
        db,
        product.id,
        donor.id,
        on_hand=200,
        reserved=10,
    )

    _add_inventory(
        db,
        product.id,
        recipient.id,
        on_hand=20,
    )

    _add_daily_sales(
        db,
        product.id,
        donor.id,
        daily_quantity=2,
    )

    _add_daily_sales(
        db,
        product.id,
        recipient.id,
        daily_quantity=5,
    )

    db.commit()

    result = calculate_inventory_network_optimization(
        db,
        period_days=30,
        planning_days=7,
    )

    assert result["total_transfer_recommendations"] == 1

    transfer = result["recommendations"][0]

    # Donor available stock = 200 - 10 reserved = 190.
    assert transfer["donor_available_stock"] == 190

    # Protected stock = 10 safety stock + (2 * 7) demand = 24.
    assert transfer["donor_protected_stock"] == 24

    assert transfer["recommended_transfer_quantity"] == 25

    assert (
        transfer["remaining_donor_stock_after_transfer"] == 165
    )

    assert (
        transfer["remaining_donor_stock_after_transfer"]
        >= transfer["donor_protected_stock"]
    )


def test_cumulative_transfers_do_not_overstate_donor_stock(db):
    """Verify donor stock decreases across multiple recipients."""

    product = _create_product(db)

    donor = _create_warehouse(db, "WH-DON", "Mumbai")
    recipient_one = _create_warehouse(db, "WH-REC-1", "Pune")
    recipient_two = _create_warehouse(db, "WH-REC-2", "Nagpur")

    # Donor available stock = 190.
    # Protected stock = 24.
    # Transferable surplus = 166.
    _add_inventory(
        db,
        product.id,
        donor.id,
        on_hand=200,
        reserved=10,
    )

    # Each recipient needs 100 units.
    _add_inventory(
        db,
        product.id,
        recipient_one.id,
        on_hand=50,
    )

    _add_inventory(
        db,
        product.id,
        recipient_two.id,
        on_hand=50,
    )

    _add_daily_sales(
        db,
        product.id,
        donor.id,
        daily_quantity=2,
    )

    _add_daily_sales(
        db,
        product.id,
        recipient_one.id,
        daily_quantity=20,
    )

    _add_daily_sales(
        db,
        product.id,
        recipient_two.id,
        daily_quantity=20,
    )

    db.commit()

    result = calculate_inventory_network_optimization(
        db,
        period_days=30,
        planning_days=7,
    )

    transfers = result["recommendations"]

    assert len(transfers) == 2

    # First recipient receives 100 units.
    assert transfers[0]["recommended_transfer_quantity"] == 100
    assert transfers[0]["remaining_donor_stock_after_transfer"] == 90

    # Second recipient receives the remaining 66 transferable units.
    assert transfers[1]["recommended_transfer_quantity"] == 66
    assert transfers[1]["remaining_donor_stock_after_transfer"] == 24

    assert (
        transfers[1]["remaining_donor_stock_after_transfer"]
        >= transfers[1]["donor_protected_stock"]
    )

    assert result["total_recommended_transfer_units"] == 166

    product_result = result["data"][0]

    assert (
        product_result["uncovered_shortage_after_recommendations"]
        == 34
    )


def test_no_transfer_when_no_donor_surplus_exists(db):
    """Verify shortages remain visible when no safe donor exists."""

    product = _create_product(db)

    warehouse = _create_warehouse(db, "WH-REC", "Pune")

    _add_inventory(
        db,
        product.id,
        warehouse.id,
        on_hand=20,
    )

    _add_daily_sales(
        db,
        product.id,
        warehouse.id,
        daily_quantity=5,
    )

    db.commit()

    result = calculate_inventory_network_optimization(
        db,
        period_days=30,
        planning_days=7,
    )

    assert result["total_transfer_recommendations"] == 0
    assert result["total_recommended_transfer_units"] == 0

    assert (
        result["data"][0]["uncovered_shortage_after_recommendations"]
        == 25
    )


def test_response_matches_pydantic_schema(db):
    """Verify the complete optimizer result matches its API schema."""

    product = _create_product(db)

    warehouse = _create_warehouse(db, "WH-A", "Mumbai")

    _add_inventory(
        db,
        product.id,
        warehouse.id,
        on_hand=100,
    )

    db.commit()

    result = calculate_inventory_network_optimization(
        db,
        period_days=30,
        planning_days=7,
    )

    validated = InventoryNetworkOptimizationResponse.model_validate(
        result
    )

    assert validated.total_products_analyzed == 1
    assert validated.total_warehouses_analyzed == 1
    assert validated.read_only is True


@pytest.mark.parametrize(
    "period_days, planning_days",
    [
        (0, 7),
        (30, 0),
        (-1, 7),
        (30, -1),
    ],
)
def test_invalid_optimization_periods_are_rejected(
    db,
    period_days,
    planning_days,
):
    """Verify invalid planning periods cannot run optimization."""

    with pytest.raises(ValueError):
        calculate_inventory_network_optimization(
            db,
            period_days=period_days,
            planning_days=planning_days,
        )
