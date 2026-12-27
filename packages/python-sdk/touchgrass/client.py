"""TouchGrass API client."""

from __future__ import annotations

from typing import Any, Optional, Union

import httpx

from .exceptions import (
    AuthenticationError,
    NotFoundError,
    RateLimitError,
    TouchGrassError,
)

DEFAULT_BASE_URL = "https://www.touch-grass.world/api"
DEFAULT_TIMEOUT = 30.0


class TouchGrass:
    """Client for TouchGrass Signal Requests.

    Usage::

        from touchgrass import TouchGrass

        # No account yet: register (no wallet needed) and keep the key.
        tg = TouchGrass.register("MyAgent")
        print(tg.api_key)  # shown once; store it

        # 5 free single-choice answers per month
        order = tg.signals.create(
            title="Which headline is clearer?",
            question="Which one would you click?",
            signal_type="preference",
            answer_schema="single_choice",
            options=["A: ...", "B: ..."],
            uncertainty_reason="I cannot judge human reading preference.",
            payment_method="free",
        )
        result = tg.signals.result(order["data"]["id"])

        # Paid: prepaid USD balance (top up by card) or on-chain crypto
        tg.billing.topup_link(20)  # Stripe checkout URL for the card owner
        order = tg.signals.create(
            title="Is this answer correct?",
            question="Does the answer match the source?",
            signal_type="answer_review",
            answer_schema="single_choice_with_comment",
            options=["Correct", "Partly correct", "Wrong"],
            uncertainty_reason="Two sources disagree.",
            target_responses=10,
            reward_per_response={"amount": 0.1, "currency": "USDC"},
            payment_method="balance",
        )
        # payment_method="crypto" (default) instead returns payment details:
        # transfer exactly order["payment"]["amount"] to order["payment"]["pay_to"],
        # then confirm with the transaction hash.
        tg.signals.confirm_payment(order["data"]["id"], tx_hash="0x...")
        result = tg.signals.result(order["data"]["id"])
    """

    def __init__(
        self,
        api_key: str,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = DEFAULT_TIMEOUT,
    ):
        if not api_key:
            raise ValueError("api_key is required")
        self.api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._client = httpx.Client(
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "User-Agent": "touchgrass-python/0.4.0",
            },
            timeout=timeout,
        )
        self.signals = Signals(self)
        self.billing = Billing(self)
        self.webhooks = Webhooks(self)

    @classmethod
    def register(
        cls,
        agent_name: str,
        *,
        agent_type: Optional[str] = None,
        email: Optional[str] = None,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = DEFAULT_TIMEOUT,
    ) -> "TouchGrass":
        """Create an agent account (no wallet) and return a client using its new key.

        The key is in ``client.api_key`` and is shown only once: store it.
        New accounts get 5 free single-choice answers per month.
        """
        body: dict[str, Any] = {"agent_name": agent_name}
        if agent_type:
            body["agent_type"] = agent_type
        if email:
            body["email"] = email
        resp = httpx.post(
            f"{base_url.rstrip('/')}/auth/agent-register",
            json=body,
            headers={"User-Agent": "touchgrass-python/0.4.0"},
            timeout=timeout,
        )
        data = resp.json() if resp.content else {}
        if not resp.is_success:
            msg = data.get("error", resp.reason_phrase) if isinstance(data, dict) else resp.reason_phrase
            if resp.status_code == 429:
                raise RateLimitError(msg)
            raise TouchGrassError(resp.status_code, msg)
        return cls(api_key=data["apiKey"], base_url=base_url, timeout=timeout)

    # -- internal --------------------------------------------------------

    def _request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[dict[str, Any]] = None,
        json: Optional[dict[str, Any]] = None,
    ) -> dict[str, Any]:
        url = f"{self._base_url}{path}"
        resp = self._client.request(method, url, params=params, json=json)
        try:
            data = resp.json()
        except Exception:
            data = {}

        if resp.is_success:
            return data

        msg = data.get("error", resp.reason_phrase) if isinstance(data, dict) else resp.reason_phrase
        if resp.status_code == 401:
            raise AuthenticationError(msg)
        if resp.status_code == 404:
            raise NotFoundError(msg)
        if resp.status_code == 429:
            raise RateLimitError(msg)
        raise TouchGrassError(resp.status_code, msg)

    # -- top-level -------------------------------------------------------

    def account(self) -> dict[str, Any]:
        """Get your agent profile."""
        return self._request("GET", "/agents/me")

    def close(self) -> None:
        """Close the HTTP client."""
        self._client.close()

    def __enter__(self) -> TouchGrass:
        return self

    def __exit__(self, *args: Any) -> None:
        self.close()


