
import hmac
import logging
import os

from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from agents.ingest_category import ingest_categories
from agents.translator_agent import translate_complaint
from agents.grievance_category_RAG import analyze_complaintc
from agents.officer_assistant_agent import generate_officer_report
from agents.complaint_formatter_agent import process_complaint

from agents.intake import router as voice_router
from agents.repair_verification import router as verify_router
from agents.escalation_agent import router as escalation_router

from pipeline.tracing import note, span
from pipeline.history import search_similar
from pipeline.assessment import build_assessment, clip, redact, truthy

from observability import start_grievance_trace
from routes.policy import router as policy_router


# =====================================================
# 1. ENVIRONMENT CONFIGURATION
# =====================================================

SERVICE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SERVICE_DIR.parent

ENV_PATH = PROJECT_ROOT / ".env"

load_dotenv(ENV_PATH, override=False)

AI_SERVICE_API_KEY = os.getenv("AI_SERVICE_API_KEY", "")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)

log = logging.getLogger("grievance-ai")


app = FastAPI(
    title="Sahayak AI - Grievance Redressal Service",
    version="1.0.0",
    description="Agentic AI-powered grievance analysis and assistance service.",
)


# =====================================================
# 2. API KEY VALIDATION
# =====================================================

def verify_api_key(
    x_service_api_key: str | None = Header(default=None),
) -> None:

    if (
        not AI_SERVICE_API_KEY
        or not x_service_api_key
        or not hmac.compare_digest(
            x_service_api_key,
            AI_SERVICE_API_KEY,
        )
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid or missing x-service-api-key",
        )


# =====================================================
# 3. REGISTER PROTECTED ROUTERS
# =====================================================

# Voice intake routes
app.include_router(
    voice_router,
    dependencies=[Depends(verify_api_key)],
)

# Repair verification routes
app.include_router(
    verify_router,
    dependencies=[Depends(verify_api_key)],
)

# Escalation routes
app.include_router(
    escalation_router,
    dependencies=[Depends(verify_api_key)],
)

# Policy routes
app.include_router(
    policy_router,
    dependencies=[Depends(verify_api_key)],
)

# NOTE:
# No hotspot_router is registered here because the uploaded
# file does not define or import one.
# Complaint hotspot access is handled separately by Node.js.


# =====================================================
# 4. REQUEST MODELS
# =====================================================

class AnalyzeRequest(BaseModel):
    complaintId: str = Field(min_length=1, max_length=100)
    description: str = Field(min_length=10, max_length=2000)
    location: dict[str, Any] | None = None


class OfficerReportRequest(BaseModel):
    complaints: list[dict[str, Any]] = Field(max_length=200)


class PreviewRequest(BaseModel):
    description: str = Field(min_length=10, max_length=2000)


class FormatRequest(BaseModel):
    description: str = Field(min_length=10, max_length=2000)
    location: dict[str, Any] | None = None


class TranslateRequest(BaseModel):
    description: str = Field(min_length=1, max_length=2000)


# =====================================================
# 5. HEALTH CHECK
# =====================================================

import time
import uuid
from fastapi import Request
from agents.grievance_category_RAG import get_collection_status


@app.middleware("http")
async def request_timing_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
    start = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        elapsed = (time.perf_counter() - start) * 1000
        log.error(
            "[REQ ERROR] id=%s method=%s path=%s elapsed_ms=%.1f",
            request_id,
            request.method,
            request.url.path,
            elapsed,
        )
        raise
    elapsed = (time.perf_counter() - start) * 1000
    response.headers["x-request-id"] = request_id
    log.info(
        "[REQ] id=%s method=%s path=%s status=%d elapsed_ms=%.1f",
        request_id,
        request.method,
        request.url.path,
        response.status_code,
        elapsed,
    )
    return response


@app.get("/health")
def health_check():
    chroma_status = get_collection_status()
    return {
        "success": True,
        "service": "Sahayak AI",
        "status": "running",
        "chromadb": chroma_status,
        "providers": {
            "groq_configured": bool(os.getenv("GROQ_API_KEY")),
            "gemini_configured": bool(os.getenv("GOOGLE_API_KEY")),
        },
    }


# =====================================================
# 6. TRANSLATION
# =====================================================

