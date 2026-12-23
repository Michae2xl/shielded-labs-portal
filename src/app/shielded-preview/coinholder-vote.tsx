import type { CSSProperties, ReactNode } from 'react';
import { POLLS, SAPLING_COINHOLDERS } from '@/lib/shielded-preview/governance-polls';
import type { TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { headerUrl, VOTE_CHAIN_HOSTS, type AnswerWeight } from '@/lib/shielded-preview/poll-turnout/vote-chain';
import { formatCount } from '@/lib/shielded-preview/poll-turnout/view';
import officialBallot from '@/lib/shielded-preview/poll-turnout/nu71-questions.json';
import { CoinholderActivity } from './coinholder-activity';
import { OutArrow } from './governance-link';
import s from './poll-turnout.module.css';

const zec = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const part = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

const sapling = POLLS['sapling-pause'];
const ballots = [officialBallot, {
  round: sapling.title,
  source: `${VOTE_CHAIN_HOSTS[0].origin}/shielded-vote/v1/round/${SAPLING_COINHOLDERS.round}`,
  questions: [{
    id: 1,
    title: 'Temporarily Disable Sapling Withdrawals',
    paragraphs: ['Do you support temporarily disabling withdrawals in the Sapling pool on January 12th, 2027, until the quantum recovery circuits are live?'],
    options: sapling.ballot.choices,
  }],
}];

export function coinholderPhase(snapshot: TurnoutSnapshot) {
  switch (snapshot.coinholderPhase ?? snapshot.phase) {
    case 'upcoming': return 'Voting upcoming';
    case 'open': return 'Voting open';
    case 'counting': return 'Awaiting tally';
    case 'closed': return snapshot.questions.length && snapshot.questions.every((q) => q.results?.length) ? 'Final results' : 'Tally unavailable';
  }
}

function Chevron() {
  return <svg className={s.qChevron} width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>;
}

export function CoinholderQuestion({ id, label, metric, children }: { id: number; label: string; metric: ReactNode; children: ReactNode }) {
  return <li>
    <details className={s.question}>
      <summary className={s.questionSummary}>
        <span className={s.qNumber}>Q{id}</span>
        <span className={s.qLabel}>{label}</span>
        <span className={s.qMetric}>{metric}</span>
        <Chevron />
      </summary>
      <div className={s.officialQuestion}>{children}</div>
    </details>
  </li>;
}

const ANSWER_ORDER = ['support', 'abstain', 'oppose'];
/** The colour key of an answer, as in the results table: 0 Support, 1 Oppose, 2 Abstain. */
const ANSWER_KEY: Record<string, string> = { support: '0', oppose: '1', abstain: '2' };
const answerKey = (answer: AnswerWeight) => ANSWER_KEY[answer.label.trim().toLowerCase().replace(/\.$/, '')] ?? 'other';
/** Support, Abstain, Oppose, as in the results above; any other answers keep their place after them. */
function inResultOrder(answers: AnswerWeight[]): AnswerWeight[] {
  const rank = (answer: AnswerWeight) => {
    const index = ANSWER_ORDER.indexOf(answer.label.trim().toLowerCase().replace(/\.$/, ''));
    return index < 0 ? ANSWER_ORDER.length : index;
  };
  return [...answers].sort((a, b) => rank(a) - rank(b));
}

function AnswerColumns({ answers, archive }: { answers: AnswerWeight[]; archive: boolean }) {
  const total = answers.reduce((sum, answer) => sum + answer.zec, 0);
  const ordered = archive ? inResultOrder(answers) : answers;
  const color = (answer: AnswerWeight, index: number) => archive ? answerKey(answer) : [0, 2, 1][index];
  return (
    <div className={s.answerChart}>
      <span className={s.answerSplit} aria-hidden="true">
        {ordered.map((answer, index) => answer.zec > 0 && <i key={answer.label} data-answer={color(answer, index)} style={{ flexGrow: answer.zec }} />)}
      </span>
      <ul aria-label="ZEC voting weight by answer">
        {ordered.map((answer, index) => {
          const fraction = total ? answer.zec / total : 0;
          const percentage = fraction > 0 && fraction < 0.001 ? '<0.1%' : part.format(fraction);
          return <li key={answer.label} data-answer={color(answer, index)}>
            <span className={s.answerName}>{answer.label}</span>
            <span className={s.answerValue}><b>{total > 0 ? percentage : '—'}</b><em aria-hidden="true">/</em>{zec.format(answer.zec)} ZEC</span>
          </li>;
        })}
      </ul>
    </div>
  );
}

export function CoinholderVote({ snapshot, walletLogos, now, failed }: { snapshot: TurnoutSnapshot; walletLogos: ReactNode; now: number; failed?: boolean }) {
  const ballot = ballots.find(candidate => candidate.round === snapshot.round);
  const archive = ballot === officialBallot;
  const phase = coinholderPhase(snapshot);
  const published = phase === 'Final results';
  const pending = phase === 'Tally unavailable';
  const statusText = {
    open: 'A cast is one vote commitment on one question. The wallet splits it into up to 16 encrypted shares and schedules each at a random time before the poll closes, so shares reach the chain after the cast. A wallet can make several casts. The final tally shows the ZEC behind each answer.',
    upcoming: 'When voting opens, coinholders can answer each question using their eligible ZEC.',
    counting: 'Voting has closed. Results will appear when the vote chain publishes the final ZEC amounts.',
    closed: pending ? 'Voting has closed. A complete tally for this round is currently unavailable.'
      : archive ? 'Each column shows the ZEC behind one answer, as a share of all ZEC on the question, abstentions included. The same ZEC can be used on different questions.'
      : 'Each column shows the ZEC behind one answer and its share of the total ZEC on the question.',
  }[snapshot.coinholderPhase ?? snapshot.phase];
  const chain = snapshot.bodies.find((body) => body.kind === 'vote-chain');

  const castCount = snapshot.casts?.data;

  return (
    <div className={s.questions}>
      <header className={s.coinHead}>
        <div className={s.coinTitle}><h3 id="coinholder-question-heading">{published ? 'Coinholder results by question' : 'Coinholder activity by question'}</h3><span className={s.phaseBadge}>{phase}</span>{walletLogos}</div>
        <p className={s.questionHint}>{statusText}</p>
        {!published && <p className={s.observation}>
          {castCount && <a href={headerUrl(castCount.height)} target="_blank" rel="noopener noreferrer">Block for cast count ↗</a>}
          {castCount && chain && ' · '}
          {chain && <a href={chain.source.href} target="_blank" rel="noopener noreferrer">Share totals by question ↗</a>}
        </p>}
      </header>
      {!published && chain && <CoinholderActivity snapshot={snapshot} body={chain} now={now} failed={failed} />}
      <ol style={{ '--share-digits': Math.max(1, ...snapshot.questions.map(question => formatCount(question.shares).length)) } as CSSProperties}>
        {snapshot.questions.map((question) => {
          const official = ballot?.questions.find(q => q.id === question.id);
          return <CoinholderQuestion key={question.id} id={question.id} label={question.label} metric={published && question.results
              ? <>{zec.format(question.results.reduce((sum, answer) => sum + answer.zec, 0))} <small>ZEC</small></>
              : <span className={s.qCounts}>
                <span>{formatCount(castCount?.questions[question.id] ?? null)} <small>{castCount?.questions[question.id] === 1 ? 'cast' : 'casts'}</small></span>
                <span>{formatCount(question.shares)} <small>{question.shares === 1 ? 'share' : 'shares'}</small></span>
              </span>}>
            {published && question.results ? <>
              {official && ballot && <p className={s.resultPrompt}><span>{official.paragraphs.at(-1)}</span><a href={ballot.source} target="_blank" rel="noopener noreferrer">Official ballot ↗</a></p>}
              <AnswerColumns answers={question.results} archive={archive} />
            </> : official && ballot ? <>
              <div className={s.officialHeader}>
                <span className={s.officialLabel}>Official question</span>
                <a href={ballot.source} target="_blank" rel="noopener noreferrer">Official ballot source <OutArrow /></a>
              </div>
              <h5>{official.title}</h5>
              {official.paragraphs.map((paragraph, i) => <p key={i} className={i === official.paragraphs.length - 1 ? s.questionPrompt : undefined}>{paragraph}</p>)}
              <ul className={s.answerOptions} aria-label="Answer options">
                {official.options.map((option) => {
                  const label = typeof option === 'string' ? option : option.chainLabel;
                  return <li key={label}>
                    <strong>{label}</strong>
                    {typeof option !== 'string' && <span>{option.detail}</span>}
                  </li>;
                })}
              </ul>
            </> : <p>Official wording is unavailable for this question.</p>}
          </CoinholderQuestion>;
        })}
      </ol>
      {published && chain && <a className={s.resultSource} href={chain.source.href} target="_blank" rel="noopener noreferrer">View this round on the vote chain ↗</a>}
    </div>
  );
}
