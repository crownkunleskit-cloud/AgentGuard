// Quantum Readiness: static research and awareness content. Nothing here reads a wallet, a chain, an API or any live data,
// and nothing here changes how AgentGuard signs, authorises or sends a transaction.
//
// Every statement carries one of three labels so research is never mistaken for a shipped capability:
//   verified : checked directly against this project's own code, and says only what that code shows
//   research : published or external information, or a question still to be investigated
//   planned  : intended future work that is not built, not scheduled and not promised

export type Label = 'verified' | 'research' | 'planned';

export const LABELS: Record<Label, { text: string; meaning: string }> = {
  verified: { text: 'Verified', meaning: 'Checked against this version of the AgentGuard code.' },
  research: { text: 'Research', meaning: 'External information or an open question. Not an AgentGuard feature.' },
  planned: { text: 'Planned', meaning: 'Intended future work. Not built and not scheduled.' },
};

export const TAGLINE = 'Preparing autonomous agent security for the next era of cryptography.';

/** The one place this page says what it is not. Everything else is checked by test to avoid these claims. */
export const DISCLAIMER = 'AgentGuard is not quantum-proof and is not quantum-resistant. This page is a research, awareness and readiness initiative. No post-quantum cryptography is implemented in AgentGuard today, and listing an algorithm here does not protect any transaction. Robinhood Chain currently uses conventional blockchain cryptography, and AgentGuard does not change how it signs, sends or verifies transactions.';

export const OVERVIEW: { title: string; body: string; label: Label }[] = [
  {
    title: 'Why quantum computing matters for cryptography',
    body: 'Widely used public-key systems, including RSA and the elliptic-curve signatures behind Ethereum-style accounts, rely on problems that a sufficiently large, fault-tolerant quantum computer could solve using Shor’s algorithm. Hash functions and symmetric encryption are affected much less: Grover’s algorithm roughly halves their effective security level, which larger parameters can offset. No such quantum computer is publicly known to exist today, and no one can say reliably when one will.',
    label: 'research',
  },
  {
    title: 'Why blockchain infrastructure is exposed',
    body: 'On Ethereum-style chains, once an account has signed a transaction its public key can be recovered from that transaction. A future attacker with a capable quantum computer could, in principle, work back from a public key to the private key. Changing this for a whole chain needs new signature schemes, wallet support and a migration, which are decisions for the chain and wallet ecosystem, not for any single application.',
    label: 'research',
  },
  {
    title: 'Why autonomous agents add a reason to plan early',
    body: 'An AI agent usually holds a long-lived key and signs automatically, without a person reviewing each action. Replacing or rotating that key, and being able to prove which key an action came from, matter more when no human is in the loop. AgentGuard already lets an owner revoke an agent wallet and register a different one, which is a useful building block for key replacement. It is not a post-quantum measure.',
    label: 'research',
  },
];

export interface Standard {
  name: string; formal: string; number: string; basedOn: string; purpose: string; relevance: string; url: string;
}

export const NIST_STANDARDS: Standard[] = [
  {
    name: 'ML-KEM', formal: 'Module-Lattice-Based Key-Encapsulation Mechanism', number: 'FIPS 203', basedOn: 'CRYSTALS-Kyber',
    purpose: 'Establishing a shared secret key over an open channel.',
    relevance: 'Could protect encrypted channels between agents, services and infrastructure. It does not sign transactions, so it does not change on-chain authorisation.',
    url: 'https://csrc.nist.gov/pubs/fips/203/final',
  },
  {
    name: 'ML-DSA', formal: 'Module-Lattice-Based Digital Signature Algorithm', number: 'FIPS 204', basedOn: 'CRYSTALS-Dilithium',
    purpose: 'General-purpose digital signatures.',
    relevance: 'The most direct candidate for future agent authentication: proving that a request or action came from a particular agent key. Signatures and keys are much larger than today’s, which affects cost and storage.',
    url: 'https://csrc.nist.gov/pubs/fips/204/final',
  },
  {
    name: 'SLH-DSA', formal: 'Stateless Hash-Based Digital Signature Algorithm', number: 'FIPS 205', basedOn: 'SPHINCS+',
    purpose: 'Digital signatures whose security rests only on hash functions.',
    relevance: 'A conservative alternative to lattice-based signatures, useful where a different security assumption is wanted. Signatures are larger and slower, so it suits infrequent, high-value signing better than constant agent traffic.',
    url: 'https://csrc.nist.gov/pubs/fips/205/final',
  },
];

export const ALSO_WATCHING: string[] = [
  'FN-DSA (from Falcon), planned for FIPS 206. NIST lists it as in development at the time of writing.',
  'HQC, selected by NIST on 11 March 2025 as an additional key-encapsulation algorithm. A standard is still to come.',
  'NIST guidance on transitioning away from today’s public-key algorithms (NIST IR 8547).',
];

export const SOURCES: { title: string; url: string }[] = [
  { title: 'NIST: Post-Quantum Cryptography standardization', url: 'https://csrc.nist.gov/pqc-standardization' },
  { title: 'NIST FIPS 203 (ML-KEM)', url: 'https://csrc.nist.gov/pubs/fips/203/final' },
  { title: 'NIST FIPS 204 (ML-DSA)', url: 'https://csrc.nist.gov/pubs/fips/204/final' },
  { title: 'NIST FIPS 205 (SLH-DSA)', url: 'https://csrc.nist.gov/pubs/fips/205/final' },
];

