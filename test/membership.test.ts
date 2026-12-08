import assert from 'node:assert/strict';
import { FEATURES, TIERS, TOKEN_ADDRESS, TOKEN_CHAIN_ID, createMembershipStore, effectiveTier, featuresForTier, formatTokens, hasTier, lockedFeatures, nextTier, progressPermille, shortfall, tierForBalance, unlockedFeatures, verifyHolding, verifyOnSource, type Send, type Source } from '../app/lib/membership';

const E18 = 10n ** 18n;
const W1 = '0x' + 'a1'.repeat(20), W2 = '0x' + 'b2'.repeat(20);
const word = (n: bigint) => '0x' + n.toString(16).padStart(64, '0');
const HOLDER = 1_000_000n * E18, PREMIUM = 10_000_000n * E18;

interface Chain { chainId?: number; code?: string; decimals?: bigint | string; balances?: Record<string, bigint | 'bad'>; fail?: string; calls?: string[]; delay?: Record<string, number> }
// A fake JSON-RPC node that implements exactly the three read methods the verifier uses.
const node = (c: Chain = {}): Send => async (method, params) => {
  c.calls?.push(method);
  if (c.fail) throw new Error(c.fail);
  if (method === 'eth_chainId') return '0x' + (c.chainId ?? TOKEN_CHAIN_ID).toString(16);
  if (method === 'eth_getCode') { assert.equal(params[0], TOKEN_ADDRESS); return c.code ?? '0x6080604052'; }
  if (method === 'eth_call') {
    const { to, data } = params[0]; assert.equal(to, TOKEN_ADDRESS);
    if (data === '0x313ce567') return typeof c.decimals === 'string' ? c.decimals : word(c.decimals ?? 18n);
    if (data.startsWith('0x70a08231')) {
      const who = '0x' + data.slice(34); const b = c.balances?.[who] ?? 0n;
      const d = c.delay?.[who]; if (d) await new Promise(r => setTimeout(r, d));
      return b === 'bad' ? '0x1234' : word(b);
    }
  }
  throw new Error('unexpected ' + method);
};
const src = (c: Chain = {}, name = 'test rpc'): Source => ({ name, send: node(c) });

describe('Membership: tier thresholds', () => {
  it('Public below 1,000,000; Holder from exactly 1,000,000; Premium from exactly 10,000,000', () => {
    assert.equal(tierForBalance(0n), 'public');
    assert.equal(tierForBalance(HOLDER - 1n), 'public');
    assert.equal(tierForBalance(HOLDER), 'holder');
    assert.equal(tierForBalance(PREMIUM - 1n), 'holder');
    assert.equal(tierForBalance(PREMIUM), 'premium');
    assert.equal(tierForBalance(1_000_000_000n * E18), 'premium');
  });
  it('between thresholds: 5,000,000 is Holder, 9,999,999.999999999999999999 is Holder, 999,999.999999999999999999 is Public', () => {
    assert.equal(tierForBalance(5_000_000n * E18), 'holder');
    assert.equal(tierForBalance(PREMIUM - 1n), 'holder');
    assert.equal(tierForBalance(HOLDER - 1n), 'public');
  });
  it('an unknown or invalid balance is Public, never a grant', () => {
    assert.equal(tierForBalance(null), 'public');
    assert.equal(tierForBalance(undefined), 'public');
    assert.equal(tierForBalance(-5n), 'public');
    assert.equal(tierForBalance(Number.NaN as any), 'public');
    assert.equal(tierForBalance('99999999999999999999999999' as any), 'public');
  });
  it('tiers are ordered and hasTier compares correctly', () => {
    assert.deepEqual(TIERS.map(t => t.id), ['public', 'holder', 'premium']);
    assert.ok(hasTier('premium', 'holder')); assert.ok(hasTier('holder', 'holder')); assert.ok(!hasTier('public', 'holder')); assert.ok(!hasTier('holder', 'premium'));
    assert.equal(nextTier('public')?.id, 'holder'); assert.equal(nextTier('holder')?.id, 'premium'); assert.equal(nextTier('premium'), null);
  });
});

