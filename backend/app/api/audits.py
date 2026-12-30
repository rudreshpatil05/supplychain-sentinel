
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import DecisionAudit
from app.schemas.decision_audit import (
    DecisionAuditCreate,
    DecisionAuditReview,
    DecisionAuditResponse,
    DecisionAuditListResponse,
)
from app.services.decision_audit import (
    create_decision_audit,
    get_decision_audit,
    list_decision_audits,
    review_decision_audit,
)


router = APIRouter(
    prefix="/api/v1/audits",
    tags=["Decision Audit"],
)


@router.post(
    "",
    response_model=DecisionAuditResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_audit(
    payload: DecisionAuditCreate,
    db: Session = Depends(get_db),
):
    """Create a new decision audit record."""

    return create_decision_audit(
        db=db,
        decision_type=payload.decision_type,
        entity_type=payload.entity_type,
        entity_id=payload.entity_id,
        recommendation=payload.recommendation,
        evidence=payload.evidence,
        assumptions=payload.assumptions,
    )


@router.get(
    "",
    response_model=DecisionAuditListResponse,
)
def get_audit_history(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=100),
    audit_status: str | None = Query(
        default=None,
        alias="status",
    ),
    decision_type: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    entity_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    """Retrieve audit history with optional filters."""

    allowed_statuses = {
        "pending",
        "approved",
        "rejected",
        "dismissed",
    }

    if audit_status and audit_status not in allowed_statuses:
        raise HTTPException(
            status_code=400,
            detail="Invalid audit status.",
        )

    query = db.query(DecisionAudit)

    if audit_status:
        query = query.filter(
            DecisionAudit.status == audit_status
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
            DecisionAudit.entity_id == entity_id
        )

    total = query.count()

    records = list_decision_audits(
        db=db,
        skip=skip,
        limit=limit,
        status=audit_status,
        decision_type=decision_type,
        entity_type=entity_type,
        entity_id=entity_id,
    )

    return {
        "total": total,
        "skip": skip,
        "limit": limit,
        "data": records,
    }


@router.get(
    "/summary",
)
def get_audit_summary(
    db: Session = Depends(get_db),
):
    """Return counts of audit records by review status."""

    rows = (
        db.query(
            DecisionAudit.status,
            func.count(DecisionAudit.id),
        )
        .group_by(DecisionAudit.status)
        .all()
    )

    summary = {
        "pending": 0,
        "approved": 0,
        "rejected": 0,
        "dismissed": 0,
    }

    for record_status, count in rows:
        if record_status in summary:
            summary[record_status] = count

    return {
        "total": sum(summary.values()),
        "status_summary": summary,
    }


@router.get(
    "/{audit_id}",
    response_model=DecisionAuditResponse,
)
def get_audit(
    audit_id: int,
    db: Session = Depends(get_db),
):
    """Retrieve an individual audit record."""

    audit = get_decision_audit(
        db=db,
        audit_id=audit_id,
    )

    if audit is None:
        raise HTTPException(
            status_code=404,
            detail="Decision audit record not found.",
        )

    return audit


@router.patch(
    "/{audit_id}/review",
    response_model=DecisionAuditResponse,
)
def review_audit(
    audit_id: int,
    payload: DecisionAuditReview,
    db: Session = Depends(get_db),
):
    """Record a human review of a pending decision."""

    try:
        return review_decision_audit(
            db=db,
            audit_id=audit_id,
            status=payload.status,
            reviewer=payload.reviewer,
            review_notes=payload.review_notes,
        )

    except LookupError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=409,
            detail=str(exc),
        ) from exc