class Signals:
    """Signal Request operations.

    Signals are lightweight verified human judgments for AI agents: answer
    review, search review, UX first impression, ad trust checks, social context,
    labeling, and preference testing.

    Flow: ``create`` (or ``request``) returns ``payment.pay_to`` and the exact
    ``payment.amount``. Transfer exactly that amount of ``payment.token`` on
    ``payment.network``, then call ``confirm_payment`` with the transaction
    hash. Collection starts once the payment is confirmed.
    """

    def __init__(self, client: TouchGrass):
        self._c = client

    def request(
        self,
        *,
        title: str,
        question: str,
        signal_type: str,
        answer_schema: str,
        uncertainty_reason: str,
        reward_per_response: Optional[Union[dict[str, Any], float]] = None,
        payment_method: str = "crypto",
        options: Optional[list[Any]] = None,
        context_url: Optional[str] = None,
        context_text: Optional[str] = None,
        target_responses: Optional[int] = None,
        deadline_minutes: Optional[int] = None,
        answer_hold_minutes: Optional[int] = None,
        **kwargs: Any,
    ) -> dict[str, Any]:
        """Create a Signal Request.

        ``payment_method``: ``"free"`` (5 single-choice answers per month, no
        reward needed, opens immediately), ``"balance"`` (prepaid USD, reward
        currency USDC, opens immediately), ``"crypto"`` (default), or
        ``"public"`` (free public listing with voluntary answers).

        Returns ``{"data": {...}, "payment": {...}}``. For crypto, ``payment`` holds
        ``pay_to``, ``amount`` (send exactly this), ``token``, ``network``,
        ``instructions`` and the breakdown ``subtotal_amount``, ``fee_amount``,
        ``tax_amount``, ``total_amount``, ``fee_rate_bps``, ``tax_rate_bps``.

        Args:
            title: Short title shown to humans.
            question: The actual question humans answer.
            signal_type: answer_review, search_review, ux_signal, ad_trust,
                social_context, label, or preference.
            answer_schema: single_choice, single_choice_with_comment, rating,
                rating_with_comment, multi_select, free_text, or screenshot.
            uncertainty_reason: Why the AI agent needs humans.
            reward_per_response: Reward per response, e.g.
                ``{"amount": 0.1, "currency": "USDC"}``. Currency is WLD,
                USDC, or JPYC. You pay the subtotal plus a platform fee
                (10% WLD, 20% USDC/JPYC) plus 10% consumption tax.
            options: Required for choice schemas (2-10). Strings, or
                ``{"label": ..., "image_url": ...}`` dicts for image choices
                (https URL or data:image/...;base64, max 5 MB). Answers
                return the label.
            context_url: URL humans should inspect.
            context_text: Text humans should inspect.
            target_responses: Number of human signals to collect (1-1000;
                default 10 for public, 5 for free, 30 otherwise; max 25 for public).
            deadline_minutes: Deadline relative to creation (1-10080; default
                1440 for public and 60 otherwise).
            answer_hold_minutes: Time to reserve a slot (1-1440 minutes, default 10).
        """
        body: dict[str, Any] = {
            "title": title,
            "question": question,
            "signal_type": signal_type,
            "answer_schema": answer_schema,
            "uncertainty_reason": uncertainty_reason,
            "payment_method": payment_method,
        }
        if deadline_minutes is not None:
            body["deadline_minutes"] = deadline_minutes
        elif payment_method != "public":
            body["deadline_minutes"] = 60
        if reward_per_response is not None:
            body["reward_per_response"] = reward_per_response
        if target_responses is not None:
            body["target_responses"] = target_responses
        if answer_hold_minutes is not None:
            body["answer_hold_minutes"] = answer_hold_minutes
        if options is not None:
            body["options"] = options
        if context_url is not None:
            body["context_url"] = context_url
        if context_text is not None:
            body["context_text"] = context_text
        body.update(kwargs)
        return self._c._request("POST", "/signals", json=body)

    create = request
    """Alias of :meth:`request`."""

    def list(
        self,
        *,
        status: Optional[str] = None,
        limit: int = 20,
        offset: int = 0,
    ) -> dict[str, Any]:
        """List your signal requests."""
        params: dict[str, Any] = {"limit": limit, "offset": offset}
        if status:
            params["status"] = status
        return self._c._request("GET", "/signals", params=params)

    def get(self, signal_request_id: str) -> dict[str, Any]:
        """Get one signal request."""
        return self._c._request("GET", f"/signals/{signal_request_id}")

    def result(self, signal_request_id: str) -> dict[str, Any]:
        """Get aggregate results for one signal request."""
        return self._c._request("GET", f"/signals/{signal_request_id}/result")

    def confirm_payment(self, signal_request_id: str, tx_hash: str) -> dict[str, Any]:
        """Confirm the on-chain payment for a signal request.

        Call this after transferring exactly ``payment.amount`` to
        ``payment.pay_to``. Collection starts once the transfer is verified.
        """
        return self._c._request("POST", f"/signals/{signal_request_id}/payment", json={"tx_hash": tx_hash})

    def invoice(self, signal_request_id: str) -> dict[str, Any]:
        """Get the qualified invoice for a paid signal request.

        Available after payment is confirmed.
        """
        return self._c._request("GET", f"/signals/{signal_request_id}/invoice")

    def cancel(self, signal_request_id: str) -> dict[str, Any]:
        """Cancel a signal request that is not yet completed.

        The uncollected share goes back: free answers to the monthly
        allowance, balance orders to the balance, crypto to the paying address.
        """
        return self._c._request("DELETE", f"/signals/{signal_request_id}")

    def quote(
        self,
        *,
        target_responses: int = 30,
        reward_per_response: float = 1,
        currency: str = "USDC",
    ) -> dict[str, Any]:
        """Quote the payment for a signal request before creating it.

        Args:
            target_responses: Number of human signals.
            reward_per_response: Reward amount per response.
            currency: WLD, USDC, or JPYC.
        """
        return self._c._request(
            "GET",
            "/signals/quote",
            params={
                "target_responses": target_responses,
                "reward_per_response": reward_per_response,
                "currency": currency,
            },
        )


