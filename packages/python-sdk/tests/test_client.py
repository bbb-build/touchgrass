"""Tests for the TouchGrass client."""

import json
from unittest.mock import MagicMock, patch

import pytest

from touchgrass import TouchGrass, AuthenticationError, NotFoundError, RateLimitError, TouchGrassError


# -- Fixtures ----------------------------------------------------------------


@pytest.fixture
def mock_response():
    """Create a mock httpx response."""
    def _make(status_code: int = 200, body: dict | None = None):
        resp = MagicMock()
        resp.status_code = status_code
        resp.is_success = 200 <= status_code < 300
        resp.reason_phrase = "OK" if resp.is_success else "Error"
        resp.json.return_value = body or {}
        return resp
    return _make


@pytest.fixture
def tg():
    """Create a TouchGrass client with a test API key."""
    return TouchGrass(api_key="hp_test_key_123", base_url="https://test.local/api")


# -- Client initialization ---------------------------------------------------


def test_requires_api_key():
    with pytest.raises(ValueError, match="api_key is required"):
        TouchGrass(api_key="")


def test_client_sets_headers():
    tg = TouchGrass(api_key="hp_abc")
    headers = tg._client.headers
    assert headers["Authorization"] == "Bearer hp_abc"
    assert headers["Content-Type"] == "application/json"
    assert "touchgrass-python" in headers["User-Agent"]


def test_context_manager():
    with TouchGrass(api_key="hp_abc") as tg:
        assert tg is not None


def test_base_url_trailing_slash_stripped():
    tg = TouchGrass(api_key="hp_abc", base_url="https://test.local/api/")
    assert tg._base_url == "https://test.local/api"


# -- Error handling -----------------------------------------------------------


def test_401_raises_authentication_error(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(401, {"error": "Bad key"})):
        with pytest.raises(AuthenticationError, match="Bad key"):
            tg.account()


def test_404_raises_not_found_error(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(404, {"error": "Not found"})):
        with pytest.raises(NotFoundError, match="Not found"):
            tg.signals.get("nonexistent")


def test_429_raises_rate_limit_error(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(429, {"error": "Slow down"})):
        with pytest.raises(RateLimitError, match="Slow down"):
            tg.signals.list()


def test_500_raises_touchgrass_error(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(500, {"error": "Internal"})):
        with pytest.raises(TouchGrassError) as exc_info:
            tg.account()
        assert exc_info.value.status_code == 500


def test_non_json_response_uses_reason_phrase(tg):
    resp = MagicMock()
    resp.status_code = 502
    resp.is_success = False
    resp.reason_phrase = "Bad Gateway"
    resp.json.side_effect = ValueError("Not JSON")
    with patch.object(tg._client, "request", return_value=resp):
        with pytest.raises(TouchGrassError, match="Bad Gateway"):
            tg.account()


# -- Signals -----------------------------------------------------------------


SIGNAL_ARGS = dict(
    title="Is this answer correct?",
    question="Does the answer match the source?",
    signal_type="answer_review",
    answer_schema="single_choice",
    options=["Yes", "No"],
    uncertainty_reason="Sources disagree",
    target_responses=10,
    reward_per_response={"amount": 0.1, "currency": "USDC"},
)


def test_signals_request(tg, mock_response):
    data = {"data": {"id": "sig-1"}, "payment": {"pay_to": "0xabc", "amount": "1.320001"}}
    with patch.object(tg._client, "request", return_value=mock_response(201, data)) as mock:
        result = tg.signals.request(**SIGNAL_ARGS)
        args = mock.call_args
        assert args.args == ("POST", "https://test.local/api/signals")
        body = args.kwargs["json"]
        assert body["reward_per_response"] == {"amount": 0.1, "currency": "USDC"}
        assert body["options"] == ["Yes", "No"]
        assert body["target_responses"] == 10
        assert body["deadline_minutes"] == 60
        assert "context_url" not in body
    assert result["payment"]["pay_to"] == "0xabc"


