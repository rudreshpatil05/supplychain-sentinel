
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models import DecisionAudit


ALLOWED_REVIEW_STATUSES = {
    "approved",
    "rejected",
    "dismissed",
}


def utcnow_naive() -> datetime:
    """Return the current UTC timestamp without timezone information."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def create_decision_audit(
    db: Session,
    decision_type: str,
    entity_type: str,
    entity_id: str,
    recommendation: str,
    evidence: list,
    assumptions: list,
) -> DecisionAudit:
    """
    Create and persist a new supply-chain decision audit record.

    New records always start with pending review status.
    """

    decision_type = decision_type.strip()
    entity_type = entity_type.strip()
    entity_id = str(entity_id).strip()
    recommendation = recommendation.strip()

    if not decision_type:
        raise ValueError("Decision type cannot be empty.")

    if not entity_type:
        raise ValueError("Entity type cannot be empty.")

    if not entity_id:
        raise ValueError("Entity ID cannot be empty.")

    if not recommendation:
        raise ValueError("Recommendation cannot be empty.")

    if not isinstance(evidence, list):
        raise ValueError("Evidence must be a list.")

    if not isinstance(assumptions, list):
        raise ValueError("Assumptions must be a list.")

    audit = DecisionAudit(
        decision_type=decision_type,
        entity_type=entity_type,
        entity_id=entity_id,
        recommendation=recommendation,
        evidence=evidence,
        assumptions=assumptions,
        status="pending",
        created_at=utcnow_naive(),
    )

    try:
        db.add(audit)
        db.commit()
        db.refresh(audit)
    except Exception:
        db.rollback()
        raise

    return audit


def get_decision_audit(
    db: Session,
    audit_id: int,
) -> DecisionAudit | None:
    """Retrieve one audit record by its ID."""

    return (
        db.query(DecisionAudit)
        .filter(DecisionAudit.id == audit_id)
        .first()
    )


def list_decision_audits(
    db: Session,
    skip: int = 0,
    limit: int = 50,
    status: str | None = None,
    decision_type: str | None = None,
    entity_type: str | None = None,
    entity_id: str | None = None,
) -> list[DecisionAudit]:
    """
    Retrieve audit records with optional filters and pagination.

    Newest records are returned first.
    """

    query = db.query(DecisionAudit)

    if status:
        query = query.filter(
            DecisionAudit.status == status
        )

    if decision_type:
        query = query.filter(
            DecisionAudit.decision_type == decision_type
        )

    if entity_type:
        query = query.filter(
            DecisionAudit.entity_type == entity_type
        )

    if entity_id:
        query = query.filter(
            DecisionAudit.entity_id == str(entity_id)
        )

    return (
        query
        .order_by(DecisionAudit.created_at.desc(), DecisionAudit.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


def review_decision_audit(
    db: Session,
    audit_id: int,
    status: str,
    reviewer: str,
    review_notes: str | None = None,
) -> DecisionAudit:
    """
    Record a human review of a pending decision.

    Only pending records can be reviewed.
    """

    status = status.strip().lower()
    reviewer = reviewer.strip()

    if status not in ALLOWED_REVIEW_STATUSES:
        raise ValueError(
            "Review status must be approved, rejected, or dismissed."
        )

    if not reviewer:
        raise ValueError("Reviewer cannot be empty.")

    audit = get_decision_audit(db, audit_id)

    if audit is None:
        raise LookupError("Decision audit record not found.")

    if audit.status != "pending":
        raise ValueError(
            "Only pending decision records can be reviewed."
        )

    audit.status = status
    audit.reviewer = reviewer
    audit.review_notes = (
        review_notes.strip()
        if review_notes and review_notes.strip()
        else None
    )
    audit.reviewed_at = utcnow_naive()

    try:
        db.commit()
        db.refresh(audit)
    except Exception:
        db.rollback()
        raise

    return audit