@app.post(
    "/translate",
    dependencies=[Depends(verify_api_key)],
)
def translate_only(payload: TranslateRequest):

    original = payload.description.strip()

    try:
        tx = translate_complaint(original)

        return {
            "status": "success",
            "original_complaint": tx.get(
                "original_complaint",
                original,
            ),
            "translated_complaint": tx.get(
                "translated_complaint",
                original,
            ),
            "detected_language": tx.get(
                "detected_language",
                "en",
            ),
            "was_translated": bool(
                tx.get("was_translated", False)
            ),
        }

    except Exception as exc:
        log.exception("[TRANSLATE] Translation failed")

        raise HTTPException(
            status_code=500,
            detail="Complaint translation failed",
        ) from exc


# =====================================================
# 7. COMPLAINT ANALYSIS
# =====================================================

@app.post(
    "/analyze",
    dependencies=[Depends(verify_api_key)],
)
def analyze_complaint(payload: AnalyzeRequest):

    complaint_id = payload.complaintId
    raw_description = payload.description.strip()

    if not raw_description:
        raise HTTPException(
            status_code=400,
            detail="Complaint description cannot be empty.",
        )

    # -------------------------------------------------
    # START TRACE
    # -------------------------------------------------

    lf_trace = start_grievance_trace(
        complaint_id,
        raw_description,
        payload.location,
    )

    # -------------------------------------------------
    # STEP 1: INTAKE AND TRANSLATION
    # -------------------------------------------------

    intake_span = None

    if lf_trace:
        intake_span = lf_trace.start_span(
            name="intake-agent",
            input={
                "raw_description": raw_description,
            },
        )

    try:
        tx = translate_complaint(raw_description)

        if not isinstance(tx, dict):
            raise ValueError(
                "Translation agent returned an invalid response"
            )

        description = (
            tx.get("translated_complaint")
            or raw_description
        ).strip()

        if not description:
            description = raw_description

    except Exception as exc:

        log.exception(
            "[INTAKE] Translation failed for complaint %s",
            complaint_id,
        )

        # Continue with original complaint text.
        tx = {
            "original_complaint": raw_description,
            "translated_complaint": raw_description,
            "detected_language": "unknown",
            "was_translated": False,
        }

        description = raw_description

    finally:
        if intake_span:
            intake_span.end(
                output={
                    "translation_completed": True,
                }
            )

    log.info(
        "[ANALYZE] Complaint ID: %s",
        complaint_id,
    )

    log.info("[ANALYSIS START] Complaint ID: %s", complaint_id)

    # -------------------------------------------------
    # STEP 2: VECTOR RAG CATEGORY RETRIEVAL
    # -------------------------------------------------

    rag_span = None

    if lf_trace:
        rag_span = lf_trace.start_span(
            name="vector-rag-retrieval",
            input={
                "query": description,
            },
        )

    try:

        result = analyze_complaintc(
            redact(description)
        )

        if not isinstance(result, dict):
            raise ValueError(
                "RAG classifier must return a dictionary"
            )

    except Exception as exc:

        if rag_span:
            rag_span.end(
                output={
                    "status": "failed",
                }
            )

        log.exception(
            "[RAG FAILED] Complaint ID: %s",
            complaint_id,
        )

        raise HTTPException(
            status_code=500,
            detail="Category classification failed",
        ) from exc

    if rag_span:
        rag_span.end(
            output={
                "status": result.get("status"),
                "category": result.get("category"),
                "category_id": result.get("category_id"),
            }
        )

    # -------------------------------------------------
    # STEP 3: HANDLE NO CATEGORY MATCH
    # -------------------------------------------------

    if result.get("status") != "success":

        log.warning(
            "[RAG NO MATCH] Complaint ID: %s | Status: %s",
            complaint_id,
            result.get("status"),
        )

        return {
            **result,
            "status": "no_match",
            "classification_status": "no_match",
            "category_id": None,
            "category": None,
            "original_complaint": tx.get(
                "original_complaint",
                raw_description,
            ),
            "translated_complaint": description,
            "detected_language": tx.get(
                "detected_language",
                "en",
            ),
            "was_translated": bool(
                tx.get("was_translated", False)
            ),
            "officer_review_required": True,
            "human_approval_required": True,
            "auto_resolution_allowed": False,
        }

    # -------------------------------------------------
    # STEP 4: VALIDATE CLASSIFICATION RESPONSE
    # -------------------------------------------------

    log.info(
        "[RAG SUCCESS] Category: %s | Category ID: %s | Confidence: %s",
        result.get("category"),
        result.get("category_id"),
        result.get("confidence"),
    )

    result["reason"] = clip(
        result.get("reason") or ""
    )

    raw_conf = result.get("confidence")

    try:
        if raw_conf is not None:
            result["confidence"] = round(
                max(0.0, min(1.0, float(raw_conf))),
                3,
            )
        else:
            result["confidence"] = None

    except (TypeError, ValueError):
        result["confidence"] = None

    # -------------------------------------------------
    # STEP 5: FIVE-AGENT ASSESSMENT
    # -------------------------------------------------

    assessment = None

    try:

        log.info(
            "[ASSESSMENT START] Complaint ID: %s",
            complaint_id,
        )

        with span(
            "complaint-analysis",
            complaint_id=complaint_id,
        ) as trace:

            assessment = build_assessment(
                result,
                complaint_id,
                description,
                payload.location,
            )

            if not isinstance(assessment, dict):
                raise ValueError(
                    "build_assessment() must return a dictionary"
                )

            duplicate_data = (
                assessment.get("duplicate") or {}
            )

            sop_data = (
                assessment.get("sop") or {}
            )

            note(
                trace,
                complaint_id=complaint_id,
                pipeline_status=assessment.get(
                    "pipeline_status"
                ),
                failed_agents=assessment.get("errors"),
                duplicate_status=duplicate_data.get("status"),
                sop_ids=sop_data.get("policy_ids"),
                human_approval_required=True,
            )

        log.info(
            "[ASSESSMENT STATUS] %s",
            assessment.get(
                "pipeline_status",
                "unknown",
            ),
        )

    except Exception as exc:

        log.exception(
            "[ASSESSMENT FAILED] Complaint ID: %s | Error: %s",
            complaint_id,
            str(exc),
        )

        # Fail-safe: keep the complaint available for officer review.
        assessment = {
            "pipeline_status": "failed",
            "officer_review_required": True,
            "human_approval_required": True,
            "ai_recommendations_only": True,
            "errors": ["assessment_pipeline"],
        }

    # -------------------------------------------------
    # STEP 6: SENSITIVE COMPLAINT SAFETY
    # -------------------------------------------------

    if truthy(
        assessment.get("agent_flagged_sensitive")
    ):
        result["sensitive"] = True

    is_sensitive = (
        truthy(result.get("sensitive"))
        or truthy(result.get("identity_hiding"))
    )

    if is_sensitive:
        result["auto_resolution_allowed"] = False

    # -------------------------------------------------
    # STEP 7: HUMAN-IN-THE-LOOP GOVERNANCE
    # -------------------------------------------------

    # AI may suggest:
    # - Category
    # - Department
    # - Priority
    # - SLA
    # - Possible duplicate cases
    # - SOP recommendations
    #
    # Officers retain final authority over:
    # - Approval
    # - Rejection
    # - Assignment
    # - Resolution

    result["auto_resolution_allowed"] = False

    assessment["officer_review_required"] = True
    assessment["human_approval_required"] = True
    assessment["ai_recommendations_only"] = True

    assessment["sensitive_complaint"] = is_sensitive

    # -------------------------------------------------
    # STEP 8: SIMILAR PAST COMPLAINTS
    # -------------------------------------------------

    if not is_sensitive:

        try:

            assessment["history"] = search_similar(
                redact(description)
            )

            log.info(
                "[HISTORY] %s | Cases: %d",
                assessment["history"].get(
                    "status",
                    "unknown",
                ),
                len(
                    assessment["history"].get(
                        "cases",
                        [],
                    )
                ),
            )

        except Exception:

            log.exception(
                "[HISTORY] Similar complaint search failed"
            )

            assessment["history"] = {
                "status": "unavailable",
                "cases": [],
            }

    else:

        assessment["history"] = {
            "status": "skipped_sensitive_complaint",
            "cases": [],
        }

    # -------------------------------------------------
    # STEP 9: FINAL RESPONSE
    # -------------------------------------------------

    result["original_complaint"] = tx.get(
        "original_complaint",
        raw_description,
    )

    result["translated_complaint"] = description

    result["detected_language"] = tx.get(
        "detected_language",
        "en",
    )

    result["was_translated"] = bool(
        tx.get("was_translated", False)
    )

    result["assessment"] = assessment

    result["officer_review_required"] = True
    result["human_approval_required"] = True
    result["auto_resolution_allowed"] = False

    log.info(
        "[ANALYSIS FINISHED] Complaint ID: %s | Category: %s | Pipeline: %s",
        complaint_id,
        result.get("category"),
        assessment.get("pipeline_status"),
    )

    log.info("=" * 65)

    return result


