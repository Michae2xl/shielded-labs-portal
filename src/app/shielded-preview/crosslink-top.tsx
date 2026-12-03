'use client';

import { useEffect, useState } from 'react';
import { crosslinkFacts } from '@/lib/shielded-preview/crosslink/facts';
import { SCAN, SCAN_STATUS, type NetworkSource } from '@/lib/shielded-preview/crosslink/network';
import n from './nsm-balance.module.css';
import c from './crosslink-top.module.css';

const POLL = 60_000;
export const count = (value: number) => value.toLocaleString('en-US');
function age(time: string, now: number) {
  const seconds = Math.max(0, Math.round((now - Date.parse(time)) / 1000));
  if (seconds < 90) return `${seconds} s ago`;
  return seconds < 5_400 ? `${Math.round(seconds / 60)} min ago` : `${Math.round(seconds / 3_600)} h ago`;
}
/** The feature net's reading in a word: live, the age of the last reading, or unavailable. */
export function networkStatus(source: NetworkSource | null, now: number) {
  if (!source) return 'Loading';
  if (source.state === 'fetched') return 'Live';
  return source.state === 'stale' && source.observedAt ? `Last reading · ${age(source.observedAt, now)}` : 'Unavailable';
}

/** The feature net as Crosslink Scan reports it, read again about once a minute while the page is in view. */
export function useCrosslinkNetwork() {
  const [source, setSource] = useState<NetworkSource | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch('/api/shielded-preview/crosslink-network', { cache: 'no-store' });
        if (!response.ok) throw new Error('Feature-net status unavailable');
        const next = await response.json() as NetworkSource;
        if (active) { setSource(next); setNow(Date.now()); }
      } catch {
        if (active) { setSource(current => current?.reading ? { ...current, state: 'stale' } : { state: 'unavailable', observedAt: null, reading: null, source: SCAN_STATUS }); setNow(Date.now()); }
      }
    };
    void load();
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, POLL);
    return () => { active = false; window.clearInterval(poll); };
  }, []);
  return { source, now };
}

/** The top of the Crosslink page: four figures from the portal's own records, then the feature net as its explorer reports it. */
export function CrosslinkFacts({ release }: { release?: string }) {
  const { source, now } = useCrosslinkNetwork();
  const reading = source?.reading ?? null;
  return <section className={c.facts} aria-label="Crosslink at a glance">
    <ul className={c.figures}>{crosslinkFacts(release).map(fact => <li key={fact.id}><a href={fact.href}><strong>{fact.value}</strong><span>{fact.label}</span></a></li>)}</ul>
    <div className={c.network} id="project-network">
      <div className={c.networkHead}>
        <h2>Feature net</h2>
        <span className={n.state} data-state={source?.state ?? 'loading'} aria-live="polite"><span className={n.dot} aria-hidden="true"/>{networkStatus(source, now)}</span>
        <a href={SCAN} target="_blank" rel="noopener noreferrer" className={c.sourceLink}>Crosslink Scan<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a>
      </div>
      {reading ? <dl className={c.figures}>
        <div><dd>{count(reading.tipHeight)}</dd><dt>proof-of-work tip height</dt></div>
        <div><dd>{count(reading.finalHeight)}</dd><dt>finalized height</dt></div>
        <div><dd>{count(reading.finalityGap)}</dd><dt>{reading.finalityGap === 1 ? 'block' : 'blocks'} between tip and finality</dt></div>
        <div><dd>{count(reading.activeFinalizers)}</dd><dt>active finalizers, of {count(reading.candidateFinalizers)} candidates</dt></div>
      </dl> : <p className={c.empty}>{source ? 'Live figures are not available right now.' : 'Reading the feature net…'}</p>}
      <p className={c.note}>A test network: {reading?.ticker ?? 'cTAZ'} has no value, and none of this is a mainnet activation. Figures come from Crosslink Scan, read about once a minute.</p>
    </div>
  </section>;
}

export type Door = 'new' | 'engineers';
const doors: { id: Door; label: string; hint: string }[] = [
  { id: 'new', label: 'New to Crosslink', hint: 'The overview, common questions and the economics simulator' },
  { id: 'engineers', label: 'Protocol engineers', hint: 'The technical reference, the ZIP drafts and the code' },
];
export const doorLabel = (door: Door) => doors.find(item => item.id === door)!.label;

/** The two ways into the Crosslink page, as two buttons at the top: what a newcomer reads first, and where a protocol engineer finds the specification and the code. */
export function CrosslinkDoors({ value, onChange }: { value: Door; onChange: (door: Door) => void }) {
  return <div className={c.doors} role="group" aria-label="Choose where to start">
    {doors.map(door => <button key={door.id} type="button" aria-pressed={door.id === value} aria-controls="project-start" onClick={() => onChange(door.id)}>
      <strong>{door.label}</strong><span>{door.hint}</span>
    </button>)}
  </div>;
}
