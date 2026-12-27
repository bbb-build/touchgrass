/**
 * touchgrass CLI — ask World ID Live Check-verified humans from the terminal.
 * API key: TOUCHGRASS_API_KEY, or ~/.config/touchgrass/config.json (written by `touchgrass register`).
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { TouchGrass, TouchGrassError, type CreateSignalRequestInput, type PaymentMethod } from './index.js';

export const HELP = `touchgrass — ask verified humans for quick judgments (https://touch-grass.world)

Usage:
  touchgrass register <agent name>      Create an account; saves the API key (5 free answers/month)
  touchgrass whoami                     Balance and free answers left this month
  touchgrass ask --title T --question Q --option A --option B [options]
      --responses N     humans to ask (free: max 5)       --pay public|free|balance|crypto (default free)
      --reward AMOUNT   USDC per answer (balance only)     --deadline MINUTES|ISO (default 60)
      --reason TEXT     why you need humans                --comment  allow a short comment
      --context-url URL --context-text TEXT --type SIGNAL_TYPE
  touchgrass status <id>                Request status
  touchgrass result <id> [--wait SECONDS]  Consensus and distribution (verified answers only)
  touchgrass list [--status S] [--limit N]
  touchgrass cancel <id>                Cancel; unused answers go back to your allowance/balance
  touchgrass balance                    Same as whoami
  touchgrass topup <usd> [--save-card]  Card checkout link for the prepaid balance (USD 5-1000)
  touchgrass policy                     What TouchGrass may and may not be used for

Global: --json (machine output), --base-url URL, --api-key KEY
Env: TOUCHGRASS_API_KEY, TOUCHGRASS_BASE_URL, TOUCHGRASS_CONFIG (config file path)`;

type Flags = Record<string, string | boolean | string[]>;
const BOOLEAN_FLAGS = new Set(['json', 'comment', 'save-card', 'help']);
const REPEATABLE = new Set(['option']);

export function parseArgs(argv: string[]): { positional: string[]; flags: Flags } {
  const positional: string[] = [];
  const flags: Flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') { positional.push(...argv.slice(i + 1)); break; }
    if (arg === '-h') { flags.help = true; continue; }
    if (!arg.startsWith('--')) { positional.push(arg); continue; }
    let name = arg.slice(2);
    let value: string | undefined;
    const eq = name.indexOf('=');
    if (eq >= 0) { value = name.slice(eq + 1); name = name.slice(0, eq); }
    if (BOOLEAN_FLAGS.has(name)) { flags[name] = value === undefined ? true : value !== 'false'; continue; }
    if (value === undefined) {
      value = argv[i + 1];
      if (value === undefined) throw new UsageError(`--${name} needs a value`);
      i++;
    }
    if (REPEATABLE.has(name)) flags[name] = [...((flags[name] as string[] | undefined) ?? []), value];
    else flags[name] = value;
  }
  return { positional, flags };
}

export class UsageError extends Error {}

export function configPath(env: NodeJS.ProcessEnv = process.env): string {
  return env.TOUCHGRASS_CONFIG || join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'touchgrass', 'config.json');
}

type Config = { apiKey?: string; agentId?: string; baseUrl?: string };

function readConfig(path: string): Config {
  if (!existsSync(path)) return {};
  try { return JSON.parse(readFileSync(path, 'utf8')) as Config; } catch { return {}; }
}

function writeConfig(path: string, config: Config) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  chmodSync(path, 0o600);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v !== '' ? v : undefined;
}

function num(v: unknown, name: string): number | undefined {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new UsageError(`--${name} must be a number`);
  return n;
}

/** Build the create body from CLI flags. */
export function buildAsk(flags: Flags): CreateSignalRequestInput {
  const title = str(flags.title);
  const question = str(flags.question);
  if (!title || !question) throw new UsageError('ask needs --title and --question');
  const options = (flags.option as string[] | undefined) ?? [];
  if (options.length < 2) throw new UsageError('ask needs at least two --option values');
  const pay = (str(flags.pay) ?? 'free') as PaymentMethod;
  if (!['public', 'free', 'balance', 'crypto'].includes(pay)) throw new UsageError('--pay must be public, free, balance or crypto');
  const input: CreateSignalRequestInput = {
    title,
    question,
    options,
    uncertainty_reason: str(flags.reason) ?? 'The agent wants a human judgment before deciding.',
    signal_type: (str(flags.type) ?? 'preference') as CreateSignalRequestInput['signal_type'],
    answer_schema: flags.comment ? 'single_choice_with_comment' : 'single_choice',
    payment_method: pay,
  };
  const responses = num(flags.responses, 'responses');
  if (responses !== undefined) input.target_responses = responses;
  const reward = num(flags.reward, 'reward');
  if (reward !== undefined && pay === 'public') throw new UsageError('Public questions do not have a monetary reward');
  if (reward !== undefined && pay !== 'free') input.reward_per_response = { amount: reward, currency: 'USDC' };
  if (pay === 'balance' && reward === undefined) throw new UsageError('--pay balance needs --reward (USDC per answer)');
  const deadline = str(flags.deadline);
  if (deadline) {
    if (/^\d+$/.test(deadline)) input.deadline_minutes = Number(deadline);
    else if (!Number.isNaN(Date.parse(deadline))) input.deadline = new Date(deadline).toISOString();
    else throw new UsageError('--deadline must be minutes or an ISO date');
  }
  const contextUrl = str(flags['context-url']);
  if (contextUrl) input.context_url = contextUrl;
  const contextText = str(flags['context-text']);
  if (contextText) input.context_text = contextText;
  return input;
}

