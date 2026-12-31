"""Measured text similarity (cosine of Gemini embeddings). Not a probability."""
import logging
import math

from google import genai
from google.genai import types

log = logging.getLogger(__name__)


def _embed(texts: list[str]) -> list[list[float]]:
    client = genai.Client(http_options=types.HttpOptions(timeout=15_000))
    response = client.models.embed_content(
        model="gemini-embedding-001",
        contents=texts,
        config=types.EmbedContentConfig(
            task_type="SEMANTIC_SIMILARITY", output_dimensionality=768
        ),
    )
    return [e.values for e in response.embeddings]


def _cosine(a: list[float], b: list[float]) -> float:
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    return sum(x * y for x, y in zip(a, b)) / norm if norm else 0.0


def rank_candidates(text: str, records: list[dict], top_k: int = 5) -> list[dict] | None:
    """Top matches with a `similarity` key, or None if it could not be computed."""
    records = [r for r in records if r.get("description")][:99]  # batch limit 100
    if not records:
        return []
    try:
        vectors = _embed([text, *[r["description"] for r in records]])
    except Exception as exc:
        log.warning("Embedding failed: %s", type(exc).__name__)
        return None
    scored = [
        {**r, "similarity": round(max(0.0, min(1.0, _cosine(vectors[0], v))), 4)}
        for r, v in zip(records, vectors[1:])
    ]
    return sorted(scored, key=lambda r: r["similarity"], reverse=True)[:top_k]
