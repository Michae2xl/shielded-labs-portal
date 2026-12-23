import type { CSSProperties } from 'react';
import type { AnnouncedBallot, BallotPhase } from '@/lib/shielded-preview/governance-polls';
import s from './poll-site.module.css';

const announcedStatus = { upcoming: 'Polling scheduled', open: 'Polling open', closed: 'Tally awaited' };

function status(group: AnnouncedBallot['electorates'][number], phase: BallotPhase) {
  if (group.source === 'announcement') return announcedStatus[phase];
  return group.unit === 'signalling blocks' ? 'Signalling details pending' : 'Ballot details pending';
}

type Props = { title: string; ballot: AnnouncedBallot; phase: BallotPhase };

export default function AnnouncedPollResults({ title, ballot, phase }: Props) {
  return <>
    <div className={s.resultQuestions} style={{ '--result-choices': ballot.choices.length } as CSSProperties}>
      <article id="round-panels" className={s.resultQuestion} aria-labelledby="round-question">
        <header className={s.resultHead}>
          <span className={s.headName}><span className={s.resultNumber}>Q1</span><h3 id="round-question">{ballot.question}</h3></span>
          {ballot.choices.map(choice => <span key={choice.label} aria-hidden="true">{choice.label}</span>)}
          <span className={s.headTotal} aria-hidden="true">Counted</span>
        </header>
        <div role="table" aria-label={title + ' tallies by electorate'}>
          {ballot.electorates.map(group => (
            <div key={group.name} id={group.unit === 'signalling blocks' ? 'round-miners' : undefined} className={s.resultRow} role="row" data-waiting="true">
              <strong role="rowheader">{group.name}</strong>
              <span role="cell" className={`${s.resultAwaited} ${s.roundStatus}`}>{status(group, phase)}</span>
              <span role="cell" className={s.resultTotal} aria-label={`Count pending in ${group.unit}`}>
                — {group.unit}
              </span>
            </div>
          ))}
        </div>
      </article>
    </div>
    <details id="round-ballot" className={s.audit}>
      <summary className={s.auditHead}><h3>Ballot and sources</h3><small>{ballot.choices.length} choices</small></summary>
      <ol className={s.ballotChoices}>
        {ballot.choices.map(choice => <li key={choice.label}>{choice.detail}</li>)}
      </ol>
      <p className={s.auditSources}>
        <a href={ballot.announcement} target="_blank" rel="noopener noreferrer">Foundation poll announcement ↗</a>
        {' · '}<a href={ballot.proposal} target="_blank" rel="noopener noreferrer">Joint proposal ↗</a>
      </p>
    </details>
  </>;
}