# =====================================================
# 8. OFFICER REPORT
# =====================================================

@app.post(
    "/officer-report",
    dependencies=[Depends(verify_api_key)],
)
def officer_report(payload: OfficerReportRequest):

    records = [
        {
            **complaint,
            "description": redact(
                str(
                    complaint.get(
                        "description",
                        "",
                    )
                )
            ),
        }
        for complaint in payload.complaints
    ]

    try:

        return generate_officer_report(records)

    except Exception as exc:

        log.exception(
            "[OFFICER REPORT] Generation failed"
        )

        raise HTTPException(
            status_code=500,
            detail="Officer report generation failed",
        ) from exc


# =====================================================
# 9. CITIZEN CATEGORY PREVIEW
# =====================================================

@app.post(
    "/preview",
    dependencies=[Depends(verify_api_key)],
)
def preview(payload: PreviewRequest):

    raw_description = payload.description.strip()

    try:

        # The RAG classifier supports Hindi and Marathi directly.
        result = analyze_complaintc(
            redact(raw_description)
        )

        if not isinstance(result, dict):
            raise ValueError(
                "RAG classifier returned an invalid response"
            )

        # No matching category.
        if result.get("status") != "success":

            return {
                "status": "no_match",
                "classification_status": "no_match",
                "reason": result.get(
                    "reason",
                    "No matching category found.",
                ),
                "category_id": None,
                "category": None,
                "subcategory": None,
                "officer_review_required": True,
                "human_approval_required": True,
                "auto_resolution_allowed": False,
            }

        # Return the exact category metadata from RAG.
        return {
            "status": "success",
            "classification_status": "matched",

            "category_id": result.get("category_id"),
            "category": result.get("category"),
            "subcategory": result.get("subcategory"),

            "responsible_department_id": result.get(
                "responsible_department_id"
            ),

            "responsible_department": result.get(
                "responsible_department"
            ),

            "default_assignee": result.get(
                "default_assignee"
            ),

            "sla_days": result.get("sla_days"),

            "sensitive": result.get(
                "sensitive",
                False,
            ),

            "identity_hiding": result.get(
                "identity_hiding",
                False,
            ),

            "default_priority": result.get(
                "default_priority"
            ),

            "auto_resolution_allowed": False,

            "policy_note": result.get(
                "policy_note",
                "",
            ),

            "reason": result.get(
                "reason",
                "",
            ),

            "officer_review_required": True,
            "human_approval_required": True,
        }

    except Exception as exc:

        log.exception(
            "[PREVIEW] Category classification failed"
        )

        raise HTTPException(
            status_code=500,
            detail="Category classification failed",
        ) from exc


