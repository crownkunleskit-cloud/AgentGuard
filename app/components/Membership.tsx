'use client';

import { Component, useSyncExternalStore, type ReactNode } from 'react';
import { ExternalLink, Lock, RefreshCw, ShieldCheck, Check } from 'lucide-react';
import { FEATURES, TIERS, TOKEN_ADDRESS, TOKEN_CHAIN_ID, TOKEN_SYMBOL, effectiveTier, featuresForTier, formatTokens, hasTier, isAddr, nextTier, progressPermille, sharedStore, shortfall, tierById, tokenExplorerUrl, type Feature, type Send, type Snapshot, type TierId } from '../lib/membership';

const walletSend = (): Send | null => {
  const eth = typeof window !== 'undefined' ? (window as any).ethereum : null;
  return eth?.request ? (method, params) => eth.request({ method, params }) : null;
};

/** Live membership state. The tier is recomputed from the verified snapshot on every render; nothing here can be set from the UI. */
export function useMembership(account: string | null | undefined): { snap: Snapshot; tier: TierId; refresh: () => void } {
  const store = sharedStore(walletSend);
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  return { snap, tier: effectiveTier(snap, account), refresh: () => { void store.refresh(); } };
}

const verified = (s: Snapshot) => s.status === 'verified' && s.balance !== null;
const balanceText = (s: Snapshot) => (verified(s) ? `${formatTokens(s.balance as bigint)} ${TOKEN_SYMBOL}` : s.status === 'checking' ? 'Checking…' : 'Unavailable');
export const explorerLink = (explorerBase: string) => tokenExplorerUrl(explorerBase || undefined);

/** The locked-feature experience: what is needed, what the wallet holds, what is missing. No purchase, transfer or approval is ever requested. */
export function LockedNotice({ feature, snap, explorerBase }: { feature: Feature; snap: Snapshot; explorerBase: string }) {
  const t = tierById(feature.tier);
  const ok = verified(snap);
  return (
    <div className="mb-locked" role="note">
      <Lock size={18} aria-hidden="true" />
      <div>
        <b>{feature.name} <span className="mb-pill">{t.label}</span></b>
        <p>{feature.description}</p>
        <dl className="mb-facts">
          <div><dt>Minimum balance</dt><dd>{formatTokens(t.minRaw)} {TOKEN_SYMBOL}</dd></div>
          <div><dt>Your balance</dt><dd>{balanceText(snap)}</dd></div>
          {ok && <div><dt>Additional needed</dt><dd>{formatTokens(shortfall(snap.balance, t.minRaw))} {TOKEN_SYMBOL}</dd></div>}
        </dl>
        {!ok && snap.status !== 'checking' && snap.message && <p className="mb-warn">{snap.message}</p>}
        <a className="link" href={explorerLink(explorerBase)} target="_blank" rel="noreferrer">View the official {TOKEN_SYMBOL} contract <ExternalLink size={12} aria-hidden="true" /></a>
      </div>
    </div>
  );
}

/** Renders `children` only for a verified wallet at or above the feature's tier. The render function is not even called otherwise. */
export function Gate({ feature, tier, snap, explorerBase, children }: { feature: Feature; tier: TierId; snap: Snapshot; explorerBase: string; children: () => ReactNode }) {
  if (hasTier(tier, feature.tier)) return <section className="panel mb-feature"><div className="panel-head"><div><h3>{feature.name} <span className="mb-pill mb-pill-on">{tierById(feature.tier).label}</span></h3><p>{feature.description}</p></div></div>{children()}</section>;
  return <section className="panel mb-feature"><LockedNotice feature={feature} snap={snap} explorerBase={explorerBase} /></section>;
}

class MembershipBoundary extends Component<{ children: ReactNode }, { failed: string }> {
  state = { failed: '' };
  static getDerivedStateFromError(e: unknown) { return { failed: String((e as any)?.message || e).slice(0, 160) }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="panel"><div className="panel-head"><div><h3>{TOKEN_SYMBOL} Membership</h3></div></div><p className="empty">Membership could not be displayed ({this.state.failed}). You are on the Public tier, and every core security feature works as normal. <button className="link" onClick={() => this.setState({ failed: '' })}>Try again</button></p></section>;
  }
}

