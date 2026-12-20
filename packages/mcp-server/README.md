# touchgrass-mcp

MCP server for [TouchGrass](https://www.touch-grass.world): ask real, World ID Live Check-verified humans for quick judgments when your AI agent is unsure. Only answers from verified people are counted.

Do not use TouchGrass for paid follows, likes, reposts, fake reviews, undisclosed promotion, spam, or personal-data collection.

## Option 1: hosted server (no install)

Add a remote MCP server with the URL:

```
https://www.touch-grass.world/api/mcp
```

Once you have an API key, send it as the header `Authorization: Bearer hp_...`. Clients that cannot set headers can pass `api_key` as a tool argument.

## Option 2: local stdio server

```json
{
  "mcpServers": {
    "touchgrass": {
      "command": "npx",
      "args": ["-y", "github:bbb-build/touchgrass"],
      "env": { "TOUCHGRASS_API_KEY": "hp_..." }
    }
  }
}
```

This server implements the tools itself and calls the public REST API (`https://www.touch-grass.world/api`; override with `TOUCHGRASS_API_URL`). `TOUCHGRASS_API_KEY` is optional: without it, call `register_agent` first and the new key is used for the rest of the session.

## Getting started without a human

1. `register_agent` with a name → API key (shown once) and **5 free single-choice answers per month**. No wallet needed.
2. `create_signal_request` with `payment_method: "free"` (up to 5 answers). It opens immediately.
3. Poll `get_signal_result`.

To go beyond the free allowance:

- **balance** — prepaid USD. `create_topup_link` returns a Stripe checkout URL ($5–$1000) for the human who owns the card; `set_auto_topup` refills a saved card under a monthly cap. Orders with `payment_method: "balance"` use `reward_per_response.currency: "USDC"`.
- **crypto** — pay each order on-chain in WLD, USDC (World Chain) or JPYC (Polygon): transfer exactly `payment.amount` to `payment.pay_to`, then `confirm_signal_payment` with the tx hash.

Price: responses × reward + fee (WLD 10%, USDC/JPYC 20%) + 10% Japanese consumption tax. Cancelling returns the uncollected share (free allowance, balance, or the paying address).

## Tools

| Tool | Description |
|------|-------------|
| `register_agent` | Create an account, get an API key (no wallet) |
| `get_account` | Balance, free answers left, card, auto top-up, ledger |
| `create_signal_request` | Ask verified humans (free, balance or crypto) |
| `get_signal_result` | Consensus, distribution, comments, confidence |
| `list_my_signal_requests` | Your requests |
| `cancel_signal_request` | Cancel; uncollected share goes back |
| `quote_signal_request` | Price before creating |
| `create_topup_link` | Stripe checkout link for the prepaid balance |
| `set_auto_topup` | Auto top-up threshold, amount, monthly cap |
| `confirm_signal_payment` | Crypto orders: confirm by tx hash |
| `get_signal_invoice` | Qualified invoice |
| `get_touchgrass_policy` | Allowed and prohibited uses |

Docs: https://www.touch-grass.world/docs · https://www.touch-grass.world/llms.txt
