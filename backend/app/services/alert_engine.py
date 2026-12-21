from app.services.inventory_risk import calculate_inventory_risks
from app.services.shipment_disruption import calculate_shipment_disruptions
from app.services.demand_anomaly import detect_demand_anomalies
from app.services.replenishment import calculate_replenishment_recommendations
from app.services.recovery_scenarios import calculate_recovery_scenarios


SEVERITY_ORDER = {
    "Critical": 0,
    "High": 1,
    "Medium": 2,
    "Low": 3,
}


def _product(product_id=None, sku=None, name=None):
    return {
        "id": product_id,
        "sku": sku,
        "name": name,
    }


def _warehouse(warehouse_id=None, code=None, city=None):
    return {
        "id": warehouse_id,
        "code": code,
        "city": city,
    }


def _build_alert(
    alert_id,
    source,
    category,
    severity,
    title,
    message,
    entity_id,
    product=None,
    warehouse=None,
    recommended_action=None,
    evidence=None,
    details=None,
):
    return {
        "id": alert_id,
        "source": source,
        "category": category,
        "severity": severity,
        "title": title,
        "message": message,
        "entity_id": str(entity_id),
        "product": product or {},
        "warehouse": warehouse or {},
        "recommended_action": recommended_action or "Review this alert.",
        "evidence": evidence or [],
        "details": details or {},
    }


