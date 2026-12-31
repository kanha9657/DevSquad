from datetime import datetime, timedelta
from typing import Dict, Any
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(prefix="/policy", tags=["Policy Engine"])

# Stores all policy versions in memory (you can mirror this to MongoDB too)
POLICY_HISTORY: Dict[str, Dict[str, Any]] = {
    "v1": {
        "version": "v1",
        "rules": {
            "pothole": {
                "department": "General Municipal Intake",
                "sla_days": 7,
                "required_question": "Can you share the nearest landmark to the pothole?",
            },
            "water_leak": {
                "department": "General Municipal Intake",
                "sla_days": 5,
                "required_question": "Is the leak coming from a main road pipe or a household connection?",
            },
        },
    }
}
CURRENT_VERSION = "v1"


class PolicyRule(BaseModel):
    department: str
    sla_days: int
    required_question: str


class PolicyUpdateRequest(BaseModel):
    version: str
    rules: Dict[str, PolicyRule]


class CaseReevalRequest(BaseModel):
    case_id: str
    category: str
    created_at: str  # Original ISO timestamp, e.g. "2026-12-28T10:00:00"
    current_policy_version: str = "v1"


@router.get("/active")
def get_active_policy():
    """Check which policy version is currently live."""
    return POLICY_HISTORY[CURRENT_VERSION]


@router.post("/apply")
def apply_live_policy(update: PolicyUpdateRequest):
    """Apply ANY new version (v2, v3, v4...) live with validation rollback."""
    global CURRENT_VERSION

    # Validation check: rollback automatically if any rule is invalid
    for category, rule in update.rules.items():
        if rule.sla_days <= 0:
            raise HTTPException(
                status_code=400,
                detail=f"Rollback: sla_days for '{category}' must be greater than 0. Kept {CURRENT_VERSION}.",
            )
        if not rule.department.strip() or not rule.required_question.strip():
            raise HTTPException(
                status_code=400,
                detail=f"Rollback: department and required_question cannot be empty for '{category}'.",
            )

    # Save new version and switch atomically
    POLICY_HISTORY[update.version] = {
        "version": update.version,
        "rules": {k: v.model_dump() for k, v in update.rules.items()},
    }
    CURRENT_VERSION = update.version

    return {
        "status": "applied",
        "active_version": CURRENT_VERSION,
        "total_versions_stored": list(POLICY_HISTORY.keys()),
    }


@router.post("/re-evaluate")
def reevaluate_open_case(case: CaseReevalRequest):
    """Re-evaluate an open case against the current active policy."""
    active_policy = POLICY_HISTORY[CURRENT_VERSION]

    # Idempotency check: skip if the case is already on the latest version
    if case.current_policy_version == CURRENT_VERSION:
        return {
            "case_id": case.case_id,
            "updated": False,
            "policy_version": CURRENT_VERSION,
            "message": f"Already up to date on {CURRENT_VERSION}",
        }

    rule = active_policy["rules"].get(case.category)
    if not rule:
        raise HTTPException(
            status_code=404,
            detail=f"No rule found for category '{case.category}' in {CURRENT_VERSION}",
        )

    # Calculate new deadline from ORIGINAL submission date (created_at)
    submitted_dt = datetime.fromisoformat(case.created_at.replace("Z", "+00:00"))
    new_deadline = (submitted_dt + timedelta(days=rule["sla_days"])).strftime("%b %d, %Y")

    return {
        "case_id": case.case_id,
        "updated": True,
        "previous_version": case.current_policy_version,
        "new_policy_version": CURRENT_VERSION,
        "new_department": rule["department"],
        "new_deadline": new_deadline,
        "new_question": rule["required_question"],
    }