export const AGILITY = {
  title: 'Cryptographic agility',
  body: 'Cryptographic agility means a system can change its algorithms, key types and parameters without being rebuilt. For AgentGuard that would mean knowing exactly where cryptography is used, keeping those places few and well separated, and being able to swap an agent’s credentials without losing its permissions history. Today AgentGuard’s contracts perform no signature checks of their own, so most of this question sits with the chain and the wallets, and answering it properly starts with the dependency assessment below.',
  label: 'research' as Label,
};

export interface CheckItem { id: string; area: string; text: string; label: Label; note?: string }

export const CHECKLIST: CheckItem[] = [
  { id: 'c1', area: 'Current state', label: 'verified', text: 'AgentGuard’s smart contracts contain no signature-verification code of their own.', note: 'No ecrecover or ECDSA use in the Solidity files. Callers are identified by the transaction sender address, which the chain authenticates.' },
  { id: 'c2', area: 'Current state', label: 'verified', text: 'The AgentGuard app and SDK contain no custom signing or key-handling code.', note: 'Transactions are signed by the user’s own wallet or by the agent’s own key, using conventional chain signatures.' },
  { id: 'c3', area: 'Current state', label: 'verified', text: 'No post-quantum cryptography is implemented in AgentGuard today.', note: 'This page is informational only.' },
  { id: 'c4', area: 'Current state', label: 'verified', text: 'An owner can revoke an agent wallet and register a replacement.', note: 'Revocation of an address is permanent. This helps replace a key, but it does not by itself defend any key against quantum attacks.' },
  { id: 'c5', area: 'Assessment', label: 'research', text: 'Which signature schemes Robinhood Chain and its tooling will support in future, and on what timeline.', note: 'Decided by the chain and wallet ecosystem. AgentGuard cannot change this.' },
  { id: 'c6', area: 'Assessment', label: 'research', text: 'Whether post-quantum signatures can be verified on-chain at acceptable cost and size.', note: 'Larger keys and signatures raise gas and storage costs. Needs measurement before any design choice.' },
  { id: 'c7', area: 'Assessment', label: 'research', text: 'How wallets and agent frameworks would hold and use post-quantum keys.', note: 'Depends on third-party wallet and library support.' },
  { id: 'c8', area: 'Assessment', label: 'research', text: 'Which owner and agent addresses have already exposed their public keys through past transactions.', note: 'Public keys are recoverable from signed transactions on Ethereum-style chains.' },
  { id: 'c9', area: 'Preparation', label: 'planned', text: 'A written inventory of every cryptographic dependency: contracts, libraries, wallet providers, RPC and web transport.' },
  { id: 'c10', area: 'Preparation', label: 'planned', text: 'A documented procedure for rotating an agent’s key using the existing revoke and register features.' },
  { id: 'c11', area: 'Preparation', label: 'planned', text: 'A design study of how agent authentication could support more than one signature scheme.' },
  { id: 'c12', area: 'Integration', label: 'planned', text: 'A prototype of post-quantum agent authentication, only if the chain and wallets make it technically feasible.' },
];

export type StageId = 'research' | 'assessment' | 'preparation' | 'integration';
export interface Stage { id: StageId; step: number; title: string; summary: string; label: Label; state: string }

export const ROADMAP: Stage[] = [
  { id: 'research', step: 1, title: 'Research', summary: 'Study quantum threats to agent infrastructure.', label: 'research', state: 'Current focus: this page.' },
  { id: 'assessment', step: 2, title: 'Assessment', summary: 'Identify cryptographic dependencies and potential vulnerabilities.', label: 'planned', state: 'Not started.' },
  { id: 'preparation', step: 3, title: 'Preparation', summary: 'Explore cryptographic agility and post-quantum authentication.', label: 'planned', state: 'Not started.' },
  { id: 'integration', step: 4, title: 'Integration', summary: 'Investigate practical post-quantum security integrations when technically feasible.', label: 'planned', state: 'Not started. Depends on chain and wallet support.' },
];

export const checklistCounts = (items: readonly CheckItem[] = CHECKLIST): Record<Label, number> => {
  const out: Record<Label, number> = { verified: 0, research: 0, planned: 0 };
  for (const i of items) out[i.label]++;
  return out;
};

/** Every string shown on the page except the disclaimer, for tests that guard against over-claiming. */
export const allPageText = (): string[] => [
  TAGLINE, AGILITY.title, AGILITY.body,
  ...OVERVIEW.flatMap(o => [o.title, o.body]),
  ...NIST_STANDARDS.flatMap(s => [s.name, s.formal, s.number, s.basedOn, s.purpose, s.relevance]),
  ...ALSO_WATCHING, ...SOURCES.map(s => s.title),
  ...CHECKLIST.flatMap(c => [c.area, c.text, c.note ?? '']),
  ...ROADMAP.flatMap(r => [r.title, r.summary, r.state]),
  ...Object.values(LABELS).flatMap(l => [l.text, l.meaning]),
];
