// Holder and Premium insight logic. Pure functions over data the app already loads (log entries, health, risk, analytics).
// No new network reads, no invented values: anything that cannot be computed is reported as unavailable / unknown.
import type { LogEntry } from './activityLog';
import { INACTIVITY_DAYS, type AgentHealth } from './agentHealth';
import type { AgentRisk } from './agentRisk';
import type { AssetKey, SpendTx, Utilization } from './spendingAnalytics';

const DAY = 86400;
const low = (a?: string) => (a || '').toLowerCase();
const pm = (part: bigint, whole: bigint) => (whole > 0n ? Number((part * 1000n) / whole) / 10 : null); // percent with one decimal, null if undefined

/* ───────── HOLDER: Enhanced Spending Analytics ───────── */
export type TrendRow = { asset: AssetKey; last7: bigint; prior7: bigint; changePct: number | null; txLast7: number; txPrior7: number };
/** Last 7 days vs the 7 days before, per asset, successful transfers only. changePct is null when the prior window is zero. Undated rows are excluded and counted. */
export function spendingTrend(txs: SpendTx[], now: number): { rows: TrendRow[]; busiestHour: { hour: number; count: number } | null; undated: number } {
  const ok = txs.filter(t => t.status === 'Success' && t.amount !== null);
  const undated = ok.filter(t => !t.timestamp).length;
  const dated = ok.filter(t => t.timestamp > 0);
  const by = new Map<AssetKey, TrendRow>();
  for (const t of dated) {
    const age = now - t.timestamp; if (age < 0 || age >= 14 * DAY) continue;
    const r = by.get(t.asset) ?? { asset: t.asset, last7: 0n, prior7: 0n, changePct: null, txLast7: 0, txPrior7: 0 };
    if (age < 7 * DAY) { r.last7 += t.amount as bigint; r.txLast7++; } else { r.prior7 += t.amount as bigint; r.txPrior7++; }
    by.set(t.asset, r);
  }
  const rows = [...by.values()].map(r => ({ ...r, changePct: r.prior7 > 0n ? Number(((r.last7 - r.prior7) * 1000n) / r.prior7) / 10 : null })).sort((a, b) => b.txLast7 + b.txPrior7 - (a.txLast7 + a.txPrior7) || (a.asset < b.asset ? -1 : 1));
  const hours = new Array(24).fill(0); for (const t of dated) hours[new Date(t.timestamp * 1000).getUTCHours()]++;
  const max = Math.max(...hours);
  return { rows, busiestHour: max > 0 ? { hour: hours.indexOf(max), count: max } : null, undated };
}

/* ───────── HOLDER: Additional Agent Risk Insights ───────── */
export type RiskFactor = { agent: string; score: number | null; level: AgentRisk['level']; factors: { title: string; kind: string; points: number; count: number }[] };
export function riskFactors(risk: AgentRisk[]): RiskFactor[] {
  return risk.map(r => ({ agent: low(r.address), score: r.score, level: r.level, factors: [...r.findings].sort((a, b) => b.points - a.points || (a.title < b.title ? -1 : 1)).map(f => ({ title: f.title, kind: f.kind, points: f.points, count: f.count })) }))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (a.agent < b.agent ? -1 : 1));
}

/* ───────── HOLDER: Extended Security Activity Visibility ───────── */
export function securityTimeline(entries: LogEntry[], limit = 100): LogEntry[] {
  return entries.filter(e => e.categories.includes('security')).sort((a, b) => b.blockNumber - a.blockNumber || b.index - a.index).slice(0, limit);
}

