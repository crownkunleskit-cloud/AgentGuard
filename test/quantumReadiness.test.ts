import assert from 'node:assert/strict';
import { ALSO_WATCHING, CHECKLIST, DISCLAIMER, LABELS, NIST_STANDARDS, OVERVIEW, ROADMAP, allPageText, checklistCounts } from '../app/lib/quantumReadiness';

describe('Quantum Readiness content', () => {
  it('every item carries a known label and the roadmap has the four stages in order', () => {
    for (const c of CHECKLIST) assert.ok(c.label in LABELS, c.id);
    for (const o of OVERVIEW) assert.ok(o.label in LABELS);
    assert.deepEqual(ROADMAP.map(r => r.id), ['research', 'assessment', 'preparation', 'integration']);
    assert.deepEqual(ROADMAP.map(r => r.step), [1, 2, 3, 4]);
  });
  it('only research is current; later stages are labelled planned and not started', () => {
    assert.equal(ROADMAP[0].label, 'research');
    for (const r of ROADMAP.slice(1)) { assert.equal(r.label, 'planned'); assert.match(r.state, /^Not started/); }
  });
  it('planned and research items are never labelled verified', () => {
    for (const c of CHECKLIST.filter(c => c.area !== 'Current state')) assert.notEqual(c.label, 'verified', c.id);
    const n = checklistCounts(); assert.equal(n.verified + n.research + n.planned, CHECKLIST.length);
  });
  it('lists exactly the three finalised NIST standards with their FIPS numbers', () => {
    assert.deepEqual(NIST_STANDARDS.map(s => [s.name, s.number]), [['ML-KEM', 'FIPS 203'], ['ML-DSA', 'FIPS 204'], ['SLH-DSA', 'FIPS 205']]);
    for (const s of NIST_STANDARDS) assert.match(s.url, /^https:\/\/csrc\.nist\.gov\//);
  });
  it('never claims quantum-proof, resistant or safe outside the disclaimer, and never states a score or live measurement', () => {
    const text = allPageText().join('\n');
    assert.doesNotMatch(text, /quantum[- ](proof|resistant|safe|secure)|future-proof|unbreakable|protects? (against|from) quantum/i);
    assert.doesNotMatch(text, /\b\d+\s?(\/|out of)\s?100\b|\bscore\b.*\d|live (threat|quantum)|real-time/i);
    assert.match(DISCLAIMER, /not quantum-proof/); assert.match(DISCLAIMER, /No post-quantum cryptography is implemented/); assert.match(DISCLAIMER, /does not change how it signs/);
  });
  it('does not present FN-DSA or HQC as finished standards', () => {
    for (const w of ALSO_WATCHING) if (/FN-DSA|HQC/.test(w)) assert.match(w, /in development|still to come/);
  });
});
