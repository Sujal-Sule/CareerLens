from contextlib import contextmanager
import os
from typing import Any, Dict, Optional

_client = None
_init_attempted = False


def _clean_env(name: str) -> str:
    return os.getenv(name, "").strip()


def is_langfuse_enabled() -> bool:
    return bool(_clean_env("LANGFUSE_PUBLIC_KEY") and _clean_env("LANGFUSE_SECRET_KEY"))


def get_langfuse_client():
    global _client, _init_attempted
    if not is_langfuse_enabled():
        return None
    if _init_attempted:
        return _client
    _init_attempted = True
    try:
        if "LANGFUSE_BASE_URL" in os.environ and not os.environ["LANGFUSE_BASE_URL"].strip():
            os.environ.pop("LANGFUSE_BASE_URL", None)
        if not os.getenv("LANGFUSE_BASE_URL"):
            os.environ["LANGFUSE_BASE_URL"] = "https://cloud.langfuse.com"

        from langfuse import get_client
        _client = get_client()
    except Exception:
        _client = None
    return _client


def flush_langfuse() -> None:
    if _client is None:
        return
    try:
        _client.flush()
    except Exception:
        pass


def extract_trace_context(request: Any) -> Dict[str, Optional[str]]:
    if request is None:
        return {"user_id": None, "session_id": None}
    headers = getattr(request, "headers", None)
    if not headers:
        return {"user_id": None, "session_id": None}
    user_id = (headers.get("x-user-id") or "").strip() or None
    session_id = (headers.get("x-session-id") or "").strip() or None
    return {"user_id": user_id, "session_id": session_id}


class _SpanRecorder:
    def __init__(self) -> None:
        self.output: Any = None
        self.usage_details: Optional[Dict[str, int]] = None
        self.extra_metadata: Optional[Dict[str, Any]] = None

    def set_output(
        self,
        output: Any,
        usage_details: Optional[Dict[str, int]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.output = output
        if usage_details:
            self.usage_details = usage_details
        if metadata:
            self.extra_metadata = metadata


@contextmanager
def trace_ai_call(
    *,
    name: str,
    feature: str,
    model: str,
    user_id: Optional[str] = None,
    session_id: Optional[str] = None,
    input_data: Any = None,
    metadata: Optional[Dict[str, Any]] = None,
):
    client = get_langfuse_client()
    recorder = _SpanRecorder()
    if client is None:
        yield recorder
        return

    obs_cm = None
    obs = None
    prop_cm = None
    try:
        from langfuse import propagate_attributes

        merged_meta = {"feature": feature, **(metadata or {})}
        obs_cm = client.start_as_current_observation(
            as_type="generation",
            name=name,
            model=model,
            input=input_data,
            metadata=merged_meta,
        )
        obs = obs_cm.__enter__()
        prop_kwargs: Dict[str, Any] = {}
        if user_id:
            prop_kwargs["user_id"] = str(user_id)[:200]
        if session_id:
            prop_kwargs["session_id"] = str(session_id)[:200]
        if feature:
            prop_kwargs["tags"] = [str(feature)[:100]]
        if prop_kwargs:
            prop_cm = propagate_attributes(**prop_kwargs)
            prop_cm.__enter__()
    except Exception:
        obs = None
        obs_cm = None
        prop_cm = None

    try:
        yield recorder
    except Exception as exc:
        if obs is not None:
            try:
                obs.update(level="ERROR", status_message=str(exc)[:300])
            except Exception:
                pass
        raise
    finally:
        if obs is not None:
            try:
                update_kwargs: Dict[str, Any] = {}
                if recorder.output is not None:
                    update_kwargs["output"] = recorder.output
                if recorder.usage_details is not None:
                    update_kwargs["usage_details"] = recorder.usage_details
                if recorder.extra_metadata is not None:
                    update_kwargs["metadata"] = recorder.extra_metadata
                if update_kwargs:
                    obs.update(**update_kwargs)
            except Exception:
                pass
        if prop_cm is not None:
            try:
                prop_cm.__exit__(None, None, None)
            except Exception:
                pass
        if obs_cm is not None:
            try:
                obs_cm.__exit__(None, None, None)
            except Exception:
                pass
