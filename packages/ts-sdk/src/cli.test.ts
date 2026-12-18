import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildAsk, parseArgs, run } from './cli.js';

function harness(responses: Array<{ status?: number; body: unknown }>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  let i = 0;
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const r = responses[Math.min(i++, responses.length - 1)];
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
  const logs: string[] = [];
  const errs: string[] = [];
  const out = { log: (s: string) => logs.push(s), err: (s: string) => errs.push(s) };
  const dir = mkdtempSync(join(tmpdir(), 'tg-cli-'));
  const env = { TOUCHGRASS_CONFIG: join(dir, 'config.json') } as NodeJS.ProcessEnv;
  return { fetchImpl, calls, logs, errs, out, env };
}

describe('parseArgs', () => {
  it('handles positional, values, repeatable and boolean flags', () => {
    expect(parseArgs(['ask', '--title', 'T', '--option', 'A', '--option=B', '--json', '--pay', 'free'])).toEqual({
      positional: ['ask'],
      flags: { title: 'T', option: ['A', 'B'], json: true, pay: 'free' },
    });
    expect(() => parseArgs(['ask', '--title'])).toThrow('--title needs a value');
  });
});

describe('buildAsk', () => {
  it('maps flags to a free single-choice request', () => {
    expect(buildAsk({ title: 'T', question: 'Q', option: ['A', 'B'], responses: '1', deadline: '30' })).toEqual({
      title: 'T', question: 'Q', options: ['A', 'B'], uncertainty_reason: 'The agent wants a human judgment before deciding.',
      signal_type: 'preference', answer_schema: 'single_choice', payment_method: 'free', target_responses: 1, deadline_minutes: 30,
    });
  });
  it('requires a reward for balance orders and two options', () => {
    expect(() => buildAsk({ title: 'T', question: 'Q', option: ['A', 'B'], pay: 'balance' })).toThrow('--reward');
    expect(() => buildAsk({ title: 'T', question: 'Q', option: ['A'] })).toThrow('two --option');
    expect(buildAsk({ title: 'T', question: 'Q', option: ['A', 'B'], pay: 'balance', reward: '0.05', comment: true }))
      .toMatchObject({ payment_method: 'balance', reward_per_response: { amount: 0.05, currency: 'USDC' }, answer_schema: 'single_choice_with_comment' });
  });
});

describe('run', () => {
  it('register saves the key with mode 600 and later commands use it', async () => {
    const h = harness([
      { body: { apiKey: 'hp_new', agentId: 'a1' } },
      { body: { data: { balance_usd: 0, card: null, auto_topup: { enabled: false }, free: { remaining: 5, monthly_responses: 5, used_this_month: 0 } } } },
    ]);
    expect(await run(['register', 'My', 'Bot'], h.env, h.out, h.fetchImpl)).toBe(0);
    const path = h.env.TOUCHGRASS_CONFIG!;
    expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ apiKey: 'hp_new', agentId: 'a1' });
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(JSON.parse(h.calls[0].init.body as string)).toEqual({ agent_name: 'My Bot' });

    expect(await run(['whoami'], h.env, h.out, h.fetchImpl)).toBe(0);
    expect((h.calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer hp_new');
    expect(h.logs[1]).toContain('Free answers this month: 5/5 left');
  });

  it('env key wins and --json prints raw data', async () => {
    const h = harness([{ status: 201, body: { data: { id: 's1', status: 'open', title: 'T', target_responses: 1, deadline: 'x' } } }]);
    const code = await run(['ask', '--title', 'T', '--question', 'Q', '--option', 'A', '--option', 'B', '--json'], { ...h.env, TOUCHGRASS_API_KEY: 'hp_env' }, h.out, h.fetchImpl);
    expect(code).toBe(0);
    expect((h.calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer hp_env');
    expect(JSON.parse(h.logs[0]).data.id).toBe('s1');
  });

  it('explains a missing key and API errors', async () => {
    const h = harness([{ status: 404, body: { error: 'Signal request not found' } }]);
    expect(await run(['whoami'], h.env, h.out, h.fetchImpl)).toBe(1);
    expect(h.errs[0]).toContain('touchgrass register');
    expect(await run(['status', 'nope'], { ...h.env, TOUCHGRASS_API_KEY: 'hp_k' }, h.out, h.fetchImpl)).toBe(1);
    expect(h.errs[1]).toBe('TouchGrass API 404: Signal request not found');
  });

  it('usage errors exit 2', async () => {
    const h = harness([{ body: {} }]);
    expect(await run(['cancel'], { ...h.env, TOUCHGRASS_API_KEY: 'hp_k' }, h.out, h.fetchImpl)).toBe(2);
    expect(await run(['nope'], h.env, h.out, h.fetchImpl)).toBe(2);
    expect(await run([], h.env, h.out, h.fetchImpl)).toBe(2);
    expect(await run(['--help'], h.env, h.out, h.fetchImpl)).toBe(0);
    expect(h.calls).toHaveLength(0);
  });
});
