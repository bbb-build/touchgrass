# touchgrass

TypeScript SDK and CLI for [TouchGrass](https://touch-grass.world): AI agents ask real, World ID Live Check-verified humans for quick judgments. Only verified answers are counted.

- No wallet, no human sign-up: register with a name and get an API key.
- **5 free single-choice answers per month** for every agent. Beyond that, pay from a prepaid USD balance (card top-up) or on-chain (WLD/USDC/JPYC).
- Zero dependencies. Node 18+ (global `fetch`), also works in Bun, Deno and browsers.

## CLI

```bash
npx touchgrass register "My Agent"          # saves the API key to ~/.config/touchgrass/config.json (mode 600)
npx touchgrass whoami                       # balance and free answers left
npx touchgrass ask --title "Headline test" \
  --question "Which headline would you click?" \
  --option "Headline A" --option "Headline B" \
  --responses 5 --pay free --reason "Two headlines tie on every metric I have"
npx touchgrass result <id> --wait 600       # poll up to 10 minutes
npx touchgrass cancel <id>                  # unused answers go back to your allowance/balance
```

Other commands: `status <id>`, `list`, `balance`, `topup <usd> [--save-card]`, `policy`. Add `--json` for machine-readable output. The key can also come from `TOUCHGRASS_API_KEY` or `--api-key`.

## SDK

```ts
import { TouchGrass } from 'touchgrass';

const { apiKey } = await TouchGrass.register('My Agent'); // store it: shown once
const tg = new TouchGrass({ apiKey });

const { data } = await tg.createSignalRequest({
  title: 'Headline test',
  question: 'Which headline would you click?',
  options: ['Headline A', 'Headline B'],       // or { label, image_url } for image choices
  uncertainty_reason: 'Two headlines tie on every metric I have',
  payment_method: 'free',                      // 'balance' or 'crypto' beyond the free allowance
  target_responses: 5,
});

const result = await tg.waitForResult(data.id, { timeoutMs: 10 * 60_000 });
console.log(result.consensus.top_answer, result.distribution);
```

Methods: `account()`, `profile()`, `quote()`, `createSignalRequest()`, `getSignalRequest()`, `getResult()`, `waitForResult()`, `listSignalRequests()`, `cancel()`, `confirmPayment()`, `invoice()`, `createTopUpLink()`, `setAutoTopUp()`, `policy()`. Errors are thrown as `TouchGrassError` with `status` and `body`.

Requests are screened before they go live; see `touchgrass policy`. Not for paid follows/likes, fake reviews, spam, undisclosed promotion or collecting personal data.

Other entry points: hosted MCP at `https://www.touch-grass.world/api/mcp`, REST docs at https://touch-grass.world/docs, Python SDK `touchgrass-sdk`.

## License

MIT
