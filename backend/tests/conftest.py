import pytest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models import (
    Warehouse,
    Supplier,
    Product,
    Inventory,
    DailySale,
    PurchaseOrder,
    Shipment,
    ProductSupplier,
)


@pytest.fixture
def db():
    """
    Create a fresh in-memory SQLite database for each test.
    This database is separate from the project's PostgreSQL database.
    """
    engine = create_engine("sqlite:///:memory:")

    Base.metadata.create_all(bind=engine)

    TestingSessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
    )

    session = TestingSessionLocal()

    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()
