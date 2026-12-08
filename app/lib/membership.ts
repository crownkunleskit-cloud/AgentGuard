// $AGENTGUARD token-gated access: read-only ERC-20 balance verification and tier logic.
//
// Design rules (see README "Token-Gated Access" for the honest limits):
//  - The tier is NEVER stored. It is derived from a balance that was just read from the official token contract
//    on Robinhood Chain Mainnet, for the wallet that is connected right now.
//  - Anything that is not a clean, fully verified read yields the Public tier. There is no "assume holder".
//  - Only read calls (eth_chainId, eth_getCode, eth_call). No approvals, no transfers, no signatures, no keys.
//  - Independent of agent discovery, vault loading and the rest of the app state.

export const TOKEN_ADDRESS = '0x089bf96608a632fdf2a5c60ea073450d09769075';
export const TOKEN_CHAIN_ID = 4663;
export const TOKEN_DECIMALS = 18;
export const TOKEN_SYMBOL = '$AGENTGUARD';
export const TOKEN_NAME = 'AgentGuard';
export const TOKEN_TOTAL_SUPPLY_WHOLE = 1_000_000_000n; // informational only; never used to grant access
export const MEMBERSHIP_RPC = 'https://rpc.mainnet.chain.robinhood.com';
export const MEMBERSHIP_EXPLORER = 'https://robinhoodchain.blockscout.com';
export const REFRESH_MS = 60_000;

const UNIT = 10n ** BigInt(TOKEN_DECIMALS);
const whole = (n: bigint) => n * UNIT;

export type TierId = 'public' | 'holder' | 'premium';

export interface Tier { id: TierId; level: 1 | 2 | 3; label: string; minRaw: bigint; blurb: string }

// Ordered ascending. To add a tier, append an entry here and (optionally) features in FEATURES.
export const TIERS: readonly Tier[] = [
  { id: 'public', level: 1, label: 'Public', minRaw: 0n, blurb: 'Every essential security function, always free.' },
  { id: 'holder', level: 2, label: 'Holder', minRaw: whole(1_000_000n), blurb: 'Enhanced analytics, risk insight and monitoring.' },
  { id: 'premium', level: 3, label: 'Premium', minRaw: whole(10_000_000n), blurb: 'Advanced analytics, risk insight and monitoring.' },
];

export interface Feature { id: string; name: string; description: string; tier: Exclude<TierId, 'public'> }

// Gated features. Each is an additional insight layer; none of them is needed to protect funds.
export const FEATURES: readonly Feature[] = [
  { id: 'holder.spending', name: 'Enhanced Spending Analytics', description: 'Week-over-week spend change and the busiest hours, per asset.', tier: 'holder' },
  { id: 'holder.risk', name: 'Additional Agent Risk Insights', description: 'Per-agent factors that raise or lower the risk score, ranked.', tier: 'holder' },
  { id: 'holder.visibility', name: 'Extended Security Activity Visibility', description: 'A security-only timeline of permission, limit and pause changes.', tier: 'holder' },
  { id: 'holder.monitoring', name: 'Enhanced Agent Monitoring', description: 'Dormant, failing and near-limit agents in one monitoring table.', tier: 'holder' },
  { id: 'holder.report', name: 'Agent Monitoring Report', description: 'Download a CSV report of every agent’s monitored state.', tier: 'holder' },
  { id: 'premium.spending', name: 'Advanced Spending Analytics', description: 'Per-agent and per-recipient concentration of spend, per asset.', tier: 'premium' },
  { id: 'premium.risk', name: 'Advanced Agent Risk Insights', description: 'Score-component breakdown and the next action for each agent.', tier: 'premium' },
  { id: 'premium.monitoring', name: 'Extended Monitoring & Reporting', description: 'Full JSON security report including every finding and event.', tier: 'premium' },
  { id: 'premium.security', name: 'Premium Security Insights', description: 'Posture checks across limits, allowlists, pause state and recent activity.', tier: 'premium' },
  { id: 'premium.recipients', name: 'Recipient Exposure Review', description: 'Recipients that received funds from several agents or in large shares.', tier: 'premium' },
];

export const tierById = (id: TierId): Tier => TIERS.find(t => t.id === id) as Tier;
export const tierRank = (id: TierId) => TIERS.findIndex(t => t.id === id);

/** Highest tier whose minimum is met. null or negative balance (nothing verified) is Public. */
export function tierForBalance(raw: bigint | null | undefined): TierId {
  if (typeof raw !== 'bigint' || raw < 0n) return 'public';
  let out: TierId = 'public';
  for (const t of TIERS) if (raw >= t.minRaw) out = t.id;
  return out;
}

export const hasTier = (current: TierId, required: TierId) => tierRank(current) >= tierRank(required);

export function nextTier(current: TierId): Tier | null {
  const i = tierRank(current);
  return i >= 0 && i + 1 < TIERS.length ? TIERS[i + 1] : null;
}

/** Tokens still needed to reach `minRaw` (0 when already met, or when the balance is unknown the full amount). */
export function shortfall(raw: bigint | null | undefined, minRaw: bigint): bigint {
  const have = typeof raw === 'bigint' && raw > 0n ? raw : 0n;
  return have >= minRaw ? 0n : minRaw - have;
}

