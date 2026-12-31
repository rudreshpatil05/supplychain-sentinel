
from app.models import Product
from app.services.inventory_network_optimizer import (
    calculate_inventory_network_optimization,
)


def simulate_inventory_transfer(
    db,
    product_id: int,
    source_warehouse_id: int,
    destination_warehouse_id: int,
    proposed_quantity: int,
    period_days: int = 30,
    planning_days: int = 7,
):
    """
    Simulate a proposed inventory transfer between two warehouses.

    This function is strictly read-only.

    It uses the existing network optimizer to obtain consistent
    demand, inventory protection, incoming stock, and shortage data.
    """

    if proposed_quantity <= 0:
        raise ValueError("Proposed quantity must be greater than zero.")

    if source_warehouse_id == destination_warehouse_id:
        raise ValueError(
            "Source and destination warehouses must be different."
        )

    # ---------------------------------------------------------
    # 1. Obtain the existing network optimization calculations.
    # ---------------------------------------------------------

    network = calculate_inventory_network_optimization(
        db=db,
        period_days=period_days,
        planning_days=planning_days,
    )

    product_data = next(
        (
            item
            for item in network["data"]
            if item["product_id"] == product_id
        ),
        None,
    )

    if product_data is None:
        raise LookupError(
            f"Product ID {product_id} was not found in network inventory."
        )

    # ---------------------------------------------------------
    # 2. Locate source and destination warehouse inventory.
    # ---------------------------------------------------------

    source = next(
        (
            warehouse
            for warehouse in product_data["warehouses"]
            if warehouse["warehouse_id"] == source_warehouse_id
        ),
        None,
    )

    destination = next(
        (
            warehouse
            for warehouse in product_data["warehouses"]
            if warehouse["warehouse_id"] == destination_warehouse_id
        ),
        None,
    )

    if source is None:
        raise LookupError(
            "Source warehouse has no inventory record for this product."
        )

    if destination is None:
        raise LookupError(
            "Destination warehouse has no inventory record for this product."
        )

    # ---------------------------------------------------------
    # 3. Calculate the donor's projected inventory position.
    # ---------------------------------------------------------

    donor_available_before = source["available_stock"]
    donor_protected = source["protected_stock"]
    donor_surplus = source["transferable_surplus"]

    donor_available_after = (
        donor_available_before - proposed_quantity
    )

    donor_remaining_surplus = max(
        0,
        donor_available_after - donor_protected,
    )

    donor_protected_shortfall = max(
        0,
        donor_protected - donor_available_after,
    )

    # ---------------------------------------------------------
    # 4. Calculate the recipient's projected inventory position.
    # ---------------------------------------------------------

    recipient_available_before = destination["available_stock"]

    recipient_incoming = destination[
        "dependable_incoming_stock"
    ]

    recipient_original_shortage = destination[
        "recipient_shortage"
    ]

    recipient_available_after = (
        recipient_available_before + proposed_quantity
    )

    recipient_planning_position_after = (
        recipient_available_after + recipient_incoming
    )

    recipient_remaining_shortage = max(
        0,
        recipient_original_shortage - proposed_quantity,
    )

    # ---------------------------------------------------------
    # 5. Determine transfer feasibility.
    # ---------------------------------------------------------

    feasibility_reasons = []

    if proposed_quantity > donor_available_before:
        feasibility_reasons.append(
            "Proposed quantity exceeds the donor's available stock."
        )

    if proposed_quantity > donor_surplus:
        feasibility_reasons.append(
            "Proposed quantity exceeds the donor's transferable surplus."
        )

    if donor_protected_shortfall > 0:
        feasibility_reasons.append(
            "Transfer would reduce donor inventory below protected stock."
        )

    feasible = len(feasibility_reasons) == 0

    if feasible:
        feasibility_reasons.append(
            "Transfer quantity is within the donor's safe transferable surplus."
        )

    # ---------------------------------------------------------
    # 6. Estimate inventory value.
    # ---------------------------------------------------------

    product = db.query(Product).filter(
        Product.id == product_id
    ).first()

    unit_cost = float(product.unit_cost or 0)

    estimated_inventory_value = round(
        proposed_quantity * unit_cost,
        2,
    )

    # ---------------------------------------------------------
    # 7. Return an explainable simulation result.
    # ---------------------------------------------------------

    return {
        "product_id": product_data["product_id"],
        "sku": product_data["sku"],
        "product_name": product_data["product_name"],

        "source_warehouse_code": source["warehouse_code"],
        "destination_warehouse_code": destination["warehouse_code"],

        "proposed_quantity": proposed_quantity,

        "donor_available_stock_before": donor_available_before,
        "donor_protected_stock": donor_protected,
        "donor_transferable_surplus": donor_surplus,
        "donor_available_stock_after": donor_available_after,
        "donor_remaining_surplus": donor_remaining_surplus,
        "donor_protected_stock_shortfall": donor_protected_shortfall,

        "recipient_available_stock_before": recipient_available_before,
        "recipient_dependable_incoming_stock": recipient_incoming,
        "recipient_original_shortage": recipient_original_shortage,
        "recipient_available_stock_after": recipient_available_after,
        "recipient_planning_inventory_position_after": (
            recipient_planning_position_after
        ),
        "recipient_remaining_shortage": recipient_remaining_shortage,

        "estimated_transfer_inventory_value": (
            estimated_inventory_value
        ),

        "feasible": feasible,
        "feasibility_reasons": feasibility_reasons,

        "read_only": True,

        "assumptions": [
            "The proposed transfer quantity is available for dispatch.",
            "Reserved inventory is excluded from available stock.",
            "Donor safety stock and planning-period demand remain protected.",
            "Recipient dependable incoming purchase orders arrive as expected.",
            "Transfer execution and arrival time are not guaranteed.",
            "Transport and handling costs are not included in inventory value.",
        ],

        "evidence": [
            "Warehouse on-hand and reserved inventory",
            "Historical warehouse demand",
            "Product safety stock",
            "Future-dated ordered and in-transit purchase orders",
            "Existing inventory network optimization calculations",
        ],
    }