describe('Membership: amounts, shortfall, progress', () => {
  it('formats with 18 decimals, grouping, and truncates instead of rounding up', () => {
    assert.equal(formatTokens(0n), '0');
    assert.equal(formatTokens(HOLDER), '1,000,000');
    assert.equal(formatTokens(PREMIUM - 1n), '9,999,999.9999'); // never reads as 10,000,000
    assert.equal(formatTokens(E18 / 2n), '0.5');
    assert.equal(formatTokens(1234567n * E18 + E18 / 4n), '1,234,567.25');
  });
  it('shortfall is exact and zero once met', () => {
    assert.equal(shortfall(400_000n * E18, HOLDER), 600_000n * E18);
    assert.equal(shortfall(HOLDER, HOLDER), 0n);
    assert.equal(shortfall(HOLDER + 1n, HOLDER), 0n);
    assert.equal(shortfall(null, HOLDER), HOLDER);
  });
  it('progress runs from the current tier floor to the next tier', () => {
    assert.equal(progressPermille(0n, 'public'), 0);
    assert.equal(progressPermille(500_000n * E18, 'public'), 500);
    assert.equal(progressPermille(HOLDER, 'holder'), 0);
    assert.equal(progressPermille(5_500_000n * E18, 'holder'), 500);
    assert.equal(progressPermille(PREMIUM, 'premium'), 1000);
    assert.equal(progressPermille(null, 'public'), 0);
  });
});

describe('Membership: feature registry', () => {
  it('has five Holder and five Premium features with unique ids; none is a core security function', () => {
    assert.equal(featuresForTier('holder').length, 5); assert.equal(featuresForTier('premium').length, 5);
    assert.equal(new Set(FEATURES.map(f => f.id)).size, FEATURES.length);
    for (const f of FEATURES) assert.ok(!/pause|revoke|withdraw|transfer|recipient allowlist|permission/i.test(f.name), f.name);
  });
  it('unlocked and locked sets partition the registry and grow with the tier', () => {
    assert.equal(unlockedFeatures('public').length, 0); assert.equal(lockedFeatures('public').length, 10);
    assert.equal(unlockedFeatures('holder').length, 5); assert.equal(lockedFeatures('holder').length, 5);
    assert.equal(unlockedFeatures('premium').length, 10); assert.equal(lockedFeatures('premium').length, 0);
  });
});

describe('Membership: on-chain verification', () => {
  it('reads the real balanceOf for the wallet through ERC-20 calldata', async () => {
    const calls: string[] = [];
    const r = await verifyOnSource(src({ calls, balances: { [W1]: HOLDER } }), W1);
    assert.ok(r.ok && r.balance === HOLDER);
    assert.deepEqual(calls, ['eth_chainId', 'eth_getCode', 'eth_call', 'eth_call']);
  });
  it('wallet with no tokens verifies as a zero balance (Public)', async () => {
    const r = await verifyOnSource(src({ balances: {} }), W1);
    assert.ok(r.ok && r.balance === 0n && tierForBalance(r.balance) === 'public');
  });
  it('rejects a source on another chain, a missing contract, and wrong decimals', async () => {
    const a = await verifyOnSource(src({ chainId: 46630, balances: { [W1]: PREMIUM } }), W1);
    assert.ok(!a.ok && a.reason === 'wrong-network');
    const b = await verifyOnSource(src({ code: '0x', balances: { [W1]: PREMIUM } }), W1);
    assert.ok(!b.ok && b.reason === 'invalid-token');
    const c = await verifyOnSource(src({ decimals: 6n, balances: { [W1]: PREMIUM } }), W1);
    assert.ok(!c.ok && c.reason === 'invalid-token');
  });
  it('rejects malformed RPC answers instead of guessing', async () => {
    assert.ok(!(await verifyOnSource(src({ balances: { [W1]: 'bad' } }), W1)).ok);
    assert.ok(!(await verifyOnSource(src({ decimals: '0x12' }), W1)).ok);
    assert.ok(!(await verifyOnSource({ name: 'x', send: async () => undefined }, W1)).ok);
    assert.ok(!(await verifyOnSource({ name: 'x', send: async () => '0xzz' }, W1)).ok);
    assert.ok(!(await verifyOnSource(src(), 'not-an-address')).ok);
  });
  it('RPC failure is not a grant, and the next source is tried', async () => {
    const down = await verifyHolding([src({ fail: 'ECONNREFUSED' })], W1);
    assert.ok(!down.ok && down.reason === 'unavailable');
    const fb = await verifyHolding([src({ fail: 'timeout' }, 'primary'), src({ balances: { [W1]: PREMIUM } }, 'fallback')], W1);
    assert.ok(fb.ok && fb.balance === PREMIUM && fb.source === 'fallback');
  });
  it('an invalid token contract stops the search: a later source cannot paper over it', async () => {
    const r = await verifyHolding([src({ decimals: 6n }, 'primary'), src({ balances: { [W1]: PREMIUM } }, 'fallback')], W1);
    assert.ok(!r.ok && r.reason === 'invalid-token');
  });
});

