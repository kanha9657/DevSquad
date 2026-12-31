from pydantic import BaseModel, Field
from typing import Literal


# ---------------------------------------------------------
# 1. CITIZEN INTAKE
# ---------------------------------------------------------

class IntakeResult(BaseModel):
    language: str = "unknown"
    category: str = "Other"
    description: str

    urgency: Literal[
        "LOW",
        "MEDIUM",
        "HIGH",
        "CRITICAL"
    ] = "MEDIUM"

    affected_people: int | None = None
    locality: str | None = None

    sensitive: bool = False
    identity_hiding: bool = False

    missing_information: list[str] = Field(
        default_factory=list
    )

    confidence: float | None = Field(
        default=None,
        ge=0,
        le=1
    )


# ---------------------------------------------------------
# 2. GRIEVANCE TRIAGE
# ---------------------------------------------------------

class TriageResult(BaseModel):
    category: str = "Other"

    urgency: Literal[
        "LOW",
        "MEDIUM",
        "HIGH",
        "CRITICAL"
    ] = "MEDIUM"

    recommended_department: str = "General Administration"

    rationale: str

    confidence: float | None = Field(
        default=None,
        ge=0,
        le=1
    )

    recommendation: Literal[
        "APPROVE",
        "REJECT",
        "REVIEW"
    ] = "REVIEW"

    recommendation_reason: str = (
        "Insufficient information for an approval recommendation."
    )

    requires_officer_review: bool = True


# ---------------------------------------------------------
# 3. DUPLICATE REVIEW
# ---------------------------------------------------------

class DuplicateReview(BaseModel):
    possible_duplicate: bool = False

    candidate_ids: list[str] = Field(
        default_factory=list
    )

    rationale: str

    confidence: float | None = Field(
        default=None,
        ge=0,
        le=1
    )

    automatic_merge_allowed: bool = False


# ---------------------------------------------------------
# 4. SOP / POLICY REVIEW
# ---------------------------------------------------------

class SOPReview(BaseModel):
    relevant_sop_ids: list[str] = Field(
        default_factory=list
    )

    evidence_summary: str

    suggested_next_steps: list[str] = Field(
        default_factory=list
    )

    gaps_or_warnings: list[str] = Field(
        default_factory=list
    )

    requires_officer_review: bool = True


# ---------------------------------------------------------
# 5. SLA REVIEW
# ---------------------------------------------------------

class SLAReview(BaseModel):
    risk_level: Literal[
        "UNKNOWN",
        "ON_TRACK",
        "AT_RISK",
        "OVERDUE"
    ] = "UNKNOWN"

    rationale: str

    recommended_escalation: str | None = None

    requires_officer_review: bool = True


# ---------------------------------------------------------
# 6. DEPARTMENT COORDINATION
# ---------------------------------------------------------

class DepartmentTaskSuggestion(BaseModel):
    task_id: str

    department: str

    task_title: str

    description: str

    dependency: list[str] = Field(
        default_factory=list
    )

    status: Literal[
        "READY",
        "BLOCKED"
    ] = "READY"

    priority: Literal[
        "LOW",
        "MEDIUM",
        "HIGH",
        "CRITICAL"
    ] = "MEDIUM"


class DepartmentCoordinationResult(BaseModel):
    multiple_departments: bool = False

    departments: list[str] = Field(
        default_factory=list
    )

    tasks: list[DepartmentTaskSuggestion] = Field(
        default_factory=list
    )


# ---------------------------------------------------------
# 7. COMPLETE AGENT PIPELINE RESULT
# ---------------------------------------------------------

class AgentPipelineResult(BaseModel):

    intake: IntakeResult | None = None

    triage: TriageResult | None = None

    duplicate_review: DuplicateReview | None = None

    sop_review: SOPReview | None = None

    sla_review: SLAReview | None = None

    department_coordination: DepartmentCoordinationResult | None = None

    errors: list[str] = Field(
        default_factory=list
    )

    # Fail-safe defaults.
    officer_review_required: bool = True

    execution_instruction: str = (
        "DO_NOT_EXECUTE_BACKEND_ACTIONS"
    )
