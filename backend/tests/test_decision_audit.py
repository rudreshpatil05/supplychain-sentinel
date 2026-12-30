
import pytest

from app.models import DecisionAudit
from app.services.decision_audit import (
    create_decision_audit,
    get_decision_audit,
    list_decision_audits,
    review_decision_audit,
)


def create_sample_audit(db, **overrides):
    """Create a reusable test audit record."""

    values = {
        "decision_type": "replenishment",
        "entity_type": "product",
        "entity_id": "SKU-0003",
        "recommendation": "Review replenishment order.",
        "evidence": [
            {"available_stock": 8},
            {"average_daily_demand": 17.63},
        ],
        "assumptions": [
            "Demand remains stable.",
            "Supplier lead time remains unchanged.",
        ],
    }

    values.update(overrides)

    return create_decision_audit(
        db=db,
        **values,
    )


def test_creates_pending_decision_audit(db):
    audit = create_sample_audit(db)

    assert audit.id is not None
    assert audit.decision_type == "replenishment"
    assert audit.entity_id == "SKU-0003"
    assert audit.status == "pending"
    assert audit.reviewer is None
    assert audit.reviewed_at is None
    assert len(audit.evidence) == 2
    assert len(audit.assumptions) == 2


def test_retrieves_audit_by_id(db):
    created = create_sample_audit(db)

    retrieved = get_decision_audit(
        db=db,
        audit_id=created.id,
    )

    assert retrieved is not None
    assert retrieved.id == created.id
    assert retrieved.recommendation == (
        "Review replenishment order."
    )


def test_returns_none_for_missing_audit(db):
    result = get_decision_audit(
        db=db,
        audit_id=9999,
    )

    assert result is None


def test_lists_audits_newest_first(db):
    first = create_sample_audit(db)

    second = create_sample_audit(
        db,
        decision_type="recovery",
        entity_id="TRK-2026-00020",
        recommendation="Evaluate an alternative supplier.",
    )

    records = list_decision_audits(db)

    assert len(records) == 2
    assert records[0].id == second.id
    assert records[1].id == first.id


def test_filters_audits_by_status(db):
    first = create_sample_audit(db)

    second = create_sample_audit(
        db,
        entity_id="SKU-0004",
    )

    review_decision_audit(
        db=db,
        audit_id=first.id,
        status="approved",
        reviewer="Planner A",
    )

    pending = list_decision_audits(
        db=db,
        status="pending",
    )

    approved = list_decision_audits(
        db=db,
        status="approved",
    )

    assert len(pending) == 1
    assert pending[0].id == second.id

    assert len(approved) == 1
    assert approved[0].id == first.id


def test_filters_audits_by_entity(db):
    create_sample_audit(db)

    create_sample_audit(
        db,
        entity_id="SKU-0004",
    )

    records = list_decision_audits(
        db=db,
        entity_type="product",
        entity_id="SKU-0004",
    )

    assert len(records) == 1
    assert records[0].entity_id == "SKU-0004"


def test_supports_audit_pagination(db):
    for index in range(5):
        create_sample_audit(
            db,
            entity_id=f"SKU-{index:04d}",
        )

    records = list_decision_audits(
        db=db,
        skip=1,
        limit=2,
    )

    assert len(records) == 2


def test_approves_pending_decision(db):
    audit = create_sample_audit(db)

    reviewed = review_decision_audit(
        db=db,
        audit_id=audit.id,
        status="approved",
        reviewer="Supply Chain Manager",
        review_notes="Recommendation reviewed and approved.",
    )

    assert reviewed.status == "approved"
    assert reviewed.reviewer == "Supply Chain Manager"
    assert reviewed.review_notes == (
        "Recommendation reviewed and approved."
    )
    assert reviewed.reviewed_at is not None


@pytest.mark.parametrize(
    "review_status",
    ["rejected", "dismissed"],
)
def test_supports_other_review_statuses(db, review_status):
    audit = create_sample_audit(db)

    reviewed = review_decision_audit(
        db=db,
        audit_id=audit.id,
        status=review_status,
        reviewer="Supply Chain Manager",
    )

    assert reviewed.status == review_status


def test_rejects_invalid_review_status(db):
    audit = create_sample_audit(db)

    with pytest.raises(ValueError):
        review_decision_audit(
            db=db,
            audit_id=audit.id,
            status="pending",
            reviewer="Planner A",
        )

    assert audit.status == "pending"


def test_rejects_empty_reviewer(db):
    audit = create_sample_audit(db)

    with pytest.raises(ValueError):
        review_decision_audit(
            db=db,
            audit_id=audit.id,
            status="approved",
            reviewer="   ",
        )


def test_prevents_duplicate_review(db):
    audit = create_sample_audit(db)

    review_decision_audit(
        db=db,
        audit_id=audit.id,
        status="approved",
        reviewer="Planner A",
    )

    with pytest.raises(ValueError):
        review_decision_audit(
            db=db,
            audit_id=audit.id,
            status="rejected",
            reviewer="Planner B",
        )

    assert audit.status == "approved"
    assert audit.reviewer == "Planner A"


def test_handles_missing_review_record(db):
    with pytest.raises(LookupError):
        review_decision_audit(
            db=db,
            audit_id=9999,
            status="approved",
            reviewer="Planner A",
        )


def test_rejects_invalid_evidence_type(db):
    with pytest.raises(ValueError):
        create_decision_audit(
            db=db,
            decision_type="replenishment",
            entity_type="product",
            entity_id="SKU-0003",
            recommendation="Review order.",
            evidence="not a list",
            assumptions=[],
        )


def test_rejects_empty_recommendation(db):
    with pytest.raises(ValueError):
        create_sample_audit(
            db,
            recommendation="   ",
        )
