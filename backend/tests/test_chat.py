import httpx
from fastapi.testclient import TestClient

from app.config import Settings
from app.llm import build_messages
from app.main import create_app


def make_client(tmp_path, handler, token="test-token"):
    settings = Settings(database_url=f"sqlite:///{tmp_path / 'chat.db'}", hf_token=token)
    transport = httpx.MockTransport(handler)
    return TestClient(create_app(settings, http_client=httpx.Client(transport=transport)))


def ok_handler(request: httpx.Request) -> httpx.Response:
    assert request.headers["Authorization"] == "Bearer test-token"
    body = request.read().decode()
    assert "Saved memories" in body and "Pending tasks" in body
    return httpx.Response(200, json={"choices": [{"message": {"content": "You have the Python interview on Friday."}}]})


def test_chat_returns_model_reply_grounded_in_sent_context(tmp_path):
    with make_client(tmp_path, ok_handler) as client:
        response = client.post(
            "/v1/chat",
            json={
                "message": "What did my sister tell me?",
                "memories": ["My sister said the Python interview moved to Friday"],
                "pending": [],
            },
        )
    assert response.status_code == 200
    assert response.json()["reply"].startswith("You have the Python")


def test_chat_not_configured_returns_503(tmp_path):
    with make_client(tmp_path, ok_handler, token=None) as client:
        response = client.post("/v1/chat", json={"message": "hi"})
    assert response.status_code == 503
    assert "not configured" in response.json()["detail"]


def test_upstream_error_does_not_leak_token(tmp_path):
    def failing(request):
        return httpx.Response(401, json={"error": "bad token"})

    with make_client(tmp_path, failing) as client:
        response = client.post("/v1/chat", json={"message": "hi"})
    assert response.status_code == 502
    assert "test-token" not in response.text


def test_rejects_oversized_or_unknown_fields(tmp_path):
    with make_client(tmp_path, ok_handler) as client:
        assert client.post("/v1/chat", json={"message": "x" * 1001}).status_code == 422
        assert client.post("/v1/chat", json={"message": "hi", "extra": 1}).status_code == 422
        assert client.post("/v1/chat", json={"message": "hi", "memories": ["m" * 501]}).status_code == 422


def test_prompt_forbids_inventing_memories():
    messages = build_messages("hi", [], [])
    assert "ONLY" in messages[0]["content"]
    assert messages[1] == {"role": "user", "content": "hi"}
