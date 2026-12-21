from app.services import alert_engine


def mock_inventory():
    return [
        {
            "product_id": 1,
            "sku": "SKU-0001",
            "product_name": "Product 01",
            "warehouse_id": 1,
            "warehouse_code": "WH-MUM",
            "warehouse_city": "Mumbai",
            "risk_level": "Critical",
            "risk_reason": "Available stock is below safety stock.",
            "available_stock": 5,
            "average_daily_demand": 10,
            "days_of_cover": 0.5,
            "reorder_point": 20,
            "safety_stock": 10,
        },
        {
            "product_id": 2,
            "sku": "SKU-0002",
            "product_name": "Product 02",
            "warehouse_id": 1,
            "warehouse_code": "WH-MUM",
            "warehouse_city": "Mumbai",
            "risk_level": "Low",
            "risk_reason": "Stock is healthy.",
            "available_stock": 100,
            "average_daily_demand": 5,
            "days_of_cover": 20,
            "reorder_point": 20,
            "safety_stock": 10,
        },
    ]


def mock_shipments():
    return [
        {
            "shipment_id": 10,
            "tracking_reference": "TRK-TEST-10",
            "carrier": "BlueDart",
            "shipment_state": "Delayed",
            "delay_days": 8,
            "severity": "Critical",
            "product": {
                "id": 1,
                "sku": "SKU-0001",
                "name": "Product 01",
            },
            "supplier": {
                "name": "Supplier 01",
            },
            "warehouse": {
                "id": 1,
                "code": "WH-MUM",
                "city": "Mumbai",
            },
        },
        {
            "shipment_id": 11,
            "tracking_reference": "TRK-TEST-11",
            "carrier": "Delhivery",
            "shipment_state": "Delivered Late",
            "delay_days": 2,
            "severity": "Medium",
            "product": {
                "id": 2,
                "sku": "SKU-0002",
                "name": "Product 02",
            },
            "supplier": {
                "name": "Supplier 02",
            },
            "warehouse": {
                "id": 1,
                "code": "WH-MUM",
                "city": "Mumbai",
            },
        },
    ]


def mock_demand():
    return {
        "total_anomalies": 1,
        "data": [
            {
                "product_id": 1,
                "sku": "SKU-0001",
                "product_name": "Product 01",
                "warehouse_id": 1,
                "warehouse_code": "WH-MUM",
                "warehouse_city": "Mumbai",
                "anomaly_type": "Demand Spike",
                "severity": "High",
                "percentage_change": 75.0,
                "recent_average_daily_demand": 17.5,
                "baseline_average_daily_demand": 10.0,
                "reason": "Recent demand is significantly above baseline.",
            }
        ],
    }


def mock_replenishment():
    return {
        "total_recommendations": 1,
        "data": [
            {
                "product_id": 1,
                "sku": "SKU-0001",
                "product_name": "Product 01",
                "warehouse_id": 1,
                "warehouse_code": "WH-MUM",
                "warehouse_city": "Mumbai",
                "priority": "Critical",
                "recommended_quantity": 100,
                "estimated_order_cost": 50000,
                "estimated_supplier_lead_time_days": 7,
                "projected_days_of_cover": 1.5,
                "reason": "Planning inventory may not cover supplier lead time.",
            }
        ],
    }


def mock_recovery():
    return {
        "data": [
            {
                "shipment_id": 10,
                "scenarios": [
                    {"strategy": "wait_for_shipment"},
                    {"strategy": "alternative_supplier"},
                    {"strategy": "warehouse_transfer"},
                ],
            }
        ]
    }


def patch_all_engines(monkeypatch):
    monkeypatch.setattr(
        alert_engine,
        "calculate_inventory_risks",
        lambda **kwargs: mock_inventory(),
    )

    monkeypatch.setattr(
        alert_engine,
        "calculate_shipment_disruptions",
        lambda **kwargs: mock_shipments(),
    )

    monkeypatch.setattr(
        alert_engine,
        "detect_demand_anomalies",
        lambda **kwargs: mock_demand(),
    )

    monkeypatch.setattr(
        alert_engine,
        "calculate_replenishment_recommendations",
        lambda **kwargs: mock_replenishment(),
    )

    monkeypatch.setattr(
        alert_engine,
        "calculate_recovery_scenarios",
        lambda **kwargs: mock_recovery(),
    )