function MembershipView({ account, chain, explorerBase }: { account: string; chain: number; explorerBase: string }) {
  const { snap, tier, refresh } = useMembership(account);
  const cur = tierById(tier); const next = nextTier(tier); const ok = verified(snap);
  const pm = progressPermille(snap.balance, tier);
  const wrong = chain !== TOKEN_CHAIN_ID;
  return (
    <>
      <section className="panel">
        <div className="panel-head"><div><h3>{TOKEN_SYMBOL} Membership</h3><p>Holder benefits are extra insight layers. Every essential security function stays free for everyone.</p></div>
          <button className="btn" onClick={refresh} disabled={wrong || snap.status === 'checking'}><RefreshCw size={14} aria-hidden="true" /> {snap.status === 'checking' ? 'Checking…' : 'Re-check balance'}</button></div>
        <div className="mb-hero" data-tier={tier}>
          <div><small>Current level</small><b>Level {cur.level} · {cur.label}</b><em>{cur.blurb}</em></div>
          <div><small>Wallet</small><b className="mono">{isAddr(account) ? `${account.slice(0, 8)}…${account.slice(-6)}` : 'Not connected'}</b><em>{wrong ? `On chain ${chain}` : 'Robinhood Chain Mainnet'}</em></div>
          <div><small>{TOKEN_SYMBOL} balance</small><b>{balanceText(snap)}</b><em>{ok ? `Read on-chain${snap.checkedAt ? ` · ${new Date(snap.checkedAt).toLocaleTimeString()}` : ''}` : 'Not verified'}</em></div>
        </div>
        {snap.status === 'wrong-network' && <p className="mb-warn" role="alert">{snap.message}</p>}
        {snap.status === 'unavailable' && <p className="mb-warn" role="alert">{TOKEN_SYMBOL} holdings could not be verified right now ({snap.message}). You are on the Public tier until verification succeeds. Nothing else is affected.</p>}
        {next && (
          <div className="mb-next">
            <div className="mb-next-top"><span>Next level: <b>{next.label}</b> at {formatTokens(next.minRaw)} {TOKEN_SYMBOL}</span><span>{ok ? `${formatTokens(shortfall(snap.balance, next.minRaw))} more needed` : 'Verify your wallet to see progress'}</span></div>
            <div className="mb-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={ok ? pm / 10 : 0}><i style={{ width: `${ok ? pm / 10 : 0}%` }} /></div>
          </div>
        )}
        {!next && ok && <p className="mb-ok"><ShieldCheck size={14} aria-hidden="true" /> You are at the highest level. Every benefit below is unlocked.</p>}
        <p className="mb-fine">The balance is read directly from the official {TOKEN_SYMBOL} contract (<span className="mono">{TOKEN_ADDRESS.slice(0, 8)}…{TOKEN_ADDRESS.slice(-6)}</span>) on Robinhood Chain Mainnet and re-checked when your wallet or network changes and every minute while this page is open. <span className="nowrap">AgentGuard</span> never asks you to approve, transfer or buy anything. <a className="link" href={explorerLink(explorerBase)} target="_blank" rel="noreferrer">View the contract <ExternalLink size={12} aria-hidden="true" /></a></p>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>What each level includes</h3></div></div>
        <div className="mb-tiers">
          {TIERS.map(t => {
            const on = hasTier(tier, t.id); const fs = featuresForTier(t.id);
            return (
              <div key={t.id} className="mb-tier" data-on={on ? '1' : '0'} data-current={t.id === tier ? '1' : '0'}>
                <h4>{on ? <Check size={15} aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />} Level {t.level} · {t.label}{t.id === tier ? <span className="mb-pill mb-pill-on">Current</span> : null}</h4>
                <small>{t.minRaw === 0n ? 'No token required' : `${formatTokens(t.minRaw)}+ ${TOKEN_SYMBOL}`}</small>
                {t.id === 'public'
                  ? <ul><li>Wallet connection, vault, agents, permissions, recipients and limits</li><li>Native and ERC-20 transfers</li><li>Emergency Pause and revocation</li><li>Core transaction security, Health, Risk, Profiles, Alerts, Spending Analytics and logs</li></ul>
                  : <ul>{t.id === 'premium' && <li>Everything in Holder</li>}{fs.map(f => <li key={f.id}>{f.name}</li>)}</ul>}
                {!on && t.minRaw > 0n && <small className="mb-need">{ok ? `${formatTokens(shortfall(snap.balance, t.minRaw))} more ${TOKEN_SYMBOL} needed` : `Requires ${formatTokens(t.minRaw)} ${TOKEN_SYMBOL}`}</small>}
              </div>
            );
          })}
        </div>
        <p className="mb-fine">{FEATURES.length} extra insight features are available at Holder and Premium. They open on the <b>Holder Insights</b> page.</p>
      </section>
    </>
  );
}

export default function MembershipSection(p: { account: string; chain: number; explorerBase: string }) {
  return <MembershipBoundary><MembershipView {...p} /></MembershipBoundary>;
}
