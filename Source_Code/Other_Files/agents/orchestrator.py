"""Six-agent grievance assessment orchestrator.

The caller retrieves backend data. Agents analyse the supplied data.

A failure in one agent must not discard successful results from others.
AI recommendations are advisory. The backend owns approval decisions.
"""

import json
import logging
import re
import time
from typing import Any

from pipeline.tracing import note, span

from .agents_only.agents import (
    duplicate_agent,
    intake_agent,
    sla_agent,
    sop_agent,
    triage_agent,
)

from .department_coordination_agent import department_coordination_agent

from .agents_only.schemas import (
    AgentPipelineResult,
    DepartmentCoordinationResult,
    DuplicateReview,
    IntakeResult,
    SLAReview,
    SOPReview,
    TriageResult,
)


log = logging.getLogger(__name__)


# ============================================================
# 1. RESULT PARSER
# ============================================================

def parse_result(result: Any, schema: Any):
    """Convert an Agno response into its expected Pydantic schema."""

    content = getattr(result, "content", result)

    if isinstance(content, schema):
        return content

    if hasattr(content, "model_dump"):
        return schema.model_validate(content.model_dump())

    if isinstance(content, dict):
        return schema.model_validate(content)

    if not isinstance(content, str):
        content = str(content)

    content = content.strip()

    # Remove Markdown JSON code fences.
    if content.startswith("```"):
        content = re.sub(r"^```(?:json)?\s*", "", content)
        content = re.sub(r"\s*```$", "", content)

    # Extract JSON object if surrounded by additional text.
    start = content.find("{")
    end = content.rfind("}")

    if start == -1 or end == -1 or end < start:
        raise ValueError("Agent did not return a valid JSON object")

    json_content = content[start:end + 1]

    return schema.model_validate_json(json_content)


# ============================================================
# 2. AGENT EXECUTION HELPER
# ============================================================

SAFE_FIELDS = (
    "urgency",
    "sensitive",
    "identity_hiding",
    "language",
    "possible_duplicate",
    "candidate_ids",
    "relevant_sop_ids",
    "risk_level",
    "requires_officer_review",
    "multiple_departments",
    "departments",
)


def decisions(result) -> dict:
    """Return safe structured fields for tracing."""

    data = result.model_dump()

    return {
        key: data[key]
        for key in SAFE_FIELDS
        if key in data
    }


def sizes(payload: dict) -> dict:
    """Return input sizes without logging complaint contents."""

    return {
        key: (
            len(value)
            if isinstance(value, (str, list, dict))
            else 1
        )
        for key, value in payload.items()
    }


def _run(
    stage: str,
    agent: Any,
    payload: dict,
    schema: Any,
    errors: list[str],
):
    """Run one agent and return its validated result."""

    start_time = time.perf_counter()

    log.info("[AGENT START] %s", stage)

    try:
        with span(f"agent:{stage}") as active:
            try:
                response = agent.run(
                    json.dumps(
                        payload,
                        ensure_ascii=False,
                        default=str,
                    )
                )

                result = parse_result(response, schema)

                note(
                    active,
                    status="success",
                    input_summary=sizes(payload),
                    output_summary=decisions(result),
                )

            except Exception as exc:
                note(
                    active,
                    status="failed",
                    error=type(exc).__name__,
                )
                raise

        duration = time.perf_counter() - start_time

        log.info(
            "[AGENT SUCCESS] %s completed in %.2f seconds",
            stage,
            duration,
        )

        return result

    except Exception as exc:
        duration = time.perf_counter() - start_time

        if stage not in errors:
            errors.append(stage)

        log.error(
            "[AGENT FAILED] %s | %s: %s | Duration: %.2fs",
            stage,
            type(exc).__name__,
            str(exc),
            duration,
        )

        log.exception("Full error in agent stage: %s", stage)

        return None


# ============================================================
# 3. SAFE ID EXTRACTION
# ============================================================

def _known_ids(records: list[dict], field: str) -> set[str]:
    """Extract IDs only from backend-provided records."""

    result = set()

    for record in records:
        if not isinstance(record, dict):
            continue

        value = record.get(field)

        if value is not None:
            result.add(str(value))

    return result


# ---------------------------------------------------------
# 4. DEPARTMENT PLAN VALIDATION
# ---------------------------------------------------------