/* ───────── HOLDER: Enhanced Agent Monitoring (+ report) ───────── */
export type MonitorRow = {
  agent: string; status: string; registration: string; authorization: string;
  lastActivityTs: number | null; lastActivityState: AgentHealth['lastActivityState'];
  dormant: boolean | null;            // null = unknown (no timestamp / history unavailable)
  failed: number | null; failedLowerBound: boolean;
  limitState: Utilization['state']; limitPct: number | null;
  flags: string[];
};
export function monitoringRows(health: AgentHealth[], util: Utilization[], now: number): MonitorRow[] {
  const u = new Map(util.map(x => [x.agent, x]));
  return health.map(h => {
    const a = low(h.address); const un = u.get(a); const ts = h.lastActivity?.timestamp || 0;
    const live = h.registration === 'Registered';
    const dormant = !live ? null : h.lastActivityState === 'observed' && ts > 0 ? now - ts >= INACTIVITY_DAYS * DAY : h.lastActivityState === 'none' ? true : null;
    const rv = h.failed.value === null || h.blocked.value === null ? null : h.failed.value + h.blocked.value; // failed + blocked-by-policy attempts are both reverted calls
    const flags: string[] = [];
    if (h.registration === 'Revoked') flags.push('Revoked');
    if (h.authorization === 'Paused by owner' || h.authorization === 'Blocked by emergency pause') flags.push(h.authorization);
    if (dormant) flags.push(`No activity for ${INACTIVITY_DAYS}+ days`);
    if ((rv ?? 0) > 0) flags.push('Has reverted attempts');
    if (un?.state === 'full') flags.push('Daily limit reached'); else if (un?.state === 'warn') flags.push('Near daily limit');
    return { agent: a, status: h.status, registration: h.registration, authorization: h.authorization, lastActivityTs: ts > 0 ? ts : null, lastActivityState: h.lastActivityState, dormant, failed: rv, failedLowerBound: h.failed.lowerBound || h.blocked.lowerBound, limitState: un?.state ?? 'unavailable', limitPct: un?.pct ?? null, flags };
  }).sort((a, b) => b.flags.length - a.flags.length || (a.agent < b.agent ? -1 : 1));
}

/** Spreadsheet formula injection guard: a cell that starts with = + - @ tab or CR is prefixed with an apostrophe. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function monitoringCsv(rows: MonitorRow[]): string {
  const head = ['agent', 'status', 'registration', 'authorization', 'last_activity_utc', 'last_activity_state', 'dormant', 'reverted_attempts', 'reverted_is_lower_bound', 'daily_limit_state', 'daily_limit_used_pct', 'flags'];
  const iso = (t: number | null) => (t ? new Date(t * 1000).toISOString() : '');
  const lines = rows.map(r => [r.agent, r.status, r.registration, r.authorization, iso(r.lastActivityTs), r.lastActivityState, r.dormant === null ? 'unknown' : r.dormant ? 'yes' : 'no', r.failed === null ? 'unavailable' : r.failed, r.failedLowerBound ? 'yes' : 'no', r.limitState, r.limitPct === null ? '' : r.limitPct, r.flags.join('; ')].map(csvCell).join(','));
  return [head.join(','), ...lines].join('\n');
}

/* ───────── PREMIUM: Advanced Spending Analytics ───────── */
export type Share = { key: string; amount: bigint; count: number; sharePct: number | null };
export type Concentration = { asset: AssetKey; total: bigint; count: number; byAgent: Share[]; byRecipient: Share[]; topAgentPct: number | null; topRecipientPct: number | null };
export function spendConcentration(txs: SpendTx[]): Concentration[] {
  const ok = txs.filter(t => t.status === 'Success' && t.amount !== null);
  const assets = new Map<AssetKey, SpendTx[]>(); for (const t of ok) assets.set(t.asset, [...(assets.get(t.asset) ?? []), t]);
  const rank = (m: Map<string, { amount: bigint; count: number }>, total: bigint): Share[] => [...m.entries()].map(([key, v]) => ({ key, amount: v.amount, count: v.count, sharePct: pm(v.amount, total) })).sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : a.key < b.key ? -1 : 1));
  return [...assets.entries()].map(([asset, list]) => {
    const total = list.reduce((s, t) => s + (t.amount as bigint), 0n);
    const ag = new Map<string, { amount: bigint; count: number }>(), rc = new Map<string, { amount: bigint; count: number }>();
    for (const t of list) {
      const a = ag.get(t.agent) ?? { amount: 0n, count: 0 }; a.amount += t.amount as bigint; a.count++; ag.set(t.agent, a);
      const rk = t.recipient ?? 'unknown'; const r = rc.get(rk) ?? { amount: 0n, count: 0 }; r.amount += t.amount as bigint; r.count++; rc.set(rk, r);
    }
    const byAgent = rank(ag, total), byRecipient = rank(rc, total);
    return { asset, total, count: list.length, byAgent, byRecipient, topAgentPct: byAgent[0]?.sharePct ?? null, topRecipientPct: byRecipient[0]?.sharePct ?? null };
  }).sort((a, b) => b.count - a.count || (a.asset < b.asset ? -1 : 1));
}