def test_generates_alerts_from_all_four_categories(monkeypatch):
    patch_all_engines(monkeypatch)

    result = alert_engine.generate_control_tower_alerts(
        db=None,
        period_days=30,
    )

    assert result["total_alerts"] == 4

    assert result["category_summary"] == {
        "inventory": 1,
        "shipment": 1,
        "demand": 1,
        "replenishment": 1,
    }


def test_replenishment_alert_has_correct_identifiers(monkeypatch):
    patch_all_engines(monkeypatch)

    result = alert_engine.generate_control_tower_alerts(db=None)

    alert = next(
        item
        for item in result["data"]
        if item["category"] == "replenishment"
    )

    assert alert["id"] == "replenishment:1:1"
    assert alert["product"]["id"] == 1
    assert alert["product"]["sku"] == "SKU-0001"
    assert alert["warehouse"]["id"] == 1
    assert alert["warehouse"]["code"] == "WH-MUM"


def test_delivered_late_shipment_does_not_create_active_alert(monkeypatch):
    patch_all_engines(monkeypatch)

    result = alert_engine.generate_control_tower_alerts(db=None)

    shipment_alerts = [
        item
        for item in result["data"]
        if item["category"] == "shipment"
    ]

    assert len(shipment_alerts) == 1
    assert shipment_alerts[0]["id"] == "shipment:10"


def test_recovery_scenarios_enrich_shipment_alert(monkeypatch):
    patch_all_engines(monkeypatch)

    result = alert_engine.generate_control_tower_alerts(db=None)

    shipment_alert = next(
        item
        for item in result["data"]
        if item["category"] == "shipment"
    )

    assert shipment_alert["details"]["recovery_scenario_count"] == 3

    assert set(
        shipment_alert["details"]["recovery_strategies"]
    ) == {
        "wait_for_shipment",
        "alternative_supplier",
        "warehouse_transfer",
    }


def test_alerts_are_sorted_by_severity(monkeypatch):
    patch_all_engines(monkeypatch)

    result = alert_engine.generate_control_tower_alerts(db=None)

    severities = [
        item["severity"]
        for item in result["data"]
    ]

    assert severities == sorted(
        severities,
        key=lambda value: alert_engine.SEVERITY_ORDER[value],
    )


def test_low_inventory_risk_is_excluded(monkeypatch):
    patch_all_engines(monkeypatch)

    result = alert_engine.generate_control_tower_alerts(db=None)

    inventory_alerts = [
        item
        for item in result["data"]
        if item["category"] == "inventory"
    ]

    assert len(inventory_alerts) == 1
    assert inventory_alerts[0]["severity"] == "Critical"


def test_empty_demand_result_does_not_create_demand_alerts(monkeypatch):
    patch_all_engines(monkeypatch)

    monkeypatch.setattr(
        alert_engine,
        "detect_demand_anomalies",
        lambda **kwargs: {
            "total_anomalies": 0,
            "data": [],
        },
    )

    result = alert_engine.generate_control_tower_alerts(db=None)

    assert result["category_summary"]["demand"] == 0


def test_alerts_are_read_only(monkeypatch):
    patch_all_engines(monkeypatch)

    result = alert_engine.generate_control_tower_alerts(db=None)

    assert result["read_only"] is True
    assert "human review" in result["decision_note"].lower()


def test_alert_ids_are_unique(monkeypatch):
    patch_all_engines(monkeypatch)

    result = alert_engine.generate_control_tower_alerts(db=None)

    alert_ids = [
        item["id"]
        for item in result["data"]
    ]

    assert len(alert_ids) == len(set(alert_ids))