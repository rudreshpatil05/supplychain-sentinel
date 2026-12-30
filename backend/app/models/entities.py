from datetime import datetime, timezone

from sqlalchemy import (
    Column,
    Integer,
    String,
    Date,
    DateTime,
    ForeignKey,
    Numeric,
    Boolean,
    JSON,
    Text,
    UniqueConstraint,
    Index,
)
from sqlalchemy.orm import relationship

from app.core.database import Base

from app.core.database import Base


def utcnow_naive():
    """
    Return the current UTC time as a naive datetime.

    Keeps compatibility with existing DateTime columns
    that store UTC timestamps without timezone information.
    """
    return datetime.now(timezone.utc).replace(tzinfo=None)

class Warehouse(Base):
    __tablename__ = "warehouses"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), unique=True, nullable=False)
    name = Column(String(120), nullable=False)
    city = Column(String(100), nullable=False)
    state = Column(String(100), nullable=False)
    created_at = Column(DateTime, default=utcnow_naive, nullable=False)


class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(20), unique=True, nullable=False)
    name = Column(String(150), nullable=False)
    lead_time_days = Column(Integer, nullable=False)
    reliability_score = Column(Numeric(5, 2), nullable=False)
    contact_email = Column(String(150))
    created_at = Column(DateTime, default=utcnow_naive, nullable=False)


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    sku = Column(String(30), unique=True, nullable=False)
    name = Column(String(150), nullable=False)
    category = Column(String(80), nullable=False)
    unit_cost = Column(Numeric(12, 2), nullable=False)
    selling_price = Column(Numeric(12, 2), nullable=False)
    reorder_point = Column(Integer, nullable=False)
    safety_stock = Column(Integer, nullable=False)
    created_at = Column(DateTime, default=utcnow_naive, nullable=False)


class Inventory(Base):
    __tablename__ = "inventory"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False)
    quantity_on_hand = Column(Integer, nullable=False)
    quantity_reserved = Column(Integer, default=0, nullable=False)
    updated_at = Column(DateTime, default=utcnow_naive, nullable=False)

    __table_args__ = (
        UniqueConstraint("product_id", "warehouse_id", name="uq_inventory_product_warehouse"),
    )


class DailySale(Base):
    __tablename__ = "daily_sales"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False)
    sale_date = Column(Date, nullable=False)
    quantity_sold = Column(Integer, nullable=False)
    revenue = Column(Numeric(14, 2), nullable=False)

    __table_args__ = (
        UniqueConstraint("product_id", "warehouse_id", "sale_date", name="uq_daily_sale"),
        Index("ix_daily_sales_date", "sale_date"),
    )


class PurchaseOrder(Base):
    __tablename__ = "purchase_orders"

    id = Column(Integer, primary_key=True, index=True)
    po_number = Column(String(40), unique=True, nullable=False)
    supplier_id = Column(Integer, ForeignKey("suppliers.id"), nullable=False)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    warehouse_id = Column(Integer, ForeignKey("warehouses.id"), nullable=False)
    order_date = Column(Date, nullable=False)
    expected_delivery_date = Column(Date, nullable=False)
    ordered_quantity = Column(Integer, nullable=False)
    unit_cost = Column(Numeric(12, 2), nullable=False)
    status = Column(String(30), nullable=False)
    created_at = Column(DateTime, default=utcnow_naive, nullable=False)


class Shipment(Base):
    __tablename__ = "shipments"

    id = Column(Integer, primary_key=True, index=True)
    purchase_order_id = Column(
        Integer,
        ForeignKey("purchase_orders.id"),
        unique=True,
        nullable=False,
    )
    carrier = Column(String(100), nullable=False)
    tracking_reference = Column(String(80), unique=True, nullable=False)
    shipped_date = Column(Date, nullable=False)
    expected_delivery_date = Column(Date, nullable=False)
    actual_delivery_date = Column(Date, nullable=True)
    status = Column(String(30), nullable=False)
    delay_days = Column(Integer, default=0, nullable=False)
    is_disrupted = Column(Boolean, default=False, nullable=False)


class ProductSupplier(Base):
    """
    Stores the suppliers eligible to supply each product.

    A product can have multiple suppliers, and a supplier
    can supply multiple products.
    """

    __tablename__ = "product_suppliers"

    id = Column(Integer, primary_key=True, index=True)

    product_id = Column(
        Integer,
        ForeignKey("products.id"),
        nullable=False,
    )

    supplier_id = Column(
        Integer,
        ForeignKey("suppliers.id"),
        nullable=False,
    )

    # Supplier-specific purchase price for this product.
    unit_cost = Column(Numeric(12, 2), nullable=False)

    # Supplier's lead time for this particular product.
    lead_time_days = Column(Integer, nullable=False)

    # Minimum quantity accepted for an order.
    minimum_order_quantity = Column(
        Integer,
        default=1,
        nullable=False,
    )

    # Indicates whether this is the preferred supplier.
    is_preferred = Column(
        Boolean,
        default=False,
        nullable=False,
    )

    # Inactive mappings are excluded from recommendations.
    is_active = Column(
        Boolean,
        default=True,
        nullable=False,
    )

    created_at = Column(
        DateTime,
        default=utcnow_naive,
        nullable=False,
    )

    __table_args__ = (
        UniqueConstraint(
            "product_id",
            "supplier_id",
            name="uq_product_supplier",
        ),
        Index(
            "ix_product_suppliers_supplier_id",
            "supplier_id",
        ),
    )

class DecisionAudit(Base):
    """
    Stores an auditable record of a supply-chain decision.

    Records the recommendation, supporting evidence,
    assumptions and subsequent human review.
    """

    __tablename__ = "decision_audits"

    id = Column(Integer, primary_key=True, index=True)

    # Type of decision generated by the system.
    decision_type = Column(
        String(50),
        nullable=False,
        index=True,
    )

    # Entity associated with the decision.
    entity_type = Column(
        String(50),
        nullable=False,
    )

    entity_id = Column(
        String(100),
        nullable=False,
    )

    # Human-readable recommendation.
    recommendation = Column(
        Text,
        nullable=False,
    )

    # Supporting facts and metrics.
    evidence = Column(
        JSON,
        nullable=False,
        default=list,
    )

    # Assumptions used when generating the recommendation.
    assumptions = Column(
        JSON,
        nullable=False,
        default=list,
    )

    # Human review workflow.
    status = Column(
        String(30),
        nullable=False,
        default="pending",
        index=True,
    )

    reviewer = Column(
        String(150),
        nullable=True,
    )

    review_notes = Column(
        Text,
        nullable=True,
    )

    created_at = Column(
        DateTime,
        default=utcnow_naive,
        nullable=False,
        index=True,
    )

    reviewed_at = Column(
        DateTime,
        nullable=True,
    )

    __table_args__ = (
        Index(
            "ix_decision_audits_entity",
            "entity_type",
            "entity_id",
        ),
    )