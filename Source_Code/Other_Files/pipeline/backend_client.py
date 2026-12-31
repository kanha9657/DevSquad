"""Calls to the existing Node routes under /api/v1/internal/ai."""
import logging
import os

import requests

log = logging.getLogger(__name__)


def backend_request(method: str, path: str, **kwargs) -> dict | None:
    """Returns the `data` object, or None. Enrichment failures are never fatal."""
    base = os.getenv("BACKEND_URL", "https://backendhost-x2da.onrender.com/api/v1").rstrip("/")
    try:
        response = requests.request(
            method,
            f"{base}/internal/ai{path}",
            headers={"x-service-api-key": os.getenv("AI_SERVICE_API_KEY", "")},
            timeout=10,
            **kwargs,
        )
        response.raise_for_status()
        body = response.json()
        if body.get("success") is not True:
            raise ValueError("success=false")
        return body.get("data") or {}
    except (requests.RequestException, ValueError, AttributeError) as exc:
        # Response bodies are not logged: they contain citizen complaint text.
        log.warning("Backend %s %s failed: %s", method, path, exc)
        return None


# Mirrors categoryAliases in backend/services/complaint.service.js
ALIASES = {
    "roads and infrastructure": ["roads"],
    "water supply": ["water"],
    "street lighting and electricity": ["electricity"],
    "sanitation and waste": ["sanitation"],
}


def find_category(name: str) -> dict | None:
    data = backend_request("GET", "/categories")
    if not data:
        return None
    by_name = {c["name"].strip().lower(): c for c in data.get("categories", [])}
    key = name.strip().lower()
    for candidate in [key, *ALIASES.get(key, [])]:
        if candidate in by_name:
            return by_name[candidate]
    return None
