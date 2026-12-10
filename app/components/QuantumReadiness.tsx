import { ShieldAlert } from 'lucide-react';
import { AGILITY, ALSO_WATCHING, CHECKLIST, DISCLAIMER, LABELS, NIST_STANDARDS, OVERVIEW, ROADMAP, SOURCES, TAGLINE, checklistCounts, type Label } from '../lib/quantumReadiness';

// Static research and awareness page. It reads nothing from the wallet, the vault or the chain, and changes nothing.
const Tag = ({ label }: { label: Label }) => <span className={`qr-tag qr-${label}`} title={LABELS[label].meaning}>{LABELS[label].text}</span>;
const AREAS = ['Current state', 'Assessment', 'Preparation', 'Integration'] as const;

export default function QuantumReadinessSection() {
  const counts = checklistCounts();
  return (
    <>
      <section className="panel qr-hero">
        <p className="qr-kicker">Research and readiness</p>
        <h3>{TAGLINE}</h3>
        <p className="qr-lead">Quantum computing is an emerging risk to some of the cryptography used today. This page explains the risk, the standards being developed in response, and how AgentGuard intends to prepare. It is information and planning, not a protection.</p>
        <ul className="qr-legend" aria-label="Label meanings">
          {(Object.keys(LABELS) as Label[]).map(k => <li key={k}><Tag label={k} /><span>{LABELS[k].meaning}</span></li>)}
        </ul>
      </section>

      <div className="notice qr-notice"><ShieldAlert size={19} aria-hidden="true" /><div><b>What this is not</b><p>{DISCLAIMER}</p></div></div>

      <section className="panel">
        <div className="panel-head"><div><h3>Quantum security overview</h3><p>Why this matters for blockchain infrastructure and autonomous agents.</p></div></div>
        <div className="qr-cards">
          {OVERVIEW.map(o => <article key={o.title} className="qr-card"><h4>{o.title}</h4><p>{o.body}</p><Tag label={o.label} /></article>)}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>Post-quantum research</h3><p>Standards published by NIST in August 2024. These are research references here, not AgentGuard features.</p></div></div>
        <div className="qr-cards">
          {NIST_STANDARDS.map(s => (
            <article key={s.name} className="qr-card">
              <h4>{s.name} <small>{s.number}</small></h4>
              <p className="qr-sub">{s.formal}. Derived from {s.basedOn}.</p>
              <p><b>Purpose:</b> {s.purpose}</p>
              <p><b>Possible relevance:</b> {s.relevance}</p>
              <p className="qr-foot"><Tag label="research" /> <a href={s.url} target="_blank" rel="noopener noreferrer">NIST standard</a></p>
            </article>
          ))}
        </div>
        <div className="qr-watch"><b>Also being watched</b><ul>{ALSO_WATCHING.map(w => <li key={w}>{w}</li>)}</ul></div>
        <p className="qr-fine">Sources: {SOURCES.map((s, i) => <span key={s.url}>{i ? ' · ' : ''}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a></span>)}</p>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>{AGILITY.title}</h3></div><Tag label={AGILITY.label} /></div>
        <p className="qr-body">{AGILITY.body}</p>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>Cryptographic readiness checklist</h3><p>{counts.verified} verified · {counts.research} research questions · {counts.planned} planned. This is a list of areas, not a score.</p></div></div>
        {AREAS.map(area => (
          <div key={area} className="qr-group">
            <h4>{area}</h4>
            <ul className="qr-list">
              {CHECKLIST.filter(c => c.area === area).map(c => (
                <li key={c.id}><Tag label={c.label} /><div><span>{c.text}</span>{c.note && <small>{c.note}</small>}</div></li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section className="panel">
        <div className="panel-head"><div><h3>AgentGuard quantum roadmap</h3><p>Four stages, in order. No dates are promised.</p></div></div>
        <ol className="qr-road">
          {ROADMAP.map(r => (
            <li key={r.id} data-stage={r.id}>
              <span className="qr-step" aria-hidden="true">{r.step}</span>
              <div><b>{r.title}</b><p>{r.summary}</p><p className="qr-state"><Tag label={r.label} /> {r.state}</p></div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
