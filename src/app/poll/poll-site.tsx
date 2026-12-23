'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { pollDay } from '@/lib/shielded-preview/poll-turnout/view';
import { PanelTurnout, usePollTurnout } from '@/app/shielded-preview/poll-turnout';
import ThemeToggle from '@/app/governance/theme-toggle';
import { DevFundVoting } from '@/app/shielded-preview/governance-dev-fund';
import { ShieldMark } from '@/app/shielded-preview/shield';
import portal from '@/app/shielded-preview/portal.module.css';
import typography from '@/app/shielded-preview/typography.module.css';
import GovernanceIntro from './governance-intro';
import PollResults from './poll-results';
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
  { ...sections.panels, href: '#round-panels' },
  { ...sections.miners, href: '#round-miners' },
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
function Status({ now }: { now: number }) {
  const { snapshot } = usePollTurnout();
  if (!snapshot) return <aside className={s.status} aria-label="Poll status" />;
  const closes = Date.parse(snapshot.closesAt);
  const open = snapshot.phase === 'open';
  const left = Math.max(0, closes - now);
  const { day, days } = pollDay(snapshot, now);
  const progress = Math.min(1, Math.max(0, (now - Date.parse(snapshot.opensAt)) / (closes - Date.parse(snapshot.opensAt))));
  return (
    <aside className={s.status} aria-label="Poll status" data-open={open || undefined}>
      <p className={s.state}>
        <span className={s.dot} aria-hidden="true" />
        {open ? 'Polling open' : snapshot.phase === 'upcoming' ? 'Polling not open yet' : 'Polls closed'}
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
          <p className={s.closes}>Closes {CLOSE.format(closes)} UTC</p>
          <div className={s.progress} role="progressbar" aria-label="Poll days" aria-valuemin={1} aria-valuemax={days} aria-valuenow={day} aria-valuetext={`Day ${day} of ${days}`}>
            <span style={{ width: `${(progress * 100).toFixed(1)}%` }} />
          </div>
          <p className={s.day}>
            Day {day} of {days}
          </p>
        </>
      ) : (
        <p className={s.closes}>{snapshot.phase === 'upcoming' ? 'Opens 16 Nov 2026' : `Closed ${CLOSE.format(closes)} UTC. Results come from the organizers.`}</p>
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
  const phase = ballot && ballotPhase(ballot, now);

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
          {!ballot ? <Status now={now} /> : (
            <aside className={s.status} aria-label="Poll status">
              <p className={s.state}><span className={s.dot} data-phase={phase ?? undefined} aria-hidden="true" />
                {phase === 'open' ? 'Polling open' : phase === 'closed' ? 'Polls closed' : 'Polling scheduled'}
              </p>
              <p className={s.closes}>{ballot.windowFor}<br />
                {phase === 'closed' ? 'Closed' : 'Closes'} <time dateTime={ballot.closesAt}>{CLOSE.format(Date.parse(ballot.closesAt))} UTC</time>
              </p>
            </aside>
          )}
        </section>
        <div id="poll-results" className={s.resultsAnchor}>
          <PollResults poll={poll} now={now} snapshot={snapshot} failed={failed} />
        </div>
        {ballot && <PanelTurnout key={poll} id="round-panels" snapshot={snapshot} failed={failed} now={now} />}
        {!ballot && <DevFundVoting onNavigate={stay} />}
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