describe('Membership: store (wallet, network, failure, refresh)', () => {
  it('starts Public with no wallet; connecting a holder wallet verifies the tier', async () => {
    const s = createMembershipStore(() => [src({ balances: { [W1]: HOLDER } })]);
    assert.equal(s.getSnapshot().status, 'no-wallet'); assert.equal(s.getSnapshot().tier, 'public');
    await s.setWallet(W1, TOKEN_CHAIN_ID);
    const x = s.getSnapshot(); assert.equal(x.status, 'verified'); assert.equal(x.tier, 'holder'); assert.equal(x.balance, HOLDER); assert.equal(x.account, W1);
  });
  it('wrong network: warns, reads nothing, grants nothing even if the token would qualify', async () => {
    const calls: string[] = [];
    const s = createMembershipStore(() => [src({ calls, balances: { [W1]: PREMIUM } })]);
    await s.setWallet(W1, 46630);
    const x = s.getSnapshot(); assert.equal(x.status, 'wrong-network'); assert.equal(x.tier, 'public'); assert.equal(x.balance, null); assert.match(x.message, /Robinhood Chain Mainnet/); assert.equal(calls.length, 0);
  });
  it('network switch away drops the tier at once; switching back re-verifies', async () => {
    const s = createMembershipStore(() => [src({ balances: { [W1]: PREMIUM } })]);
    await s.setWallet(W1, TOKEN_CHAIN_ID); assert.equal(s.getSnapshot().tier, 'premium');
    await s.setWallet(W1, 1); assert.equal(s.getSnapshot().tier, 'public');
    await s.setWallet(W1, TOKEN_CHAIN_ID); assert.equal(s.getSnapshot().tier, 'premium');
  });
  it('wallet switch recomputes for the new wallet and never keeps the old wallet’s tier', async () => {
    const s = createMembershipStore(() => [src({ balances: { [W1]: PREMIUM, [W2]: HOLDER - 1n } })]);
    await s.setWallet(W1, TOKEN_CHAIN_ID); assert.equal(s.getSnapshot().tier, 'premium');
    const p = s.setWallet(W2, TOKEN_CHAIN_ID);
    assert.equal(s.getSnapshot().tier, 'public'); assert.equal(s.getSnapshot().status, 'checking'); assert.equal(s.getSnapshot().account, W2); // immediately, before the read finishes
    await p; assert.equal(s.getSnapshot().tier, 'public'); assert.equal(s.getSnapshot().status, 'verified'); assert.equal(s.getSnapshot().balance, HOLDER - 1n);
  });
  it('a slow read for the previous wallet cannot overwrite the current wallet', async () => {
    const s = createMembershipStore(() => [src({ balances: { [W1]: PREMIUM, [W2]: 0n }, delay: { [W1]: 30 } })]);
    const slow = s.setWallet(W1, TOKEN_CHAIN_ID);
    await new Promise(r => setTimeout(r, 5));
    await s.setWallet(W2, TOKEN_CHAIN_ID);
    await slow;
    const x = s.getSnapshot(); assert.equal(x.account, W2); assert.equal(x.tier, 'public'); assert.equal(x.balance, 0n);
  });
  it('RPC failure: Public, with an explanation; a later success recovers', async () => {
    let down = true;
    const s = createMembershipStore(() => [src(down ? { fail: 'offline' } : { balances: { [W1]: HOLDER } })]);
    await s.setWallet(W1, TOKEN_CHAIN_ID);
    assert.equal(s.getSnapshot().status, 'unavailable'); assert.equal(s.getSnapshot().tier, 'public'); assert.equal(s.getSnapshot().balance, null); assert.match(s.getSnapshot().message, /offline/);
    down = false; await s.refresh();
    assert.equal(s.getSnapshot().tier, 'holder');
  });
  it('a failed periodic refresh revokes a previously verified tier (no stale grant)', async () => {
    let down = false;
    const s = createMembershipStore(() => [src(down ? { fail: 'offline' } : { balances: { [W1]: PREMIUM } })]);
    await s.setWallet(W1, TOKEN_CHAIN_ID); assert.equal(s.getSnapshot().tier, 'premium');
    down = true; await s.refresh();
    assert.equal(s.getSnapshot().tier, 'public'); assert.equal(s.getSnapshot().status, 'unavailable');
  });
  it('balance refresh picks up changes in both directions without flashing to checking', async () => {
    const bal: Record<string, bigint> = { [W1]: HOLDER };
    const s = createMembershipStore(() => [src({ balances: bal })]);
    await s.setWallet(W1, TOKEN_CHAIN_ID); assert.equal(s.getSnapshot().tier, 'holder');
    const seen: string[] = []; s.subscribe(() => seen.push(s.getSnapshot().status));
    bal[W1] = PREMIUM; await s.refresh(); assert.equal(s.getSnapshot().tier, 'premium');
    bal[W1] = HOLDER - 1n; await s.refresh(); assert.equal(s.getSnapshot().tier, 'public');
    assert.ok(!seen.includes('checking'));
  });
  it('disconnecting resets to Public / no-wallet; addresses are compared case-insensitively', async () => {
    const s = createMembershipStore(() => [src({ balances: { [W1]: HOLDER } })]);
    await s.setWallet(W1.toUpperCase().replace('0X', '0x'), TOKEN_CHAIN_ID); assert.equal(s.getSnapshot().tier, 'holder');
    await s.setWallet(null, null); assert.equal(s.getSnapshot().status, 'no-wallet'); assert.equal(s.getSnapshot().tier, 'public');
  });
  it('a throwing subscriber cannot break verification', async () => {
    const s = createMembershipStore(() => [src({ balances: { [W1]: HOLDER } })]);
    s.subscribe(() => { throw new Error('boom'); });
    await s.setWallet(W1, TOKEN_CHAIN_ID); assert.equal(s.getSnapshot().tier, 'holder');
  });
});

