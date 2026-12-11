import pytest

from app.models import Product, Supplier
from app.services import replenishment as replenishment_service


def prepare_replenishment(
    db,
    monkeypatch,
    demand_spike=True,
    minimum_order_quantity=1,
):
    product = Product(
        sku="TEST-002",
        name="Replenishment Test Product",
        category="Testing",
        unit_cost=10,
        selling_price=20,
        reorder_point=80,
        safety_stock=10,
    )

    supplier = Supplier(
        code="SUP-TEST",
        name="Test Supplier",
        lead_time_days=7,
        reliability_score=90,
    )

    db.add_all([product, supplier])
    db.commit()

    inventory_risk = {
        "product_id": product.id,
        "sku": product.sku,
        "product_name": product.name,
        "warehouse_id": 1,
        "warehouse_code": "WH-TEST",
        "warehouse_city": "Pune",
        "available_stock": 150,
        "reorder_point": 80,
        "safety_stock": 10,
        "average_daily_demand": 13.7,
        "risk_level": "Low",
    }

    anomaly_data = []

    if demand_spike:
        anomaly_data.append({
            "product_id": product.id,
            "warehouse_id": 1,
            "direction": "Increase",
            "anomaly_type": "Demand Spike",
            "severity": "Medium",
            "recent_daily_demand": 16.71,
            "change_percentage": 38.05,
            "reason": "Recent demand increased by 38.05%.",
        })

    ranked_supplier = {
        "supplier_id": supplier.id,
        "supplier_code": supplier.code,
        "supplier_name": supplier.name,
        "rank": 1,
        "ranking_score": 85.0,
        "product_supplier_details": {
            "unit_cost": 12.5,
            "lead_time_days": 7,
            "minimum_order_quantity": minimum_order_quantity,
            "is_preferred": True,
        },
        "delivery_performance": {
            "completed_deliveries": 5,
            "overdue_open_shipments": 0,
            "evidence_level": "Low",
        },
    }

    monkeypatch.setattr(
        replenishment_service,
        "calculate_inventory_risks",
        lambda db, period_days=30: [inventory_risk],
    )

    monkeypatch.setattr(
        replenishment_service,
        "detect_demand_anomalies",
        lambda db, recent_days=7, baseline_days=28: {
            "data": anomaly_data
        },
    )

    monkeypatch.setattr(
        replenishment_service,
        "rank_suppliers_for_product",
        lambda db, product_id: {
            "data": [ranked_supplier],
            "ranking_method": "Test supplier ranking",
        },
    )


def test_applies_detected_demand_spike(db, monkeypatch):
    prepare_replenishment(db, monkeypatch, demand_spike=True)

    result = replenishment_service.calculate_replenishment_recommendations(db)

    recommendation = result["data"][0]

    assert recommendation["demand_adjustment_applied"] is True
    assert recommendation["baseline_average_daily_demand"] == 13.7
    assert recommendation["average_daily_demand"] == 16.71
    assert recommendation["target_stock"] == 244
    assert recommendation["recommended_quantity"] == 94


def test_does_not_adjust_demand_without_spike(db, monkeypatch):
    prepare_replenishment(db, monkeypatch, demand_spike=False)

    result = replenishment_service.calculate_replenishment_recommendations(db)

    recommendation = result["data"][0]

    assert recommendation["demand_adjustment_applied"] is False
    assert recommendation["average_daily_demand"] == 13.7
    assert recommendation["target_stock"] == 202
    assert recommendation["recommended_quantity"] == 52


def test_enforces_supplier_minimum_order_quantity(db, monkeypatch):
    prepare_replenishment(
        db,
        monkeypatch,
        demand_spike=True,
        minimum_order_quantity=100,
    )

    result = replenishment_service.calculate_replenishment_recommendations(db)

    recommendation = result["data"][0]

    assert recommendation["raw_recommended_quantity"] == 94
    assert recommendation["minimum_order_quantity"] == 100
    assert recommendation["recommended_quantity"] == 100
    assert recommendation["moq_applied"] is True
    assert recommendation["moq_adjustment_quantity"] == 6


def test_calculates_estimated_order_cost(db, monkeypatch):
    prepare_replenishment(db, monkeypatch, demand_spike=True)

    result = replenishment_service.calculate_replenishment_recommendations(db)

    recommendation = result["data"][0]

    assert recommendation["recommended_quantity"] == 94
    assert recommendation["unit_cost"] == 12.5
    assert recommendation["estimated_order_cost"] == 1175.0

def test_uses_fallback_when_no_mapped_supplier_exists(db, monkeypatch):
    prepare_replenishment(db, monkeypatch, demand_spike=False)

    monkeypatch.setattr(
        replenishment_service,
        "rank_suppliers_for_product",
        lambda db, product_id: {"data": []},
    )

    result = replenishment_service.calculate_replenishment_recommendations(db)
    recommendation = result["data"][0]

    assert recommendation["selected_supplier"] is None
    assert recommendation["estimated_supplier_lead_time_days"] == 7
    assert recommendation["unit_cost"] == 10.0
    assert recommendation["recommended_quantity"] == 52
    assert recommendation["estimated_order_cost"] == 520.0
    assert result["fallback_supplier_recommendations"] == 1


