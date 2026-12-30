
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


ReviewStatus = Literal[
    "pending",
    "approved",
    "rejected",
    "dismissed",
]


class DecisionAuditCreate(BaseModel):
    """Request schema for creating a decision audit record."""

    decision_type: str = Field(
        min_length=1,
        max_length=50,
    )

    entity_type: str = Field(
        min_length=1,
        max_length=50,
    )

    entity_id: str = Field(
        min_length=1,
        max_length=100,
    )

    recommendation: str = Field(
        min_length=1,
        max_length=10000,
    )

    evidence: list[dict[str, Any]] = Field(
        default_factory=list,
    )

    assumptions: list[str] = Field(
        default_factory=list,
    )

    @field_validator(
        "decision_type",
        "entity_type",
        "entity_id",
        "recommendation",
    )
    @classmethod
    def validate_non_empty_strings(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("This field cannot be empty.")

        return value


class DecisionAuditReview(BaseModel):
    """Request schema for reviewing an audit record."""

    status: Literal[
        "approved",
        "rejected",
        "dismissed",
    ]

    reviewer: str = Field(
        min_length=1,
        max_length=150,
    )

    review_notes: str | None = Field(
        default=None,
        max_length=5000,
    )

    @field_validator("reviewer")
    @classmethod
    def validate_reviewer(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("Reviewer cannot be empty.")

        return value

    @field_validator("review_notes")
    @classmethod
    def clean_review_notes(
        cls,
        value: str | None,
    ) -> str | None:
        if value is None:
            return None

        value = value.strip()

        return value or None


class DecisionAuditResponse(BaseModel):
    """Response schema for one audit record."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    decision_type: str
    entity_type: str
    entity_id: str
    recommendation: str

    evidence: list[dict[str, Any]]
    assumptions: list[str]

    status: ReviewStatus

    reviewer: str | None
    review_notes: str | None

    created_at: datetime
    reviewed_at: datetime | None


class DecisionAuditListResponse(BaseModel):
    """Response schema for paginated audit history."""

    total: int
    skip: int
    limit: int

    data: list[DecisionAuditResponse]
