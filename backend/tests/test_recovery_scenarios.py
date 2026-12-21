
from datetime import date, timedelta

from app.models import (
    DailySale,
    Inventory,
    Product,
    PurchaseOrder,
    Supplier,
    Warehouse,
)
from app.services import recovery_scenarios as recovery_service


def test_calculates_recipient_shortage():
    result = recovery_service._get_recipient_shortage(
        available_stock=20,
        average_daily_demand=5,
        safety_stock=10,
        planning_days=7,
    )

    assert result == 25


def test_no_shortage_returns_zero():
    result = recovery_service._get_recipient_shortage(
        available_stock=100,
        average_daily_demand=5,
        safety_stock=10,
        planning_days=7,
    )

    assert result == 0


def test_wait_scenario_uses_existing_impact():
    shipment = {
        "delay_days": 5,
    }

    impact = {
        "inventory_impact_level": "Critical",
        "inventory_impact": {
            "projected_stock_after_scenario": -10,
            "estimated_remaining_days_of_cover": -2,
        },
    }

    result = recovery_service._build_wait_scenario(
        shipment,
        impact,
    )

    assert result["strategy"] == "wait_for_shipment"
    assert result["stockout_risk"] == "Critical"
    assert result["projected_stock"] == -10
    assert result["estimated_remaining_days_of_cover"] == -2
    assert result["estimated_cost"] == 0


def test_wait_scenario_handles_missing_impact():
    result = recovery_service._build_wait_scenario(
        {"delay_days": 3},
        {},
    )

    assert result["stockout_risk"] == "Unknown"
    assert result["projected_stock"] is None
    assert result["estimated_remaining_days_of_cover"] is None


def test_alternative_supplier_excludes_current_supplier(
    db,
    monkeypatch,
):
    product = Product(
        sku="REC-001",
        name="Recovery Test Product",
        category="Testing",
        unit_cost=10,
        selling_price=20,
        reorder_point=50,
        safety_stock=10,
    )

    current_supplier = Supplier(
        code="SUP-CURRENT",
        name="Current Supplier",
        lead_time_days=7,
        reliability_score=80,
    )

    alternative_supplier = Supplier(
        code="SUP-ALT",
        name="Alternative Supplier",
        lead_time_days=5,
        reliability_score=90,
    )

    warehouse = Warehouse(
        code="WH-REC",
        name="Recovery Receiving Warehouse",
        city="Pune",
        state="Maharashtra",
    )

    db.add_all([
        product,
        current_supplier,
        alternative_supplier,
        warehouse,
    ])
    db.commit()

    today = date.today()

    purchase_orders = [
        # Dependable: ordered, expected tomorrow.
        PurchaseOrder(
            po_number="REC-PO-001",
            supplier_id=current_supplier.id,
            product_id=product.id,
            warehouse_id=warehouse.id,
            order_date=today - timedelta(days=1),
            expected_delivery_date=today + timedelta(days=1),
            ordered_quantity=15,
            unit_cost=10,
            status="ordered",
        ),

        # Dependable: in transit, expected today.
        PurchaseOrder(
            po_number="REC-PO-002",
            supplier_id=current_supplier.id,
            product_id=product.id,
            warehouse_id=warehouse.id,
            order_date=today - timedelta(days=2),
            expected_delivery_date=today,
            ordered_quantity=5,
            unit_cost=10,
            status="in_transit",
        ),

        # Excluded: delayed, even though its date is in the future.
        PurchaseOrder(
            po_number="REC-PO-003",
            supplier_id=current_supplier.id,
            product_id=product.id,
            warehouse_id=warehouse.id,
            order_date=today - timedelta(days=2),
            expected_delivery_date=today + timedelta(days=2),
            ordered_quantity=100,
            unit_cost=10,
            status="delayed",
        ),

        # Excluded: overdue.
        PurchaseOrder(
            po_number="REC-PO-004",
            supplier_id=current_supplier.id,
            product_id=product.id,
            warehouse_id=warehouse.id,
            order_date=today - timedelta(days=5),
            expected_delivery_date=today - timedelta(days=1),
            ordered_quantity=40,
            unit_cost=10,
            status="ordered",
        ),


    ]

    db.add_all(purchase_orders)
    db.commit()

    monkeypatch.setattr(
        recovery_service,
        "rank_suppliers_for_product",
        lambda db, product_id: {
            "data": [
                {
                    "supplier_id": current_supplier.id,
                    "supplier_name": current_supplier.name,
                    "product_supplier_details": {
                        "unit_cost": 10,
                        "lead_time_days": 7,
                        "minimum_order_quantity": 1,
                    },
                },
                {
                    "supplier_id": alternative_supplier.id,
                    "supplier_name": alternative_supplier.name,
                    "product_supplier_details": {
                        "unit_cost": 12,
                        "lead_time_days": 5,
                        "minimum_order_quantity": 10,
                    },
                    "delivery_performance": {
                        "completed_deliveries": 5,
                        "evidence_level": "Low",
                        "overdue_open_shipments": 0,
                    },
                },
            ]
        },
    )

    shipment = {
        "product": {
            "id": product.id,
        },
        "supplier": {
            "id": current_supplier.id,
        },
        "warehouse": {
            "id": warehouse.id,
            "code": warehouse.code,
            "city": warehouse.city,
        },
        "inventory_impact": {
            "available_stock": 20,
            "average_daily_demand": 5,
        },
    }

    results = recovery_service._build_alternative_supplier_scenarios(
        db,
        shipment,
        period_days=30,
    )

    assert len(results) == 1
    assert results[0]["supplier"]["supplier_id"] == alternative_supplier.id

    # Target stock = (5 daily demand * (5 lead time + 7 review days))
    #                + 10 safety stock = 70.
    #
    # Dependable incoming = 15 ordered + 5 in transit = 20.
    # Planning inventory position = 20 available + 20 incoming = 40.
    # Required quantity = 70 - 40 = 30.

    assert results[0]["available_stock"] == 20
    assert results[0]["dependable_incoming_stock"] == 20
    assert results[0]["planning_inventory_position"] == 40
    assert results[0]["recommended_quantity"] == 30
    assert results[0]["raw_recommended_quantity"] == 30

    assert results[0]["estimated_cost"] == 360
    assert results[0]["unit_cost"] == 12
    assert results[0]["moq_applied"] is False
    assert results[0]["estimated_recovery_days"] == 5
    assert results[0]["strategy"] == "alternative_supplier"


