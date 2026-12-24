import type { CSSProperties } from 'react';
import { ballotPhase, panelElectionId, type AnnouncedBallot, type AnnouncedElectorate, type BallotPhase } from '@/lib/shielded-preview/governance-polls';
import type { BodyTurnout, TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { announcedAuditGroups, finalMinerCounts, panelLinks } from '@/lib/shielded-preview/poll-result/announced-verification';
import { saplingMinerPoll } from '@/lib/shielded-preview/miner-poll/poll';
import { VOTE_CHAIN_HOSTS, voteSummaryUrl } from '@/lib/shielded-preview/poll-turnout/vote-chain';
import { acceptedSharesLabel, formatCount, stampLabel } from '@/lib/shielded-preview/poll-turnout/view';
import { ResultQuestion, ResultVerification } from './result-layout';
import ResultBreakdown from './result-breakdown';
import ExternalLink from './external-link';
import s from './poll-site.module.css';

const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });

// Keep the distribution and choice columns aligned with the published results.
function EmptyAnswers({ choices }: { choices: AnnouncedBallot['choices'] }) {
  return <>
    <span className={s.emptyResult} aria-hidden="true" />
    {choices.map(choice => <span key={choice.label} className={s.emptyResult} aria-hidden="true" />)}
  </>;
}

