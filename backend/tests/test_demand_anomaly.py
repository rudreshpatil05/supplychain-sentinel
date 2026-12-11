from datetime import date, timedelta

from app.models import DailySale, Product, Warehouse
from app.services.demand_anomaly import detect_demand_anomalies


def create_product_and_warehouse(db):
    product = Product(
        sku="TEST-001",
        name="Test Product",
        category="Testing",
        unit_cost=100,
        selling_price=150,
        reorder_point=50,
        safety_stock=20,
    )

    warehouse = Warehouse(
        code="WH-TEST",
        name="Test Warehouse",
        city="Pune",
        state="Maharashtra",
    )

    db.add_all([product, warehouse])
    db.commit()

    return product, warehouse


def add_sales(db, product, warehouse, start_date, days, quantity):
    for day in range(days):
        db.add(
            DailySale(
                product_id=product.id,
                warehouse_id=warehouse.id,
                sale_date=start_date + timedelta(days=day),
                quantity_sold=quantity,
                revenue=quantity * 150,
            )
        )

    db.commit()


def add_baseline_sales(db, product, warehouse, daily_quantity=10):
    today = date.today()
    recent_start = today - timedelta(days=6)
    baseline_start = recent_start - timedelta(days=28)

    add_sales(
        db,
        product,
        warehouse,
        baseline_start,
        28,
        daily_quantity,
    )

    return recent_start


def test_detects_critical_demand_spike(db):
    product, warehouse = create_product_and_warehouse(db)

    recent_start = add_baseline_sales(db, product, warehouse)

    add_sales(
        db,
        product,
        warehouse,
        recent_start,
        7,
        20,
    )

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 1

    anomaly = result["data"][0]

    assert anomaly["direction"] == "Increase"
    assert anomaly["anomaly_type"] == "Demand Spike"
    assert anomaly["severity"] == "Critical"
    assert anomaly["baseline_daily_demand"] == 10
    assert anomaly["recent_daily_demand"] == 20
    assert anomaly["change_percentage"] == 100


def test_detects_demand_drop(db):
    product, warehouse = create_product_and_warehouse(db)

    recent_start = add_baseline_sales(db, product, warehouse)

    add_sales(
        db,
        product,
        warehouse,
        recent_start,
        7,
        2,
    )

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 1

    anomaly = result["data"][0]

    assert anomaly["direction"] == "Decrease"
    assert anomaly["anomaly_type"] == "Demand Drop"
    assert anomaly["severity"] == "High"
    assert anomaly["change_percentage"] == -80


def test_excludes_insufficient_baseline_history(db):
    product, warehouse = create_product_and_warehouse(db)

    today = date.today()
    recent_start = today - timedelta(days=6)
    baseline_start = recent_start - timedelta(days=28)

    # Only six historical units: below the minimum of seven.
    add_sales(
        db,
        product,
        warehouse,
        baseline_start,
        1,
        6,
    )

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 0
    assert result["excluded_low_baseline_count"] == 1


def test_ignores_small_demand_changes(db):
    product, warehouse = create_product_and_warehouse(db)

    recent_start = add_baseline_sales(db, product, warehouse)

    # Demand rises only 10%, below the default 30% threshold.
    add_sales(
        db,
        product,
        warehouse,
        recent_start,
        7,
        11,
    )

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 0

def test_classifies_moderate_demand_increase_as_medium(db):
    product, warehouse = create_product_and_warehouse(db)

    recent_start = add_baseline_sales(db, product, warehouse)

    add_sales(
        db,
        product,
        warehouse,
        recent_start,
        7,
        14,
    )

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 1
    anomaly = result["data"][0]

    assert anomaly["direction"] == "Increase"
    assert anomaly["severity"] == "Medium"
    assert anomaly["change_percentage"] == 40
