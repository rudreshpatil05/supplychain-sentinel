
from pydantic import BaseModel, Field, model_validator


class InventoryTransferSimulationRequest(BaseModel):
    """Inputs required to simulate a proposed warehouse transfer."""

    product_id: int = Field(gt=0)
    source_warehouse_id: int = Field(gt=0)
    destination_warehouse_id: int = Field(gt=0)

    proposed_quantity: int = Field(gt=0)

    period_days: int = Field(default=30, ge=7, le=90)
    planning_days: int = Field(default=7, ge=1, le=30)

    @model_validator(mode="after")
    def validate_different_warehouses(self):
        if self.source_warehouse_id == self.destination_warehouse_id:
            raise ValueError(
                "Source and destination warehouses must be different."
            )
        return self


class InventoryTransferSimulationResponse(BaseModel):
    """Projected inventory impact of a proposed warehouse transfer."""

    product_id: int
    sku: str
    product_name: str

    source_warehouse_code: str
    destination_warehouse_code: str

    proposed_quantity: int

    donor_available_stock_before: int
    donor_protected_stock: int
    donor_transferable_surplus: int
    donor_available_stock_after: int
    donor_remaining_surplus: int
    donor_protected_stock_shortfall: int

    recipient_available_stock_before: int
    recipient_dependable_incoming_stock: int
    recipient_original_shortage: int
    recipient_available_stock_after: int
    recipient_planning_inventory_position_after: int
    recipient_remaining_shortage: int

    estimated_transfer_inventory_value: float

    feasible: bool
    feasibility_reasons: list[str]

    read_only: bool
    assumptions: list[str]
    evidence: list[str]