def test_transfer_scenario_protects_donor_stock(db):
    product = Product(
        sku="TRANSFER-001",
        name="Warehouse Transfer Test Product",
        category="Testing",
        unit_cost=10,
        selling_price=20,
        reorder_point=50,
        safety_stock=10,
    )

    recipient = Warehouse(
        code="WH-REC",
        name="Recipient Warehouse",
        city="Pune",
        state="Maharashtra",
    )

    donor = Warehouse(
        code="WH-DON",
        name="Donor Warehouse",
        city="Mumbai",
        state="Maharashtra",
    )

    db.add_all([
        product,
        recipient,
        donor,
    ])
    db.commit()

    donor_inventory = Inventory(
        product_id=product.id,
        warehouse_id=donor.id,
        quantity_on_hand=200,
        quantity_reserved=10,
    )

    db.add(donor_inventory)

    # Record 30 days of donor demand: 2 units per day.
    sales = [
        DailySale(
            product_id=product.id,
            warehouse_id=donor.id,
            sale_date=date.today() - timedelta(days=i),
            quantity_sold=2,
            revenue=40,
        )
        for i in range(30)
    ]

    db.add_all(sales)
    db.commit()

    shipment = {
        "product": {
            "id": product.id,
        },
        "warehouse": {
            "id": recipient.id,
            "code": recipient.code,
            "city": recipient.city,
        },
        "inventory_impact": {
            "available_stock": 20,
            "average_daily_demand": 5,
        },
    }

    results = recovery_service._build_transfer_scenarios(
        db,
        shipment,
        period_days=30,
    )

    assert len(results) == 1

    transfer = results[0]

    # Recipient needs 25 units:
    # (5 daily demand * 7 days) + 10 safety stock - 20 available.
    assert transfer["recipient_estimated_need"] == 25

    # Donor available stock:
    # 200 on hand - 10 reserved = 190.
    assert transfer["donor_available_stock"] == 190

    # Donor protected stock:
    # 10 safety stock + (2 daily demand * 7 days) = 24.
    assert transfer["donor_protected_stock"] == 24

    assert transfer["recommended_transfer_quantity"] == 25
    assert transfer["remaining_donor_stock_after_transfer"] == 165

    # No unsupported transfer estimates.
    assert transfer["estimated_cost"] is None
    assert transfer["estimated_recovery_days"] is None
    assert "Unavailable" in transfer["cost_status"]
    assert "Unavailable" in transfer["recovery_time_status"]


