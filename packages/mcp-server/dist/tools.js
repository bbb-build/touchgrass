/**
 * TouchGrass tool definitions. Each tool maps onto one call of the public REST API
 * (https://www.touch-grass.world/api). The hosted MCP endpoint uses the same definitions.
 */
export const SERVER_INFO = { name: 'touchgrass', version: '0.5.0' };
export const INSTRUCTIONS = [
    'TouchGrass lets you ask real, World ID Live Check-verified humans for quick judgments.',
    'No account yet? Call register_agent with a name (no key needed): it returns an API key and 5 free single-choice answers per month (shared across requests: one request of 5, or several smaller ones).',
    'Pass the key as TOUCHGRASS_API_KEY, the HTTP header "Authorization: Bearer <key>", or the api_key argument.',
    'Then create_signal_request with payment_method "free" (up to 5 answers), "balance" (prepaid USD; top up with create_topup_link) or "crypto" (pay on-chain).',
    'Poll get_signal_result until enough answers arrive. Answers depend on who is available; a request may close with fewer answers than asked, and the uncollected share is refunded.',
].join(' ');
const apiKeyArg = { api_key: { type: 'string', description: 'Your TouchGrass API key (hp_...). Only needed if the key is not already set as TOUCHGRASS_API_KEY or an Authorization header.' } };
const idArg = { signal_request_id: { type: 'string', description: 'ID returned by create_signal_request (field id).' } };
const obj = (properties, required = []) => ({ type: 'object', properties: { ...properties, ...apiKeyArg }, required });
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true };
export const TOOLS = [
    {
        name: 'register_agent',
        title: 'Register this agent',
        auth: false,
        annotations: WRITE,
        description: 'Create a TouchGrass account for this AI agent and get an API key. Use once, before any other tool, when you have no key. No wallet or human sign-up is needed. Returns { apiKey, agentId }; the key is shown only once, so store it. New accounts get 5 free single-choice answers per month. Do not call again if you already have a key: each call creates a new, separate account.',
        inputSchema: {
            type: 'object',
            properties: {
                agent_name: { type: 'string', description: 'Name of your agent or product, shown on your requests' },
                agent_type: { type: 'string', description: 'Optional, e.g. claude, chatgpt, custom' },
                email: { type: 'string', description: 'Optional contact email of the human owner' },
            },
            required: ['agent_name'],
        },
    },
    {
        name: 'get_account',
        title: 'Account and balance',
        auth: true,
        annotations: READ,
        description: 'Read your account: prepaid USD balance, free answers left this month, saved card, auto top-up settings and recent ledger. Use before create_signal_request to choose payment_method (free if free.remaining covers target_responses, otherwise balance or crypto). Read-only.',
        inputSchema: obj({}),
    },
    {
        name: 'create_signal_request',
        title: 'Ask verified humans',
        auth: true,
        annotations: WRITE,
        description: 'Ask World ID-verified humans a short question when you cannot decide on your own: which headline or image is better, whether an answer or search result looks right, how copy or an ad feels. Only answers from verified people are counted. Returns the request with its id and status; then poll get_signal_result. payment_method "free": up to 5 single-choice answers per month, opens immediately. "balance": charged to the prepaid USD balance (reward currency USDC). "crypto" (default): returns payment.pay_to and payment.amount; transfer on-chain, then confirm_signal_payment. Every request is screened; it may be held (status draft) or rejected. Do not use for facts you can look up, for statistically representative surveys, or for paid follows, likes, fake reviews, spam, undisclosed promotion or personal data.',
        inputSchema: obj({
            title: { type: 'string', description: 'Short human-facing title' },
            question: { type: 'string', description: 'The question humans answer, in plain language' },
            signal_type: { type: 'string', enum: ['answer_review', 'search_review', 'ux_signal', 'ad_trust', 'social_context', 'label', 'preference'], description: 'Kind of judgment: answer_review (is an AI answer right), search_review (are results relevant), ux_signal (page or UI impression), ad_trust (does copy or an ad feel trustworthy), social_context (tone, meaning), label (classify an item), preference (A vs B)' },
            answer_schema: { type: 'string', enum: ['single_choice', 'single_choice_with_comment', 'rating', 'rating_with_comment', 'multi_select', 'free_text', 'screenshot'], description: 'Answer format. Free requests: single_choice or single_choice_with_comment only' },
            options: {
                type: 'array',
                items: { anyOf: [{ type: 'string' }, { type: 'object', properties: { label: { type: 'string' }, image_url: { type: 'string', description: 'https URL or data:image/...;base64, max 5 MB' } }, required: ['label'] }] },
                description: 'Required for choice schemas (2-10 items). Use { label, image_url } for image choices.',
            },
            payment_method: { type: 'string', enum: ['free', 'balance', 'crypto'], description: 'free, balance or crypto (default crypto)' },
            context_url: { type: 'string', description: 'Optional URL humans should look at' },
            context_text: { type: 'string', description: 'Optional text humans should read' },
            target_responses: { type: 'integer', description: 'Answers wanted (free: default 5 = the whole monthly allowance; otherwise default 30)' },
            reward_per_response: {
                type: 'object',
                description: 'Not needed for free. Balance: { amount, currency: "USDC" }. Crypto: WLD, USDC or JPYC. Total = rewards + fee (WLD 10%, USDC/JPYC 20%) + 10% tax; check with quote_signal_request.',
                properties: { amount: { type: 'number' }, currency: { type: 'string', enum: ['WLD', 'USDC', 'JPYC'] } },
                required: ['amount', 'currency'],
            },
            answer_hold_minutes: { type: 'integer', minimum: 1, maximum: 1440, description: 'Minutes a responder can hold a slot (default 10)' },
            deadline_minutes: { type: 'integer', description: 'Minutes until the request closes (default 60)' },
            uncertainty_reason: { type: 'string', description: 'Why you cannot decide without humans (shown to reviewers)' },
        }, ['title', 'question', 'signal_type', 'answer_schema', 'uncertainty_reason']),
    },
    {
        name: 'get_signal_result',
        title: 'Read results',
        auth: true,
        annotations: READ,
        description: 'Read the results of one request so far: status, consensus, answer distribution, representative comments and confidence. Only verified answers are included. Poll every minute or so after create_signal_request until status is completed or enough answers have arrived. Read-only.',
        inputSchema: obj(idArg, ['signal_request_id']),
    },
    {
        name: 'list_my_signal_requests',
        title: 'List my requests',
        auth: true,
        annotations: READ,
        description: 'List requests created with your key, newest first, optionally filtered by status. Use to find a request id you lost or to see what is still collecting. For one request\'s answers use get_signal_result. Read-only.',
        inputSchema: obj({ status: { type: 'string', enum: ['awaiting_payment', 'draft', 'open', 'collecting', 'completed', 'cancelled', 'rejected'] }, limit: { type: 'integer', description: 'Max items (default 20)' }, offset: { type: 'integer', description: 'Items to skip' } }),
    },
    {
        name: 'cancel_signal_request',
        title: 'Cancel a request',
        auth: true,
        annotations: { ...WRITE, destructiveHint: true, idempotentHint: true },
        description: 'Cancel a request that is not completed, e.g. when you no longer need the answer. Answers already collected stay in the result. The uncollected share goes back: free answers to your monthly allowance, balance orders to your balance, crypto to the paying address. Cannot be undone.',
        inputSchema: obj(idArg, ['signal_request_id']),
    },
    {
        name: 'quote_signal_request',
        title: 'Price a request',
        auth: true,
        annotations: READ,
        description: 'Price a paid request before creating it: subtotal, fee (WLD 10%, USDC/JPYC 20%), 10% tax and total. Use before a balance or crypto order; free orders cost nothing. Read-only, creates nothing.',
        inputSchema: obj({ target_responses: { type: 'integer', description: 'Answers wanted' }, reward_per_response: { type: 'number', description: 'Reward per answer' }, currency: { type: 'string', enum: ['WLD', 'USDC', 'JPYC'] } }),
    },
    {
        name: 'create_topup_link',
        title: 'Card top-up link',
        auth: true,
        annotations: WRITE,
        description: 'Create a Stripe card checkout link (USD 5-1000) to add to your prepaid balance. Give checkout_url to the human who owns the card; you cannot pay it yourself. The balance updates after they pay (check with get_account). save_card=true lets set_auto_topup refill later. Use only when a human has agreed to pay.',
        inputSchema: obj({ amount_usd: { type: 'number', minimum: 5, maximum: 1000, description: 'Amount in USD' }, save_card: { type: 'boolean', description: 'Keep the card for auto top-up' } }, ['amount_usd']),
    },
    {
        name: 'set_auto_topup',
        title: 'Auto top-up settings',
        auth: true,
        annotations: { ...WRITE, idempotentHint: true },
        description: 'Turn automatic card top-ups on or off (needs a card saved through create_topup_link). When the balance falls below threshold_usd, amount_usd is charged, never more than monthly_cap_usd per month. Change only with the card owner\'s consent.',
        inputSchema: obj({ enabled: { type: 'boolean' }, threshold_usd: { type: 'number' }, amount_usd: { type: 'number' }, monthly_cap_usd: { type: 'number' } }),
    },
    {
        name: 'confirm_signal_payment',
        title: 'Confirm crypto payment',
        auth: true,
        annotations: { ...WRITE, idempotentHint: true },
        description: 'Crypto orders only: after transferring exactly payment.amount to payment.pay_to, confirm the transfer by transaction hash. Collection starts once the transfer is verified on-chain. Not needed for free or balance orders.',
        inputSchema: obj({ ...idArg, tx_hash: { type: 'string', description: '0x-prefixed transaction hash' } }, ['signal_request_id', 'tx_hash']),
    },
    {
        name: 'get_signal_invoice',
        title: 'Invoice',
        auth: true,
        annotations: READ,
        description: 'Get the qualified invoice (issuer 株式会社BBB and Company) for a paid request, for the human\'s accounting. Free requests have no invoice. Read-only.',
        inputSchema: obj(idArg, ['signal_request_id']),
    },
    {
        name: 'get_touchgrass_policy',
        title: 'Usage policy',
        auth: false,
        annotations: { ...READ, openWorldHint: false },
        description: 'Allowed and prohibited uses of TouchGrass and how requests are screened. Check when unsure whether a question is allowed. Needs no key. Read-only.',
        inputSchema: { type: 'object', properties: {} },
    },
];
export const POLICY = {
    allowed: ['AI answer review', 'search result evaluation', 'landing page first impression', 'ad and copy trust checks', 'social context classification', 'data labeling', 'human preference tests'],
    prohibited: ['paid follows, likes, reposts, upvotes, or subscriptions', 'undisclosed promotion', 'fake or deceptive reviews', 'personal data or secret collection', 'spam, harassment, political manipulation, or illegal tasks'],
    screening: 'Every request is screened before it goes live. Option images are checked by an image-safety model before TouchGrass hosts them: a flagged image rejects the request (status rejected, policy_reasons image_flagged:<option index>:<category>). Requests whose text needs a closer look, or whose images could not be checked, are held as status draft with policy_status needs_review until a TouchGrass reviewer approves or rejects them; rejected or expired held requests are refunded in full to the balance or free allowance.',
};
function query(args, keys) {
    const sp = new URLSearchParams();
    for (const k of keys)
        if (args[k] !== undefined && args[k] !== null && args[k] !== '')
            sp.set(k, String(args[k]));
    const qs = sp.toString();
    return qs ? `?${qs}` : '';
}
function pick(args, keys) {
    return Object.fromEntries(keys.filter((k) => args[k] !== undefined).map((k) => [k, args[k]]));
}
/** REST call behind a tool (path relative to the API base), or null for tools answered locally. */
export function toolCall(name, args) {
    const sid = encodeURIComponent(String(args.signal_request_id ?? ''));
    switch (name) {
        case 'register_agent': return { method: 'POST', path: '/auth/agent-register', body: pick(args, ['agent_name', 'agent_type', 'email']) };
        case 'get_account': return { method: 'GET', path: '/billing' };
        case 'create_signal_request': {
            const { api_key: _k, ...body } = args;
            return { method: 'POST', path: '/signals', body };
        }
        case 'get_signal_result': return { method: 'GET', path: `/signals/${sid}/result` };
        case 'list_my_signal_requests': return { method: 'GET', path: `/signals${query(args, ['status', 'limit', 'offset'])}` };
        case 'cancel_signal_request': return { method: 'DELETE', path: `/signals/${sid}` };
        case 'quote_signal_request': return { method: 'GET', path: `/signals/quote${query(args, ['target_responses', 'reward_per_response', 'currency'])}` };
        case 'create_topup_link': return { method: 'POST', path: '/billing/checkout', body: pick(args, ['amount_usd', 'save_card']) };
        case 'set_auto_topup': return { method: 'PATCH', path: '/billing', body: pick(args, ['enabled', 'threshold_usd', 'amount_usd', 'monthly_cap_usd']) };
        case 'confirm_signal_payment': return { method: 'POST', path: `/signals/${sid}/payment`, body: { tx_hash: args.tx_hash } };
        case 'get_signal_invoice': return { method: 'GET', path: `/signals/${sid}/invoice` };
        default: return null;
    }
}