def test_classifies_incoming_purchase_orders(db, monkeypatch):
    from datetime import date, timedelta
    from app.models import Product, PurchaseOrder, Supplier

    prepare_replenishment(db, monkeypatch, demand_spike=False)

    product = db.query(Product).first()
    supplier = db.query(Supplier).first()

    future_date = date.today() + timedelta(days=10)
    past_date = date.today() - timedelta(days=1)

    orders = [
        PurchaseOrder(
            po_number="TEST-PO-ORDERED",
            supplier_id=supplier.id,
            product_id=product.id,
            warehouse_id=1,
            order_date=date.today(),
            expected_delivery_date=future_date,
            ordered_quantity=10,
            unit_cost=10,
            status="ordered",
        ),
        PurchaseOrder(
            po_number="TEST-PO-TRANSIT",
            supplier_id=supplier.id,
            product_id=product.id,
            warehouse_id=1,
            order_date=date.today(),
            expected_delivery_date=future_date,
            ordered_quantity=20,
            unit_cost=10,
            status="in_transit",
        ),
        PurchaseOrder(
            po_number="TEST-PO-DELAYED",
            supplier_id=supplier.id,
            product_id=product.id,
            warehouse_id=1,
            order_date=date.today(),
            expected_delivery_date=future_date,
            ordered_quantity=30,
            unit_cost=10,
            status="delayed",
        ),
        PurchaseOrder(
            po_number="TEST-PO-OVERDUE",
            supplier_id=supplier.id,
            product_id=product.id,
            warehouse_id=1,
            order_date=date.today(),
            expected_delivery_date=past_date,
            ordered_quantity=40,
            unit_cost=10,
            status="ordered",
        ),
    ]

    db.add_all(orders)
    db.commit()

    result = replenishment_service.calculate_replenishment_recommendations(db)
    recommendation = result["data"][0]
    incoming = recommendation["incoming_stock"]

    assert incoming["ordered"] == 10
    assert incoming["in_transit"] == 20
    assert incoming["delayed"] == 30
    assert incoming["overdue_unconfirmed"] == 40
    assert incoming["dependable_incoming"] == 30
    assert incoming["total_outstanding"] == 100
    assert recommendation["planning_inventory_position"] == 180


def test_returns_no_recommendation_when_demand_is_zero(db, monkeypatch):
    prepare_replenishment(db, monkeypatch, demand_spike=False)

    inventory_risk = replenishment_service.calculate_inventory_risks(db)[0]
    inventory_risk["average_daily_demand"] = 0

    monkeypatch.setattr(
        replenishment_service,
        "calculate_inventory_risks",
        lambda db, period_days=30: [inventory_risk],
    )

    result = replenishment_service.calculate_replenishment_recommendations(db)

    assert result["total_recommendations"] == 0
    assert result["data"] == []


def test_skips_inventory_record_when_product_is_missing(db, monkeypatch):
    prepare_replenishment(db, monkeypatch, demand_spike=False)

    monkeypatch.setattr(
        replenishment_service,
        "calculate_inventory_risks",
        lambda db, period_days=30: [{"product_id": 99999}],
    )

    result = replenishment_service.calculate_replenishment_recommendations(db)

    assert result["total_recommendations"] == 0
    assert result["data"] == []


def test_assigns_medium_priority_when_stock_is_below_target(db, monkeypatch):
    prepare_replenishment(db, monkeypatch, demand_spike=False)

    inventory_risk = replenishment_service.calculate_inventory_risks(db)[0]
    inventory_risk["available_stock"] = 20
    inventory_risk["reorder_point"] = 15
    inventory_risk["safety_stock"] = 10
    inventory_risk["average_daily_demand"] = 1

    monkeypatch.setattr(
        replenishment_service,
        "calculate_inventory_risks",
        lambda db, period_days=30: [inventory_risk],
    )

    result = replenishment_service.calculate_replenishment_recommendations(db)
    recommendation = result["data"][0]

    assert recommendation["target_stock"] == 24
    assert recommendation["recommended_quantity"] == 4
    assert recommendation["projected_days_of_cover"] == 20
    assert recommendation["priority"] == "Medium"


def test_supplier_summary_includes_delivery_warnings():
    ranked_supplier = {
        "supplier_id": 1,
        "supplier_code": "SUP-TEST",
        "supplier_name": "Test Supplier",
        "rank": 1,
        "ranking_score": 70,
        "product_supplier_details": {
            "unit_cost": 100,
            "lead_time_days": 7,
            "minimum_order_quantity": 5,
            "is_preferred": False,
        },
        "delivery_performance": {
            "completed_deliveries": 1,
            "overdue_open_shipments": 2,
            "evidence_level": "Low",
        },
    }

    summary = replenishment_service._supplier_summary(ranked_supplier)

    assert len(summary["warnings"]) == 2
    assert any("Limited completed-delivery history" in warning for warning in summary["warnings"])
    assert any("2 overdue open shipment(s)" in warning for warning in summary["warnings"])

def test_assigns_critical_priority_when_stock_cannot_cover_lead_time(
    db, monkeypatch
):
    prepare_replenishment(db, monkeypatch, demand_spike=False)

    inventory_risk = replenishment_service.calculate_inventory_risks(db)[0]
    inventory_risk["available_stock"] = 20
    inventory_risk["reorder_point"] = 80
    inventory_risk["safety_stock"] = 10
    inventory_risk["average_daily_demand"] = 5

    monkeypatch.setattr(
        replenishment_service,
        "calculate_inventory_risks",
        lambda db, period_days=30: [inventory_risk],
    )

    result = replenishment_service.calculate_replenishment_recommendations(db)
    recommendation = result["data"][0]

    assert recommendation["projected_days_of_cover"] == 4
    assert recommendation["estimated_supplier_lead_time_days"] == 7
    assert recommendation["priority"] == "Critical"
