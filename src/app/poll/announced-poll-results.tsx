import type { CSSProperties } from 'react';
import { ballotPhase, panelElectionId, type AnnouncedBallot, type AnnouncedElectorate, type BallotPhase } from '@/lib/shielded-preview/governance-polls';
import type { BodyTurnout, TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { heliosUrls } from '@/lib/shielded-preview/poll-turnout/helios';
import { sivElectionUrl } from '@/lib/shielded-preview/poll-turnout/siv-history';
import { VOTE_CHAIN_HOSTS, voteSummaryUrl } from '@/lib/shielded-preview/poll-turnout/vote-chain';
import { acceptedSharesLabel, stampLabel } from '@/lib/shielded-preview/poll-turnout/view';
import ResultBreakdown from './result-breakdown';
import ExternalLink from './external-link';
import s from './poll-site.module.css';

const announcedStatus = { upcoming: 'Polling scheduled', open: 'Polling open', closed: 'Tally awaited' };
const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

type CoinholderGroup = Extract<AnnouncedElectorate, { source: 'vote-chain' }>;
function CoinholderRow({ group, ballot, reading, now, failed }: {
  group: CoinholderGroup; ballot: AnnouncedBallot; reading: TurnoutSnapshot['coinholder']; now: number; failed: boolean;
}) {
  const phase = ballotPhase({ opensOn: ballot.opensOn, closesAt: group.closesAt }, now);
  const weights = phase === 'closed' ? reading?.data?.weights : null;
  const answers = weights?.length === ballot.choices.length ? ballot.choices.map((choice, i) => ({ label: choice.label, zec: weights[i] })) : null;
  const details = <small className={s.roundStatus}>
    <ExternalLink href={voteSummaryUrl(VOTE_CHAIN_HOSTS[0].origin, group.round)}>Vote chain</ExternalLink>
    {reading?.observedAt && <time dateTime={reading.observedAt}>
      {failed || reading.state === 'stale' ? 'Last available' : 'Read'} {stampLabel(Date.parse(reading.observedAt))}
    </time>}
  </small>;
  const shares = reading?.data?.shares;
  return <div className={s.resultRow} role="row">
    <strong role="rowheader">{group.name}</strong>
    {answers ? <ResultBreakdown answers={answers} unit="ZEC" source={details} countFormat={format} /> : <span role="cell" className={`${s.resultAwaited} ${s.roundStatus}`}>
      {announcedStatus[phase]}
      <small>{phase === 'closed' ? 'Closed' : 'Closes'} {stampLabel(Date.parse(group.closesAt))}</small>
      {details}
      {!reading?.data && (failed || reading?.state === 'unavailable') && <small>Turnout unavailable</small>}
    </span>}
    <span role="cell" className={s.resultTotal} data-pending={shares == null || undefined}>
      {answers ? format.format(answers.reduce((total, answer) => total + answer.zec, 0)) + ' ZEC'
        : shares != null ? acceptedSharesLabel(shares) : '— shares'}
    </span>
  </div>;
}

type PanelProps = { group: AnnouncedElectorate; choices: AnnouncedBallot['choices']; phase: BallotPhase; reading?: BodyTurnout; failed: boolean };

function PanelRow({ group, choices, phase, reading, failed }: PanelProps) {
  const urls = group.source === 'helios' ? heliosUrls(group.electionUuid) : null;
  const ballotUrl = group.source === 'siv' ? sivElectionUrl(group.electionId) : urls && urls.election + '/view';
  const turnoutUrl = urls?.voterList ?? ballotUrl;
  const system = group.source === 'siv' ? 'SIV' : 'Helios';
  const counts = phase === 'closed' ? reading?.releasedCounts : undefined;
  const answers = counts?.length === choices.length ? choices.map((choice, index) => ({ label: choice.label, zec: counts[index] })) : null;
  const status = group.source !== 'pending' ? announcedStatus[phase]
    : group.unit === 'signalling blocks' ? 'Signalling details pending' : 'Ballot details pending';
  const count = reading?.value;
  const eligible = reading?.eligible;
  const ballots = count === 1 ? 'ballot' : 'ballots';
  let total = `— ${group.unit}`;
  let countLabel = `Count pending in ${group.unit}`;
  if (count != null) {
    total = eligible == null ? `${count} ${ballots}` : `${count} of ${eligible}`;
    countLabel = `${count} ${ballots} cast` + (eligible == null ? '' : ` of ${eligible} eligible voters`);
  }
  const stamp = reading?.observedAt && <time dateTime={reading.observedAt}>{failed || reading.state === 'stale' ? 'Last available' : 'Read'} {stampLabel(Date.parse(reading.observedAt))}</time>;
  return (
    <div className={s.resultRow} role="row" data-waiting={group.source === 'pending' || undefined}>
      <strong role="rowheader">{group.name}</strong>
      {answers && ballotUrl ? (
        <ResultBreakdown answers={answers} unit={group.unit} source={
          <small className={s.roundStatus}>
            <ExternalLink href={ballotUrl} aria-label={group.name + ' published tally on ' + system}>Tally published</ExternalLink>
            {stamp}
          </small>
        } />
      ) : (
        <span role="cell" className={`${s.resultAwaited} ${s.roundStatus}`}>
          {status}
          {ballotUrl && <ExternalLink href={ballotUrl} aria-label={group.name + ' ballot on ' + system}>{system} ballot</ExternalLink>}
          {stamp}
          {ballotUrl && count == null && (failed || reading?.state === 'unavailable') && <small>Turnout unavailable</small>}
        </span>
      )}
      <span role="cell" className={s.resultTotal} data-pending={count == null || undefined} aria-label={countLabel}>
        {turnoutUrl ? <ExternalLink href={turnoutUrl} aria-label={group.name + (urls ? ' voter list, ' : ' public turnout, ') + countLabel}>{total}</ExternalLink> : total}
      </span>
    </div>
  );
}

type Props = { title: string; ballot: AnnouncedBallot; phase: BallotPhase; now: number; snapshot: TurnoutSnapshot | null; failed: boolean };

export default function AnnouncedPollResults({ title, ballot, phase, now, snapshot, failed }: Props) {
  return <>
    <div className={s.resultQuestions} style={{ '--result-choices': ballot.choices.length } as CSSProperties}>
      <article className={s.resultQuestion} aria-labelledby="round-question">
        <header className={s.resultHead}>
          <span className={s.headName}><span className={s.resultNumber}>Q1</span><h3 id="round-question">{ballot.question}</h3></span>
          {ballot.choices.map((choice, column) => <span key={choice.label} data-answer={column} aria-hidden="true">{choice.label}</span>)}
          <span className={s.headTotal} aria-hidden="true">Turnout</span>
        </header>
        <div role="table" aria-label={title + ' tallies by electorate'}>
          {ballot.electorates.map(group => group.source === 'vote-chain'
            ? <CoinholderRow key={group.name} group={group} ballot={ballot} reading={snapshot?.coinholder} now={now} failed={failed} />
            : <PanelRow key={group.name} group={group} choices={ballot.choices} failed={failed}
              phase={group.source === 'helios' ? ballotPhase({ opensOn: group.opensAt, closesAt: ballot.closesAt }, now) : phase}
              reading={snapshot?.bodies.find(body => body.id === panelElectionId(group))} />
          )}
        </div>
      </article>
    </div>
    <details id="round-ballot" className={`${s.audit} ${s.ballotDisclosure}`}>
      <summary className={s.auditHead}><h3>Ballot and sources</h3><small>{ballot.choices.length} choices</small></summary>
      <dl className={s.ballotChoices}>
        {ballot.choices.map(choice => (
          <div key={choice.label}>
            <dt>{choice.label}</dt>
            <dd>{choice.detail}</dd>
          </div>
        ))}
      </dl>
      <nav className={`${s.auditSources} ${s.ballotSources}`} aria-label="Ballot sources">
        <ExternalLink href={ballot.announcement}>Foundation poll announcement</ExternalLink>
        <ExternalLink href={ballot.proposal}>Joint proposal</ExternalLink>
      </nav>
    </details>
  </>;
}
