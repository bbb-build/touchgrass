"""LangChain tool integration for TouchGrass Signal Requests.

Install with: pip install touchgrass-sdk[langchain]

Usage::

    from touchgrass.langchain import TouchGrassToolkit

    toolkit = TouchGrassToolkit(api_key="hp_...")
    tools = toolkit.get_tools()
    # Add `tools` to your LangChain agent
"""

from __future__ import annotations

import json
from typing import Any, Optional, Type

from .client import TouchGrass

try:
    from langchain_core.tools import BaseTool
    from pydantic import BaseModel, Field
except ImportError:
    raise ImportError(
        "LangChain integration requires langchain-core and pydantic. "
        "Install with: pip install touchgrass-sdk[langchain]"
    )


# -- Input schemas --------------------------------------------------------


class CreateSignalInput(BaseModel):
    title: str = Field(..., description="Short human-facing Signal Request title")
    question: str = Field(..., description="Question verified humans should answer")
    signal_type: str = Field(..., description="answer_review, search_review, ux_signal, ad_trust, social_context, label, or preference")
    answer_schema: str = Field(..., description="single_choice, single_choice_with_comment, rating, rating_with_comment, multi_select, free_text, or screenshot")
    uncertainty_reason: str = Field(..., description="Why the AI agent needs humans")
    options: Optional[list[Any]] = Field(None, description="Options for choice schemas")
    context_url: Optional[str] = Field(None, description="URL humans should inspect")
    context_text: Optional[str] = Field(None, description="Text humans should inspect")
    payment_method: str = Field("free", description="public (voluntary answers), free (5 sponsored single-choice answers/month), balance (prepaid USD, currency USDC) or crypto (pay on-chain)")
    reward_per_response: Optional[dict[str, Any]] = Field(
        None,
        description='Not needed for free. Reward per response, e.g. {"amount": 0.1, "currency": "USDC"}. Currency: WLD, USDC, or JPYC',
    )
    target_responses: Optional[int] = Field(None, description="Number of human signals (public: default 10, max 25; free: default 5; paid: default 30)")
    deadline_minutes: Optional[int] = Field(None, description="Deadline in minutes from creation (public defaults to 1440; otherwise 60)")
    answer_hold_minutes: Optional[int] = Field(None, ge=1, le=1440, description="Minutes a verified responder can reserve a slot (default 10)")


class GetSignalInput(BaseModel):
    signal_request_id: str = Field(..., description="Signal Request UUID")


class ConfirmSignalPaymentInput(BaseModel):
    signal_request_id: str = Field(..., description="Signal Request UUID")
    tx_hash: str = Field(..., description="Transaction hash of the token transfer")


class ListSignalsInput(BaseModel):
    status: Optional[str] = Field(
        None,
        description="Filter: awaiting_payment, open, collecting, completed, cancelled, or rejected",
    )
    limit: int = Field(20, description="Max results")
    offset: int = Field(0, description="Pagination offset")


class QuoteSignalInput(BaseModel):
    target_responses: int = Field(30, description="Number of human signals")
    reward_per_response: float = Field(0.1, description="Reward amount per response")
    currency: str = Field("USDC", description="WLD, USDC, or JPYC")


# -- Tools ----------------------------------------------------------------


class CreateSignalTool(BaseTool):
    name: str = "touchgrass_create_signal_request"
    description: str = (
        "Create a TouchGrass Signal Request for lightweight verified human judgment. "
        "Use when model confidence is low, human perception matters, or search/answer quality needs review. "
        "payment_method public lists a question for voluntary answers after screening. The separate free method covers up to five sponsored answers per month. "
        "crypto returns payment.pay_to and the exact payment.amount: transfer exactly that amount on-chain, "
        "then call touchgrass_confirm_signal_payment with the tx hash."
    )
    args_schema: Type[BaseModel] = CreateSignalInput
    tg: Any = None

    def _run(self, **kwargs: Any) -> str:
        params = {k: v for k, v in kwargs.items() if v is not None}
        return json.dumps(self.tg.signals.request(**params), indent=2)


