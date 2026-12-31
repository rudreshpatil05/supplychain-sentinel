
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class NetworkWarehouse(BaseModel):
    """Inventory position of one product at one warehouse."""

    warehouse_id: int
    warehouse_code: str
    warehouse_city: str

    quantity_on_hand: int
    quantity_reserved: int
    available_stock: int

    units_sold_in_period: int
    average_daily_demand: float
    days_of_cover: float | None

    safety_stock: int
    protected_stock: int

    dependable_incoming_stock: int
    planning_inventory_position: int

    transferable_surplus: int
    recipient_shortage: int


class TransferWarehouseReference(BaseModel):
    """Identifies the source or destination warehouse."""

    warehouse_id: int
    warehouse_code: str
    warehouse_city: str


class NetworkTransferRecommendation(BaseModel):
    """An explainable, read-only warehouse transfer recommendation."""

    product_id: int
    sku: str
    product_name: str

    source_warehouse: TransferWarehouseReference
    destination_warehouse: TransferWarehouseReference

    recommended_transfer_quantity: int = Field(ge=1)

    donor_available_stock: int
    donor_protected_stock: int
    remaining_donor_stock_after_transfer: int

    recipient_available_stock: int
    recipient_dependable_incoming_stock: int
    recipient_original_shortage: int
    recipient_remaining_shortage: int

    donor_daily_demand: float
    recipient_daily_demand: float

    estimated_transfer_value: float
    transfer_cost_status: str

    assumptions: list[str]
    evidence: list[str]


class ProductNetworkResult(BaseModel):
    """Network-wide inventory analysis for one product."""

    product_id: int
    sku: str
    product_name: str

    warehouse_count: int

    total_available_stock: int
    total_dependable_incoming_stock: int
    total_transferable_surplus: int
    total_recipient_shortage: int

    uncovered_shortage_after_recommendations: int

    warehouses: list[NetworkWarehouse]
    recommendations: list[NetworkTransferRecommendation]


class InventoryNetworkOptimizationResponse(BaseModel):
    """Complete inventory network optimization response."""

    model_config = ConfigDict(from_attributes=True)

    period_days: int
    planning_days: int

    total_products_analyzed: int
    total_warehouses_analyzed: int
    total_product_warehouse_records_analyzed: int

    total_transfer_recommendations: int
    total_recommended_transfer_units: int

    total_estimated_transfer_inventory_value: float

    read_only: bool
    optimization_method: str

    data: list[ProductNetworkResult]
    recommendations: list[NetworkTransferRecommendation]

    limitations: list[str]
