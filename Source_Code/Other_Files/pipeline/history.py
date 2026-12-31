"""History RAG: load past grievances into ChromaDB and find similar cases.

Load once (from the ai-service folder):   python -m pipeline.history
Retrieved cases are supporting evidence for the officer, never a decision.
"""
import csv
import logging
import os
import re
import sys
import time
from pathlib import Path

import chromadb
from dotenv import load_dotenv
from google import genai
from google.genai import types

from pipeline.redact import redact

log = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

DB_PATH = ROOT / "db" / "chromadb"
CSV_PATH = ROOT / "datasets" / "mock_grievance_history.csv"
COLLECTION = "grievance_history_v3"
BATCH = 80
# Cosine similarity below this is not shown. Tune it after trying real complaints.
MIN_SIMILARITY = float(os.getenv("HISTORY_MIN_SIMILARITY", "0.65"))

# Field -> accepted CSV column names (compared in lower_snake_case)
COLUMNS = {
    "case_id": ["grievance_id", "complaint_id", "ticket_id", "case_id", "id"],
    "text": ["complaint_text", "grievance_text", "description", "complaint", "grievance_description"],
    "category": ["category", "category_name"],
    "subcategory": ["subcategory", "sub_category"],
       "locality": ["broad_location_locality", "broad_location_taluka", "locality", "broad_locality", "area", "taluka"],
    "status": ["status", "final_status"],
    "resolution": ["resolution_text", "resolution", "resolution_summary", "action_taken"],
    "resolved_by": ["resolved_by", "resolution_actor", "actor_type", "actor"],
    "feedback": ["feedback", "citizen_feedback", "feedback_rating", "rating"],
    "submitted": ["submitted_at", "submission_date", "submitted_date", "created_at"],
    "resolved": ["resolved_at", "resolution_date", "resolved_date", "closed_at"],
}


def _collection():
    client = chromadb.PersistentClient(path=str(DB_PATH))
    return client.get_or_create_collection(COLLECTION, metadata={"hnsw:space": "cosine"})


def _embed(texts: list[str], task: str) -> list[list[float]]:
    client = genai.Client(http_options=types.HttpOptions(timeout=30_000))
    response = client.models.embed_content(
        model="gemini-embedding-001",
        contents=texts,
        config=types.EmbedContentConfig(task_type=task, output_dimensionality=768),
    )
    return [e.values for e in response.embeddings]


def _snake(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", (name or "").strip().lower()).strip("_")


def read_rows(path: Path) -> list[dict]:
    with open(path, encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        headers = {_snake(h): h for h in reader.fieldnames or []}
        mapping = {
            field: next((headers[a] for a in aliases if a in headers), None)
            for field, aliases in COLUMNS.items()
        }
        print("CSV columns:", list(headers.values()))
        print("Column mapping:", mapping)
        if not mapping["text"]:
            raise ValueError("No complaint text column found. Add its name to COLUMNS['text'].")

        rows = {}
        for number, raw in enumerate(reader, start=1):
            row = {f: (raw.get(col) or "").strip() if col else "" for f, col in mapping.items()}
            if not row["text"]:
                continue
            row["case_id"] = row["case_id"] or f"ROW-{number}"
            row["text"] = redact(row["text"])
            row["resolution"] = redact(row["resolution"])
            row["feedback"] = redact(row["feedback"])
            rows[row["case_id"]] = row
    return list(rows.values())


def ingest(path: Path = CSV_PATH) -> None:
    """Safe to run again: rows already stored are skipped."""
    rows = read_rows(path)
    collection = _collection()
    done = set(collection.get(include=[])["ids"])
    pending = [r for r in rows if r["case_id"] not in done]
    print(f"{len(rows)} rows, {len(done)} already stored, {len(pending)} to add")

    for start in range(0, len(pending), BATCH):
        batch = pending[start:start + BATCH]
        for attempt in range(1, 6):
            try:
                vectors = _embed([r["text"] for r in batch], "RETRIEVAL_DOCUMENT")
                break
            except Exception as exc:  # usually the free-tier rate limit
                if attempt == 5:
                    raise
                print(f"Embedding failed ({type(exc).__name__}); retrying in 65s")
                time.sleep(65)
        collection.upsert(
            ids=[r["case_id"] for r in batch],
            embeddings=vectors,
            documents=[r["text"] for r in batch],
            metadatas=[{k: v for k, v in r.items() if k != "text"} for r in batch],
        )
        print(f"Stored {start + len(batch)}/{len(pending)}")

    print("Total in collection:", collection.count())


def search_similar(text: str, top_k: int = 5) -> dict:
    """Returns {"status", "cases"}. Never raises: history is optional evidence."""
    try:
        collection = _collection()
        if collection.count() == 0:
            return {"status": "not_loaded", "cases": []}

        found = collection.query(
            query_embeddings=_embed([text], "RETRIEVAL_QUERY"),
            n_results=top_k,
            include=["documents", "metadatas", "distances"],
        )
        cases = []
        for case_id, document, meta, distance in zip(
            found["ids"][0], found["documents"][0],
            found["metadatas"][0], found["distances"][0],
        ):
            similarity = round(max(0.0, min(1.0, 1 - distance)), 4)
            if similarity >= MIN_SIMILARITY:
                cases.append({**meta, "case_id": case_id, "text": document[:500],
                              "similarity": similarity})
        return {"status": "found" if cases else "no_match", "cases": cases}

    except Exception as exc:
        log.warning("History search failed: %s", type(exc).__name__)
        return {"status": "unavailable", "cases": []}


if __name__ == "__main__":
    ingest(Path(sys.argv[1]) if len(sys.argv) > 1 else CSV_PATH)
