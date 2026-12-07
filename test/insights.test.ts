import assert from 'node:assert/strict';
import { buildEntries, type FailedTx, type ParsedLog } from '../app/lib/activityLog';
import { computeHealth, type LiveAgent } from '../app/lib/agentHealth';
import { computeRisk } from '../app/lib/agentRisk';
import { extractSpend, utilization } from '../app/lib/spendingAnalytics';
import { csvCell, monitoringCsv, monitoringRows, postureChecks, recipientExposure, riskBreakdown, riskFactors, securityReportJson, securityTimeline, spendConcentration, spendingTrend } from '../app/lib/insights';

// Insight logic runs on real buildEntries -> computeHealth -> computeRisk output.
const DAY = 86400, NOW = 1_800_000_000, E18 = 10n ** 18n;
const A = '0x' + 'a1'.repeat(20), B = '0x' + 'b2'.repeat(20), R1 = '0x' + 'd4'.repeat(20), R2 = '0x' + 'd5'.repeat(20), TOK = '0x' + 'e5'.repeat(20);
const fmt = { short: (a: string) => a.slice(0, 6), native: (n: bigint) => `${n} wei` };
let seq = 0, blk = 100;
const ev = (name: string, args: Record<string, any>, ago: number): ParsedLog => ({ name, args, blockNumber: (blk += 10), index: seq++ % 40, transactionHash: '0x' + (++seq).toString(16).padStart(64, '0'), timestamp: ago < 0 ? 0 : NOW - ago });
const reg = (agent: string, ago = 40 * DAY) => ev('AgentRegistered', { agent, maxNativePerTx: E18, maxNativePerDay: 10n * E18 }, ago);
const nat = (agent: string, amount: bigint, ago: number, to = R1) => ev('NativeTransferExecuted', { agent, recipient: to, amount }, ago);
const live = (o: Partial<Extract<LiveAgent, { ok: true }>> = {}): LiveAgent => ({ ok: true, registered: true, paused: false, maxNativePerTx: E18, maxNativePerDay: 10n * E18, dayStart: BigInt(Math.floor(NOW / DAY)), nativeSpentToday: 0n, ...o });

function build(logs: ParsedLog[], failed: FailedTx[] = [], liveMap = new Map<string, LiveAgent>([[A, live()], [B, live()]]), globalPaused: boolean | null = false) {
  const entries = buildEntries(logs, failed, fmt);
  const h = computeHealth({ entries, failedState: 'complete', live: liveMap, globalPaused, knownAgents: [...liveMap.keys()], now: NOW });
  const r = computeRisk(h.agents, entries, { now: NOW, failedState: 'complete', short: fmt.short, native: fmt.native });
  return { entries, health: h.agents, risk: r.agents, util: utilization(h.agents, NOW), txs: extractSpend(entries) };
}