def validate_department_plan(
    result: DepartmentCoordinationResult,
) -> DepartmentCoordinationResult:
    """
    Validate AI-generated department tasks.

    AI cannot decide actual task completion.
    Backend will later validate departments, owners and deadlines.
    """

    tasks = result.tasks

    if not tasks:
        raise ValueError(
            "Department coordination returned an empty task list"
        )

    task_ids = [task.task_id.strip() for task in tasks]

    # Task IDs must be unique.
    if len(task_ids) != len(set(task_ids)):
        raise ValueError("Duplicate task IDs found")

    known_task_ids = set(task_ids)

    # Validate task details and dependencies.
    for task in tasks:

        if not task.department.strip():
            raise ValueError(
                f"Department missing for task {task.task_id}"
            )

        if not task.task_title.strip():
            raise ValueError(
                f"Task title missing for {task.task_id}"
            )

        if not task.description.strip():
            raise ValueError(
                f"Task description missing for {task.task_id}"
            )

        for dependency in task.dependency:

            if dependency not in known_task_ids:
                raise ValueError(
                    f"Unknown dependency '{dependency}' "
                    f"in task '{task.task_id}'"
                )

            if dependency == task.task_id:
                raise ValueError(
                    f"Task '{task.task_id}' cannot depend on itself"
                )

    # -----------------------------------------------------
    # Detect circular dependencies using DFS.
    # -----------------------------------------------------

    dependency_map = {
        task.task_id: task.dependency
        for task in tasks
    }

    visited = set()
    active = set()

    def detect_cycle(task_id: str):

        if task_id in active:
            raise ValueError(
                f"Circular dependency detected at {task_id}"
            )

        if task_id in visited:
            return

        active.add(task_id)

        for dependency in dependency_map[task_id]:
            detect_cycle(dependency)

        active.remove(task_id)
        visited.add(task_id)

    for task_id in task_ids:
        detect_cycle(task_id)

    # -----------------------------------------------------
    # Derive initial status from dependencies.
    # -----------------------------------------------------

    for task in tasks:

        if task.dependency:
            task.status = "BLOCKED"
        else:
            task.status = "READY"

    # -----------------------------------------------------
    # Rebuild department list from actual tasks.
    # -----------------------------------------------------

    departments = list(
        dict.fromkeys(
            task.department.strip()
            for task in tasks
        )
    )

    result.departments = departments
    result.multiple_departments = len(departments) > 1

    return result


# ---------------------------------------------------------
# 5. MAIN AGENT PIPELINE
# ---------------------------------------------------------