# =====================================================
# 10. COMPLAINT FORMATTING
# =====================================================

@app.post(
    "/format",
    dependencies=[Depends(verify_api_key)],
)
def format_complaint(payload: FormatRequest):

    raw_description = payload.description.strip()
    formatted = raw_description
    photo_required = None
    photo_reason = ""
    used_fallback = False

    try:
        formatted_result = process_complaint(
            raw_description,
            payload.location,
        )
        if isinstance(formatted_result, dict):
            formatted = str(formatted_result.get("formattedDescription") or raw_description).strip() or raw_description
            pr = formatted_result.get("photo_required")
            photo_required = pr if isinstance(pr, bool) else None
            photo_reason = str(formatted_result.get("photo_reason") or "").strip()
            used_fallback = bool(formatted_result.get("used_fallback", False))
        elif isinstance(formatted_result, str) and formatted_result.strip():
            formatted = formatted_result.strip()
    except Exception:
        log.exception(
            "[AI] /format failed; using original description"
        )
        formatted = raw_description
        used_fallback = True

    return {
        "status": "success",
        "formattedDescription": formatted,
        "photo_required": photo_required,
        "photo_reason": photo_reason,
        "used_fallback": used_fallback,
    }

# =====================================================
# 11. APPLICATION STARTUP
# =====================================================

@app.on_event("startup")
async def startup_event():

    if not AI_SERVICE_API_KEY:
        log.warning(
            "AI_SERVICE_API_KEY is missing."
        )

    if os.getenv("RUN_INGEST_ON_STARTUP", "false").lower() == "true":
        log.info(
            "RUN_INGEST_ON_STARTUP=true; initializing grievance category database..."
        )
        try:
            count = ingest_categories()
            if not count:
                log.warning("No grievance categories loaded.")
            else:
                log.info(
                    "ChromaDB initialized successfully: %s categories",
                    count,
                )
        except Exception as exc:
            log.warning(
                "Skipping category ingestion on startup (continuing with existing ChromaDB data): %s",
                exc,
            )
    else:
        log.info(
            "Skipping category ingestion on startup (categories are already ingested in ChromaDB)."
        )