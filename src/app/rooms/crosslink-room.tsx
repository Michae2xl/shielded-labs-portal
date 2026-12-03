'use client';

import { useEffect, useState } from 'react';
import ThemeToggle from '@/app/governance/theme-toggle';
import { count, networkStatus, useCrosslinkNetwork } from '@/app/shielded-preview/crosslink-top';
import { SCAN } from '@/lib/shielded-preview/crosslink/network';
import { projectHref } from '@/lib/shielded-preview/project-navigation';
import { attentionGaps, docsGap, portalLink, releaseTagOf, roomAttention, roomComms, roomDay, roomDebate, roomDocs, roomTiles, roomTimeline, type RoomEntry, type RoomGap, type RoomPeriod } from '@/lib/shielded-preview/crosslink/room';
import r from './room.module.css';

const sections = [
  { id: 'room-status', label: 'Overview' }, { id: 'room-roadmap', label: 'Roadmap' }, { id: 'room-attention', label: 'Needs attention' },
  { id: 'room-comms', label: 'Comms' }, { id: 'room-debate', label: 'Debate' }, { id: 'room-docs', label: 'Docs' },
];
const outside = (href: string) => /^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {};

/** A block with no source yet: it stays on the screen, empty, and says what it is waiting for. */
function Gap({ gap }: { gap: RoomGap }) {
  return <p className={r.gap}><span>{gap.missing}</span><small>No source yet · {gap.from}</small></p>;
}
function Entries({ items }: { items: RoomEntry[] }) {
  return <ul className={r.entries}>{items.map(item => <li key={item.id}>
    <span className={r.kind}>{item.kind}</span>
    <a href={item.href} {...outside(item.href)}>{item.title}</a>
    <time dateTime={item.date}>{roomDay(item.date)}</time>
  </li>)}</ul>;
}

/** Quarters shown open; the earlier ones fold away under them. */
const RECENT = 2;
function Period({ period }: { period: RoomPeriod }) {
  return <li className={r.period}>
    <h3 className={r.when}>{period.label}</h3>
    <div data-track="Technical">{period.technical.length ? <Entries items={period.technical}/> : <span className={r.none}>Nothing on record</span>}</div>
    <div data-track="Communications">{period.comms.length ? <Entries items={period.comms}/> : <span className={r.none}>Nothing on record</span>}</div>
  </li>;
}

/** The live feature net as the fourth status tile, from the same reading as the Crosslink page. */
function NetworkTile() {
  const { source, now } = useCrosslinkNetwork();
  const reading = source?.reading ?? null;
  return <li className={r.tile} id="room-network">
    <span className={r.tileLabel}>Feature net<span className={r.state} data-state={source?.state ?? 'loading'} aria-live="polite"><span className={r.dot} aria-hidden="true"/>{networkStatus(source, now)}</span></span>
    {reading ? <>
      <strong>{count(reading.tipHeight)}</strong>
      <span className={r.tileDetail}>tip height · {count(reading.finalHeight)} finalized · {count(reading.activeFinalizers)} of {count(reading.candidateFinalizers)} finalizers active</span>
    </> : <span className={r.tileDetail}>{source ? 'Live figures are not available right now.' : 'Reading the feature net…'}</span>}
    <a href={SCAN} target="_blank" rel="noopener noreferrer">Crosslink Scan</a>
  </li>;
}

const REFRESH = 300_000;
/** The newest release GitHub reports, read as the portal reads it: the page opens with the bundled tag and then follows the portal's data. */
function useLatestRelease(initial?: string) {
  const [release, setRelease] = useState(initial);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch('/api/shielded-preview', { signal: AbortSignal.timeout(15_000) });
        if (!response.ok) return;
        const tag = releaseTagOf(await response.json());
        if (active && tag) setRelease(tag);
      } catch {
        // The tag already on the screen stays until the next reading.
      }
    };
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, REFRESH);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  return release;
}