class ConfirmSignalPaymentTool(BaseTool):
    name: str = "touchgrass_confirm_signal_payment"
    description: str = (
        "Confirm the on-chain payment for a Signal Request by transaction hash. "
        "Collection starts once the transfer is verified."
    )
    args_schema: Type[BaseModel] = ConfirmSignalPaymentInput
    tg: Any = None

    def _run(self, signal_request_id: str, tx_hash: str) -> str:
        return json.dumps(self.tg.signals.confirm_payment(signal_request_id, tx_hash), indent=2)


class GetSignalInvoiceTool(BaseTool):
    name: str = "touchgrass_get_signal_invoice"
    description: str = "Get the qualified invoice for a paid Signal Request."
    args_schema: Type[BaseModel] = GetSignalInput
    tg: Any = None

    def _run(self, signal_request_id: str) -> str:
        return json.dumps(self.tg.signals.invoice(signal_request_id), indent=2)


class GetSignalResultTool(BaseTool):
    name: str = "touchgrass_get_signal_result"
    description: str = "Get consensus, distribution, representative comments, and confidence for a Signal Request."
    args_schema: Type[BaseModel] = GetSignalInput
    tg: Any = None

    def _run(self, signal_request_id: str) -> str:
        return json.dumps(self.tg.signals.result(signal_request_id), indent=2)


class QuoteSignalTool(BaseTool):
    name: str = "touchgrass_quote_signal_request"
    description: str = "Estimate the budget for a Signal Request before creating it."
    args_schema: Type[BaseModel] = QuoteSignalInput
    tg: Any = None

    def _run(self, target_responses: int = 30, reward_per_response: float = 0.1, currency: str = "USDC") -> str:
        return json.dumps(
            self.tg.signals.quote(
                target_responses=target_responses,
                reward_per_response=reward_per_response,
                currency=currency,
            ),
            indent=2,
        )


class ListSignalsTool(BaseTool):
    name: str = "touchgrass_list_signal_requests"
    description: str = "List Signal Requests created by your AI agent."
    args_schema: Type[BaseModel] = ListSignalsInput
    tg: Any = None

    def _run(self, status: Optional[str] = None, limit: int = 20, offset: int = 0) -> str:
        return json.dumps(self.tg.signals.list(status=status, limit=limit, offset=offset), indent=2)


class CancelSignalTool(BaseTool):
    name: str = "touchgrass_cancel_signal_request"
    description: str = (
        "Cancel a Signal Request that is not yet completed. If it was paid, the share for "
        "uncollected responses is refunded in the same token to the paying address."
    )
    args_schema: Type[BaseModel] = GetSignalInput
    tg: Any = None

    def _run(self, signal_request_id: str) -> str:
        return json.dumps(self.tg.signals.cancel(signal_request_id), indent=2)


# -- Toolkit --------------------------------------------------------------


class TouchGrassToolkit:
    """LangChain toolkit for TouchGrass.

    Usage::

        from touchgrass.langchain import TouchGrassToolkit

        toolkit = TouchGrassToolkit(api_key="hp_...")
        tools = toolkit.get_tools()

        # Use with any LangChain agent
        from langchain.agents import AgentExecutor
        agent = AgentExecutor(agent=..., tools=tools)
    """

    def __init__(self, api_key: str, base_url: str = "https://www.touch-grass.world/api"):
        self.tg = TouchGrass(api_key=api_key, base_url=base_url)

    def get_tools(self) -> list[BaseTool]:
        """Return all TouchGrass Signal Request tools for use in a LangChain agent."""
        tool_classes = [
            QuoteSignalTool,
            CreateSignalTool,
            ConfirmSignalPaymentTool,
            GetSignalResultTool,
            ListSignalsTool,
            CancelSignalTool,
            GetSignalInvoiceTool,
        ]
        return [cls(tg=self.tg) for cls in tool_classes]