def run_grievance_agents(
    complaint_text: str,
    citizen_context: dict | None = None,
    duplicate_candidates: list[dict] | None = None,
    sop_passages: list[dict] | None = None,
    official_category_mapping: dict | None = None,
    sla_facts: dict | None = None,
) -> AgentPipelineResult:

    pipeline_start = time.perf_counter()

    errors: list[str] = []

    context = citizen_context or {}
    candidates = duplicate_candidates or []
    passages = sop_passages or []
    mapping = official_category_mapping or {}
    facts = sla_facts or {}

    log.info("=" * 55)
    log.info("[PIPELINE START] Grievance multi-agent assessment")
    log.info("=" * 55)

    log.info(
        "[PIPELINE INPUT] Duplicate candidates: %d | SOP passages: %d",
        len(candidates),
        len(passages),
    )

    # -----------------------------------------------------
    # STEP 1: PRESERVE RAG CATEGORY DECISION
    # -----------------------------------------------------

    pinned = None

    if len(mapping) == 1:
        pinned = next(iter(mapping.items()))

    # -----------------------------------------------------
    # STEP 2: INTAKE AGENT
    # -----------------------------------------------------

    intake = _run(
        stage="intake",
        agent=intake_agent,
        payload={
            "complaint_text": complaint_text,
            "citizen_context": context,
        },
        schema=IntakeResult,
        errors=errors,
    )

    # RAG category remains authoritative.
    if intake and pinned:
        intake.category = str(pinned[0])

    # Prepare complaint information for subsequent agents.
    if intake:
        complaint = intake.model_dump(
            exclude={"confidence"}
        )
    else:
        complaint = {
            "description": complaint_text,
        }

    # -----------------------------------------------------
    # STEP 3: CONCURRENT EXECUTION OF INDEPENDENT AGENTS
    # (triage, duplicate, sop, sla, department_coordination)
    # All depend ONLY on intake + caller-supplied facts.
    # -----------------------------------------------------

    from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
    import os

    agent_timeout = float(os.getenv("AGENT_TIMEOUT_SECONDS", "25"))

    sensitive = bool(
        intake and (
            intake.sensitive
            or intake.identity_hiding
        )
    )

    def _run_triage():
        res = _run(
            stage="triage",
            agent=triage_agent,
            payload={
                "complaint": complaint,
                "official_category_department_mapping": mapping,
            },
            schema=TriageResult,
            errors=errors,
        )
        if res and pinned:
            res.category = str(pinned[0])
            res.recommended_department = str(pinned[1])
        return res

    def _run_duplicate():
        if sensitive:
            log.info("[AGENT SKIPPED] duplicate | Sensitive complaint")
            return None
        if not candidates:
            log.info("[AGENT SKIPPED] duplicate | No candidates supplied")
            return None
        res = _run(
            stage="duplicate",
            agent=duplicate_agent,
            payload={
                "new_complaint": complaint,
                "candidate_records": candidates,
            },
            schema=DuplicateReview,
            errors=errors,
        )
        if res:
            known = _known_ids(candidates, "complaint_id")
            res.candidate_ids = [
                str(cid) for cid in res.candidate_ids if str(cid) in known
            ]
            res.possible_duplicate = bool(res.candidate_ids)
            res.automatic_merge_allowed = False
        return res

    def _run_sop():
        if not passages:
            log.info("[AGENT SKIPPED] sop | No SOP passages supplied")
            return None
        res = _run(
            stage="sop",
            agent=sop_agent,
            payload={
                "complaint": complaint,
                "retrieved_sop_passages": passages,
            },
            schema=SOPReview,
            errors=errors,
        )
        if res:
            known = _known_ids(passages, "sop_id")
            res.relevant_sop_ids = [
                str(sid) for sid in res.relevant_sop_ids if str(sid) in known
            ]
        return res

    def _run_sla():
        res = _run(
            stage="sla",
            agent=sla_agent,
            payload={
                "complaint": complaint,
                "sla_facts_calculated_by_backend": facts,
            },
            schema=SLAReview,
            errors=errors,
        )
        if res:
            calculated_status = str(facts.get("calculated_status", "UNKNOWN")).upper()
            if calculated_status not in {"UNKNOWN", "ON_TRACK", "AT_RISK", "OVERDUE"}:
                calculated_status = "UNKNOWN"
            res.risk_level = calculated_status
        return res

    def _run_dept_coord():
        try:
            res = _run(
                stage="department_coordination",
                agent=department_coordination_agent,
                payload={
                    "complaint": complaint_text,
                    "structured_complaint": complaint,
                    "official_category_department_mapping": mapping,
                    "citizen_context": context,
                },
                schema=DepartmentCoordinationResult,
                errors=errors,
            )
            if res:
                res = validate_department_plan(res)
                log.info(
                    "[DEPARTMENT COORDINATION] Departments: %d | Tasks: %d",
                    len(res.departments),
                    len(res.tasks),
                )
            else:
                log.warning("[DEPARTMENT COORDINATION] No department plan generated")
            return res
        except Exception:
            log.exception("[DEPARTMENT COORDINATION] Validation failed")
            if "department_coordination" not in errors:
                errors.append("department_coordination")
            return None

    stage_fns = {
        "triage": _run_triage,
        "duplicate": _run_duplicate,
        "sop": _run_sop,
        "sla": _run_sla,
        "department_coordination": _run_dept_coord,
    }
    stage_results: dict[str, Any] = {k: None for k in stage_fns}

    with ThreadPoolExecutor(max_workers=len(stage_fns), thread_name_prefix="agent") as pool:
        futures = {name: pool.submit(fn) for name, fn in stage_fns.items()}
        for name, future in futures.items():
            try:
                stage_results[name] = future.result(timeout=agent_timeout)
            except FuturesTimeoutError:
                log.error("[AGENT TIMEOUT] %s exceeded %.1fs", name, agent_timeout)
                if name not in errors:
                    errors.append(name)
            except Exception as exc:
                log.error("[AGENT ERROR] %s failed: %s", name, type(exc).__name__)
                if name not in errors:
                    errors.append(name)

    triage = stage_results["triage"]
    duplicate = stage_results["duplicate"]
    sop = stage_results["sop"]
    sla = stage_results["sla"]
    department_coordination = stage_results["department_coordination"]

    # -----------------------------------------------------
    # STEP 9: PIPELINE VALIDATION
    # -----------------------------------------------------

    required_stages = {
        "intake": intake,
        "triage": triage,
    }

    for stage, result in required_stages.items():

        if result is None and stage not in errors:
            errors.append(stage)

    # -----------------------------------------------------
    # STEP 10: FINAL PIPELINE RESULT
    # -----------------------------------------------------

    duration = time.perf_counter() - pipeline_start

    pipeline_status = (
        "complete"
        if not errors
        else "partial"
    )

    log.info("=" * 55)
    log.info("[PIPELINE FINISHED]")
    log.info("Status: %s", pipeline_status)
    log.info("Failed agents: %s", errors or "None")
    log.info(
        "Department tasks generated: %d",
        len(department_coordination.tasks)
        if department_coordination
        else 0,
    )
    log.info("Total duration: %.2f seconds", duration)
    log.info("=" * 55)

    return AgentPipelineResult(
        intake=intake,
        triage=triage,
        duplicate_review=duplicate,
        sop_review=sop,
        sla_review=sla,
        department_coordination=department_coordination,
        errors=errors,

        # Every grievance requires human approval.
        officer_review_required=True,
    )