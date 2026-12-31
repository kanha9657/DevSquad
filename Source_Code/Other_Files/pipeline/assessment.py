
"""Builds agent inputs from real backend data and merges results with RAG."""

import logging

from agents.orchestrator import run_grievance_agents
from pipeline.redact import redact
from pipeline.backend_client import backend_request, find_category
from pipeline.similarity import rank_candidates
from pipeline.security import build_security_flags

log = logging.getLogger(__name__)

MIN_HISTORY_SAMPLES = 5

def truthy(value) -> bool:
    return value is True or str(value).strip().lower() in (
        "true", "1", "yes"
    )


def clip(value, size: int = 1000):
    return value[:size] if isinstance(value, str) else value


def sla_facts_for(rag: dict, stats: dict | None) -> dict:
    """Calculate deterministic SLA facts from backend statistics."""

    stats = stats or {}

    days = rag.get("sla_days")
    samples = stats.get("resolvedSamples") or 0
    average = stats.get("historicalAvgHours")

    estimate = None
    risk = None
    basis = "Not enough resolved complaints for an estimate"

    if average is not None and samples >= MIN_HISTORY_SAMPLES:
        estimate = round(float(average), 1)
        basis = (
            f"Historical average of {samples} resolved complaints "
            "in this category"
        )

    if estimate is not None and days:
        ratio = estimate / (float(days) * 24)

        risk = (
            "High" if ratio > 1
            else "Medium" if ratio > 0.75
            else "Low"
        )

    return {
        "configured_sla_days": days,
        "elapsed_days": 0,
        "calculated_status": "ON_TRACK" if days else "UNKNOWN",
        "estimated_resolution_hours": estimate,
        "estimate_basis": basis,
        "resolved_samples": samples,
        "open_department_workload": stats.get("openWorkload"),
        "risk_level": risk,
        "risk_basis": (
            "Historical average / configured SLA: >1 High, "
            ">0.75 Medium, else Low"
            if risk else None
        ),
    }


def policy_passages(rag: dict) -> list[dict]:
    """Return the category policy text available from the RAG result."""

    note = rag.get("policy_note")

    if not note:
        return []

    return [
        {
            "sop_id": f"POLICY-{rag['category_id']}",
            "text": note,
        }
    ]