describe('Membership: effectiveTier (what features are allowed to rely on)', () => {
  it('grants only for a verified snapshot of exactly the connected wallet', async () => {
    const s = createMembershipStore(() => [src({ balances: { [W1]: PREMIUM } })]);
    await s.setWallet(W1, TOKEN_CHAIN_ID);
    assert.equal(effectiveTier(s.getSnapshot(), W1), 'premium');
    assert.equal(effectiveTier(s.getSnapshot(), W1.toUpperCase().replace('0X', '0x')), 'premium');
    assert.equal(effectiveTier(s.getSnapshot(), W2), 'public'); // snapshot belongs to another wallet
    assert.equal(effectiveTier(s.getSnapshot(), null), 'public');
  });
  it('a hand-built snapshot that is not verified grants nothing, even with a huge balance', () => {
    const forged = { status: 'unavailable' as const, account: W1, balance: PREMIUM * 100n, tier: 'premium' as const, checkedAt: 1, message: '', source: '' };
    assert.equal(effectiveTier(forged, W1), 'public');
    assert.equal(effectiveTier({ ...forged, status: 'checking' }, W1), 'public');
    assert.equal(effectiveTier({ ...forged, status: 'wrong-network' }, W1), 'public');
  });
  it('the stored `tier` field is ignored: access is recomputed from the verified balance', () => {
    const snap = { status: 'verified' as const, account: W1, balance: 5n, tier: 'premium' as const, checkedAt: 1, message: '', source: 'x' };
    assert.equal(effectiveTier(snap, W1), 'public');
  });
});
