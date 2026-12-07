/* AgentGuard presentation layer for the five checks the vault contract already runs.
   Labels, icons and the bolt meter only. Nothing here enforces, reads or changes anything. */

export const LOCKS = [
  { id: '01', name: 'Identity', rule: 'Registered agent', text: 'Only wallets you registered can ask the vault to send anything.' },
  { id: '02', name: 'Lockdown', rule: 'Not paused', text: 'Pause one agent or all of them. A paused agent sends nothing.' },
  { id: '03', name: 'Roster', rule: 'Approved recipient', text: 'Funds only go to addresses on your list.' },
  { id: '04', name: 'Ceiling', rule: 'Per-transaction limit', text: 'A limit on any single transfer.' },
  { id: '05', name: 'Budget', rule: 'Daily limit', text: 'A limit per UTC day: per agent for native coin, shared by all agents for each token.' },
] as const;

export const CREED = 'Agents act. Owners decide. Contracts enforce.';

const PATHS = [
  <><path d="M3 5h18v14H3z" /><path d="M7 9.5h3v3H7zM13.5 10H18M13.5 14H18M6.5 15.5H11" /></>,
  <><circle cx="12" cy="12" r="9" /><path d="M10 8.5v7M14 8.5v7" /></>,
  <><path d="M3 12h10M9 8l4 4-4 4" /><circle cx="18" cy="12" r="3" /></>,
  <><path d="M3 4h18M12 4v4M9 8h6v12H9z" /></>,
  <><path d="M4 4v5h5M4.5 9A8.5 8.5 0 1 1 3.5 13M12 8v5l3 2" /></>,
];

export function LockIcon({ n, size = 24 }: { n: number; size?: number }) {
  return (
    <svg className="lock-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true" focusable="false">
      {PATHS[n]}
    </svg>
  );
}

/* Five bars, checked left to right. failed = -1 means all five passed. */
export function BoltMeter({ failed = -1 }: { failed?: number }) {
  return (
    <span className="bolts" role="img" aria-label={failed < 0 ? 'Passed all five locks' : `Stopped at lock ${failed + 1}`}>
      {LOCKS.map((l, i) => <i key={l.id} className={failed < 0 || i < failed ? 'ok' : i === failed ? 'no' : ''} />)}
    </span>
  );
}
