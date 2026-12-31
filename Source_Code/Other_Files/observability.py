import os
from dotenv import load_dotenv
from langfuse import Langfuse

load_dotenv()

langfuse_client = None

if os.getenv("LANGFUSE_PUBLIC_KEY") and os.getenv("LANGFUSE_SECRET_KEY"):
    langfuse_client = Langfuse(
        public_key=os.getenv("LANGFUSE_PUBLIC_KEY"),
        secret_key=os.getenv("LANGFUSE_SECRET_KEY"),
        host=os.getenv(
            "LANGFUSE_BASE_URL",
            os.getenv("LANGFUSE_HOST", "https://us.cloud.langfuse.com"),
        ),
    )


class _SpanWrapper:
    def __init__(self, obs):
        self._obs = obs

    def update(self, **kwargs):
        return self._obs.update(**kwargs)

    def end(self, **kwargs):
        if kwargs:
            self._obs.update(**kwargs)
        return self._obs.end()


class _TraceWrapper:
    def __init__(self, root_obs):
        self._root = root_obs

    def start_span(self, name: str, input: dict | None = None, metadata: dict | None = None):
        obs = self._root.start_observation(
            name=name,
            as_type="span",
            input=input,
            metadata=metadata,
        )
        return _SpanWrapper(obs)

    def update(self, **kwargs):
        return self._root.update(**kwargs)

    def get_trace_url(self):
        return langfuse_client.get_trace_url() if langfuse_client else None

    def end(self, **kwargs):
        if kwargs:
            self._root.update(**kwargs)
        return self._root.end()


def start_grievance_trace(complaint_id: str, description: str, location: dict | None = None):
    if not langfuse_client:
        return None
    root = langfuse_client.start_observation(
        name="grievance-redressal-pipeline",
        as_type="span",
        input={"description": description, "location": location},
        metadata={"complaint_id": complaint_id},
    )
    return _TraceWrapper(root)


def flush_traces():
    if langfuse_client:
        langfuse_client.flush()