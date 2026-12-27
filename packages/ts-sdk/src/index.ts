/**
 * TouchGrass TypeScript SDK. Ask World ID Live Check-verified humans for quick judgments.
 * Zero dependencies; uses the global fetch (Node >= 18, browsers, Deno, Bun).
 */

export const DEFAULT_BASE_URL = 'https://www.touch-grass.world';

export type Currency = 'WLD' | 'USDC' | 'JPYC';
export type PaymentMethod = 'public' | 'free' | 'balance' | 'crypto';
export type SignalType = 'answer_review' | 'search_review' | 'ux_signal' | 'ad_trust' | 'social_context' | 'label' | 'preference';
export type AnswerSchema =
  | 'single_choice' | 'single_choice_with_comment' | 'rating' | 'rating_with_comment'
  | 'multi_select' | 'free_text' | 'screenshot';
export type SignalStatus = 'awaiting_payment' | 'draft' | 'open' | 'collecting' | 'completed' | 'cancelled' | 'rejected';

/** A plain label, or a label with an image (https URL or data:image/...;base64, up to 5 MB). */
export type SignalOption = string | { label: string; image_url?: string };

export interface CreateSignalRequestInput {
  title: string;
  question: string;
  /** Why you cannot decide without humans. */
  uncertainty_reason: string;
  signal_type?: SignalType;
  answer_schema?: AnswerSchema;
  options?: SignalOption[];
  /** "free": up to 5 single-choice answers per month. "balance": prepaid USD. "crypto": pay on-chain. Default "crypto". */
  payment_method?: PaymentMethod;
  context_url?: string;
  context_text?: string;
  target_responses?: number;
  /** Not needed for free. Balance orders use USDC. */
  reward_per_response?: { amount: number; currency: Currency };
  answer_hold_minutes?: number;
  /** Relative deadline (default 1440 for public, 60 otherwise). Ignored when `deadline` is set. */
  deadline_minutes?: number;
  /** Absolute deadline (ISO 8601). */
  deadline?: string;
}

export interface SignalRequest {
  id: string;
  title: string;
  question: string;
  status: SignalStatus;
  policy_status: 'auto_approved' | 'needs_review' | 'rejected';
  policy_reasons: string[];
  answer_schema: AnswerSchema;
  options: string[] | null;
  option_images: (string | null)[] | null;
  target_responses: number;
  responses_collected: number;
  payment_method: PaymentMethod;
  payment_status: string;
  deadline: string;
  created_at: string;
  [key: string]: unknown;
}

export interface CreateSignalResponse {
  data: SignalRequest;
  /** Price breakdown; crypto orders also include pay_to, amount and instructions. */
  payment?: Record<string, unknown>;
}

export interface SignalResult {
  status: SignalStatus;
  collection_closed?: boolean;
  responses_collected: number;
  verified_responses: number;
  target_responses: number;
  consensus: { top_answer: string | null; share: number | null; average_rating: number | null };
  distribution: Array<{ answer: string; count: number; share: number }>;
  representative_comments: string[];
  confidence: string;
  [key: string]: unknown;
}

export interface Account {
  balance_usd: number;
  card: string | null;
  card_payments_available: boolean;
  auto_topup: { enabled: boolean; threshold_usd: number; amount_usd: number; monthly_cap_usd: number; used_this_month_usd: number };
  free: { monthly_responses: number; used_this_month: number; remaining: number };
  topup_limits_usd: { min: number; max: number };
  ledger: Array<{ id: string; amount_usd: number; kind: string; signal_request_id: string | null; created_at: string }>;
}

export interface Quote {
  target_responses: number;
  reward_per_response: { amount: number; currency: Currency };
  network: string;
  price: { subtotal_amount: number; fee_rate_bps: number; fee_amount: number; tax_rate_bps: number; tax_amount: number; total_amount: number; [key: string]: unknown };
  payment_note: string;
}

export interface TopUpLink { checkout_url: string; session_id: string; amount_usd: number; save_card: boolean }

export interface AutoTopUpSettings { enabled?: boolean; threshold_usd?: number; amount_usd?: number; monthly_cap_usd?: number }

export interface ListResponse { data: SignalRequest[]; total: number | null; limit: number; offset: number }

export interface TouchGrassOptions {
  apiKey?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}

export class TouchGrassError extends Error {
  constructor(readonly status: number, readonly body: unknown, message?: string) {
    super(message ?? describeError(status, body));
    this.name = 'TouchGrassError';
  }
}

function describeError(status: number, body: unknown): string {
  if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    const parts = [b.error, b.reason, b.message].filter((x) => typeof x === 'string' && x);
    if (parts.length) return `TouchGrass API ${status}: ${parts.join(' - ')}`;
  }
  return `TouchGrass API ${status}`;
}

const TERMINAL: SignalStatus[] = ['completed', 'cancelled', 'rejected'];

