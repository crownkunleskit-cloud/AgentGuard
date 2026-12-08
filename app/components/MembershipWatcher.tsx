'use client';

import { Component, useEffect, type ReactNode } from 'react';
import { REFRESH_MS, sharedStore, type Send } from '../lib/membership';

// Keeps the $AGENTGUARD verification current. It only READS (eth_chainId / eth_getCode / eth_call) and never touches
// agents, vaults or any other app state, so if it fails the app simply stays on the Public tier.
const walletSend = (): Send | null => {
  const eth = typeof window !== 'undefined' ? (window as any).ethereum : null;
  return eth?.request ? (method, params) => eth.request({ method, params }) : null;
};

class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

function Watch({ account, chain }: { account: string; chain: number }) {
  // Wallet or network changed: recompute immediately (the store drops to Public first, then verifies).
  useEffect(() => { void sharedStore(walletSend).setWallet(account, chain); }, [account, chain]);
  // Periodic refresh while the app is open and visible, and once when the tab becomes visible again.
  useEffect(() => {
    const tick = () => { if (typeof document === 'undefined' || document.visibilityState === 'visible') void sharedStore(walletSend).refresh(); };
    const t = setInterval(tick, REFRESH_MS);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, []);
  return null;
}

export default function MembershipWatcher(p: { account: string; chain: number }) {
  return <Quiet><Watch {...p} /></Quiet>;
}
