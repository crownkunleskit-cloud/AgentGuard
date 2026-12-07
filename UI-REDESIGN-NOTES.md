# AgentGuard UI redesign (A-GUARD visual direction)

## UI changes
- Palette from the reference: Vault black, Bone text, Panel surfaces, Lock Amber accent; green/red for states only. No gradients or glow.
- Geist / Geist Mono typography. Unbounded is kept only for the original "AgentGuard" wordmark.
- Sidebar grouped into Control / Monitoring / Account. On tablet and mobile it is a Menu drawer.
- Overview: new five-lock summary (read-only, each tile opens the existing page) and the creed.
- Create-vault screen: five-lock list replaces the orbit animation.
- Landing: "Professional Agentic Firewall" hero, creed, lock icons, bolt meters in the simulator, flatter ring animation.
- Guilloche background removed.
- Executed transfers in "Recent on-chain activity" show a 5/5 bolt meter.
- Lock wording states that token daily budgets are shared by all agents (as the contract does).
- Fixed two layout defects: wrapped transaction hashes in Activity, run-together metadata in Security Alerts.
- (Superseded by the rebrand below.) The first redesign pass kept the old ring mark.

## Files
- Modified: app/page.tsx, app/globals.css, app/layout.tsx, app/components/Landing.tsx, app/components/Rings.tsx
- Added: app/components/Locks.tsx, UI-REDESIGN-NOTES.md
- Removed: app/components/Guilloche.tsx

## Logic
No contract, ABI, address, config, wallet, transaction, discovery, gating, library or test file logic changed.
The only new app state is menuOpen (small-screen menu).

## Test results
- npm run build: NOT RUN (dependencies not installed, package downloads disabled).
- TypeScript type check: NOT RUN (React type packages unavailable).
- Contract tests (test/AgentGuard.test.ts, Hardhat): NOT RUN. Contracts unchanged.
- Other 7 test files: 141/141 pass, original and redesign (bundled with esbuild, run with node:test).
- Browser run with a SIMULATED wallet/chain and placeholder icons, original vs redesign: same 13 write calls
  with the same arguments (create vault, register, recipient, token policy, fund, withdraw, limits, pause,
  global pause, revoke); agents visible after reload + reconnect; no page errors; no horizontal overflow
  at 1440, 1024, 820, 390 px.

## Before you deploy
1. npm ci && npm run build && npm run contracts:test
2. On testnet with a real wallet: connect, switch account/network, create or select a vault, register an agent,
   refresh and reconnect, send a transfer from /agent, pause, resume, revoke.
3. Verify token gating on Robinhood Chain Mainnet with a wallet that holds $AGENTGUARD (only the locked state was exercised).
4. Check icons and Geist fonts on screen (screenshots here used placeholder icons and a fallback for fonts not available offline).

## Rebrand: AgentGuard -> A-GUARD
- Logo cut from the supplied logo-system sheet (original pixels; flat panel background made transparent):
  public/a-guard-logo.png (primary lockup, 583x88) and app/icon.png (mark, 112x112).
- Replace both with master SVG/PNG exports when available.
- Removed old assets: app/icon.svg, public/agentguard-mark.png.
- Kept on purpose: $AGENTGUARD token ticker and on-chain token name, X handle @agentguard0, contract names,
  environment variable names, localStorage key, SDK function and file names, package name, code comments.
- npm run build was NOT run (dependencies unavailable).