type CoinholderGroup = Extract<AnnouncedElectorate, { source: 'vote-chain' }>;
function CoinholderRow({ group, ballot, reading, casts, now, failed }: {
  group: CoinholderGroup; ballot: AnnouncedBallot; reading: TurnoutSnapshot['coinholder']; casts: TurnoutSnapshot['casts']; now: number; failed: boolean;
}) {
  const phase = ballotPhase({ opensOn: ballot.opensOn, closesAt: group.closesAt }, now);
  const weights = phase === 'closed' ? reading?.data?.weights : null;
  const answers = weights?.length === ballot.choices.length ? ballot.choices.map((choice, i) => ({ label: choice.label, zec: weights[i] })) : null;
  const url = voteSummaryUrl(VOTE_CHAIN_HOSTS[0].origin, group.round);
  const details = <small className={s.roundStatus}>
    <ExternalLink href={url}>Vote chain</ExternalLink>
    {reading?.observedAt && <time dateTime={reading.observedAt}>
      {failed || reading.state === 'stale' ? 'Last available' : 'Read'} {stampLabel(Date.parse(reading.observedAt))}
    </time>}
  </small>;
  const shares = reading?.data?.shares;
  const castCount = casts?.data?.questions[1];
  const summary = [
    castCount != null && `${formatCount(castCount)} ${castCount === 1 ? 'cast' : 'casts'}`,
    castCount != null && casts?.observedAt && (failed || casts.state === 'stale') && `Last available ${stampLabel(Date.parse(casts.observedAt))}`,
    shares != null && acceptedSharesLabel(shares),
    (phase === 'closed' ? 'Closed ' : 'Closes ') + stampLabel(Date.parse(group.closesAt)),
  ].filter(Boolean).join(' · ');
  return <div className={s.resultRow} role="row">
    <strong role="rowheader">{answers ? group.name : <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Coinholders vote chain">{group.name}</a>}</strong>
    {answers ? <ResultBreakdown answers={answers} unit="ZEC" source={details} countFormat={format} /> : <EmptyAnswers choices={ballot.choices} />}
    <span role="cell" className={s.resultTotal} data-count={answers ? 'ZEC' : 'shares'} data-pending={shares == null || undefined}
      title={answers ? undefined : summary} aria-label={answers ? undefined : summary}>
      {answers ? format.format(answers.reduce((total, answer) => total + answer.zec, 0)) + ' ZEC'
        : shares != null ? acceptedSharesLabel(shares) : '— shares'}
      {(failed || reading?.state === 'stale' || reading?.state === 'unavailable') && <small>{reading?.data ? 'Last available' : 'Turnout unavailable'}</small>}
    </span>
  </div>;
}

function MinerRow({ choices, reading, failed }: {
  choices: AnnouncedBallot['choices']; reading: TurnoutSnapshot['miners']; failed: boolean;
}) {
  const data = reading?.data;
  const counts = finalMinerCounts(reading, failed);
  const status = failed || reading?.state === 'stale' ? (data ? 'Last available' : 'Tally unavailable')
    : reading?.state === 'unavailable' ? 'Tally unavailable'
    : data?.phase === 'upcoming' ? 'Not started' : data?.phase === 'confirming' ? 'Confirming' : null;
  const label = data ? formatCount(data.withBallot) + (data.withBallot === 1 ? ' signalling block' : ' signalling blocks') : '— signalling blocks';
  return <div className={s.resultRow} role="row">
    <strong role="rowheader"><a href={saplingMinerPoll.announcement} target="_blank" rel="noopener noreferrer">Miners</a></strong>
    {counts && data ? <ResultBreakdown unit="blocks" base={data.tallied}
      answers={choices.map((choice, index) => ({ label: choice.label, zec: counts[index] }))}
      source={<small className={s.roundStatus}>Share of all {formatCount(data.tallied)} blocks</small>} />
      : <EmptyAnswers choices={choices} />}
    <span role="cell" className={s.resultTotal} data-count="blocks" data-pending={!data || undefined}
      title={data ? stampLabel(Date.parse(data.updatedAt)) : undefined}>
      <ExternalLink href={saplingMinerPoll.tally} aria-label={'Official miner tally, ' + label}>
        {formatCount(data?.withBallot ?? null)} {data?.withBallot === 1 ? 'block' : 'blocks'}
      </ExternalLink>
      {status && <small>{status}</small>}
    </span>
  </div>;
}

type PanelProps = { group: AnnouncedElectorate; choices: AnnouncedBallot['choices']; phase: BallotPhase; reading?: BodyTurnout; failed: boolean };

function PanelRow({ group, choices, phase, reading, failed }: PanelProps) {
  const { ballotUrl, turnoutUrl, system } = group.source === 'helios' || group.source === 'siv' ? panelLinks(group) : {};
  const counts = phase === 'closed' ? reading?.releasedCounts : undefined;
  const answers = counts?.length === choices.length ? choices.map((choice, index) => ({ label: choice.label, zec: counts[index] })) : null;
  const count = reading?.value;
  const eligible = reading?.eligible;
  const blanks = group.source === 'helios' && answers ? reading?.blankBallots : undefined;
  const blankLabel = blanks ? `${formatCount(blanks)} blank ${blanks === 1 ? 'ballot' : 'ballots'}` : null;
  const ballots = count === 1 ? 'ballot' : 'ballots';
  let total = `— ${group.unit}`;
  let countLabel = `Count pending in ${group.unit}`;
  if (count != null) {
    total = eligible == null ? `${count} ${ballots}` : `${count} of ${eligible}`;
    countLabel = `${count} ${ballots} cast` + (eligible == null ? '' : ` of ${eligible} eligible voters`);
  }
  const stale = failed || reading?.state === 'stale';
  const status = !ballotUrl ? null
    : count == null && (failed || reading?.state === 'unavailable') ? 'Turnout unavailable'
    : stale ? 'Last available'
    : phase === 'closed' && reading?.tallyMismatch ? 'Tally mismatch' : null;
  const countSummary = [countLabel, blankLabel, status].filter(Boolean).join(', ');
  const stamp = reading?.observedAt && <time dateTime={reading.observedAt}>{stale ? 'Last available' : 'Read'} {stampLabel(Date.parse(reading.observedAt))}</time>;
  return (
    <div className={s.resultRow} role="row" data-waiting={group.source === 'pending' || undefined}>
      <strong role="rowheader">{ballotUrl && !answers
        ? <a href={ballotUrl} target="_blank" rel="noopener noreferrer" aria-label={group.name + ' ballot on ' + system}>{group.name}</a>
        : group.name}</strong>
      {answers && ballotUrl ? (
        <ResultBreakdown answers={answers} unit={group.unit} source={
          <small className={s.roundStatus}>
            <ExternalLink href={ballotUrl} aria-label={group.name + ' published tally on ' + system}>Tally published</ExternalLink>
            {stamp}
            {blankLabel && <span>{blanks === count ? 'No answers selected' : 'Percentages exclude blank ballots'}</span>}
          </small>
        } />
      ) : <EmptyAnswers choices={choices} />}
      <span role="cell" className={s.resultTotal} data-pending={count == null || undefined}
        title={reading?.observedAt ? stampLabel(Date.parse(reading.observedAt)) : undefined} aria-label={countSummary}>
        {turnoutUrl ? <ExternalLink href={turnoutUrl} aria-label={group.name + (group.source === 'helios' ? ' voter list, ' : ' public turnout, ') + countLabel}>{total}</ExternalLink> : total}
        {blankLabel && <small>{blankLabel}</small>}
        {status && !answers && <small>{status}</small>}
      </span>
    </div>
  );
}

type Props = { title: string; ballot: AnnouncedBallot; phase: BallotPhase; now: number; snapshot: TurnoutSnapshot | null; failed: boolean };

function BallotDetails({ ballot }: { ballot: AnnouncedBallot }) {
  return (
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
  );
}

export default function AnnouncedPollResults({ title, ballot, phase, now, snapshot, failed }: Props) {
  const released = finalMinerCounts(snapshot?.miners, failed) !== null || ballot.electorates.some(group => group.source === 'vote-chain'
    ? now >= Date.parse(group.closesAt) && snapshot?.coinholder?.data?.weights?.length === ballot.choices.length
    : phase === 'closed' && snapshot?.bodies.some(body => body.id === panelElectionId(group) && body.releasedCounts?.length === ballot.choices.length));
  const coinClose = ballot.electorates.find(group => group.source === 'vote-chain')?.closesAt;
  const notice = released ? null : phase === 'closed' ? 'Awaiting published results'
    : coinClose && coinClose !== ballot.closesAt
      ? <>Results after each poll closes · Coinholders <time dateTime={coinClose}>{stampLabel(Date.parse(coinClose))}</time> · Panels <time dateTime={ballot.closesAt}>{stampLabel(Date.parse(ballot.closesAt))}</time></>
      : <>Results after voting closes on <time dateTime={ballot.closesAt}>{stampLabel(Date.parse(ballot.closesAt))}</time></>;
  return <>
    <div className={s.resultQuestions} style={{ '--result-choices': ballot.choices.length } as CSSProperties}>
      <ResultQuestion id={1} headingId="round-question" label={ballot.question}
        answers={ballot.choices.map(choice => choice.label)} totalLabel="Turnout" notice={notice}
        tableLabel={title + ' tallies by electorate'} details={<BallotDetails ballot={ballot} />}>
        {ballot.electorates.map(group => group.source === 'vote-chain'
          ? <CoinholderRow key={group.name} group={group} ballot={ballot} reading={snapshot?.coinholder} casts={snapshot?.casts} now={now} failed={failed} />
          : group.source === 'miners'
          ? <MinerRow key={group.name} choices={ballot.choices} reading={snapshot?.miners} failed={failed} />
          : <PanelRow key={group.name} group={group} choices={ballot.choices} failed={failed}
            phase={group.source === 'helios' ? ballotPhase({ opensOn: group.opensAt, closesAt: ballot.closesAt }, now) : phase}
            reading={snapshot?.bodies.find(body => body.id === panelElectionId(group))} />
        )}
      </ResultQuestion>
    </div>
    <ResultVerification groups={announcedAuditGroups(ballot, snapshot, now, failed)} />
  </>;
}