export default function CrosslinkRoom({ release: initialRelease, today }: { release?: string; today: string }) {
  const release = useLatestRelease(initialRelease);
  const tiles = roomTiles(release);
  const timeline = roomTimeline();
  const attention = roomAttention(today, release);
  const stages = roomComms();
  const debate = roomDebate();
  const docs = roomDocs();
  return <div className={r.room}>
    <header className={r.head}>
      <div>
        <p className={r.eyebrow}>Shielded Labs · Project room</p>
        <h1>Crosslink</h1>
        <p className={r.lead}>One working screen for the project, drawn from records the portal already publishes. A block without a source stays empty and says what it is waiting for.</p>
      </div>
      <div className={r.headLinks}>
        <a href={portalLink(projectHref('crosslink'))}>Crosslink project page</a>
        <ThemeToggle className={r.theme}/>
      </div>
    </header>
    <nav className={r.nav} aria-label="Sections of the room">{sections.map(section => <a key={section.id} href={`#${section.id}`}>{section.label}</a>)}</nav>
    <main className={r.main}>
      <section id="room-status" aria-label="Status">
        <ul className={r.tiles}>
          {tiles.map(tile => <li key={tile.id} className={r.tile} data-empty={tile.value === null || undefined}>
            <span className={r.tileLabel}>{tile.label}</span>
            {tile.value !== null && <strong>{tile.value}</strong>}
            {tile.gap && <Gap gap={tile.gap}/>}
            {tile.detail && <span className={r.tileDetail}>{tile.detail}</span>}
            {tile.href && <a href={tile.href} {...outside(tile.href)}>{tile.id === 'release' ? 'Release notes' : 'Roadmap'}</a>}
          </li>)}
          <NetworkTile/>
        </ul>
      </section>

      <section id="room-roadmap" className={r.block} aria-labelledby="room-roadmap-title">
        <h2 id="room-roadmap-title">Roadmap</h2>
        <p className={r.blockNote}>Two tracks on one time axis, newest first: what engineering shipped, and what was published about it.</p>
        <div className={r.tracks}>
          <div className={r.trackHead} aria-hidden="true"><span>Quarter</span><span>Technical</span><span>Communications</span></div>
          <ol>
            <li className={r.period}>
              <h3 className={r.when}>Upcoming</h3>
              <div data-track="Technical"><Gap gap={timeline.upcoming.technical}/></div>
              <div data-track="Communications"><Gap gap={timeline.upcoming.comms}/></div>
            </li>
            {timeline.periods.slice(0, RECENT).map(period => <Period key={period.id} period={period}/>)}
          </ol>
          {timeline.periods.length > RECENT && <details className={r.earlier}>
            <summary>Earlier quarters ({timeline.periods.length - RECENT})</summary>
            <ol>{timeline.periods.slice(RECENT).map(period => <Period key={period.id} period={period}/>)}</ol>
          </details>}
        </div>
      </section>

      <section id="room-attention" className={r.block} aria-labelledby="room-attention-title">
        <h2 id="room-attention-title">Needs attention</h2>
        <p className={r.blockNote}>What the published records show as waiting: a guide behind its release, or a check older than two weeks.</p>
        {attention.length ? <ul className={r.queue}>{attention.map(row => <li key={row.id}><a href={row.href}>{row.text}</a></li>)}</ul> : <p className={r.none}>Nothing is waiting in the published records.</p>}
        <ul className={r.gaps}>{attentionGaps.map(gap => <li key={gap.missing}><Gap gap={gap}/></li>)}</ul>
      </section>

      <div className={r.support}>
        <section id="room-comms" className={r.block} aria-labelledby="room-comms-title">
          <h2 id="room-comms-title">Comms pipeline</h2>
          <ol className={r.stages}>{stages.map(stage => <li key={stage.id}>
            <h3>{stage.label}{stage.total !== null && <span>{stage.total}</span>}</h3>
            {stage.gap ? <Gap gap={stage.gap}/> : <Entries items={stage.latest}/>}
          </li>)}</ol>
        </section>

        <section id="room-debate" className={r.block} aria-labelledby="room-debate-title">
          <h2 id="room-debate-title">What is being said</h2>
          <p className={r.blockNote}>{debate.total} arguments mapped · sources checked on {roomDay(debate.checkedOn)}</p>
          <ul className={r.sides}>{debate.sides.map(side => <li key={side.label}><strong>{side.total}</strong><span>{side.label}</span></li>)}</ul>
          <ul className={r.voices}>{debate.latest.map(voice => <li key={voice.url}>
            <span className={r.kind}>{voice.side}</span>
            <a href={voice.url} target="_blank" rel="noopener noreferrer">{voice.text}</a>
            <span className={r.byline}>{voice.author} · <time dateTime={voice.date}>{roomDay(voice.date)}</time></span>
          </li>)}</ul>
          <a className={r.more} href={debate.href}>Open the debate map</a>
          <Gap gap={{ missing: 'What is new since the last visit', from: 'A record of the last visit to the debate' }}/>
        </section>

        <section id="room-docs" className={r.block} aria-labelledby="room-docs-title">
          <h2 id="room-docs-title">Docs index</h2>
          <ul className={r.docs}>{docs.map(doc => <li key={doc.id}>
            <a href={doc.href}>{doc.title}</a>
            <span className={r.byline}>{doc.kind} · lives at <a href={doc.source} {...outside(doc.source)}>{doc.where}</a></span>
            <span className={r.byline}>Owner not recorded · {doc.reviewed ? <>read on <time dateTime={doc.reviewed}>{roomDay(doc.reviewed)}</time></> : 'no review date'}</span>
          </li>)}</ul>
          <Gap gap={docsGap}/>
        </section>
      </div>
    </main>
  </div>;
}