def generate_control_tower_alerts(db, period_days=30):
    """
    Consolidate existing analytical engine outputs into a
    unified, prioritized, read-only control-tower alert feed.
    """

    alerts = []

    # --------------------------------------------------
    # 1. Inventory risk alerts
    # --------------------------------------------------

    inventory_rows = calculate_inventory_risks(
        db=db,
        period_days=period_days,
    )

    for item in inventory_rows:
        severity = item.get("risk_level", "Low")

        if severity not in ("Critical", "High", "Medium"):
            continue

        sku = item.get("sku", "Unknown SKU")

        alerts.append(
            _build_alert(
                alert_id=(
                    f"inventory:{item.get('product_id')}:"
                    f"{item.get('warehouse_id')}"
                ),
                source="inventory_risk",
                category="inventory",
                severity=severity,
                title=f"{severity} inventory risk: {sku}",
                message=item.get(
                    "risk_reason",
                    "Inventory requires attention.",
                ),
                entity_id=(
                    f"{item.get('product_id')}:"
                    f"{item.get('warehouse_id')}"
                ),
                product=_product(
                    item.get("product_id"),
                    sku,
                    item.get("product_name"),
                ),
                warehouse=_warehouse(
                    item.get("warehouse_id"),
                    item.get("warehouse_code"),
                    item.get("warehouse_city"),
                ),
                recommended_action=(
                    "Review stock availability, demand, and "
                    "replenishment options for this warehouse."
                ),
                evidence=[
                    f"Available stock: {item.get('available_stock')}",
                    f"Average daily demand: {item.get('average_daily_demand')}",
                    f"Days of cover: {item.get('days_of_cover')}",
                    f"Reorder point: {item.get('reorder_point')}",
                    f"Safety stock: {item.get('safety_stock')}",
                ],
                details=item,
            )
        )

    # --------------------------------------------------
    # 2. Active shipment disruption alerts
    # --------------------------------------------------

    shipment_rows = calculate_shipment_disruptions(
        db=db,
        period_days=period_days,
    )

    delayed_shipments = [
        item
        for item in shipment_rows
        if item.get("shipment_state") == "Delayed"
    ]

    recovery_by_shipment = {}

    if delayed_shipments:
        recovery_result = calculate_recovery_scenarios(
            db=db,
            period_days=period_days,
        )

        for recovery_item in recovery_result.get("data", []):
            shipment_id = recovery_item.get("shipment_id")
            recovery_by_shipment[shipment_id] = recovery_item

    for item in delayed_shipments:
        severity = item.get("severity", "Medium")
        shipment_id = item.get("shipment_id")

        if severity not in ("Critical", "High", "Medium"):
            severity = "Medium"

        product_data = item.get("product") or {}
        warehouse_data = item.get("warehouse") or {}
        supplier_data = item.get("supplier") or {}

        recovery_item = recovery_by_shipment.get(shipment_id, {})
        scenarios = recovery_item.get("scenarios", [])

        alerts.append(
            _build_alert(
                alert_id=f"shipment:{shipment_id}",
                source="shipment_disruption",
                category="shipment",
                severity=severity,
                title=(
                    f"{severity} shipment delay: "
                    f"{item.get('tracking_reference', shipment_id)}"
                ),
                message=(
                    f"Shipment is delayed by "
                    f"{item.get('delay_days', 0)} days."
                ),
                entity_id=shipment_id,
                product=_product(
                    product_data.get("id"),
                    product_data.get("sku"),
                    product_data.get("name"),
                ),
                warehouse=_warehouse(
                    warehouse_data.get("id"),
                    warehouse_data.get("code"),
                    warehouse_data.get("city"),
                ),
                recommended_action=(
                    "Review the shipment status and compare recovery "
                    "options before changing the replenishment plan."
                ),
                evidence=[
                    f"Tracking reference: {item.get('tracking_reference')}",
                    f"Carrier: {item.get('carrier')}",
                    f"Delay: {item.get('delay_days')} days",
                    f"Supplier: {supplier_data.get('name')}",
                    f"Recovery scenarios available: {len(scenarios)}",
                ],
                details={
                    "shipment": item,
                    "recovery_scenario_count": len(scenarios),
                    "recovery_strategies": sorted({
                        scenario.get("strategy")
                        for scenario in scenarios
                        if scenario.get("strategy")
                    }),
                },
            )
        )

    # --------------------------------------------------
    # 3. Demand anomaly alerts
    # --------------------------------------------------

    demand_result = detect_demand_anomalies(
        db=db,
        recent_days=7,
        baseline_days=28,
    )

    for item in demand_result.get("data", []):
        severity = item.get("severity", "Medium")

        if severity not in ("Critical", "High", "Medium"):
            severity = "Medium"

        direction = (
            item.get("anomaly_type")
            or item.get("direction")
            or "Demand change"
        )

        sku = item.get("sku", "Unknown SKU")
        is_drop = "drop" in str(direction).lower()

        action = (
            "Validate the demand decrease, promotions, and data quality "
            "before reducing replenishment quantities."
            if is_drop
            else
            "Review the demand increase and check whether current "
            "inventory and replenishment plans can cover it."
        )

        alerts.append(
            _build_alert(
                alert_id=(
                    f"demand:{item.get('product_id')}:"
                    f"{item.get('warehouse_id')}:"
                    f"{str(direction).lower().replace(' ', '_')}"
                ),
                source="demand_anomaly",
                category="demand",
                severity=severity,
                title=f"{severity} demand anomaly: {sku}",
                message=item.get(
                    "reason",
                    f"Unusual demand pattern detected: {direction}.",
                ),
                entity_id=(
                    f"{item.get('product_id')}:"
                    f"{item.get('warehouse_id')}"
                ),
                product=_product(
                    item.get("product_id"),
                    sku,
                    item.get("product_name"),
                ),
                warehouse=_warehouse(
                    item.get("warehouse_id"),
                    item.get("warehouse_code"),
                    item.get("warehouse_city"),
                ),
                recommended_action=action,
                evidence=[
                    f"Anomaly type: {direction}",
                    f"Percentage change: {item.get('percentage_change')}",
                    f"Recent average: {item.get('recent_average_daily_demand')}",
                    f"Baseline average: {item.get('baseline_average_daily_demand')}",
                ],
                details=item,
            )
        )

    # --------------------------------------------------
    # 4. Replenishment alerts
    # --------------------------------------------------

    replenishment_result = calculate_replenishment_recommendations(
        db=db,
        period_days=period_days,
    )

    for item in replenishment_result.get("data", []):
        severity = item.get("priority", "Medium")

        if severity not in ("Critical", "High", "Medium"):
            continue

        # Replenishment response uses FLAT fields.
        product_id = item.get("product_id")
        sku = item.get("sku", "Unknown SKU")
        product_name = item.get("product_name")

        warehouse_id = item.get("warehouse_id")
        warehouse_code = item.get("warehouse_code")
        warehouse_city = item.get("warehouse_city")

        alerts.append(
            _build_alert(
                alert_id=f"replenishment:{product_id}:{warehouse_id}",
                source="replenishment",
                category="replenishment",
                severity=severity,
                title=f"{severity} replenishment review: {sku}",
                message=item.get(
                    "reason",
                    "A replenishment recommendation requires review.",
                ),
                entity_id=f"{product_id}:{warehouse_id}",
                product=_product(
                    product_id,
                    sku,
                    product_name,
                ),
                warehouse=_warehouse(
                    warehouse_id,
                    warehouse_code,
                    warehouse_city,
                ),
                recommended_action=(
                    "Review the suggested quantity, supplier, cost, "
                    "and lead time. No purchase order has been created."
                ),
                evidence=[
                    f"Recommended quantity: {item.get('recommended_quantity')}",
                    f"Estimated order cost: {item.get('estimated_order_cost')}",
                    f"Supplier lead time: {item.get('estimated_supplier_lead_time_days')} days",
                    f"Projected days of cover: {item.get('projected_days_of_cover')}",
                ],
                details=item,
            )
        )

    # --------------------------------------------------
    # 5. Sort and summarize alerts
    # --------------------------------------------------

    alerts.sort(
        key=lambda item: (
            SEVERITY_ORDER.get(item["severity"], 99),
            item["category"],
            item["id"],
        )
    )

    severity_summary = {
        "Critical": 0,
        "High": 0,
        "Medium": 0,
        "Low": 0,
    }

    category_summary = {
        "inventory": 0,
        "shipment": 0,
        "demand": 0,
        "replenishment": 0,
    }

    for alert in alerts:
        severity_summary[alert["severity"]] += 1
        category_summary[alert["category"]] += 1

    return {
        "period_days": period_days,
        "total_alerts": len(alerts),
        "severity_summary": severity_summary,
        "category_summary": category_summary,
        "data": alerts,
        "read_only": True,
        "decision_note": (
            "Alerts consolidate existing analytical signals. "
            "Recommendations require human review; no operational "
            "changes are performed automatically."
        ),
    }