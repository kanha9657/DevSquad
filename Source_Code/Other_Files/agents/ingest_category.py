import csv
import hashlib
import json
import logging
import os
import time
from pathlib import Path

import chromadb
from dotenv import load_dotenv
from agno.knowledge.embedder.google import GeminiEmbedder


# =====================================================
# 1. PATH CONFIGURATION
# =====================================================

SERVICE_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = SERVICE_DIR.parent

ENV_PATH = PROJECT_ROOT / ".env"
load_dotenv(ENV_PATH, override=False)

CSV_PATH = SERVICE_DIR / "datasets" / "grievance_category_master.csv"
CHROMA_PATH = Path(os.getenv("CHROMA_DB_PATH", str(SERVICE_DIR / "db" / "chromadb")))
MANIFEST_PATH = CHROMA_PATH / "category_manifest.json"

COLLECTION_NAME = "grievance_category"
EMBEDDING_MODEL_ID = os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-001")

log = logging.getLogger(__name__)


# =====================================================
# 2. API KEY VALIDATION (LAZY FOR EMBEDDING)
# =====================================================

def _get_embedder() -> GeminiEmbedder:
    if not os.getenv("GOOGLE_API_KEY"):
        raise ValueError("GOOGLE_API_KEY is missing")
    return GeminiEmbedder(id=EMBEDDING_MODEL_ID)


# =====================================================
# 3. CHROMADB CONFIGURATION
# =====================================================

CHROMA_PATH.mkdir(parents=True, exist_ok=True)

chroma_client = chromadb.PersistentClient(path=str(CHROMA_PATH))


def _compute_dataset_hash(ids: list[str], documents: list[str]) -> str:
    h = hashlib.sha256()
    h.update(f"model:{EMBEDDING_MODEL_ID}\n".encode("utf-8"))
    for record_id, doc in zip(ids, documents):
        h.update(record_id.encode("utf-8"))
        h.update(b"\t")
        h.update(doc.encode("utf-8"))
        h.update(b"\n")
    return h.hexdigest()


def _load_manifest() -> dict | None:
    if not MANIFEST_PATH.exists():
        return None
    try:
        data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _save_manifest(dataset_hash: str, count: int) -> None:
    payload = {
        "collection": COLLECTION_NAME,
        "embedding_model": EMBEDDING_MODEL_ID,
        "dataset_hash": dataset_hash,
        "record_count": count,
        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    MANIFEST_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")


# =====================================================
# 4. EMBEDDING GENERATION
# =====================================================

def generate_embedding(embedder: GeminiEmbedder, text: str) -> list[float]:
    embedding = embedder.get_embedding(text)

    if embedding is None:
        raise RuntimeError("Gemini returned None for embedding")

    if not isinstance(embedding, (list, tuple)):
        raise RuntimeError(f"Unexpected embedding type: {type(embedding)}")

    if len(embedding) == 0:
        raise RuntimeError("Gemini returned an empty embedding")

    return list(embedding)


# =====================================================
# 5. IDEMPOTENT CATEGORY INGESTION
# =====================================================

def ingest_categories(force_reload: bool = False) -> int:
    start = time.perf_counter()

    if not CSV_PATH.exists():
        raise FileNotFoundError(f"CSV not found: {CSV_PATH}")

    with open(CSV_PATH, mode="r", encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        if not reader.fieldnames:
            raise ValueError("CSV has no column headers")
        if "category_id" not in reader.fieldnames:
            raise ValueError("CSV must contain category_id column")
        rows = list(reader)

    if not rows:
        raise ValueError("CSV contains no category records")

    ids: list[str] = []
    documents: list[str] = []
    metadatas: list[dict[str, str]] = []

    for index, row in enumerate(rows):
        metadata = {
            str(key).strip(): str(value).strip()
            for key, value in row.items()
            if key and value is not None and str(value).strip()
        }
        category_id = metadata.get("category_id", "")
        if not category_id:
            raise ValueError(f"Missing category_id at CSV row {index + 2}")

        record_id = f"{category_id}_{index}"
        document = " | ".join(f"{key}: {value}" for key, value in metadata.items())

        ids.append(record_id)
        documents.append(document)
        metadatas.append(metadata)

    dataset_hash = _compute_dataset_hash(ids, documents)
    collection = chroma_client.get_or_create_collection(name=COLLECTION_NAME)
    existing_count = collection.count()
    manifest = _load_manifest()

    if (
        not force_reload
        and existing_count == len(ids)
        and manifest
        and manifest.get("dataset_hash") == dataset_hash
        and manifest.get("embedding_model") == EMBEDDING_MODEL_ID
    ):
        log.info(
            "[INGEST SKIPPED] ChromaDB already up to date | count=%d | hash=%s | elapsed=%.3fs",
            existing_count,
            dataset_hash[:12],
            time.perf_counter() - start,
        )
        return existing_count

    log.info(
        "[INGEST START] Re-embedding %d records | existing=%d | force=%s | hash=%s",
        len(documents),
        existing_count,
        force_reload,
        dataset_hash[:12],
    )

    embedder = _get_embedder()
    embeddings: list[list[float]] = []

    for index, document in enumerate(documents):
        embed_start = time.perf_counter()
        embedding = generate_embedding(embedder, document)
        embeddings.append(embedding)
        log.debug(
            "[INGEST EMBED] %d/%d done in %.2fs",
            index + 1,
            len(documents),
            time.perf_counter() - embed_start,
        )

    dimensions = {len(e) for e in embeddings}
    if len(dimensions) != 1:
        raise RuntimeError("Embedding dimensions are inconsistent")

    collection.upsert(
        ids=ids,
        documents=documents,
        metadatas=metadatas,
        embeddings=embeddings,
    )

    # Remove stale records if dataset shrunk
    if existing_count > len(ids):
        existing_ids = set(collection.get(include=[]).get("ids") or [])
        stale_ids = list(existing_ids - set(ids))
        if stale_ids:
            collection.delete(ids=stale_ids)
            log.info("[INGEST CLEANUP] Removed %d stale records", len(stale_ids))

    total = collection.count()
    _save_manifest(dataset_hash, total)

    log.info(
        "[INGEST COMPLETE] records=%d | total_in_chroma=%d | elapsed=%.2fs",
        len(ids),
        total,
        time.perf_counter() - start,
    )
    return total