describe('Insights: Holder features', () => {
  it('spending trend compares the last 7 days with the 7 before, per asset, and never mixes assets', () => {
    const { txs } = build([reg(A), nat(A, 10n, 2 * DAY), nat(A, 20n, 3 * DAY), nat(A, 10n, 9 * DAY), ev('TokenTransferExecuted', { agent: A, token: TOK, recipient: R1, amount: 5n }, 1 * DAY), nat(A, 999n, 20 * DAY)]);
    const t = spendingTrend(txs, NOW);
    const n = t.rows.find(r => r.asset === 'native')!; assert.equal(n.last7, 30n); assert.equal(n.prior7, 10n); assert.equal(n.changePct, 200); assert.equal(n.txLast7, 2); assert.equal(n.txPrior7, 1);
    const k = t.rows.find(r => r.asset === TOK)!; assert.equal(k.last7, 5n); assert.equal(k.changePct, null); // no prior window: not a percentage
    assert.equal(t.rows.length, 2);
  });
  it('busiest hour is a UTC hour taken from real timestamps; undated rows are counted, not guessed', () => {
    const { txs } = build([reg(A), nat(A, 1n, 2 * DAY), nat(A, 1n, 3 * DAY), nat(A, 1n, -1)]);
    const t = spendingTrend(txs, NOW); assert.equal(t.undated, 1); assert.equal(t.busiestHour?.count, 2); assert.equal(t.busiestHour?.hour, new Date((NOW - 2 * DAY) * 1000).getUTCHours());
    assert.equal(spendingTrend([], NOW).busiestHour, null);
  });
  it('reverted attempts never count as spend in the trend', () => {
    const failed: FailedTx[] = [{ hash: '0x' + 'f'.repeat(64), from: A, blockNumber: 9000, timestamp: NOW - DAY, fn: 'executeNative', recipient: R1, amount: 777n }];
    const { txs } = build([reg(A)], failed); assert.equal(spendingTrend(txs, NOW).rows.length, 0);
  });
  it('risk factors list each agent’s findings by points, highest-scored agent first', () => {
    const logs = [reg(A), reg(B), ev('RecipientPermissionChanged', { recipient: R2, allowed: true }, 1 * DAY), ev('GlobalPauseChanged', { paused: true }, 1 * DAY)];
    const { risk } = build(logs); const f = riskFactors(risk);
    assert.equal(f.length, 2); for (let i = 1; i < f.length; i++) assert.ok((f[i - 1].score ?? -1) >= (f[i].score ?? -1));
    for (const a of f) for (let i = 1; i < a.factors.length; i++) assert.ok(a.factors[i - 1].points >= a.factors[i].points);
  });
  it('security timeline keeps only security events, newest first', () => {
    const { entries } = build([reg(A), nat(A, 1n, 5 * DAY), ev('RecipientPermissionChanged', { recipient: R1, allowed: true }, 4 * DAY), ev('GlobalPauseChanged', { paused: true }, 2 * DAY)]);
    const t = securityTimeline(entries); assert.ok(t.length >= 2); assert.ok(t.every(e => e.categories.includes('security')));
    assert.ok(!t.some(e => e.type === 'Native transfer executed')); for (let i = 1; i < t.length; i++) assert.ok(t[i - 1].blockNumber >= t[i].blockNumber);
    assert.equal(securityTimeline(entries, 1).length, 1);
  });
  it('monitoring flags dormant, reverted, near-limit and revoked agents from real data', () => {
    const failed: FailedTx[] = [{ hash: '0x' + 'f'.repeat(64), from: B, blockNumber: 9000, timestamp: NOW - DAY, fn: 'executeNative', recipient: R1, amount: 1n }];
    const lm = new Map<string, LiveAgent>([[A, live({ nativeSpentToday: 9n * E18 })], [B, live()]]);
    const { health, util } = build([reg(A, 30 * DAY), reg(B, 30 * DAY), nat(A, 1n, 20 * DAY)], failed, lm);
    const rows = monitoringRows(health, util, NOW); const a = rows.find(r => r.agent === A)!, b = rows.find(r => r.agent === B)!;
    assert.equal(a.dormant, true); assert.ok(a.flags.some(f => /Near daily limit/.test(f))); assert.ok(b.flags.some(f => /reverted/.test(f)));
    assert.ok(rows[0].flags.length >= rows[rows.length - 1].flags.length);
  });
  it('an agent whose live read failed is not called dormant or limited: its flags stay honest', () => {
    const lm = new Map<string, LiveAgent>([[A, { ok: false, error: 'rpc' }]]);
    const { health, util } = build([reg(A)], [], lm); const r = monitoringRows(health, util, NOW)[0];
    assert.equal(r.limitState, 'unavailable'); assert.equal(r.limitPct, null); assert.ok(!r.flags.some(f => /limit/i.test(f)));
  });
  it('CSV report escapes quotes/commas and neutralises spreadsheet formulas', () => {
    assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`); assert.equal(csvCell('+1'), "'+1"); assert.equal(csvCell('a,b'), '"a,b"'); assert.equal(csvCell(null), ''); assert.equal(csvCell(5), '5');
    const { health, util } = build([reg(A)]); const csv = monitoringCsv(monitoringRows(health, util, NOW)); const lines = csv.split('\n');
    assert.equal(lines[0].split(',').length, 12); assert.ok(lines[1].startsWith(A));
  });
});

describe('Insights: Premium features', () => {
  it('concentration reports exact shares per asset by agent and by recipient', () => {
    const { txs } = build([reg(A), reg(B), nat(A, 60n, 1 * DAY, R1), nat(A, 20n, 2 * DAY, R2), nat(B, 20n, 3 * DAY, R2)]);
    const c = spendConcentration(txs)[0]; assert.equal(c.total, 100n); assert.equal(c.byAgent[0].key, A); assert.equal(c.byAgent[0].sharePct, 80); assert.equal(c.byRecipient[0].key, R1); assert.equal(c.topRecipientPct, 60);
    assert.equal(c.byRecipient.reduce((s, x) => s + x.amount, 0n), 100n);
  });
  it('concentration never mixes native and token amounts', () => {
    const { txs } = build([reg(A), nat(A, 10n, DAY), ev('TokenTransferExecuted', { agent: A, token: TOK, recipient: R1, amount: 1000n }, DAY)]);
    const c = spendConcentration(txs); assert.equal(c.length, 2); assert.deepEqual(c.map(x => x.total).sort(), [10n, 1000n]);
  });
  it('risk breakdown separates confirmed from behavioural points and gives a next action', () => {
    const { risk } = build([reg(A), ev('GlobalPauseChanged', { paused: true }, DAY)]); const b = riskBreakdown(risk);
    for (const r of b) { assert.ok(r.nextAction.length > 0); assert.equal(typeof r.confirmedPoints, 'number'); }
  });
  it('posture checks: pause on, near-limit and unreadable states are reported, never assumed fine', () => {
    const lm = new Map<string, LiveAgent>([[A, live({ nativeSpentToday: 10n * E18 })], [B, { ok: false, error: 'x' }]]);
    const { health, risk, util } = build([reg(A), reg(B), nat(A, 1n, DAY)], [], lm, true);
    const c = postureChecks({ health, util, risk, globalPaused: true, permissions: { recipients: [], tokens: [] }, now: NOW });
    const by = (id: string) => c.find(x => x.id === id)!;
    assert.equal(by('pause').state, 'attention'); assert.equal(by('limits').state, 'attention'); assert.equal(by('live').state, 'unknown'); assert.equal(by('allow').state, 'info');
    const u = postureChecks({ health, util, risk, globalPaused: null, permissions: null, now: NOW }); assert.equal(u.find(x => x.id === 'pause')!.state, 'unknown'); assert.equal(u.find(x => x.id === 'allow')!.state, 'unknown');
  });
  it('posture checks are all ok for a calm, fully readable vault', () => {
    const { health, risk, util } = build([reg(A, 40 * DAY), reg(B, 40 * DAY), nat(A, 1n, DAY), nat(B, 1n, DAY)]);
    const c = postureChecks({ health, util, risk, globalPaused: false, permissions: { recipients: [R1], tokens: [] }, now: NOW });
    assert.ok(c.every(x => x.state === 'ok' || x.state === 'info'), JSON.stringify(c));
    assert.equal(c.find(x => x.id === 'pause')!.state, 'ok');
  });
  it('recipient exposure flags shared recipients and dominant recipients, and nothing else', () => {
    const calm = build([reg(A), reg(B), nat(A, 10n, DAY, R1), nat(A, 10n, 2 * DAY, R2), nat(A, 10n, 3 * DAY, '0x' + 'd6'.repeat(20))]);
    assert.equal(recipientExposure(calm.txs).length, 0);
    const shared = build([reg(A), reg(B), nat(A, 10n, DAY, R1), nat(B, 10n, 2 * DAY, R1), nat(A, 10n, 3 * DAY, R2), nat(A, 10n, 4 * DAY, '0x' + 'd6'.repeat(20))]);
    const e = recipientExposure(shared.txs); assert.equal(e.length, 1); assert.equal(e[0].recipient, R1); assert.deepEqual(e[0].agents, [A, B].sort());
  });
  it('JSON report is valid, carries bigints as strings, and includes only data that exists', () => {
    const { entries, health, risk, util } = build([reg(A), nat(A, 5n * E18, DAY), ev('GlobalPauseChanged', { paused: true }, DAY)]);
    const monitor = monitoringRows(health, util, NOW); const checks = postureChecks({ health, util, risk, globalPaused: false, permissions: { recipients: [], tokens: [] }, now: NOW });
    const j = JSON.parse(securityReportJson({ vault: '0xvault', chainId: 4663, now: NOW, monitor, risk, checks, securityEvents: securityTimeline(entries) }));
    assert.equal(j.vault, '0xvault'); assert.equal(j.chainId, 4663); assert.equal(j.monitoring.length, 2); assert.ok(j.securityEvents.length >= 1); assert.equal(j.generatedAt, new Date(NOW * 1000).toISOString());
    assert.ok(j.securityEvents.every((e: any) => e.amount === null || typeof e.amount === 'string'));
  });
});
