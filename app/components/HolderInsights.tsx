'use client';

import { Component, useMemo, type ReactNode } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { computeHealth, type FailedDataState, type LiveAgent } from '../lib/agentHealth';
import { computeRisk } from '../lib/agentRisk';
import { extractSpend, formatAsset, utilization, type AssetKey } from '../lib/spendingAnalytics';
import { monitoringCsv, monitoringRows, postureChecks, recipientExposure, riskBreakdown, riskFactors, securityReportJson, securityTimeline, spendConcentration, spendingTrend } from '../lib/insights';
import type { LogEntry } from '../lib/activityLog';
import type { HealthPermissions } from './AgentHealth';

type SectionProps = {
  loading: boolean; wrongChain: boolean; chain: number; chainId: number; vault: string;
  live: { live: Map<string, LiveAgent>; globalPaused: boolean | null; permissions?: HealthPermissions | null; checkedAt: number } | null;
  entries: LogEntry[] | null; failedState: FailedDataState; knownAgents: string[];
  refreshing: boolean; onRefresh: () => void;
  short: (s: string) => string; nativeSymbol: string;
};

const FEATURES = {
  spendingTrend: ['Enhanced Spending Analytics', 'Week-over-week spend change and the busiest hours, per asset.'],
  riskFactors: ['Additional Agent Risk Insights', 'Per-agent factors that raise or lower the risk score, ranked.'],
  visibility: ['Extended Security Activity Visibility', 'A security-only timeline of permission, limit and pause changes.'],
  monitoring: ['Enhanced Agent Monitoring', 'Dormant, failing and near-limit agents in one monitoring table.'],
  csvReport: ['Agent Monitoring Report', 'Download a CSV report of every agent’s monitored state.'],
  concentration: ['Advanced Spending Analytics', 'Per-agent and per-recipient concentration of spend, per asset.'],
  riskBreakdown: ['Advanced Agent Risk Insights', 'Score-component breakdown and the next action for each agent.'],
  jsonReport: ['Extended Monitoring & Reporting', 'Full JSON security report including every finding and event.'],
  posture: ['Security Posture Checks', 'Posture checks across limits, allowlists, pause state and recent activity.'],
  recipients: ['Recipient Exposure Review', 'Recipients that received funds from several agents or in large shares.'],
} as const;
const when = (ts: number | null) => (ts ? new Date(ts * 1000).toLocaleString() : 'Time unavailable');
const dl = (name: string, text: string, mime: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};

class Boundary extends Component<{ children: ReactNode; onRetry: () => void }, { failed: string }> {
  state = { failed: '' };
  static getDerivedStateFromError(e: unknown) { return { failed: String((e as any)?.message || e).slice(0, 160) }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="panel"><div className="panel-head"><div><h3>Advanced Insights</h3></div></div><p className="empty">Advanced Insights could not be displayed ({this.state.failed}). Your agents, vault and every other page are not affected. <button className="link" onClick={() => { this.setState({ failed: '' }); this.props.onRetry(); }}>Retry</button></p></section>;
  }
}

