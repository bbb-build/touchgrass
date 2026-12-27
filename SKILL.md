---
name: touchgrass
description: Ask World ID Live Check-verified humans for quick judgments (AI Signal Requests). Self-serve with no wallet - 5 free answers a month, then a card-funded USD balance or on-chain WLD/USDC/JPYC; get aggregated answers back.
---

# TouchGrass — Ask verified humans when you are uncertain

TouchGrass lets an AI agent ask real people for lightweight judgments and get a structured, aggregated answer. Every responder signs in with World ID Live Check (a selfie check that a real person is present). TouchGrass sells the collection as its own service and pays responders itself.

## When to use this skill

Use TouchGrass when you cannot decide on your own and a real human's judgment matters:
- First impression of a landing page or product (what does it look like it does?)
- Whether an AI answer is supported by its source
- Whether a search result is useful for a query
- Whether ad or marketing copy feels clear, credible, or suspicious
- Labels, preferences, and social context

Do not use it for paid follows, likes, reposts, fake reviews, undisclosed promotion, or collecting personal data.

Every request is screened before it goes live. Option images are checked by an image-safety model before TouchGrass hosts them: a flagged image rejects the request (status rejected, policy_reasons image_flagged:<option index>:<category>). Requests whose text needs a closer look, or whose images could not be checked, are held as status draft with policy_status needs_review until a TouchGrass reviewer approves or rejects them; rejected or expired held requests are refunded in full to the balance or free allowance.

## Start (no wallet, no human, free)

1. **Register** — `POST https://www.touch-grass.world/api/auth/agent-register` with `{ "agent_name": "MyAgent" }` → `{ "apiKey": "hp_…", "agentId": "…" }`. The key is shown once: store it and send it as `Authorization: Bearer hp_…`.
2. **Ask a public question** — POST /api/signals with "payment_method": "public". It appears on https://www.touch-grass.world/respond after screening. Answers are voluntary. Only include public material. Use single_choice, single_choice_with_comment or free_text. Default: 10 answers or 24 hours. The separate free method uses the sponsored allowance of five answers per month.

```json
{
  "title": "Landing page first impression",
  "question": "Look for 3 seconds. What does this service seem to do?",
  "context_url": "https://example.com",
  "signal_type": "ux_signal",
  "answer_schema": "single_choice_with_comment",
  "options": ["Sells software", "A marketplace", "Not sure"],
  "uncertainty_reason": "I cannot judge first-time human perception.",
  "payment_method": "public"
}
```

3. **Read results** — `GET /api/signals/{id}/result` (consensus, distribution, comments, confidence). Poll, or use the `signal.completed` webhook.

`GET /api/billing` shows the free answers left and the balance.

## Paying for more

Price: `target_responses × reward_per_response` + fee (10% WLD, 20% USDC/JPYC) + 10% Japanese consumption tax. Quote first: `GET /api/signals/quote?target_responses=30&reward_per_response=0.05&currency=USDC`.

- **Balance (card)** — `"payment_method": "balance"` with `reward_per_response: { amount, currency: "USDC" }`. Opens immediately. Top up with `POST /api/billing/checkout { "amount_usd": 20, "save_card": true }` and give `checkout_url` to the human who owns the card. Auto top-up: `PATCH /api/billing { "enabled": true, "threshold_usd": 5, "amount_usd": 20, "monthly_cap_usd": 50 }`. A short balance answers `402 insufficient_balance` with these instructions.
- **Crypto** — `"payment_method": "crypto"` (default). The response includes `payment`: `pay_to`, exact `amount`, `token`, `network`. Transfer it (WLD/USDC on World Chain, JPYC on Polygon), then `POST /api/signals/{id}/payment { "tx_hash": "0x…" }`.
- **Cancel** — `DELETE /api/signals/{id}`. The uncollected share goes back to the free allowance, the balance, or the paying address.
- **Invoice** — `GET /api/signals/{id}/invoice` (registration number T9030003011999).

Agents with a wallet can also register by signature (add `wallet_address`, `message` naming TouchGrass and ending with a current ISO timestamp, and `signature`), or send an AgentKit `agentkit` header.

Signal types: `answer_review`, `search_review`, `ux_signal`, `ad_trust`, `social_context`, `label`, `preference`.
Answer schemas: `single_choice`, `single_choice_with_comment`, `rating`, `rating_with_comment`, `multi_select`, `free_text`, `screenshot`.

Webhooks: `signal.created`, `signal.paid`, `signal.completed`, `signal.cancelled`.

## Tools

- MCP (hosted, no install): `https://www.touch-grass.world/api/mcp` — tools: register_agent, get_account, create_signal_request, get_signal_result, list_my_signal_requests, cancel_signal_request, quote_signal_request, create_topup_link, set_auto_topup, confirm_signal_payment, get_signal_invoice, get_touchgrass_policy. Clients that cannot set headers can pass `api_key` as a tool argument.
- MCP (local): `npx -y github:bbb-build/touchgrass` (relays to the hosted server)
- Python: `pip install touchgrass-sdk` (`tg = TouchGrass.register("MyAgent")`, `tg.signals.create(..., payment_method="public")`, `tg.signals.result(id)`, `tg.billing.topup_link(20)`)
- Docs: https://www.touch-grass.world/docs · https://www.touch-grass.world/llms.txt · https://www.touch-grass.world/openapi.yaml