def test_signals_create_is_alias_of_request(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(201, {"data": {}})) as mock:
        tg.signals.create(**SIGNAL_ARGS, context_url="https://example.com")
        args = mock.call_args
        assert args.args == ("POST", "https://test.local/api/signals")
        assert args.kwargs["json"]["context_url"] == "https://example.com"
        assert args.kwargs["json"]["title"] == "Is this answer correct?"


def test_signals_confirm_payment(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {})) as mock:
        tg.signals.confirm_payment("sig-1", "0xtx")
        mock.assert_called_once_with(
            "POST",
            "https://test.local/api/signals/sig-1/payment",
            params=None,
            json={"tx_hash": "0xtx"},
        )


def test_signals_invoice(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {})) as mock:
        tg.signals.invoice("sig-1")
        mock.assert_called_once_with("GET", "https://test.local/api/signals/sig-1/invoice", params=None, json=None)


def test_signals_cancel(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {})) as mock:
        tg.signals.cancel("sig-1")
        mock.assert_called_once_with("DELETE", "https://test.local/api/signals/sig-1", params=None, json=None)


def test_signals_quote(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {})) as mock:
        tg.signals.quote(target_responses=10, reward_per_response=0.1, currency="WLD")
        mock.assert_called_once_with(
            "GET",
            "https://test.local/api/signals/quote",
            params={"target_responses": 10, "reward_per_response": 0.1, "currency": "WLD"},
            json=None,
        )


def test_retired_task_features_removed(tg):
    assert not hasattr(tg, "tasks")
    assert not hasattr(tg, "stripe_checkout")
    assert not hasattr(tg, "stats")
    assert not hasattr(tg, "analytics")


# -- Webhooks -----------------------------------------------------------------


def test_webhooks_list(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {"data": []})) as mock:
        tg.webhooks.list()
        mock.assert_called_once_with("GET", "https://test.local/api/webhooks", params=None, json=None)


def test_webhooks_create(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {})) as mock:
        tg.webhooks.create(
            url="https://example.com/hook",
            events=["signal.paid", "signal.completed"],
        )
        body = mock.call_args.kwargs["json"]
        assert body["url"] == "https://example.com/hook"
        assert "signal.paid" in body["events"]
        assert "secret" not in body


def test_webhooks_create_with_secret(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {})) as mock:
        tg.webhooks.create(
            url="https://example.com/hook",
            events=["signal.completed"],
            secret="my-secret",
        )
        body = mock.call_args.kwargs["json"]
        assert body["secret"] == "my-secret"


def test_webhooks_update(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {})) as mock:
        tg.webhooks.update("wh-1", events=["signal.cancelled"])
        mock.assert_called_once_with(
            "PATCH",
            "https://test.local/api/webhooks/wh-1",
            params=None,
            json={"events": ["signal.cancelled"]},
        )


def test_webhooks_delete(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {})) as mock:
        tg.webhooks.delete("wh-1")
        mock.assert_called_once_with("DELETE", "https://test.local/api/webhooks/wh-1", params=None, json=None)


def test_webhooks_deliveries(tg, mock_response):
    with patch.object(tg._client, "request", return_value=mock_response(200, {"data": []})) as mock:
        tg.webhooks.deliveries("wh-1")
        mock.assert_called_once_with("GET", "https://test.local/api/webhooks/wh-1/deliveries", params=None, json=None)


# -- Top-level methods --------------------------------------------------------


def test_account(tg, mock_response):
    data = {"id": "agent-1", "agent_name": "TestBot"}
    with patch.object(tg._client, "request", return_value=mock_response(200, data)) as mock:
        result = tg.account()
        mock.assert_called_once_with("GET", "https://test.local/api/agents/me", params=None, json=None)
    assert result["agent_name"] == "TestBot"