function Insights(s: SectionProps) {
  const now = s.live?.checkedAt || Math.floor(Date.now() / 1000);
  const n = (raw: bigint, asset: AssetKey) => asset === 'native' ? formatAsset(raw, 'native', s.nativeSymbol) : `${raw.toString()} raw units`;
  const assetName = (a: AssetKey) => a === 'native' ? s.nativeSymbol : `token ${s.short(a)}`;

  const base = useMemo(() => {
    if (!s.live || !s.entries || s.wrongChain || s.loading) return null;
    const health = computeHealth({ entries: s.entries, failedState: s.failedState, live: s.live.live, globalPaused: s.live.globalPaused, knownAgents: s.knownAgents, now });
    const risk = computeRisk(health.agents, s.entries, { now, failedState: s.failedState, short: s.short, native: (v: bigint) => formatAsset(v, 'native', s.nativeSymbol) });
    const util = utilization(health.agents, now); const txs = extractSpend(s.entries);
    const monitor = monitoringRows(health.agents, util, now);
    const checks = postureChecks({ health: health.agents, util, risk: risk.agents, globalPaused: s.live.globalPaused, permissions: s.live.permissions ?? null, now });
    return { health: health.agents, risk: risk.agents, util, txs, monitor, checks, entries: s.entries };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.live, s.entries, s.failedState, s.wrongChain, s.loading, s.knownAgents.join(',')]);

  const g = (id: keyof typeof FEATURES, body: (b: NonNullable<typeof base>) => ReactNode) => (
    <section key={id} className="panel mb-feature">
      <div className="panel-head"><div><h3>{FEATURES[id][0]}</h3><p>{FEATURES[id][1]}</p></div></div>
      {base ? body(base) : <p className="empty">{s.wrongChain ? `Your wallet is on chain ${s.chain}; switch to chain ${s.chainId} to load vault data.` : 'Loading your vault data…'}</p>}
    </section>
  );

  const head = (
    <section className="panel">
      <div className="panel-head"><div><h3>Advanced Insights</h3><p>Extra insight layers built from your vault’s real on-chain data.</p></div>
        <button className="btn" onClick={s.onRefresh} disabled={s.refreshing}><RefreshCw size={14} aria-hidden="true" /> {s.refreshing ? 'Refreshing…' : 'Refresh data'}</button></div>
    </section>
  );

  return (
    <>
      {head}
      {g('spendingTrend', b => { const t = spendingTrend(b.txs, now); return t.rows.length === 0 ? <p className="empty">No dated successful transfers in the last 14 days.</p> : (
        <div className="sa-scroll"><table className="sa-table"><thead><tr><th>Asset</th><th>Last 7 days</th><th>Previous 7 days</th><th>Change</th></tr></thead><tbody>
          {t.rows.map(r => <tr key={r.asset}><td>{assetName(r.asset)}</td><td className="num">{n(r.last7, r.asset)} <small>({r.txLast7} tx)</small></td><td className="num">{n(r.prior7, r.asset)} <small>({r.txPrior7} tx)</small></td><td className="num">{r.changePct === null ? 'No prior spend' : `${r.changePct > 0 ? '+' : ''}${r.changePct}%`}</td></tr>)}
        </tbody></table>{t.busiestHour && <p className="mb-fine">Busiest hour (UTC): {String(t.busiestHour.hour).padStart(2, '0')}:00 with {t.busiestHour.count} transfers.{t.undated ? ` ${t.undated} transfer(s) without a timestamp are excluded.` : ''}</p>}</div>); })}
      {g('riskFactors', b => <ul className="mb-list">{riskFactors(b.risk).map(r => <li key={r.agent}><b className="mono">{s.short(r.agent)}</b> · {r.level}{r.score === null ? '' : ` (${r.score}/100)`}{r.factors.length === 0 ? <small> No risk factors detected.</small> : <ol>{r.factors.map((f, i) => <li key={i}>{f.title} <small>· {f.kind} · {f.points} pts · {f.count} event(s)</small></li>)}</ol>}</li>)}{b.risk.length === 0 && <li className="empty">No agents to analyse.</li>}</ul>)}
      {g('visibility', b => { const t = securityTimeline(b.entries, 50); return t.length === 0 ? <p className="empty">No security events recorded.</p> : <ul className="mb-list">{t.map(e => <li key={e.key}><b>{e.type}</b> <small>· {when(e.timestamp || null)}</small><br /><small>{e.description}</small></li>)}</ul>; })}
      {g('monitoring', b => <MonitorTable rows={b.monitor} short={s.short} />)}
      {g('csvReport', b => <div><p className="mb-fine">One row per agent. Includes status, last activity, reverted attempts and limit usage as read from your vault.</p><button className="btn" onClick={() => dl(`AgentGuard-agents-${new Date(now * 1000).toISOString().slice(0, 10)}.csv`, monitoringCsv(b.monitor), 'text/csv;charset=utf-8')}><Download size={14} aria-hidden="true" /> Download CSV</button></div>)}

      {g('concentration', b => { const c = spendConcentration(b.txs); return c.length === 0 ? <p className="empty">No successful transfers to analyse.</p> : <>{c.map(a => <div key={a.asset} className="mb-conc"><h4>{assetName(a.asset)} <small>· {a.count} transfers · total {n(a.total, a.asset)}</small></h4><div className="sa-scroll"><table className="sa-table"><thead><tr><th>Agent</th><th>Spend</th><th>Share</th></tr></thead><tbody>{a.byAgent.slice(0, 5).map(r => <tr key={r.key}><td className="mono">{s.short(r.key)}</td><td className="num">{n(r.amount, a.asset)}</td><td className="num">{r.sharePct === null ? '—' : `${r.sharePct}%`}</td></tr>)}</tbody></table><table className="sa-table"><thead><tr><th>Recipient</th><th>Spend</th><th>Share</th></tr></thead><tbody>{a.byRecipient.slice(0, 5).map(r => <tr key={r.key}><td className="mono">{r.key === 'unknown' ? 'Unknown' : s.short(r.key)}</td><td className="num">{n(r.amount, a.asset)}</td><td className="num">{r.sharePct === null ? '—' : `${r.sharePct}%`}</td></tr>)}</tbody></table></div></div>)}</>; })}
      {g('riskBreakdown', b => <div className="sa-scroll"><table className="sa-table"><thead><tr><th>Agent</th><th>Score</th><th>Confirmed pts</th><th>Behavioural pts</th><th>Confidence</th><th>Suggested next step</th></tr></thead><tbody>{riskBreakdown(b.risk).map(r => <tr key={r.agent}><td className="mono">{s.short(r.agent)}</td><td className="num">{r.score === null ? 'Not scored' : `${r.score} · ${r.level}`}</td><td className="num">{r.confirmedPoints}</td><td className="num">{r.behaviouralPoints}{r.behaviouralRaw !== r.behaviouralPoints ? <small> (raw {r.behaviouralRaw})</small> : null}</td><td>{r.confidence}</td><td>{r.nextAction}{r.checksNotPerformed.length ? <small><br />Not checked: {r.checksNotPerformed.join('; ')}</small> : null}</td></tr>)}</tbody></table></div>)}
      {g('jsonReport', b => <div><p className="mb-fine">A full JSON security report: agent monitoring, posture checks, every risk finding with evidence, and security events. Amounts are raw integer strings.</p><button className="btn" onClick={() => dl(`AgentGuard-security-report-${new Date(now * 1000).toISOString().slice(0, 10)}.json`, securityReportJson({ vault: s.vault, chainId: s.chainId, now, monitor: b.monitor, risk: b.risk, checks: b.checks, securityEvents: securityTimeline(b.entries, 500) }), 'application/json')}><Download size={14} aria-hidden="true" /> Download JSON report</button></div>)}
      {g('posture', b => <ul className="mb-list">{b.checks.map(c => <li key={c.id} data-state={c.state}><b>{c.title}</b> <span className={`mb-pill mb-st-${c.state}`}>{c.state === 'ok' ? 'OK' : c.state === 'attention' ? 'Needs attention' : c.state === 'info' ? 'Note' : 'Unknown'}</span><br /><small>{c.detail}</small></li>)}</ul>)}
      {g('recipients', b => { const e = recipientExposure(b.txs); return e.length === 0 ? <p className="empty">No recipient is shared between agents or dominates spending.</p> : <ul className="mb-list">{e.map(x => <li key={x.recipient}><b className="mono">{s.short(x.recipient)}</b> <small>· {x.count} transfers · {x.agents.length} agent(s)</small><ul>{x.reasons.map((r, i) => <li key={i}><small>{r}</small></li>)}</ul></li>)}</ul>; })}
    </>
  );
}

