"""Calls a Hugging Face chat model through the router. Used only by the backend, never by the phone."""

import httpx

HF_CHAT_URL = "https://router.huggingface.co/v1/chat/completions"
MAX_REPLY_TOKENS = 300

SYSTEM_RULES = (
    "You are MEMORA, a personal memory assistant. Answer using ONLY the saved memories and pending "
    "tasks listed below. If the answer is not in them, say you do not have it saved. Never invent "
    "conversations, dates, people or promises. Keep replies short and plain."
)


class LlmUnavailable(Exception):
    """Raised with a message that is safe to show to the user. It never contains secrets."""


def build_messages(message: str, memories: list[str], pending: list[str]) -> list[dict[str, str]]:
    memory_block = "\n".join(f"- {item}" for item in memories) or "(none)"
    pending_block = "\n".join(f"- {item}" for item in pending) or "(none)"
    system = f"{SYSTEM_RULES}\n\nSaved memories:\n{memory_block}\n\nPending tasks:\n{pending_block}"
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": message},
    ]


def ask_model(
    *,
    token: str | None,
    model: str,
    messages: list[dict[str, str]],
    client: httpx.Client,
) -> str:
    if not token:
        raise LlmUnavailable("Cloud chat is not configured on the server.")
    payload = {
        "model": model,
        "messages": messages,
        "max_tokens": MAX_REPLY_TOKENS,
        "temperature": 0.2,
    }
    try:
        response = client.post(
            HF_CHAT_URL,
            json=payload,
            headers={"Authorization": f"Bearer {token}"},
            timeout=30.0,
        )
    except httpx.HTTPError as error:
        raise LlmUnavailable("The model could not be reached. Try again later.") from error
    if response.status_code != 200:
        raise LlmUnavailable(f"The model returned an error ({response.status_code}). Try again later.")
    try:
        content = response.json()["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError, ValueError) as error:
        raise LlmUnavailable("The model returned an unexpected reply.") from error
    reply = str(content).strip()
    if not reply:
        raise LlmUnavailable("The model returned an empty reply.")
    return reply
