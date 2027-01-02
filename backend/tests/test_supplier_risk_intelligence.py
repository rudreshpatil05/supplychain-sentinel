
from app.services import supplier_risk_intelligence as risk_service


def make_performance(
    supplier_id=1,
    supplier_code="SUP-001",
    supplier_name="Test Supplier",
    baseline_reliability_score=95,
    total_purchase_orders=10,
    orders_without_shipment=0,
    completed_deliveries=10,
    on_time_deliveries=10,
    late_deliveries=0,
    on_time_delivery_rate=100,
    average_delay_days=0,
    open_shipments=0,
    overdue_open_shipments=0,
    evidence_level="Moderate",
):
    return {
        "supplier_id": supplier_id,
        "supplier_code": supplier_code,
        "supplier_name": supplier_name,
        "baseline_reliability_score": baseline_reliability_score,
        "total_purchase_orders": total_purchase_orders,
        "orders_without_shipment": orders_without_shipment,
        "completed_deliveries": completed_deliveries,
        "on_time_deliveries": on_time_deliveries,
        "late_deliveries": late_deliveries,
        "on_time_delivery_rate": on_time_delivery_rate,
        "average_delay_days": average_delay_days,
        "open_shipments": open_shipments,
        "overdue_open_shipments": overdue_open_shipments,
        "evidence_level": evidence_level,
    }


def test_low_risk_supplier():
    performance = make_performance()

    result = risk_service._build_supplier_risk(performance)

    assert result["risk_level"] == "Low"
    assert result["risk_score"] == 1.75
    assert result["component_scores"]["baseline_reliability_risk"] == 5
    assert result["component_scores"]["late_delivery_risk"] == 0
    assert result["component_scores"]["overdue_shipment_risk"] == 0


def test_poor_delivery_performance_increases_risk():
    performance = make_performance(
        baseline_reliability_score=40,
        completed_deliveries=10,
        on_time_deliveries=5,
        late_deliveries=5,
        on_time_delivery_rate=50,
        average_delay_days=4,
    )

    result = risk_service._build_supplier_risk(performance)

    assert result["risk_level"] == "High"
    assert result["component_scores"]["late_delivery_risk"] == 50
    assert any(
        "arrived late" in reason
        for reason in result["risk_reasons"]
    )


def test_overdue_open_shipments_increase_risk():
    performance = make_performance(
        baseline_reliability_score=95,
        open_shipments=4,
        overdue_open_shipments=4,
    )

    result = risk_service._build_supplier_risk(performance)

    assert result["component_scores"]["overdue_shipment_risk"] == 100
    assert any(
        "overdue" in reason
        for reason in result["risk_reasons"]
    )


def test_no_completed_delivery_history_uses_baseline():
    performance = make_performance(
        baseline_reliability_score=80,
        completed_deliveries=0,
        on_time_deliveries=0,
        late_deliveries=0,
        on_time_delivery_rate=None,
        average_delay_days=None,
        evidence_level="No Evidence",
    )

    result = risk_service._build_supplier_risk(performance)

    assert result["evidence"]["delivery_evidence_available"] is False
    assert result["evidence"]["evidence_confidence"] == 0
    assert result["component_scores"]["late_delivery_risk"] == 20
    assert result["risk_level"] == "Low"
    assert any(
        "No completed delivery history" in reason
        for reason in result["risk_reasons"]
    )


def test_critical_risk_supplier():
    performance = make_performance(
        baseline_reliability_score=10,
        completed_deliveries=10,
        on_time_deliveries=0,
        late_deliveries=10,
        on_time_delivery_rate=0,
        open_shipments=5,
        overdue_open_shipments=5,
    )

    result = risk_service._build_supplier_risk(performance)

    assert result["risk_level"] == "Critical"
    assert result["risk_score"] == 96.5
    assert result["recommended_action"].startswith("Immediately review")


def test_risk_report_sorts_suppliers_highest_risk_first(monkeypatch):
    performance_records = [
        make_performance(
            supplier_id=1,
            supplier_code="SUP-LOW",
            baseline_reliability_score=95,
        ),
        make_performance(
            supplier_id=2,
            supplier_code="SUP-CRITICAL",
            baseline_reliability_score=10,
            on_time_delivery_rate=0,
            late_deliveries=10,
            open_shipments=5,
            overdue_open_shipments=5,
        ),
        make_performance(
            supplier_id=3,
            supplier_code="SUP-MEDIUM",
            baseline_reliability_score=60,
            on_time_delivery_rate=70,
            late_deliveries=3,
        ),
    ]

    monkeypatch.setattr(
        risk_service,
        "get_supplier_performance",
        lambda db: performance_records,
    )

    result = risk_service.get_supplier_risk_intelligence(db=None)

    assert result["total_suppliers"] == 3
    assert result["data"][0]["supplier_code"] == "SUP-CRITICAL"
    assert result["data"][-1]["supplier_code"] == "SUP-LOW"
    assert result["read_only"] is True


def test_risk_summary_matches_supplier_records(monkeypatch):
    performance_records = [
        make_performance(
            supplier_id=1,
            baseline_reliability_score=95,
        ),
        make_performance(
            supplier_id=2,
            baseline_reliability_score=10,
            on_time_delivery_rate=0,
            late_deliveries=10,
            open_shipments=5,
            overdue_open_shipments=5,
        ),
    ]

    monkeypatch.setattr(
        risk_service,
        "get_supplier_performance",
        lambda db: performance_records,
    )

    result = risk_service.get_supplier_risk_intelligence(db=None)

    assert sum(
        result["risk_level_summary"].values()
    ) == result["total_suppliers"]

    assert result["risk_level_summary"]["Critical"] == 1
    assert result["suppliers_needing_attention"] == 1


def test_supplier_without_open_shipments_has_zero_overdue_risk():
    performance = make_performance(
        open_shipments=0,
        overdue_open_shipments=0,
    )

    result = risk_service._build_supplier_risk(performance)

    assert result["component_scores"]["overdue_shipment_risk"] == 0
