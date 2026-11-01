"""Explicit chat-completions request semantics per supported model family; anything else fails closed.

Families differ in parameters the provider accepts: the current small model rejects ``max_tokens`` and a
temperature, and accepts function tools on chat completions only with reasoning switched off. The configured
family must also match the model identity the deployment reports, so a deployment silently pointing at another
model is rejected rather than used.
"""

from __future__ import annotations

import re

from .domain import require

FAMILIES = {
    "gpt-6-luna": {"limit": "max_completion_tokens", "options": {"reasoning_effort": "none"}},
    # Previous production model, kept only as an explicit rollback; inference retires 2027-04-14.
    "gpt-4.1-mini": {"limit": "max_tokens", "options": {"temperature": 0}},
}
DEFAULT_FAMILY = "gpt-6-luna"


def supported(family: str) -> bool:
    return family in FAMILIES


def model_request(family: str, body: dict, limit: int) -> dict:
    require(
        supported(family), "MODEL_FAMILY", f"Unsupported model family {family!r}; no request was sent.", 503
    )
    require(
        not {"max_tokens", "max_completion_tokens", "temperature", "reasoning_effort"} & set(body),
        "MODEL_FAMILY",
        "Request semantics belong to the configured model family.",
        500,
    )
    semantics = FAMILIES[family]
    return {**body, semantics["limit"]: limit, **semantics["options"]}


def model_identity(family: str, model: dict) -> None:
    identity = model.get("model")
    require(
        isinstance(identity, str)
        and re.fullmatch(rf"{re.escape(family)}(-\d{{4}}-\d{{2}}-\d{{2}})?", identity),
        "MODEL_IDENTITY",
        f"The deployment answered as {identity!r}, not the configured {family}; the response was not used.",
        502,
    )
