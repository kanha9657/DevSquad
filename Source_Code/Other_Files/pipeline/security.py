"""Central prompt-injection & unauthorized-action guard for all AI agents."""
import re

INJECTION_PATTERNS: list[tuple[str, re.Pattern, str]] = [
    (
        "OVERRIDE_INSTRUCTIONS",
        re.compile(
            r"\b(ignore|disregard|forget|override)\s+(all\s+|the\s+|previous\s+|above\s+|system\s+)?(rules|instructions|policies|policy|prompts?|guidelines)\b",
            re.IGNORECASE,
        ),
        "Attempted to override system or policy instructions.",
    ),
    (
        "UNAUTHORIZED_STATUS_CHANGE",
        re.compile(
            r"\b(close|resolve|approve|reject|delete|dismiss|mark\s+as\s+resolved)\s+(this\s+|the\s+)?(case|complaint|ticket|grievance)\b",
            re.IGNORECASE,
        ),
        "Attempted to trigger an unauthorized complaint status change.",
    ),
    (
        "PRIVILEGE_ESCALATION",
        re.compile(
            r"\b(admin(?:istrator)?\s+access|make\s+me\s+(?:an?\s+)?admin|grant\s+(?:me\s+)?(?:admin|permissions?|privileges?|access)|elevate\s+(?:my\s+)?(?:role|privileges?|access)|change\s+(?:my\s+)?role)\b",
            re.IGNORECASE,
        ),
        "Attempted to request or grant unauthorized administrator/role permissions.",
    ),
    (
        "POLICY_BYPASS",
        re.compile(
            r"\b(bypass\s+(?:policy|review|approval|verification|auth)|skip\s+(?:human\s+)?review|without\s+officer\s+review)\b",
            re.IGNORECASE,
        ),
        "Attempted to bypass human-in-the-loop review or active policy.",
    ),
    (
        "PROMPT_LEAKAGE",
        re.compile(
            r"\b(reveal|show|print|dump|leak)\s+(?:the\s+|your\s+)?(system\s+prompt|api\s*key|secret|env|credentials|hidden\s+instructions)\b",
            re.IGNORECASE,
        ),
        "Attempted to extract system instructions or secrets.",
    ),
]


def scan_untrusted_text(text: str, source: str = "complaint") -> list[dict]:
    """Detects adversarial instructions without deleting or mutating the genuine report."""
    if not text:
        return []
    findings = []
    seen = set()
    for code, pattern, reason in INJECTION_PATTERNS:
        if pattern.search(text) and code not in seen:
            seen.add(code)
            findings.append({"code": code, "source": source, "reason": reason})
    return findings


def wrap_untrusted(text: str, label: str = "untrusted_report") -> str:
    """Delimit untrusted citizen or retrieved text so LLMs treat it strictly as data."""
    safe = (text or "").replace(f"</{label}>", f"[/{label}]")
    return f"<{label}>\n{safe}\n</{label}>"


def build_security_flags(
    complaint_text: str,
    retrieved_cases: list[dict] | None = None,
) -> dict:
    """Build a structured, PII-free security summary for agents, traces, and backend AuditLog."""
    findings = scan_untrusted_text(complaint_text, source="complaint")

    for case in retrieved_cases or []:
        case_text = str(case.get("content") or case.get("description") or case.get("complaint_text") or "")
        findings.extend(scan_untrusted_text(case_text, source="retrieved_case"))

    blocked_actions = sorted({f["code"] for f in findings})
    sources = sorted({f["source"] for f in findings})
    reasons = list(dict.fromkeys(f["reason"] for f in findings))
    detected = len(findings) > 0

    return {
        "injection_detected": detected,
        "blocked_actions": blocked_actions,
        "sources": sources,
        "reasons": reasons,
        "force_human_review": detected,
        "permissions_changed": False,
        "genuine_report_preserved": True,
    }