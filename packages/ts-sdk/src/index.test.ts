import { describe, expect, it, vi } from 'vitest';
import { TouchGrass, TouchGrassError } from './index.js';

type Call = { url: string; init: RequestInit };

function mockFetch(responses: Array<{ status?: number; body: unknown }>) {
  const calls: Call[] = [];
  let i = 0;
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const r = responses[Math.min(i++, responses.length - 1)];
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status ?? 200 });
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

const header = (c: Call, name: string) => (c.init.headers as Record<string, string>)[name];

describe('TouchGrass SDK', () => {
  it('registers without a key', async () => {
    const m = mockFetch([{ body: { apiKey: 'hp_x', agentId: 'a1', next: 'Save it' } }]);
    const reg = await TouchGrass.register('Bot', { fetch: m.fetch, agentType: 'claude' });
    expect(reg).toEqual({ apiKey: 'hp_x', agentId: 'a1', next: 'Save it' });
    expect(m.calls[0].url).toBe('https://www.touch-grass.world/api/auth/agent-register');
    expect(m.calls[0].init.method).toBe('POST');
    expect(JSON.parse(m.calls[0].init.body as string)).toEqual({ agent_name: 'Bot', agent_type: 'claude' });
    expect(header(m.calls[0], 'Authorization')).toBeUndefined();
  });

  it('sends the key and unwraps data', async () => {
    const m = mockFetch([{ body: { data: { balance_usd: 0, free: { remaining: 5, monthly_responses: 5, used_this_month: 0 } } } }]);
    const tg = new TouchGrass({ apiKey: 'hp_k', baseUrl: 'https://x.test/', fetch: m.fetch });
    const a = await tg.account();
    expect(a.free.remaining).toBe(5);
    expect(m.calls[0].url).toBe('https://x.test/api/billing');
    expect(header(m.calls[0], 'Authorization')).toBe('Bearer hp_k');
  });

  it('creates a request with sensible defaults', async () => {
    const m = mockFetch([{ status: 201, body: { data: { id: 's1', status: 'open' } } }]);
    const tg = new TouchGrass({ apiKey: 'hp_k', fetch: m.fetch });
    const res = await tg.createSignalRequest({
      title: 'T', question: 'Q', uncertainty_reason: 'R', payment_method: 'free',
      options: ['A', { label: 'B', image_url: 'https://img.test/b.png' }],
    });
    expect(res.data.id).toBe('s1');
    expect(JSON.parse(m.calls[0].init.body as string)).toEqual({
      signal_type: 'preference', answer_schema: 'single_choice', title: 'T', question: 'Q', uncertainty_reason: 'R',
      payment_method: 'free', options: ['A', { label: 'B', image_url: 'https://img.test/b.png' }],
    });
  });

  it('builds paths and queries', async () => {
    const m = mockFetch([{ body: { data: {} } }]);
    const tg = new TouchGrass({ apiKey: 'hp_k', fetch: m.fetch });
    await tg.quote({ target_responses: 10, reward_per_response: 0.05 });
    await tg.listSignalRequests({ status: 'open', limit: 5 });
    await tg.listSignalRequests();
    await tg.getResult('a/b');
    await tg.cancel('s1');
    await tg.confirmPayment('s1', '0xabc');
    await tg.invoice('s1');
    await tg.createTopUpLink(10, { saveCard: true });
    await tg.setAutoTopUp({ enabled: true, threshold_usd: 5 });
    expect(m.calls.map((c) => `${c.init.method} ${c.url.replace('https://www.touch-grass.world', '')}`)).toEqual([
      'GET /api/signals/quote?target_responses=10&reward_per_response=0.05&currency=USDC',
      'GET /api/signals?status=open&limit=5',
      'GET /api/signals',
      'GET /api/signals/a%2Fb/result',
      'DELETE /api/signals/s1',
      'POST /api/signals/s1/payment',
      'GET /api/signals/s1/invoice',
      'POST /api/billing/checkout',
      'PATCH /api/billing',
    ]);
    expect(JSON.parse(m.calls[7].init.body as string)).toEqual({ amount_usd: 10, save_card: true });
  });

  it('throws TouchGrassError with status and body', async () => {
    const m = mockFetch([{ status: 402, body: { error: 'free_allowance_exceeded', remaining: 3 } }]);
    const tg = new TouchGrass({ apiKey: 'hp_k', fetch: m.fetch });
    const err = await tg.createSignalRequest({ title: 'T', question: 'Q', uncertainty_reason: 'R' }).catch((e) => e);
    expect(err).toBeInstanceOf(TouchGrassError);
    expect(err.status).toBe(402);
    expect(err.body).toEqual({ error: 'free_allowance_exceeded', remaining: 3 });
    expect(err.message).toBe('TouchGrass API 402: free_allowance_exceeded');
  });

  it('refuses authenticated calls without a key', async () => {
    const m = mockFetch([{ body: {} }]);
    await expect(new TouchGrass({ fetch: m.fetch }).account()).rejects.toMatchObject({ status: 401 });
    expect(m.calls).toHaveLength(0);
  });

  it('waits until the target is reached', async () => {
    const pending = { status: 'collecting', verified_responses: 1, target_responses: 2 };
    const done = { status: 'collecting', verified_responses: 2, target_responses: 2 };
    const m = mockFetch([{ body: { data: pending } }, { body: { data: done } }]);
    const tg = new TouchGrass({ apiKey: 'hp_k', fetch: m.fetch });
    const r = await tg.waitForResult('s1', { intervalMs: 1, timeoutMs: 1000 });
    expect(r.verified_responses).toBe(2);
    expect(m.calls).toHaveLength(2);
  });

  it('stops waiting at the timeout', async () => {
    const m = mockFetch([{ body: { data: { status: 'open', verified_responses: 0, target_responses: 5 } } }]);
    const tg = new TouchGrass({ apiKey: 'hp_k', fetch: m.fetch });
    const r = await tg.waitForResult('s1', { intervalMs: 50, timeoutMs: 10 });
    expect(r.status).toBe('open');
    expect(m.calls).toHaveLength(1);
  });
});
