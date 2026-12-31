
import os
import time
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv

from agno.knowledge.reader.csv_reader import CSVReader
from agno.knowledge.knowledge import Knowledge
from agno.vectordb.chroma import ChromaDb
from agno.knowledge.embedder.google import GeminiEmbedder


# --------------------------------------------------
# 1. PROJECT PATHS AND API KEY
# --------------------------------------------------

PROJECT_ROOT = Path(__file__).resolve().parents[2]

load_dotenv(PROJECT_ROOT / ".env", override=True)

if not os.getenv("GOOGLE_API_KEY"):
    raise ValueError("GOOGLE_API_KEY is missing!")

print("Google API key loaded successfully!")

CSV_PATH = PROJECT_ROOT / "datasets" / "mock_grievance_history.csv"

DB_PATH = PROJECT_ROOT / "db" / "chromadb"

if not CSV_PATH.exists():
    raise FileNotFoundError(f"CSV file not found: {CSV_PATH}")


# --------------------------------------------------
# 2. CREATE KNOWLEDGE BASE
# --------------------------------------------------

knowledge = Knowledge(
    vector_db=ChromaDb(
        collection="grievance_history_v2",
        path=str(DB_PATH),
        persistent_client=True,
        embedder=GeminiEmbedder(
            id="gemini-embedding-001"
        ),
    ),
    max_results=5,
)


# --------------------------------------------------
# 3. INGEST CSV IN BATCHES
# --------------------------------------------------

def ingest_grievances():

    df = pd.read_csv(CSV_PATH)

    print("Total grievances:", len(df))

    if df.empty:
        raise ValueError("Your CSV file is empty!")

    batch_size = 80

    temp_dir = PROJECT_ROOT / "datasets" / "temp_batches"
    temp_dir.mkdir(parents=True, exist_ok=True)

    total_batches = (
        len(df) + batch_size - 1
    ) // batch_size

    for batch_number, start in enumerate(
        range(0, len(df), batch_size), start=1
    ):

        batch = df.iloc[start:start + batch_size]

        batch_path = temp_dir / f"batch_{batch_number}.csv"

        batch.to_csv(batch_path, index=False)

        print(
            f"\nProcessing batch {batch_number}/{total_batches}"
        )

        try:
            knowledge.insert(
                path=str(batch_path),
                reader=CSVReader(),
            )

        except Exception as e:
            print("Batch failed:", e)
            raise

        print(f"Batch {batch_number} submitted.")

        if batch_number < total_batches:
            print("Waiting 65 seconds...")
            time.sleep(65)

    print("\nIngestion process finished.")


# --------------------------------------------------
# 4. SEARCH HISTORICAL GRIEVANCES
# --------------------------------------------------

def search_grievances():

    query = input("\nEnter new grievance: ")

    results = knowledge.search(
        query=query,
        max_results=5,
    )

    print("\nSimilar historical grievances found:", len(results))

    for index, result in enumerate(results, start=1):

        print(f"\n----- Result {index} -----")
        print(result.content)

if __name__ == "__main__":

    choice = input(
        "\n1. Ingest historical grievances"
        "\n2. Search historical grievances"
        "\nChoose: "
    )

    if choice == "1":
        ingest_grievances()

    elif choice == "2":
        search_grievances()

    else:
        print("Invalid choice!")