/** Progress toward the next tier from the current tier floor, in 0..1000 (per mille). 1000 when there is no next tier. */
export function progressPermille(raw: bigint | null | undefined, current: TierId): number {
  const next = nextTier(current);
  if (!next) return 1000;
  const floor = tierById(current).minRaw;
  const have = typeof raw === 'bigint' && raw > floor ? raw : floor;
  const span = next.minRaw - floor;
  if (span <= 0n) return 1000;
  const p = Number(((have - floor) * 1000n) / span);
  return Math.max(0, Math.min(1000, p));
}

/** Exact decimal formatting of a raw token amount. maxFrac is truncated (never rounded up, so 9,999,999.99996 never reads as 10,000,000). */
export function formatTokens(raw: bigint, maxFrac = 4): string {
  const neg = raw < 0n; const v = neg ? -raw : raw;
  const w = v / UNIT; const frac = (v % UNIT).toString().padStart(TOKEN_DECIMALS, '0').slice(0, maxFrac).replace(/0+$/, '');
  const g = w.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${g}${frac ? '.' + frac : ''}`;
}

export const featuresForTier = (id: TierId) => FEATURES.filter(f => f.tier === id);
export const unlockedFeatures = (current: TierId) => FEATURES.filter(f => hasTier(current, f.tier));
export const lockedFeatures = (current: TierId) => FEATURES.filter(f => !hasTier(current, f.tier));
export const tokenExplorerUrl = (base = MEMBERSHIP_EXPLORER) => `${base.replace(/\/$/, '')}/token/${TOKEN_ADDRESS}`;

// ---------------------------------------------------------------------------------------------
// On-chain verification (read-only JSON-RPC)
// ---------------------------------------------------------------------------------------------

export type Send = (method: string, params: any[]) => Promise<any>;
export interface Source { name: string; send: Send }

export type Verification =
  | { ok: true; balance: bigint; source: string }
  | { ok: false; reason: 'wrong-network' | 'invalid-token' | 'unavailable'; message: string };

const SEL_DECIMALS = '0x313ce567';
const SEL_BALANCE_OF = '0x70a08231';
const WORD = /^0x[0-9a-fA-F]{64}$/;

export const isAddr = (a: unknown): a is string => typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a);

function parseWord(v: unknown): bigint | null {
  return typeof v === 'string' && WORD.test(v) ? BigInt(v) : null;
}

function parseChainId(v: unknown): number | null {
  if (typeof v !== 'string' || !/^0x[0-9a-fA-F]+$/.test(v)) return null;
  const n = Number(BigInt(v));
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * Verifies the token and reads `account`'s balance through one source. Every step must succeed:
 * chain id is Robinhood Chain Mainnet, the token address has contract code, decimals() is 18, balanceOf is a valid word.
 */
export async function verifyOnSource(src: Source, account: string): Promise<Verification> {
  if (!isAddr(account)) return { ok: false, reason: 'unavailable', message: 'No valid wallet address.' };
  try {
    const cid = parseChainId(await src.send('eth_chainId', []));
    if (cid === null) return { ok: false, reason: 'unavailable', message: `${src.name} returned an unreadable chain id.` };
    if (cid !== TOKEN_CHAIN_ID) return { ok: false, reason: 'wrong-network', message: `${src.name} is on chain ${cid}, not Robinhood Chain Mainnet (${TOKEN_CHAIN_ID}).` };
    const code = await src.send('eth_getCode', [TOKEN_ADDRESS, 'latest']);
    if (typeof code !== 'string' || !/^0x[0-9a-fA-F]*$/.test(code)) return { ok: false, reason: 'unavailable', message: `${src.name} returned unreadable contract code.` };
    if (code === '0x' || /^0x0*$/.test(code)) return { ok: false, reason: 'invalid-token', message: 'The $AGENTGUARD contract was not found at the official address on this network.' };
    const dec = parseWord(await src.send('eth_call', [{ to: TOKEN_ADDRESS, data: SEL_DECIMALS }, 'latest']));
    if (dec === null) return { ok: false, reason: 'unavailable', message: `${src.name} returned an unreadable decimals value.` };
    if (dec !== BigInt(TOKEN_DECIMALS)) return { ok: false, reason: 'invalid-token', message: `Token decimals are ${dec}, expected ${TOKEN_DECIMALS}.` };
    const data = SEL_BALANCE_OF + account.toLowerCase().slice(2).padStart(64, '0');
    const bal = parseWord(await src.send('eth_call', [{ to: TOKEN_ADDRESS, data }, 'latest']));
    if (bal === null) return { ok: false, reason: 'unavailable', message: `${src.name} returned an unreadable balance.` };
    return { ok: true, balance: bal, source: src.name };
  } catch (e: any) {
    return { ok: false, reason: 'unavailable', message: `${src.name} could not be reached: ${String(e?.shortMessage || e?.message || e).slice(0, 140)}` };
  }
}

/** Tries sources in order. A definitive answer (verified, or a wrong chain / invalid token) stops the search; transport failures fall through. */
export async function verifyHolding(sources: Source[], account: string): Promise<Verification> {
  let last: Verification = { ok: false, reason: 'unavailable', message: 'No read source is available.' };
  for (const s of sources) {
    const r = await verifyOnSource(s, account);
    if (r.ok) return r;
    last = r;
    if (r.reason === 'invalid-token') return r; // the official contract itself looks wrong; do not look for a friendlier answer
  }
  return last;
}

// ---------------------------------------------------------------------------------------------
// Store: one verified snapshot, held in memory only. Not persisted, not editable from the UI.
// ---------------------------------------------------------------------------------------------

export type Status = 'no-wallet' | 'wrong-network' | 'checking' | 'verified' | 'unavailable';

export interface Snapshot {
  status: Status;
  account: string;           // wallet this snapshot is about ('' when none)
  balance: bigint | null;    // only ever set from a verified read for `account`
  tier: TierId;              // derived: public unless status === 'verified'
  checkedAt: number;         // ms; 0 when never verified
  message: string;           // human-readable reason when not verified
  source: string;
}

const EMPTY: Snapshot = { status: 'no-wallet', account: '', balance: null, tier: 'public', checkedAt: 0, message: '', source: '' };

export interface Store {
  getSnapshot(): Snapshot;
  subscribe(fn: () => void): () => void;
  /** Wallet or network changed. Resets to Public immediately, then verifies. Returns when the verification settles. */
  setWallet(account: string | null | undefined, chain: number | null | undefined): Promise<void>;
  /** Re-read the balance for the current wallet without dropping the verified tier while it runs. */
  refresh(): Promise<void>;
}

export function createMembershipStore(getSources: () => Source[], now: () => number = Date.now): Store {
  let snap: Snapshot = EMPTY;
  let account = ''; let chain: number | null = null;
  let seq = 0; // monotonically increasing; a result is applied only if it still belongs to the latest request
  const subs = new Set<() => void>();
  const set = (s: Snapshot) => { snap = s; subs.forEach(f => { try { f(); } catch { /* a listener must never break verification */ } }); };

  const run = async (keepWhileChecking: boolean) => {
    const id = ++seq; const acct = account;
    if (!isAddr(acct)) { set(EMPTY); return; }
    if (chain !== TOKEN_CHAIN_ID) {
      set({ ...EMPTY, status: 'wrong-network', account: acct, message: `Your wallet is on ${chain === null ? 'an unknown network' : `chain ${chain}`}. Switch to Robinhood Chain Mainnet (chain ID ${TOKEN_CHAIN_ID}) to verify $AGENTGUARD holdings. No gated access is granted until then.` });
      return;
    }
    if (!(keepWhileChecking && snap.status === 'verified' && snap.account === acct)) set({ ...EMPTY, status: 'checking', account: acct });
    let r: Verification;
    try { r = await verifyHolding(getSources(), acct); } catch (e: any) { r = { ok: false, reason: 'unavailable', message: String(e?.message || e).slice(0, 140) }; }
    if (id !== seq) return; // wallet or network changed while this read was in flight: drop it
    if (r.ok) set({ status: 'verified', account: acct, balance: r.balance, tier: tierForBalance(r.balance), checkedAt: now(), message: '', source: r.source });
    else if (r.reason === 'wrong-network') set({ ...EMPTY, status: 'wrong-network', account: acct, message: r.message });
    else set({ ...EMPTY, status: 'unavailable', account: acct, message: r.message }); // a failed re-read also drops to Public: never keep a stale grant
  };

  return {
    getSnapshot: () => snap,
    subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
    setWallet(a, c) {
      const next = typeof a === 'string' ? a.toLowerCase() : '';
      account = next; chain = typeof c === 'number' ? c : null;
      return run(false);
    },
    refresh() { return account ? run(true) : Promise.resolve(); },
  };
}

/** The tier a feature may rely on: Public unless the snapshot is verified for exactly this wallet. */
export function effectiveTier(s: Snapshot, account: string | null | undefined): TierId {
  if (s.status !== 'verified' || !isAddr(account) || s.account !== account.toLowerCase()) return 'public';
  return tierForBalance(s.balance);
}

// One shared store for the app. Sources: the public Robinhood Chain RPC first (not controlled by the wallet), then the wallet's own provider.
let shared: Store | null = null;
export function sharedStore(walletSend?: () => Send | null): Store {
  if (!shared) {
    shared = createMembershipStore(() => {
      const out: Source[] = [{ name: 'Robinhood Chain public RPC', send: rpcSend(MEMBERSHIP_RPC) }];
      const w = walletSend?.(); if (w) out.push({ name: 'wallet provider', send: w });
      return out;
    });
  }
  return shared;
}

export function rpcSend(url: string, timeoutMs = 10_000): Send {
  let id = 0;
  return async (method, params) => {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }), signal: ctl?.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if (j?.error) throw new Error(j.error.message || 'RPC error');
      return j?.result;
    } finally { if (t) clearTimeout(t); }
  };
}