def _patch_recovery_dependencies(monkeypatch):
    """Provide controlled shipment and impact data for orchestration tests."""

    shipments = [
        {
            "shipment_id": 101,
            "shipment_state": "Delayed",
            "tracking_reference": "TRK-101",
            "delay_days": 8,
            "severity": "Critical",
            "product": {"id": 1},
            "supplier": {"id": 20},
            "warehouse": {"id": 10},
        },
        {
            "shipment_id": 102,
            "shipment_state": "Delayed",
            "tracking_reference": "TRK-102",
            "delay_days": 5,
            "severity": "High",
            "product": {"id": 2},
            "supplier": {"id": 21},
            "warehouse": {"id": 20},
        },
        {
            "shipment_id": 103,
            "shipment_state": "Delayed",
            "tracking_reference": "TRK-103",
            "delay_days": 6,
            "severity": "High",
            "product": {"id": 1},
            "supplier": {"id": 22},
            "warehouse": {"id": 20},
        },
        {
            "shipment_id": 104,
            "shipment_state": "Delivered",
            "tracking_reference": "TRK-104",
            "delay_days": 0,
            "severity": "None",
            "product": {"id": 1},
            "supplier": {"id": 20},
            "warehouse": {"id": 10},
        },
    ]

    impacts = [
        {
            "shipment_id": 101,
            "inventory_impact_level": "Critical",
        },
        {
            "shipment_id": 102,
            "inventory_impact_level": "High",
        },
        {
            "shipment_id": 103,
            "inventory_impact_level": "Medium",
        },
    ]

    monkeypatch.setattr(
        recovery_service,
        "calculate_shipment_disruptions",
        lambda db, period_days: shipments,
    )

    monkeypatch.setattr(
        recovery_service,
        "calculate_shipment_inventory_impact",
        lambda db, period_days: impacts,
    )

    monkeypatch.setattr(
        recovery_service,
        "_build_wait_scenario",
        lambda shipment, impact: {
            "strategy": "wait_for_shipment",
        },
    )

    monkeypatch.setattr(
        recovery_service,
        "_build_alternative_supplier_scenarios",
        lambda db, shipment, period_days: [
            {"strategy": "alternative_supplier"}
        ],
    )

    monkeypatch.setattr(
        recovery_service,
        "_build_transfer_scenarios",
        lambda db, shipment, period_days: [
            {"strategy": "warehouse_transfer"}
        ],
    )


def test_calculate_recovery_scenarios_orchestration(
    db,
    monkeypatch,
):
    """Verify all recovery strategies are combined correctly."""

    _patch_recovery_dependencies(monkeypatch)

    result = recovery_service.calculate_recovery_scenarios(
        db=db,
        period_days=30,
    )

    # Only delayed shipments should be analyzed.
    assert result["total_delayed_shipments_analyzed"] == 3

    # Three strategies for each of three delayed shipments.
    assert result["total_scenarios"] == 9

    assert len(result["data"]) == 3

    assert result["strategy_summary"] == {
        "wait_for_shipment": 3,
        "alternative_supplier": 3,
        "warehouse_transfer": 3,
    }

    assert result["read_only"] is True

    # Verify the matching inventory impact is attached.
    assert result["data"][0]["current_inventory_impact"] == "Critical"


def test_recovery_filter_by_shipment_id(
    db,
    monkeypatch,
):
    _patch_recovery_dependencies(monkeypatch)

    result = recovery_service.calculate_recovery_scenarios(
        db=db,
        shipment_id=102,
    )

    assert result["total_delayed_shipments_analyzed"] == 1
    assert result["data"][0]["shipment_id"] == 102


def test_recovery_filter_by_product_id(
    db,
    monkeypatch,
):
    _patch_recovery_dependencies(monkeypatch)

    result = recovery_service.calculate_recovery_scenarios(
        db=db,
        product_id=1,
    )

    assert result["total_delayed_shipments_analyzed"] == 2

    shipment_ids = {
        item["shipment_id"]
        for item in result["data"]
    }

    assert shipment_ids == {101, 103}


def test_recovery_filter_by_warehouse_id(
    db,
    monkeypatch,
):
    _patch_recovery_dependencies(monkeypatch)

    result = recovery_service.calculate_recovery_scenarios(
        db=db,
        warehouse_id=20,
    )

    assert result["total_delayed_shipments_analyzed"] == 2

    shipment_ids = {
        item["shipment_id"]
        for item in result["data"]
    }

    assert shipment_ids == {102, 103}
