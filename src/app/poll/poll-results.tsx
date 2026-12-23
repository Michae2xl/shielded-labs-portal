'use client';

import { useRouter } from 'next/navigation';
import { POLLS, ballotPhase, type PollId } from '@/lib/shielded-preview/governance-polls';
import { RESULT_STEPS, stepsDone } from '@/lib/shielded-preview/poll-result/view';
import type { TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import b from '@/app/shielded-preview/governance-bento.module.css';
import CoinholderResult from './coinholder-result';
import AnnouncedPollResults from './announced-poll-results';
import s from './poll-site.module.css';

const WHEN = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC',
});
const ANNOUNCED_STEPS = ['Poll opens', 'Poll closes', 'Tallies published', 'Verification'];
const ANNOUNCED_STEPS_DONE = { upcoming: 0, open: 1, closed: 2 };
const PHASE = { upcoming: 'Upcoming', open: 'Polling open', closed: 'Awaiting tallies', partial: 'Partial results', published: 'Tallies published', counting: 'Counting', final: 'Final tally' };

type Props = { poll: PollId; now: number; snapshot: TurnoutSnapshot | null; failed: boolean };

export default function PollResults({ poll, now, snapshot, failed }: Props) {
  const router = useRouter();
  const { title, ballot } = POLLS[poll];
  const result = snapshot?.result;
  const announced = ballot && ballotPhase(ballot, now);
  let phase: keyof typeof PHASE | undefined = announced ?? result?.phase;
  const steps = ballot ? ANNOUNCED_STEPS : RESULT_STEPS;
  let completedSteps: number | null = null;
  let stamp: string | null = null;
  let stampLabel = 'Closes';
  if (ballot && announced) {
    completedSteps = ANNOUNCED_STEPS_DONE[announced];
    stamp = ballot.closesAt;
    if (announced === 'closed') {
      stampLabel = 'Closed';
      const released = ballot.electorates.filter(group => group.source === 'vote-chain'
        ? snapshot?.coinholder?.data?.weights?.length === ballot.choices.length
        : group.source === 'helios' && snapshot?.bodies.some(body => body.id === group.electionUuid && body.releasedCounts?.length === ballot.choices.length));
      if (released.length === ballot.electorates.length) {
        phase = 'published';
        completedSteps = 3;
      } else if (released.length > 0) {
        phase = 'partial';
      }
    }
  } else if (result) {
    completedSteps = stepsDone(result, now, Date.parse(result.closesAt));
    stamp = result.phase === 'open' ? result.closesAt : result.checkedAt;
    if (result.phase !== 'open') stampLabel = 'Checked';
  }

  return (
    <section id="coinholder-result" className={`${b.card} ${s.result}`} aria-labelledby="coinholder-result-title">
      <header className={`${b.header} ${s.resultHeader}`}>
        <div className={s.resultTitle}>
          <h2 id="coinholder-result-title">Results</h2>
          {phase && <span className={s.resultPhase} data-phase={phase}>{PHASE[phase]}</span>}
        </div>
        <div className={s.resultTools}>
          {stamp && <time className={b.meta} dateTime={stamp}>{stampLabel} {WHEN.format(new Date(stamp))} UTC</time>}
          <label className={`${b.question} ${s.pollFilter}`}>
            Poll
            <select value={poll} onChange={event => router.push(`?poll=${event.target.value}#poll-results`, { scroll: false })}>
              {Object.entries(POLLS).map(([id, entry]) => <option key={id} value={id}>{entry.title}</option>)}
            </select>
          </label>
        </div>
      </header>
      {completedSteps !== null && (
        <ol className={s.resultSteps} aria-label="Poll progress">
          {steps.map((step, index) => (
            <li key={step} data-state={index < completedSteps ? 'done' : index === completedSteps ? 'current' : 'ahead'} aria-current={index === completedSteps ? 'step' : undefined}>
              <span className={s.stepDot} aria-hidden="true" />
              <span>{step}</span>
            </li>
          ))}
        </ol>
      )}
      {ballot && announced && <AnnouncedPollResults snapshot={snapshot} failed={failed} title={title} ballot={ballot} phase={announced} now={now} />}
      {!ballot && result && <CoinholderResult result={result} />}
      {!ballot && !result && (
        <p className={s.resultWaiting}>
          {failed ? 'The NU7.1 tally is unavailable.' : 'Loading the NU7.1 tally…'}{' '}
          <a href="https://forum.zcashcommunity.com/t/nu7-1-polling-results/59819">Published results ↗</a>
        </p>
      )}
      <p className={b.note}>All poll results are advisory and non-binding.</p>
    </section>
  );
}
