import os
from pathlib import Path
from dotenv import load_dotenv


# .env is read from the repository root (the folder that contains ai-service)
PROJECT_ROOT = Path(__file__).resolve().parents[3]
load_dotenv(PROJECT_ROOT / ".env", override=False)


def get_model(
    model_id: str | None = None,
    timeout: int = 25,
    max_retries: int = 1,
    max_tokens: int | None = 600,
):
    key = os.getenv("GROQ_API_KEY", "")

    if not key:
        raise RuntimeError("Set GROQ_API_KEY in environment or .env")

    from agno.models.groq import Groq

    selected_model = model_id or os.getenv(
        "GROQ_MODEL",
        "openai/gpt-oss-120b",
    )

    kwargs = {
        "id": selected_model,
        "api_key": key,
        "timeout": timeout,
        "max_retries": max_retries,
    }
    if max_tokens is not None:
        kwargs["max_tokens"] = max_tokens

    return Groq(**kwargs)
