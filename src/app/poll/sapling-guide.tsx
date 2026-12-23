import type { ReactNode } from 'react';
import { POLLS, SAPLING_COINHOLDERS, ballotPhase } from '@/lib/shielded-preview/governance-polls';
import { voteSummaryUrl, VOTE_CHAIN_HOSTS } from '@/lib/shielded-preview/poll-turnout/vote-chain';
import { OutArrow } from '@/app/shielded-preview/governance-link';
import { CoinholderQuestion } from '@/app/shielded-preview/coinholder-vote';
import { PollResources } from '@/app/shielded-preview/poll-resources';
import type { TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { acceptedSharesLabel, stampLabel } from '@/lib/shielded-preview/poll-turnout/view';
import t from '@/app/shielded-preview/poll-turnout.module.css';
import ExternalLink from './external-link';
import b from '@/app/shielded-preview/governance-bento.module.css';
import d from '@/app/shielded-preview/governance-dev-fund.module.css';
import participation from '@/app/shielded-preview/governance-participation.module.css';
import miner from '@/app/shielded-preview/miner-sentiment.module.css';
import PollParticipation from '@/app/shielded-preview/poll-participation';
import WalletTutorials from '@/app/shielded-preview/wallet-tutorials';

const ballot = POLLS['sapling-pause'].ballot;
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const milestones = [
  { at: '2026-12-22', label: 'Joint proposal published', detail: 'The co-authors proposed a temporary pause on Sapling withdrawals.', href: ballot.proposal },
  { at: ballot.opensOn, label: 'Voting opens', detail: 'ZCAP and coinholders are asked the same question.', href: ballot.announcement },
  { at: SAPLING_COINHOLDERS.closesAt, label: 'Coinholder voting closes', detail: 'The voting deadline recorded on the coinholder vote chain.', href: voteSummaryUrl(VOTE_CHAIN_HOSTS[0].origin, SAPLING_COINHOLDERS.round) },
  { at: ballot.closesAt, label: 'ZCAP and Helios panels close', detail: 'The Foundation will share the ZCAP results after voting closes.', href: ballot.announcement },
  { at: '2027-01-12', label: 'Proposed pause', detail: 'The date in the proposal is subject to community agreement and miner adoption.', href: ballot.proposal, proposed: true },
];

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
  const current = milestones.findLastIndex(step => !step.proposed && Date.parse(step.at) <= now);
  const polling = ballotPhase(ballot, now);
  return <div className={d.lane}>
    <PollParticipation poll="sapling-pause" />
    <WalletTutorials poll="sapling-pause" />
    <SaplingCoinholderActivity snapshot={snapshot} failed={failed} now={now} />
    {children}

    <section className={t.panel} id="round-miners" aria-labelledby="round-miners-title" tabIndex={-1}>
      <header className={t.head}><div><h3 id="round-miners-title">Miner sentiment</h3><p className={t.sub}>The proposed pause depends on miners adopting the soft fork.</p></div></header>
      <p className={miner.notice}>Signalling details pending. A window and a public tally for this round have yet to be confirmed.</p>
      <nav className={miner.links} aria-label="Miner poll resources"><a className={d.resourceButton} href={ballot.proposal} target="_blank" rel="noopener noreferrer">Joint proposal <OutArrow /></a></nav>
    </section>

    <section className={`${b.card} ${d.compact}`} id="round-timeline" aria-labelledby="round-timeline-title" tabIndex={-1}>
      <header className={`${b.header} ${d.centered}`}><h3 id="round-timeline-title">Published timeline</h3><span className={participation.phase} data-open={polling === 'open'}>{{ upcoming: 'Upcoming vote', open: 'Polling open', closed: 'Voting closed' }[polling]}</span></header>
      <ol className={`${d.stepper} ${d.peekable}`}>
        {milestones.map((step, index) => <li key={step.at} tabIndex={0} aria-describedby={`round-step-${index}`}
          data-state={index === current ? 'current' : index < current ? 'done' : 'ahead'} aria-current={index === current ? 'step' : undefined}>
          <time className={d.stamp} dateTime={step.at}>{date.format(Date.parse(step.at))}
            {step.at.includes('T') && <small>{time.format(Date.parse(step.at))} UTC</small>}
          </time>
          <span className={d.short}>{step.label}</span>
          <div className={d.peek} id={`round-step-${index}`}><strong>{step.label}</strong><p>{step.detail}</p><a className={d.link} href={step.href} target="_blank" rel="noopener noreferrer">Source <OutArrow /></a></div>
        </li>)}
      </ol>
      <details className={d.attribution}><summary>Timeline credits</summary><p><ExternalLink href={ballot.announcement}>Zcash Foundation announcement</ExternalLink> · <ExternalLink href={ballot.proposal}>Joint proposal</ExternalLink></p></details>
    </section>

    <PollResources links={resources} />
  </div>;
}