/* ───────── PREMIUM: Advanced Agent Risk Insights ───────── */
export type RiskBreakdown = { agent: string; score: number | null; level: AgentRisk['level']; confidence: AgentRisk['confidence']; confirmedPoints: number; behaviouralPoints: number; behaviouralRaw: number; notScored: string[]; checksNotPerformed: string[]; nextAction: string };
export function riskBreakdown(risk: AgentRisk[]): RiskBreakdown[] {
  return risk.map(r => ({
    agent: low(r.address), score: r.score, level: r.level, confidence: r.confidence, confirmedPoints: r.confirmedPoints, behaviouralPoints: r.behaviouralPoints, behaviouralRaw: r.behaviouralRaw, notScored: r.notScored, checksNotPerformed: r.checksNotPerformed,
    nextAction: r.recommendations[0] ?? (r.score === null ? 'Not enough data to score this agent yet. Review its recent activity manually.' : 'No action suggested by the current evidence.'),
  })).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (a.agent < b.agent ? -1 : 1));
}

/* ───────── PREMIUM: Premium Security Insights (posture checks) ───────── */
export type Check = { id: string; title: string; state: 'ok' | 'attention' | 'info' | 'unknown'; detail: string };
export type PostureInput = { health: AgentHealth[]; util: Utilization[]; risk: AgentRisk[]; globalPaused: boolean | null; permissions: { recipients: string[]; tokens: readonly unknown[] } | null; now: number };
export function postureChecks(i: PostureInput): Check[] {
  const live = i.health.filter(h => h.registration === 'Registered');
  const out: Check[] = [];
  out.push(i.globalPaused === null ? { id: 'pause', title: 'Emergency pause state', state: 'unknown', detail: 'The vault pause state could not be read right now.' }
    : i.globalPaused ? { id: 'pause', title: 'Emergency pause state', state: 'attention', detail: 'The vault is paused: every agent is blocked until you resume it.' }
    : { id: 'pause', title: 'Emergency pause state', state: 'ok', detail: 'The vault is not paused.' });
  const unreadable = i.health.filter(h => !h.live.ok).length;
  out.push(unreadable ? { id: 'live', title: 'Live agent state', state: 'unknown', detail: `${unreadable} agent${unreadable === 1 ? '' : 's'} could not be read live.` } : { id: 'live', title: 'Live agent state', state: 'ok', detail: 'Every agent was read live from the vault.' });
  const hi = i.risk.filter(r => r.level === 'High' || r.level === 'Critical');
  out.push(hi.length ? { id: 'risk', title: 'High-risk agents', state: 'attention', detail: `${hi.length} agent${hi.length === 1 ? ' is' : 's are'} rated High or Critical.` } : { id: 'risk', title: 'High-risk agents', state: i.risk.some(r => r.score === null) ? 'info' : 'ok', detail: i.risk.some(r => r.score === null) ? 'None rated High or Critical; some agents do not have enough data to score.' : 'No agent is rated High or Critical.' });
  const near = i.util.filter(u => u.state === 'warn' || u.state === 'full').length;
  out.push(near ? { id: 'limits', title: 'Daily limit headroom', state: 'attention', detail: `${near} agent${near === 1 ? ' is' : 's are'} at or near the daily native limit.` } : { id: 'limits', title: 'Daily limit headroom', state: i.util.some(u => u.state === 'unavailable') ? 'unknown' : 'ok', detail: i.util.some(u => u.state === 'unavailable') ? 'Some limits could not be read.' : 'No agent is near its daily native limit.' });
  const stale = live.filter(h => h.lastActivityState === 'none' || (h.lastActivity?.timestamp && i.now - h.lastActivity.timestamp >= INACTIVITY_DAYS * DAY)).length;
  out.push(stale ? { id: 'dormant', title: 'Dormant authorized agents', state: 'info', detail: `${stale} registered agent${stale === 1 ? ' has' : 's have'} been inactive for ${INACTIVITY_DAYS}+ days. Consider revoking agents you no longer use.` } : { id: 'dormant', title: 'Dormant authorized agents', state: 'ok', detail: 'No registered agent is dormant.' });
  out.push(!i.permissions ? { id: 'allow', title: 'Recipient and token allowlists', state: 'unknown', detail: 'Permissions could not be read right now.' }
    : i.permissions.recipients.length === 0 ? { id: 'allow', title: 'Recipient and token allowlists', state: 'info', detail: 'No approved recipients are set, so agents cannot send to anyone.' }
    : { id: 'allow', title: 'Recipient and token allowlists', state: 'ok', detail: `${i.permissions.recipients.length} approved recipient${i.permissions.recipients.length === 1 ? '' : 's'} and ${i.permissions.tokens.length} approved token${i.permissions.tokens.length === 1 ? '' : 's'}.` });
  return out;
}

