import Image from 'next/image';
import type { ReactNode } from 'react';
import { POLLS, SAPLING_COINHOLDERS, ballotPhase } from '@/lib/shielded-preview/governance-polls';
import { voteSummaryUrl, VOTE_CHAIN_HOSTS } from '@/lib/shielded-preview/poll-turnout/vote-chain';
import { heliosUrls } from '@/lib/shielded-preview/poll-turnout/helios';
import { OutArrow } from '@/app/shielded-preview/governance-link';
import { CoinholderQuestion } from '@/app/shielded-preview/coinholder-vote';
import { PollResources } from '@/app/shielded-preview/poll-resources';
import type { TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { acceptedSharesLabel, stampLabel } from '@/lib/shielded-preview/poll-turnout/view';
import t from '@/app/shielded-preview/poll-turnout.module.css';
import ExternalLink from './external-link';
import b from '@/app/shielded-preview/governance-bento.module.css';
import d from '@/app/shielded-preview/governance-dev-fund.module.css';
import p from '@/app/shielded-preview/poll-participation.module.css';
import s from './poll-site.module.css';

const ballot = POLLS['sapling-pause'].ballot;
const panels = ballot.electorates.filter(panel => panel.source === 'helios');
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const milestones = [
  { at: '2026-12-22', label: 'Joint proposal published' },
  { at: ballot.opensOn, label: 'Voting opens' },
  { at: SAPLING_COINHOLDERS.closesAt, label: 'Coinholder voting closes' },
  { at: ballot.closesAt, label: 'ZCAP and Helios panels close' },
  { at: '2027-01-12', label: 'Proposed pause, subject to agreement' },
];
const tutorial = 'https://youtu.be/1VNInLaUKyg';

const coinholderSource = voteSummaryUrl(VOTE_CHAIN_HOSTS[0].origin, SAPLING_COINHOLDERS.round);
const resources = [
  { label: 'Zcash Forum', href: ballot.announcement },
  { label: 'Joint proposal', href: ballot.proposal },
  { label: 'Coinholder vote chain', href: coinholderSource },
];

type GuideProps = { snapshot: TurnoutSnapshot | null; failed: boolean; now: number };

function SaplingCoinholderActivity({ snapshot, failed, now }: GuideProps) {
  const reading = snapshot?.coinholder;
  const shares = reading?.data?.shares;
  const phase = ballotPhase({ opensOn: ballot.opensOn, closesAt: SAPLING_COINHOLDERS.closesAt }, now);
  const published = phase === 'closed' && reading?.data?.weights?.length === ballot.choices.length;
  const phaseLabel = { upcoming: 'Voting upcoming', open: 'Voting open', closed: published ? 'Final results' : 'Awaiting tally' }[phase];
  const emptyReading = snapshot || failed ? 'Reading unavailable' : 'Loading…';
  const metric = shares == null ? emptyReading : acceptedSharesLabel(shares);
  return <section className={t.panel} id="round-coinholder-activity" aria-labelledby="round-activity-title" tabIndex={-1}>
    <div className={t.questions}>
      <header className={t.coinHead}>
        <div className={t.coinTitle}><h3 id="round-activity-title">Coinholder activity by question</h3><span className={t.phaseBadge}>{phaseLabel}</span></div>
        <p className={t.questionHint}>The vote chain counts accepted shares for this question. A wallet can submit multiple shares. The final tally gives the ZEC weight for each answer.</p>
        <p className={t.observation}>
          <ExternalLink href={coinholderSource}>Share totals by question</ExternalLink>
          {reading?.observedAt && <> · <time dateTime={reading.observedAt}>{failed || reading.state === 'stale' ? 'Last available' : 'Read'} {stampLabel(Date.parse(reading.observedAt))}</time></>}
        </p>
      </header>
      <ol><CoinholderQuestion id={1} label={ballot.question} metric={metric}>
        <ul className={t.answerOptions} aria-label="Answer options">{ballot.choices.map(choice => <li key={choice.label}>{choice.label}</li>)}</ul>
        {published && <><a href="?poll=sapling-pause#poll-results">View the final tally</a> · </>}
        <ExternalLink href={ballot.announcement}>Official ballot source</ExternalLink>
      </CoinholderQuestion></ol>
    </div>
  </section>;
}

export default function SaplingGuide({ children, snapshot, failed, now }: GuideProps & { children: ReactNode }) {
  return <div className={d.lane}>
    <section className={`${b.card} ${p.card}`} id="round-participation" aria-labelledby="round-participation-title" tabIndex={-1}>
      <header className={b.header}><h3 id="round-participation-title">How to participate</h3></header>
      <p className={p.guidance}>Panel members can open their panel’s ballot below and sign in with the credentials from their Helios invitation.</p>
      <ul className={p.groups}>
        {panels.map(panel => <li key={panel.electionUuid} className={p.group}>
          <div className={s.panelGuideTitle}>
            <Image src={panel.logo} alt="" width={26} height={26} />
            <h4>{panel.name}</h4>
          </div>
          <div className={p.links}>
            <a className={p.link} href={heliosUrls(panel.electionUuid).election + '/view'} target="_blank" rel="noopener noreferrer"
              aria-label={`Open the ${panel.name} ballot on Helios`}>Open Helios ballot <OutArrow /></a>
          </div>
        </li>)}
      </ul>
      <p className={b.note}>ZCAP members vote in the Foundation’s poll. Coinholders can select “Temporarily Disable Sapling Withdrawals” in a compatible voting wallet. The vote chain closes at 18:00 UTC on 5 January, ahead of the panels at 23:59 UTC. <ExternalLink href={coinholderSource}>Coinholder round</ExternalLink> · <ExternalLink href={ballot.announcement}>Foundation announcement</ExternalLink></p>
    </section>

    <section className={`${b.card} ${p.card}`} id="round-tutorials" aria-labelledby="round-tutorials-title" tabIndex={-1}>
      <header className={b.header}><h3 id="round-tutorials-title">Video tutorials</h3></header>
      <a className={s.roundVideo} href={tutorial} target="_blank" rel="noopener noreferrer">
        <Image unoptimized src="/tutorials/sapling-pause/zkool.jpg" width={320} height={180} alt="" />
        <span><strong>How to move Zcash from Sapling to Ironwood with Zkool</strong>
          <small>Shielded Labs · Watch on YouTube <OutArrow /></small></span>
      </a>
    </section>

    <SaplingCoinholderActivity snapshot={snapshot} failed={failed} now={now} />
    {children}

    <section className={`${b.card} ${p.card}`} id="round-miners" aria-labelledby="round-miners-title" tabIndex={-1}>
      <header className={b.header}><h3 id="round-miners-title">Miner sentiment</h3><span className={b.meta}>Signalling details pending</span></header>
      <p className={`${d.text} ${d.cardText}`}>The proposed pause depends on miners adopting the soft fork. A signalling window and a public tally for this round have yet to be confirmed.</p>
      <a className={b.footer} href={ballot.proposal} target="_blank" rel="noopener noreferrer">Read the joint proposal <OutArrow /></a>
    </section>

    <section className={`${b.card} ${p.card}`} id="round-timeline" aria-labelledby="round-timeline-title" tabIndex={-1}>
      <header className={b.header}><h3 id="round-timeline-title">Published timeline</h3></header>
      <ol className={d.stepper}>
        {milestones.map(step => <li key={step.at}>
          <time className={d.stamp} dateTime={step.at}>{date.format(Date.parse(step.at))}
            {step.at.includes('T') && <small>{time.format(Date.parse(step.at))} UTC</small>}
          </time>
          <span>{step.label}</span>
        </li>)}
      </ol>
      <p className={b.note}>The Foundation says results will be shared after voting closes. <ExternalLink href={ballot.announcement}>Poll announcement</ExternalLink> · <ExternalLink href={ballot.proposal}>Joint proposal</ExternalLink></p>
    </section>

    <PollResources links={resources} />
  </div>;
}