def build_assessment(
    rag: dict,
    complaint_id: str,
    description: str,
    location: dict | None,
) -> dict:

    sensitive = (
        truthy(rag.get("sensitive"))
        or truthy(rag.get("identity_hiding"))
    )

    text = redact(description)
    errors: list[str] = []

    # -------------------------------------------------
    # CATEGORY AND DEPARTMENT LOOKUP
    # -------------------------------------------------

    category = find_category(rag["category"])

    ids = {}

    if category:
        ids["categoryId"] = str(category["_id"])

        department = category.get("departmentId") or {}

        if department.get("_id"):
            ids["departmentId"] = str(department["_id"])

    else:
        errors.append("category_lookup")

    # -------------------------------------------------
    # DUPLICATE DETECTION
    # -------------------------------------------------

    status = "unavailable"
    matches = []

    if sensitive:
        status = "skipped_sensitive"

    elif category:

        data = backend_request(
            "POST",
            "/duplicate-check",
            json={
                "complaintId": complaint_id,
                "sinceDays": 30,
                **ids,
            },
        )

        if data is not None:

            records = [
                {
                    **c,
                    "description": redact(c.get("description") or ""),
                }
                for c in data.get("complaints", [])
            ]

            ranked = rank_candidates(text, records)
            security = build_security_flags(text, retrieved_cases=records if status != "unavailable" else [])

            if ranked is not None:
                matches = ranked
                status = "checked" if ranked else "no_candidates"

    if status == "unavailable":
        errors.append("duplicate_data")

    candidates = [
        {
            "complaint_id": str(m["_id"]),
            "description": m["description"][:500],
            "locality": (m.get("location") or {}).get("locality"),
            "created_at": m.get("createdAt"),
            "text_similarity": m["similarity"],
        }
        for m in matches
    ]

    # -------------------------------------------------
    # SLA DATA
    # -------------------------------------------------

    stats = (
        backend_request("POST", "/predict-sla", json=ids)
        if category else None
    )

    if stats is None:
        errors.append("sla_data")

    facts = sla_facts_for(rag, stats)
    passages = policy_passages(rag)

    # -------------------------------------------------
    # AGENT PIPELINE
    # -------------------------------------------------

    result = run_grievance_agents(
        complaint_text=text,
        citizen_context={"location": location or {}},
        duplicate_candidates=candidates,
        sop_passages=passages,
        official_category_mapping={
            rag["category"]: rag["responsible_department"]
        },
        sla_facts=facts,
    )

    errors.extend(result.errors or [])

    intake = result.intake
    triage = result.triage
    review = result.duplicate_review
    sop = result.sop_review
    sla = result.sla_review

    # -------------------------------------------------
    # SENSITIVITY PROTECTION
    # Agents can increase sensitivity, never reduce it.
    # -------------------------------------------------

    agent_sensitive = bool(
        intake and (
            intake.sensitive
            or intake.identity_hiding
        )
    )

    if agent_sensitive:
        sensitive = True
        status = "skipped_sensitive"
        candidates = []
        review = None

    # -------------------------------------------------
    # AGENT RESULTS
    # -------------------------------------------------

    flagged = set(review.candidate_ids) if review else set()

    urgency = (
        triage.urgency if triage
        else intake.urgency if intake
        else None
    )

    # -------------------------------------------------
    # HUMAN REVIEW REASONS
    # -------------------------------------------------

    reasons = []

    if sensitive or agent_sensitive:
        reasons.append(
            "Sensitive or identity-protected complaint"
        )

    if flagged:
        reasons.append("Possible duplicate")

    priority = str(
        rag.get("default_priority") or ""
    ).upper()

    levels = ["LOW", "MEDIUM", "HIGH", "CRITICAL"]

    if (
        urgency
        and priority in levels
        and urgency in levels
        and levels.index(urgency) > levels.index(priority)
    ):
        reasons.append(
            "Agents rate urgency above the configured priority"
        )

    if errors:
        reasons.append(
            "Some assessment stages were unavailable"
        )
    if security["injection_detected"]:
        reasons.append(
            f"Blocked unauthorized instruction(s): {', '.join(security['blocked_actions'])}"
        )

    if not intake:
        reasons.append("Intake assessment unavailable")

    if not triage:
        reasons.append("Triage assessment unavailable")

    if not review and not sensitive:
        reasons.append("Duplicate assessment unavailable")

    if not sop:
        reasons.append("SOP assessment unavailable")

    elif getattr(sop, "gaps_or_warnings", None):
        if sop.gaps_or_warnings:
            reasons.append("SOP assessment identified policy gaps")

    # -------------------------------------------------
    # AGENT SELF-CONFIDENCE
    # This is a heuristic, NOT calibrated classification
    # confidence or a guaranteed probability.
    # Never use it as backend approval confidence.
    # -------------------------------------------------

    intake_score = (
        intake.confidence
        if intake and intake.confidence is not None
        else None
    )

    triage_score = (
        triage.confidence
        if triage and triage.confidence is not None
        else None
    )

    agent_confidence = (
        min(intake_score, triage_score)
        if intake_score is not None and triage_score is not None
        else None
    )

    # -------------------------------------------------
    # FINAL ASSESSMENT
    # -------------------------------------------------

    return {
        "pipeline_status": (
            "partial" if errors else "complete"
        ),

        "errors": errors,

        # This is an assessment flag, not an approval decision.
        # The backend independently checks all auto-approval rules.
        "requires_human_review": bool(reasons),

        "agent_confidence": agent_confidence,

        "human_review_reasons": reasons,
        
        "security": security,

        "agent_flagged_sensitive": agent_sensitive,

        "summary": (
            clip(intake.description)
            if intake else None
        ),

        "missing_information": (
            intake.missing_information[:10]
            if intake else []
        ),

        "suggested_urgency": urgency,

        "triage_rationale": (
            clip(triage.rationale)
            if triage else None
        ),

        # ---------------------------------------------
        # DUPLICATE ASSESSMENT
        # ---------------------------------------------

        "duplicate": {
            "status": status,

            "similarity": (
                candidates[0]["text_similarity"]
                if candidates else None
            ),

            "possible_duplicate": (
                bool(flagged)
                if review else None
            ),

            "rationale": (
                clip(review.rationale)
                if review else None
            ),

            "candidates": [
                {
                    "complaintId": c["complaint_id"],
                    "similarity": c["text_similarity"],
                    "flagged": (
                        c["complaint_id"] in flagged
                    ),
                }
                for c in candidates
            ],
        },

        # ---------------------------------------------
        # SLA ASSESSMENT
        # ---------------------------------------------

        "sla": {
            **{
                key: facts[key]
                for key in (
                    "configured_sla_days",
                    "estimated_resolution_hours",
                    "estimate_basis",
                    "resolved_samples",
                    "risk_level",
                    "risk_basis",
                )
            },

            "open_workload": facts[
                "open_department_workload"
            ],

            "deadline_status": facts[
                "calculated_status"
            ],

            "rationale": (
                clip(sla.rationale)
                if sla else None
            ),

            "recommended_escalation": (
                clip(sla.recommended_escalation, 500)
                if sla else None
            ),
        },

        # ---------------------------------------------
        # SOP ASSESSMENT
        # ---------------------------------------------

        "sop": {
            "status": (
                "reviewed" if sop else "unavailable"
            ),

            "policy_ids": (
                sop.relevant_sop_ids
                if sop else []
            ),

            "evidence_summary": (
                clip(sop.evidence_summary)
                if sop else None
            ),

            "suggested_next_steps": (
                [
                    clip(step, 300)
                    for step in sop.suggested_next_steps[:8]
                ]
                if sop else []
            ),

            "gaps": (
                [
                    clip(gap, 300)
                    for gap in sop.gaps_or_warnings[:8]
                ]
                if sop else []
            ),
        },
    }