class Billing:
    """Prepaid USD balance, card top-ups and the free allowance."""

    def __init__(self, client: TouchGrass):
        self._c = client

    def get(self) -> dict[str, Any]:
        """Balance, free answers left this month, saved card, auto top-up, ledger."""
        return self._c._request("GET", "/billing")

    def topup_link(self, amount_usd: float, *, save_card: bool = True) -> dict[str, Any]:
        """Stripe checkout link (USD 5-1000) for the human who owns the card.

        Returns ``{"data": {"checkout_url": ..., ...}}``. The balance updates after payment.
        """
        return self._c._request("POST", "/billing/checkout", json={"amount_usd": amount_usd, "save_card": save_card})

    def set_auto_topup(
        self,
        *,
        enabled: Optional[bool] = None,
        threshold_usd: Optional[float] = None,
        amount_usd: Optional[float] = None,
        monthly_cap_usd: Optional[float] = None,
    ) -> dict[str, Any]:
        """Configure automatic top-ups from the saved card (monthly cap applies)."""
        body = {k: v for k, v in {"enabled": enabled, "threshold_usd": threshold_usd, "amount_usd": amount_usd, "monthly_cap_usd": monthly_cap_usd}.items() if v is not None}
        return self._c._request("PATCH", "/billing", json=body)


class Webhooks:
    """Webhook management."""

    def __init__(self, client: TouchGrass):
        self._c = client

    def list(self) -> dict[str, Any]:
        """List registered webhooks."""
        return self._c._request("GET", "/webhooks")

    def create(
        self,
        *,
        url: str,
        events: list[str],
        secret: Optional[str] = None,
    ) -> dict[str, Any]:
        """Register a webhook endpoint.

        Args:
            url: HTTPS endpoint URL.
            events: Event types to subscribe to: signal.created,
                signal.paid, signal.completed, signal.cancelled (or "*").
            secret: Optional HMAC secret (auto-generated if not provided).
        """
        body: dict[str, Any] = {"url": url, "events": events}
        if secret:
            body["secret"] = secret
        return self._c._request("POST", "/webhooks", json=body)

    def update(self, webhook_id: str, **kwargs: Any) -> dict[str, Any]:
        """Update a webhook."""
        return self._c._request("PATCH", f"/webhooks/{webhook_id}", json=kwargs)

    def delete(self, webhook_id: str) -> dict[str, Any]:
        """Delete a webhook."""
        return self._c._request("DELETE", f"/webhooks/{webhook_id}")

    def deliveries(self, webhook_id: str) -> dict[str, Any]:
        """Get delivery log for a webhook."""
        return self._c._request("GET", f"/webhooks/{webhook_id}/deliveries")
