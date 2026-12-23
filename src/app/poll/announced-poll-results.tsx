import type { CSSProperties } from 'react';
import { ballotPhase, type AnnouncedBallot, type AnnouncedElectorate, type BallotPhase } from '@/lib/shielded-preview/governance-polls';
import type { BodyTurnout, TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { heliosUrls } from '@/lib/shielded-preview/poll-turnout/helios';
import { stampLabel } from '@/lib/shielded-preview/poll-turnout/view';
import s from './poll-site.module.css';

const announcedStatus = { upcoming: 'Polling scheduled', open: 'Polling open', closed: 'Tally awaited' };

type PanelProps = { group: AnnouncedElectorate; choices: AnnouncedBallot['choices']; phase: BallotPhase; reading?: BodyTurnout; failed: boolean };

function PanelRow({ group, choices, phase, reading, failed }: PanelProps) {
  const urls = group.source === 'helios' ? heliosUrls(group.electionUuid) : null;
  const answers = phase === 'closed' ? reading?.releasedCounts : undefined;
  const status = answers ? 'Tally published' : group.source !== 'pending' ? announcedStatus[phase]
    : group.unit === 'signalling blocks' ? 'Signalling details pending' : 'Ballot details pending';
  const counted = reading?.value != null && reading.eligible != null;
  const total = counted ? `${reading.value} of ${reading.eligible}` : `— ${group.unit}`;
  const countLabel = counted ? `${reading.value} ${reading.value === 1 ? 'ballot' : 'ballots'} cast of ${reading.eligible} eligible voters` : `Count pending in ${group.unit}`;
  return (
    <div id={group.unit === 'signalling blocks' ? 'round-miners' : undefined} className={s.resultRow} role="row" data-waiting={group.source === 'pending' || undefined}>
      <strong role="rowheader">{group.name}</strong>
      <span role="cell" className={`${s.resultAwaited} ${s.roundStatus}`} data-tallied={answers ? true : undefined}>
        {status}
        {group.source === 'announcement' && <small>Turnout source pending</small>}
        {urls && <a href={urls.election + '/view'} target="_blank" rel="noopener noreferrer" aria-label={group.name + ' ballot on Helios'}>Helios ballot ↗</a>}
        {reading?.observedAt && <time dateTime={reading.observedAt}>{failed || reading.state === 'stale' ? 'Last available' : 'Read'} {stampLabel(Date.parse(reading.observedAt))}</time>}
        {urls && !counted && (failed || reading?.state === 'unavailable') && <small>Turnout unavailable</small>}
      </span>
      {answers?.map((count, i) => <span key={choices[i].label} role="cell" className={s.roundChoice} data-label={choices[i].label} aria-label={choices[i].label + ': ' + count}><b>{count}</b></span>)}
      <span role="cell" className={s.resultTotal} aria-label={countLabel}>
        {urls ? <a href={urls.voterList} target="_blank" rel="noopener noreferrer" aria-label={group.name + ' voter list, ' + countLabel}>{total}</a> : total}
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
          {ballot.choices.map(choice => <span key={choice.label} aria-hidden="true">{choice.label}</span>)}
          <span className={s.headTotal} aria-hidden="true">Turnout</span>
        </header>
        <div role="table" aria-label={title + ' tallies by electorate'}>
          {ballot.electorates.map(group => (
            <PanelRow key={group.name} group={group} choices={ballot.choices} failed={failed}
              phase={group.source === 'helios' ? ballotPhase({ opensOn: group.opensAt, closesAt: ballot.closesAt }, now) : phase}
              reading={group.source === 'helios' ? snapshot?.bodies.find(body => body.id === group.electionUuid) : undefined} />
          ))}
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
        <a href={ballot.announcement} target="_blank" rel="noopener noreferrer">Foundation poll announcement <span aria-hidden="true">↗</span></a>
        <a href={ballot.proposal} target="_blank" rel="noopener noreferrer">Joint proposal <span aria-hidden="true">↗</span></a>
      </nav>
    </details>
  </>;
}