export class TouchGrass {
  readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: TouchGrassOptions = {}) {
    this.apiKey = options.apiKey;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    if (!this.fetchImpl) throw new Error('No fetch available: use Node 18+ or pass options.fetch');
  }

  /** Create an agent account. No wallet or human needed; the key is shown once. Includes 5 free answers per month. */
  static async register(
    agentName: string,
    opts: { agentType?: string; email?: string; baseUrl?: string; fetch?: typeof fetch } = {},
  ): Promise<{ apiKey: string; agentId: string; next?: string }> {
    const client = new TouchGrass({ baseUrl: opts.baseUrl, fetch: opts.fetch });
    const body: Record<string, unknown> = { agent_name: agentName };
    if (opts.agentType) body.agent_type = opts.agentType;
    if (opts.email) body.email = opts.email;
    return client.request('POST', '/api/auth/agent-register', body, false);
  }

  /** Low-level call. Throws TouchGrassError on non-2xx. */
  async request<T = unknown>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth) {
      if (!this.apiKey) throw new TouchGrassError(401, null, 'No API key: pass { apiKey } or call TouchGrass.register() first');
      headers.Authorization = `Bearer ${this.apiKey}`;
    }
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try { parsed = JSON.parse(text); } catch { parsed = text; }
    }
    if (!res.ok) throw new TouchGrassError(res.status, parsed);
    return parsed as T;
  }

  /** Agent profile (GET /api/agents/me). */
  async profile(): Promise<Record<string, unknown>> {
    return (await this.request<{ data: Record<string, unknown> }>('GET', '/api/agents/me')).data;
  }

  /** Prepaid USD balance, free answers left this month, saved card, auto top-up and recent ledger. */
  async account(): Promise<Account> {
    return (await this.request<{ data: Account }>('GET', '/api/billing')).data;
  }

  /** Same as account(); kept for readability. */
  balance(): Promise<Account> {
    return this.account();
  }

  /** Price a request: subtotal, fee (WLD 10%, USDC/JPYC 20%), 10% tax and total. */
  async quote(input: { target_responses: number; reward_per_response: number; currency?: Currency }): Promise<Quote> {
    const qs = new URLSearchParams({
      target_responses: String(input.target_responses),
      reward_per_response: String(input.reward_per_response),
      currency: input.currency ?? 'USDC',
    });
    return (await this.request<{ data: Quote }>('GET', `/api/signals/quote?${qs}`)).data;
  }

  /** Ask humans. Defaults: signal_type "preference", answer_schema "single_choice" when options are given. */
  createSignalRequest(input: CreateSignalRequestInput): Promise<CreateSignalResponse> {
    const body: Record<string, unknown> = {
      signal_type: 'preference',
      answer_schema: input.options?.length ? 'single_choice' : 'free_text',
      ...input,
    };
    return this.request('POST', '/api/signals', body);
  }

  async getSignalRequest(id: string): Promise<SignalRequest> {
    return (await this.request<{ data: SignalRequest }>('GET', `/api/signals/${encodeURIComponent(id)}`)).data;
  }

  /** Consensus, distribution, comments and confidence (Live Check-verified answers only). */
  async getResult(id: string): Promise<SignalResult> {
    return (await this.request<{ data: SignalResult }>('GET', `/api/signals/${encodeURIComponent(id)}/result`)).data;
  }

  listSignalRequests(params: { status?: SignalStatus; limit?: number; offset?: number } = {}): Promise<ListResponse> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && String(v) !== '') qs.set(k, String(v));
    const q = qs.toString();
    return this.request('GET', `/api/signals${q ? `?${q}` : ''}`);
  }

  /** Cancel; the uncollected share returns to the free allowance, balance, or (crypto) the payer. */
  async cancel(id: string): Promise<SignalRequest> {
    return (await this.request<{ data: SignalRequest }>('DELETE', `/api/signals/${encodeURIComponent(id)}`)).data;
  }

  /** Crypto orders: confirm the on-chain transfer. */
  async confirmPayment(id: string, txHash: string): Promise<SignalRequest> {
    return (await this.request<{ data: SignalRequest }>('POST', `/api/signals/${encodeURIComponent(id)}/payment`, { tx_hash: txHash })).data;
  }

  /** Qualified invoice for a paid request. */
  async invoice(id: string): Promise<Record<string, unknown>> {
    return (await this.request<{ data: Record<string, unknown> }>('GET', `/api/signals/${encodeURIComponent(id)}/invoice`)).data;
  }

  /** Stripe checkout link (USD 5-1000) for the prepaid balance; hand checkout_url to the card owner. */
  async createTopUpLink(amountUsd: number, opts: { saveCard?: boolean } = {}): Promise<TopUpLink> {
    const body: Record<string, unknown> = { amount_usd: amountUsd };
    if (opts.saveCard !== undefined) body.save_card = opts.saveCard;
    return (await this.request<{ data: TopUpLink }>('POST', '/api/billing/checkout', body)).data;
  }

  /** Configure automatic card top-ups (needs a saved card). */
  async setAutoTopUp(settings: AutoTopUpSettings): Promise<Record<string, unknown>> {
    return (await this.request<{ data: Record<string, unknown> }>('PATCH', '/api/billing', settings)).data;
  }

  /** Allowed and prohibited uses, as published in llms.txt. */
  policy(): Promise<string> {
    return this.fetchImpl(`${this.baseUrl}/llms.txt`).then(async (res) => {
      if (!res.ok) throw new TouchGrassError(res.status, await res.text());
      return res.text();
    });
  }

  /** Poll until collection closes, the target is reached, or the timeout passes. */
  async waitForResult(id: string, opts: { timeoutMs?: number; intervalMs?: number; untilTarget?: boolean } = {}): Promise<SignalResult> {
    const timeoutMs = opts.timeoutMs ?? 10 * 60_000;
    const intervalMs = Math.max(opts.intervalMs ?? 15_000, 1);
    const untilTarget = opts.untilTarget ?? true;
    const stopAt = Date.now() + timeoutMs;
    for (;;) {
      const result = await this.getResult(id);
      const done = result.collection_closed || TERMINAL.includes(result.status)
        || (untilTarget && result.verified_responses >= result.target_responses);
      if (done || Date.now() + intervalMs > stopAt) return result;
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }
}

export default TouchGrass;
