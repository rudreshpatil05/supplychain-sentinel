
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

    add_sales(db, product, warehouse, recent_start, 7, 20)

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 1

    anomaly = result["data"][0]

    assert anomaly["direction"] == "Increase"
    assert anomaly["anomaly_type"] == "Demand Spike"
    assert anomaly["severity"] == "Critical"
    assert anomaly["baseline_daily_demand"] == 10
    assert anomaly["recent_daily_demand"] == 20
    assert anomaly["change_percentage"] == 100

    assert result["data_freshness"]["status"] == "current"
    assert result["pairs_used_for_anomaly_analysis"] == 1


def test_detects_demand_drop(db):
    product, warehouse = create_product_and_warehouse(db)

    recent_start = add_baseline_sales(db, product, warehouse)

    add_sales(db, product, warehouse, recent_start, 7, 2)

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
    assert result["total_incomplete_pairs"] == 1


def test_ignores_small_demand_changes(db):
    product, warehouse = create_product_and_warehouse(db)

    recent_start = add_baseline_sales(db, product, warehouse)

    add_sales(db, product, warehouse, recent_start, 7, 11)

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 0
    assert result["pairs_used_for_anomaly_analysis"] == 1


def test_classifies_moderate_demand_increase_as_medium(db):
    product, warehouse = create_product_and_warehouse(db)

    recent_start = add_baseline_sales(db, product, warehouse)

    add_sales(db, product, warehouse, recent_start, 7, 14)

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 1

    anomaly = result["data"][0]

    assert anomaly["direction"] == "Increase"
    assert anomaly["severity"] == "Medium"
    assert anomaly["change_percentage"] == 40


def test_excludes_pair_with_missing_recent_date(db):
    product, warehouse = create_product_and_warehouse(db)

    recent_start = add_baseline_sales(db, product, warehouse)

    # Insert only six of the seven expected recent dates.
    add_sales(db, product, warehouse, recent_start, 6, 20)

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 0
    assert result["total_incomplete_pairs"] == 1
    assert result["pairs_used_for_anomaly_analysis"] == 0

    incomplete = result["incomplete_data"][0]

    assert incomplete["status"] == "stale"
    assert incomplete["recent_days_expected"] == 7
    assert incomplete["recent_days_covered"] == 6
    assert incomplete["missing_recent_days"] == 1


def test_excludes_pair_with_missing_baseline_date(db):
    product, warehouse = create_product_and_warehouse(db)

    today = date.today()
    recent_start = today - timedelta(days=6)
    baseline_start = recent_start - timedelta(days=28)

    # Only 27 of the 28 expected baseline dates.
    add_sales(db, product, warehouse, baseline_start, 27, 10)

    # Complete recent window.
    add_sales(db, product, warehouse, recent_start, 7, 20)

    result = detect_demand_anomalies(db)

    assert result["total_anomalies"] == 0
    assert result["total_incomplete_pairs"] == 1

    incomplete = result["incomplete_data"][0]

    assert incomplete["missing_baseline_days"] == 1
    assert incomplete["missing_recent_days"] == 0


def test_reports_product_warehouse_pair_with_no_sales(db):
    create_product_and_warehouse(db)

    result = detect_demand_anomalies(db)

    assert result["total_product_warehouse_pairs_analyzed"] == 1
    assert result["total_incomplete_pairs"] == 1
    assert result["pairs_used_for_anomaly_analysis"] == 0
    assert result["data_freshness"]["status"] == "degraded"

    incomplete = result["incomplete_data"][0]

    assert incomplete["status"] == "stale"
    assert incomplete["latest_sale_date"] is None


def test_detects_multiple_products_and_warehouses(db):
    product1, warehouse1 = create_product_and_warehouse(db)

    product2 = Product(
        sku="TEST-002",
        name="Second Product",
        category="Testing",
        unit_cost=200,
        selling_price=250,
        reorder_point=30,
        safety_stock=10,
    )

    warehouse2 = Warehouse(
        code="WH-TEST-2",
        name="Second Warehouse",
        city="Mumbai",
        state="Maharashtra",
    )

    db.add_all([product2, warehouse2])
    db.commit()

    recent_start = add_baseline_sales(db, product1, warehouse1)
    add_sales(db, product1, warehouse1, recent_start, 7, 20)

    result = detect_demand_anomalies(db)

    # Two products × two warehouses = four possible pairs.
    assert result["total_product_warehouse_pairs_analyzed"] == 4

    # Only the first product/warehouse pair has complete coverage.
    assert result["pairs_used_for_anomaly_analysis"] == 1
    assert result["total_incomplete_pairs"] == 3
    assert result["total_anomalies"] == 1