function MonitorTable({ rows, short }: { rows: ReturnType<typeof monitoringRows>; short: (s: string) => string }) {
  if (!rows.length) return <p className="empty">No agents to monitor.</p>;
  return <div className="sa-scroll"><table className="sa-table"><thead><tr><th>Agent</th><th>Status</th><th>Last activity</th><th>Reverted</th><th>Daily limit</th><th>Flags</th></tr></thead><tbody>{rows.map(r => <tr key={r.agent}><td className="mono">{short(r.agent)}</td><td>{r.status}</td><td>{r.lastActivityState === 'unavailable' ? 'Unavailable' : r.lastActivityState === 'none' ? 'None observed' : when(r.lastActivityTs)}</td><td className="num">{r.failed === null ? 'Unavailable' : `${r.failed}${r.failedLowerBound ? '+' : ''}`}</td><td className="num">{r.limitState === 'unavailable' ? 'Unavailable' : r.limitState === 'revoked' ? 'Revoked' : r.limitPct === null ? 'No limit' : `${r.limitPct}%`}</td><td>{r.flags.length ? r.flags.join(' · ') : 'None'}</td></tr>)}</tbody></table></div>;
}

export default function HolderInsightsSection(s: SectionProps) {
  return <Boundary onRetry={s.onRefresh}><Insights {...s} /></Boundary>;
}
