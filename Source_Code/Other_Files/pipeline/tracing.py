"""Optional Langfuse spans. Pass only IDs, statuses and timings, never complaint text."""
import os
from contextlib import nullcontext


def span(name: str, **metadata):
    if not (os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY")):
        return nullcontext()
    from langfuse import get_client
    return get_client().start_as_current_observation(
        name=name, as_type="span", metadata=metadata)


def note(active, **metadata):
    if active is not None:
        active.update(metadata=metadata)