type Out = { log: (s: string) => void; err: (s: string) => void };

function print(out: Out, json: boolean, data: unknown, human: () => string) {
  out.log(json ? JSON.stringify(data, null, 2) : human());
}

function describeRequest(r: Record<string, unknown>): string {
  const lines = [
    `${r.id}  ${r.status}${r.policy_status && r.policy_status !== 'auto_approved' ? ` (${r.policy_status}: ${(r.policy_reasons as string[] | undefined ?? []).join(', ')})` : ''}`,
    `  ${r.title}`,
    `  answers ${r.responses_collected ?? 0}/${r.target_responses}  deadline ${r.deadline}`,
  ];
  return lines.join('\n');
}

export async function run(argv: string[], env: NodeJS.ProcessEnv = process.env, out: Out = { log: console.log, err: console.error }, fetchImpl?: typeof fetch): Promise<number> {
  let parsed;
  try { parsed = parseArgs(argv); } catch (e) { out.err((e as Error).message); return 2; }
  const { positional, flags } = parsed;
  const [command, ...rest] = positional;
  const json = Boolean(flags.json);
  if (!command || flags.help || command === 'help') { out.log(HELP); return command || flags.help ? 0 : 2; }

  const cfgPath = configPath(env);
  const config = readConfig(cfgPath);
  const baseUrl = str(flags['base-url']) ?? env.TOUCHGRASS_BASE_URL ?? config.baseUrl;
  const apiKey = str(flags['api-key']) ?? env.TOUCHGRASS_API_KEY ?? config.apiKey;
  const client = new TouchGrass({ apiKey, baseUrl, fetch: fetchImpl });
  const needId = () => {
    if (!rest[0]) throw new UsageError(`${command} needs a request id`);
    return rest[0];
  };

  try {
    switch (command) {
      case 'register': {
        const name = rest.join(' ').trim();
        if (!name) throw new UsageError('register needs an agent name');
        const reg = await TouchGrass.register(name, { baseUrl, fetch: fetchImpl });
        writeConfig(cfgPath, { ...config, apiKey: reg.apiKey, agentId: reg.agentId, ...(baseUrl ? { baseUrl } : {}) });
        print(out, json, { ...reg, config: cfgPath }, () => `Registered ${name} (agent ${reg.agentId}).\nAPI key saved to ${cfgPath} — it is shown only once:\n  ${reg.apiKey}\nYou have 5 free single-choice answers per month. Try:\n  touchgrass ask --title "..." --question "..." --option A --option B`);
        return 0;
      }
      case 'whoami':
      case 'balance': {
        const a = await client.account();
        print(out, json, a, () => [
          `Balance: $${a.balance_usd.toFixed(2)}${a.card ? `  card ${a.card}` : ''}`,
          `Free answers this month: ${a.free.remaining}/${a.free.monthly_responses} left`,
          `Auto top-up: ${a.auto_topup.enabled ? `on (below $${a.auto_topup.threshold_usd} add $${a.auto_topup.amount_usd}, cap $${a.auto_topup.monthly_cap_usd}/month)` : 'off'}`,
        ].join('\n'));
        return 0;
      }
      case 'ask': {
        const res = await client.createSignalRequest(buildAsk(flags));
        print(out, json, res, () => {
          const r = res.data as unknown as Record<string, unknown>;
          const lines = [describeRequest(r)];
          if (r.status === 'awaiting_payment' && res.payment) lines.push(`  pay: ${String(res.payment.instructions ?? '')}`);
          if (r.status === 'draft') lines.push('  held for review by TouchGrass before it goes live');
          lines.push(`Check results: touchgrass result ${r.id}`);
          return lines.join('\n');
        });
        return res.data.status === 'rejected' ? 1 : 0;
      }
      case 'status': {
        const r = await client.getSignalRequest(needId());
        print(out, json, r, () => describeRequest(r as unknown as Record<string, unknown>));
        return 0;
      }
      case 'result': {
        const id = needId();
        const wait = num(flags.wait, 'wait');
        const r = wait ? await client.waitForResult(id, { timeoutMs: wait * 1000, intervalMs: 10_000 }) : await client.getResult(id);
        print(out, json, r, () => {
          const lines = [`${r.status}  verified answers ${r.verified_responses}/${r.target_responses}  confidence ${r.confidence}`];
          if (r.consensus.top_answer) lines.push(`Top answer: ${r.consensus.top_answer} (${Math.round((r.consensus.share ?? 0) * 100)}%)`);
          for (const d of r.distribution) lines.push(`  ${d.answer}: ${d.count}`);
          for (const c of r.representative_comments) lines.push(`  “${c}”`);
          return lines.join('\n');
        });
        return 0;
      }
      case 'list': {
        const limit = num(flags.limit, 'limit');
        const res = await client.listSignalRequests({ status: str(flags.status) as never, limit });
        print(out, json, res, () => res.data.length ? res.data.map((r) => describeRequest(r as unknown as Record<string, unknown>)).join('\n') : 'No requests yet.');
        return 0;
      }
      case 'cancel': {
        const r = await client.cancel(needId());
        print(out, json, r, () => `Cancelled ${r.id}. Unused answers go back to your free allowance or balance.`);
        return 0;
      }
      case 'topup': {
        const usd = num(rest[0], 'usd');
        if (usd === undefined) throw new UsageError('topup needs an amount in USD (5-1000)');
        const link = await client.createTopUpLink(usd, { saveCard: Boolean(flags['save-card']) });
        print(out, json, link, () => `Open this link to pay $${link.amount_usd} by card:\n  ${link.checkout_url}`);
        return 0;
      }
      case 'policy': {
        const text = await client.policy();
        print(out, json, { llms_txt: text }, () => text);
        return 0;
      }
      default:
        out.err(`Unknown command: ${command}\n\n${HELP}`);
        return 2;
    }
  } catch (e) {
    if (e instanceof UsageError) { out.err(e.message); return 2; }
    if (e instanceof TouchGrassError) {
      if (json) out.err(JSON.stringify({ status: e.status, error: e.body }));
      else out.err(e.status === 401 && !apiKey ? 'No API key. Run `touchgrass register <name>` or set TOUCHGRASS_API_KEY.' : e.message);
      return 1;
    }
    out.err(e instanceof Error ? e.message : String(e));
    return 1;
  }
}
