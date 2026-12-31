
import os
import requests
import chromadb

from pathlib import Path
from dotenv import load_dotenv


# ==========================================
# 1. LOAD ENVIRONMENT VARIABLES
# ==========================================

PROJECT_ROOT = Path.cwd().parent

load_dotenv(PROJECT_ROOT / ".env")

API_KEY = os.getenv("GOOGLE_API_KEY")

if not API_KEY:
    raise ValueError("GOOGLE_API_KEY not found in .env")

print("\n========== GEMINI API TEST ==========")


# ==========================================
# 2. GENERATE GEMINI EMBEDDING
# ==========================================

URL = (
    "https://generativelanguage.googleapis.com/"
    "v1beta/models/gemini-embedding-001:embedContent"
)

payload = {
    "model": "models/gemini-embedding-001",
    "content": {
        "parts": [
            {"text": "water supply complaint"}
        ]
    },
    "outputDimensionality": 1536
}

try:
    response = requests.post(
        URL,
        params={"key": API_KEY},
        json=payload,
        timeout=(10, 60)
    )

    response.raise_for_status()

    embedding = response.json()["embedding"]["values"]

    print("Gemini API Status:", response.status_code)
    print("Embedding Generated Successfully")
    print("Embedding Dimensions:", len(embedding))

except requests.RequestException as error:
    print("Gemini API Error:", repr(error))
    raise

except (KeyError, ValueError) as error:
    print("Embedding Response Error:", repr(error))
    raise


# ==========================================
# 3. CONNECT TO EXISTING CHROMADB
# ==========================================

print("\n========== CHROMADB CONNECTION ==========")

DB_PATH = PROJECT_ROOT / "db" / "chromadb"

print("Database Path:", DB_PATH)

client = chromadb.PersistentClient(
    path=str(DB_PATH)
)

collection_name = "grievance_category"

collection = client.get_collection(
    name=collection_name
)

print("Collection:", collection_name)
print("Total Documents:", collection.count())


# ==========================================
# 4. CHECK STORED EMBEDDING DIMENSIONS
# ==========================================

print("\n========== EMBEDDING DIMENSION CHECK ==========")

sample = collection.peek(1)

if sample["embeddings"] is None or len(sample["embeddings"]) == 0:
    raise ValueError("No stored embeddings found in collection.")

stored_dimensions = len(sample["embeddings"][0])


print("Gemini Query Dimensions:", len(embedding))
print("Stored Dimensions:", stored_dimensions)

if len(embedding) != stored_dimensions:
    raise ValueError(
        "Embedding dimension mismatch! "
        f"Query={len(embedding)}, Stored={stored_dimensions}"
    )

print("Embedding dimensions match!")


# ==========================================
# 5. SEARCH CATEGORY RECORDS
# ==========================================

print("\n========== CATEGORY SEARCH ==========")

try:
    result = collection.query(
        query_embeddings=[embedding],
        n_results=5,
        include=[
            "documents",
            "metadatas",
            "distances"
        ]
    )

    documents = result["documents"][0]
    metadatas = result["metadatas"][0]
    distances = result["distances"][0]

    print("Retrieved Documents:", len(documents))

    if not documents:
        print("No matching categories found.")

    else:
        for index, (document, metadata, distance) in enumerate(
            zip(documents, metadatas, distances),
            start=1
        ):
            print(f"\n---------- RESULT {index} ----------")

            print("Category ID:", metadata.get("category_id"))
            print("Category:", metadata.get("category"))
            print("Subcategory:", metadata.get("subcategory"))

            print(
                "Department:",
                metadata.get("responsible_department")
            )

            print("SLA Days:", metadata.get("sla_days"))
            print("Priority:", metadata.get("default_priority"))
            print("Distance:", distance)

            print("Document:", document)

except Exception as error:
    print("\nChromaDB Search Error:", repr(error))
    raise


# ==========================================
# 6. FINAL STATUS
# ==========================================

print("\n========== TEST COMPLETED ==========")
print("Gemini API: SUCCESS")
print("ChromaDB Connection: SUCCESS")
print("Category Retrieval:", len(result["ids"][0]), "documents")