/* ───────── PREMIUM: Recipient Exposure Review ───────── */
export type Exposure = { recipient: string; agents: string[]; count: number; reasons: string[] };
/** Recipients paid by 2+ agents, or holding >= `sharePct` percent of an asset's total spend (with at least `minTx` transfers in that asset). */
export function recipientExposure(txs: SpendTx[], sharePct = 50, minTx = 3): Exposure[] {
  const ok = txs.filter(t => t.status === 'Success' && t.amount !== null && t.recipient);
  const by = new Map<string, { agents: Set<string>; count: number; reasons: string[] }>();
  const touch = (r: string) => { const v = by.get(r) ?? { agents: new Set(), count: 0, reasons: [] }; by.set(r, v); return v; };
  for (const t of ok) { const v = touch(t.recipient as string); v.agents.add(t.agent); v.count++; }
  for (const [, v] of by) if (v.agents.size >= 2) v.reasons.push(`Paid by ${v.agents.size} different agents`);
  for (const c of spendConcentration(ok)) { if (c.count < minTx) continue; const top = c.byRecipient[0]; if (top && top.key !== 'unknown' && (top.sharePct ?? 0) >= sharePct) touch(top.key).reasons.push(`${top.sharePct}% of ${c.asset === 'native' ? 'native' : 'a token'} spend (${top.count} of ${c.count} transfers)`); }
  return [...by.entries()].filter(([, v]) => v.reasons.length).map(([recipient, v]) => ({ recipient, agents: [...v.agents].sort(), count: v.count, reasons: v.reasons })).sort((a, b) => b.reasons.length - a.reasons.length || b.count - a.count || (a.recipient < b.recipient ? -1 : 1));
}

/* ───────── PREMIUM: Extended Monitoring & Reporting (JSON) ───────── */
const jsonSafe = (_k: string, v: unknown) => (typeof v === 'bigint' ? v.toString() : v);
export function securityReportJson(i: { vault: string; chainId: number; now: number; monitor: MonitorRow[]; risk: AgentRisk[]; checks: Check[]; securityEvents: LogEntry[] }): string {
  return JSON.stringify({
    generatedAt: new Date(i.now * 1000).toISOString(), vault: i.vault, chainId: i.chainId, note: 'Read from on-chain events and live vault reads. Amounts are raw integer strings in the asset’s smallest unit.',
    monitoring: i.monitor, postureChecks: i.checks,
    risk: i.risk.map(r => ({ agent: r.address, score: r.score, level: r.level, confidence: r.confidence, confirmedPoints: r.confirmedPoints, behaviouralPoints: r.behaviouralPoints, findings: r.findings.map(f => ({ id: f.id, kind: f.kind, severity: f.severity, title: f.title, summary: f.summary, count: f.count, points: f.points, evidence: f.evidence })), notScored: r.notScored, checksNotPerformed: r.checksNotPerformed, recommendations: r.recommendations })),
    securityEvents: i.securityEvents.map(e => ({ type: e.type, timestamp: e.timestamp || null, block: e.blockNumber, agent: e.agent ?? null, recipient: e.recipient ?? null, token: e.token ?? null, amount: e.amount ?? null, status: e.status, hash: e.hash })),
  }, jsonSafe, 2);
}
