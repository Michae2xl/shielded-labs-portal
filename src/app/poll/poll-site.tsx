'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { pollDay } from '@/lib/shielded-preview/poll-turnout/view';
import type { TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { PanelTurnout, usePollTurnout } from '@/app/shielded-preview/poll-turnout';
import ThemeToggle from '@/app/governance/theme-toggle';
import { DevFundVoting } from '@/app/shielded-preview/governance-dev-fund';
import { ShieldMark } from '@/app/shielded-preview/shield';
import portal from '@/app/shielded-preview/portal.module.css';
import typography from '@/app/shielded-preview/typography.module.css';
import GovernanceIntro from './governance-intro';
import PollResults from './poll-results';
import SaplingGuide from './sapling-guide';
import { POLLS, ballotPhase, selectedPoll, type PollId } from '@/lib/shielded-preview/governance-polls';
import SiteTabs, { SiteLogo } from './site-tabs';
import s from './poll-site.module.css';
import '@/app/governance/governance-theme.css';

// The page stands alone: nothing in it leads to the rest of the portal.
const stay = () => {};
const sections = {
  results: { href: '#poll-results', label: 'Results', icon: 'M9 3.5h6v3H9z M7 5H5v16h14V5h-2 M8.5 13.5l2.5 2.5 4.5-5' },
  participation: { href: '#how-to-take-part', label: 'How to participate', icon: 'm6 11 5-7 7 5-5 7z M5 14H4l-2 6h20l-2-6h-3' },
  tutorials: { href: '#wallet-tutorials', label: 'Video tutorials', icon: 'M3 5h18v14H3z M10 9l5 3-5 3z' },
  activity: { href: '#poll-turnout-questions', label: 'Coinholder activity by question', icon: 'M4 4v16h17 M8 16v-4 M13 16V7 M18 16v-6' },
  panels: { href: '#poll-turnout', label: 'Panels', icon: 'M3 4h7v7H3z M14 4h7v7h-7z M3 15h7v5H3z M14 15h7v5h-7z' },
  miners: { href: '#miner-sentiment', label: 'Miner sentiment', icon: 'm12 3 8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9' },
} as const;
const nu71Sections = Object.values(sections);
const announcedSections = [
  sections.results,
  { ...sections.participation, href: '#round-participation' },
  { ...sections.tutorials, href: '#round-tutorials' },
  { ...sections.panels, href: '#round-panels' },
  { ...sections.miners, href: '#round-miners' },
  { href: '#round-timeline', label: 'Published timeline', icon: 'M4 6h16 M7 3v6 M17 3v6 M4 6v14h16V6 M8 13h3 M13 16h3' },
  { ...sections.participation, href: '#round-ballot', label: 'Ballot and sources' },
];
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const CLOSE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });

function useNow(initialNow: number) {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);
  return now;
}

/** Where the poll stands: open or closed, the time left, and how far through its days it is. */
function Status({ now, schedule, panels }: { now: number; schedule: Pick<TurnoutSnapshot, 'opensAt' | 'closesAt' | 'phase'> | null; panels: boolean }) {
  if (!schedule) return <aside className={s.status} aria-label="Poll status" />;
  const closes = Date.parse(schedule.closesAt);
  const opens = Date.parse(schedule.opensAt);
  const open = schedule.phase === 'open';
  const left = Math.max(0, closes - now);
  const { day, days } = pollDay(schedule, now);
  const progress = Math.min(1, Math.max(0, (now - opens) / (closes - opens)));
  return (
    <aside className={s.status} aria-label="Poll status" data-open={open || undefined}>
      <p className={s.state}>
        <span className={s.dot} aria-hidden="true" />
        {open ? 'Polling open' : schedule.phase === 'upcoming' ? 'Polling not open yet' : 'Polls closed'}
      </p>
      {open ? (
        <>
          <p className={s.left}>
            {left >= DAY && (
              <>
                <strong>{Math.floor(left / DAY)}</strong>
                <span>d</span>
              </>
            )}
            <strong>{Math.floor((left % DAY) / HOUR)}</strong>
            <span>{left >= DAY ? 'h left' : 'h'}</span>
            {left < DAY && (
              <>
                <strong>{Math.floor((left % HOUR) / MINUTE)}</strong>
                <span>min left</span>
              </>
            )}
          </p>
          <p className={s.closes}>{panels ? 'ZCAP and panels close ' : 'Closes '}<time dateTime={schedule.closesAt}>{CLOSE.format(closes)} UTC</time></p>
          <div className={s.progress} role="progressbar" aria-label="Poll days" aria-valuemin={1} aria-valuemax={days} aria-valuenow={day} aria-valuetext={`Day ${day} of ${days}`}>
            <span style={{ width: `${(progress * 100).toFixed(1)}%` }} />
          </div>
          <p className={s.day}>
            Day {day} of {days}
          </p>
        </>
      ) : (
        <p className={s.closes}>{schedule.phase === 'upcoming'
          ? <>Opens <time dateTime={schedule.opensAt}>{CLOSE.format(opens)} UTC</time></>
          : <>Closed <time dateTime={schedule.closesAt}>{CLOSE.format(closes)} UTC</time>. Results come from the organizers.</>}</p>
      )}
    </aside>
  );
}

function subscribeHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}
const readHash = () => window.location.hash;
const serverHash = () => '';

/** The launch page and its historical links share one results view. */
export default function PollSite({ selected, initialNow }: { selected?: PollId; initialNow: number }) {
  const hash = useSyncExternalStore(subscribeHash, readHash, serverHash);
  const poll = selectedPoll(selected, hash);
  const { ballot, title, description } = POLLS[poll];
  const { snapshot, failed } = usePollTurnout(poll);
  const now = useNow(initialNow);
  const schedule = ballot ? { opensAt: ballot.opensOn, closesAt: ballot.closesAt, phase: ballotPhase(ballot, now) } : snapshot;

  useEffect(() => {
    if (!hash) return;
    const target = document.getElementById(hash.slice(1));
    if (!target) return;
    if (target instanceof HTMLDetailsElement) target.open = true;
    target.scrollIntoView({ block: 'start' });
  }, [poll, hash]);

  return (
    <div className={`${portal.portal} ${typography.readable} ${s.site}`}>
      <header className={s.bar}>
        <div className={s.barInner}>
          <SiteLogo />
          <SiteTabs />
          <ThemeToggle className={s.theme} />
        </div>
      </header>
      <main className={s.main}>
        <GovernanceIntro />
        <section className={s.hero} aria-labelledby="poll-title">
          <div className={s.intro}>
            <h2 id="poll-title">{title}</h2>
            <p className={s.lead}>{description}</p>
          </div>
          <nav className={s.sectionNav} aria-label="Poll sections">
            {(ballot ? announcedSections : nu71Sections).map(({ href, label, icon }) => (
              <a key={href} href={ballot && !selected ? `?poll=${poll}${href}` : href} className={href === '#poll-results' ? s.primaryLink : undefined}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
                <span>{label}</span>
              </a>
            ))}
          </nav>
          <Status now={now} schedule={schedule} panels={Boolean(ballot)} />
        </section>
        <div id="poll-results" className={s.resultsAnchor}>
          <PollResults poll={poll} now={now} snapshot={snapshot} failed={failed} />
        </div>
        {ballot ? <SaplingGuide>
          <PanelTurnout key={poll} id="round-panels" snapshot={snapshot} failed={failed} now={now} />
        </SaplingGuide> : <DevFundVoting onNavigate={stay} />}
      </main>
      <footer className={s.foot}>
        <div className={s.footInner}>
          <div className={s.identity}>
            <span className={s.caption}>Maintained by</span>
            <a className={s.labs} href="https://shieldedlabs.net/">
              <ShieldMark size={34} />
              <span><strong>Shielded Labs</strong><span className={s.domain}>shieldedlabs.net <i aria-hidden="true">↗</i></span></span>
            </a>
          </div>
          <div className={s.directory}>
            <div className={s.directoryHead}>
              <a className={s.caption} id="footer-projects" href="https://shieldedlabs.net/projects/">Explore our projects <i aria-hidden="true">↗</i></a>
              <a className={s.githubLink} href="https://github.com/ShieldedLabs" aria-label="Shielded Labs on GitHub">GitHub <i aria-hidden="true">↗</i></a>
            </div>
            <nav className={s.network} aria-labelledby="footer-projects">
              {[
                { name: 'NSM', description: 'Network sustainability', href: 'https://nsm.shieldedlabs.net/' },
                { name: 'Crosslink', description: 'Hybrid consensus', href: 'https://shieldedlabs.net/crosslink/' },
                { name: 'Epoch', description: 'Post-quantum cryptography', href: 'https://shieldedlabs.net/epoch-future-proof-cryptography-for-zcash/' },
              ].map(({ name, description, href }) => (
                <a key={name} href={href}>
                  <span className={s.projectTitle}>{name} <i aria-hidden="true">↗</i></span>
                  <span className={s.projectTopic}>{description}</span>
                </a>
              ))}
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
