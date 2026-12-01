'use client';

import { useEffect, useState } from 'react';
import { RESULT_STEPS, auditGroups, listedQuestions, passedOf, resultRows, share, stepsDone, totalOf, type CheckState, type CoinholderResult, type ResultAnswer } from '@/lib/shielded-preview/poll-result/view';
import b from '@/app/shielded-preview/governance-bento.module.css';
import s from './poll-site.module.css';

const WHEN = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const when = (iso: string) => `${WHEN.format(new Date(iso))} UTC`;
const COUNT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const PERCENT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const PHASE = { open: 'Polling open', counting: 'Counting', final: 'Final tally' } as const;
const CHECK: Record<CheckState, string> = { passed: 'Passed', pending: 'Awaited', failed: 'Does not match' };

function CheckMark({ state }: { state: CheckState }) {
  return (
    <svg className={s.checkMark} data-state={state} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      {state === 'passed' && <path d="m8 12.5 2.8 2.8L16.2 9.5" />}
      {state === 'failed' && <path d="M9 9l6 6M15 9l-6 6" />}
      {state === 'pending' && <path d="M12 7.5V12l2.6 1.6" />}
    </svg>
  );
}

/** The poll's results: the steps until the tally, each electorate's answers side by side, and each check made on them. */
export default function CoinholderResult({ result }: { result: CoinholderResult }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, []);
  const done = stepsDone(result, now ?? 0, Date.parse(result.closesAt));
  const questions = listedQuestions(result);
  return (
    <section className={`${b.card} ${s.result}`} id="coinholder-result" aria-labelledby="coinholder-result-title">
      <header className={`${b.header} ${s.resultHeader}`}>
        <div className={s.resultTitle}>
          <h2 id="coinholder-result-title">Results</h2>
          <span className={s.resultPhase} data-phase={result.phase}>{PHASE[result.phase]}</span>
        </div>
        <span className={b.meta}>{result.phase === 'open' ? `Closes ${when(result.closesAt)}` : result.checkedAt ? `Checked ${when(result.checkedAt)}` : null}</span>
      </header>

      <ol className={s.resultSteps} aria-label="From the close of the poll to the verified tally">
        {RESULT_STEPS.map((step, index) => (
          <li key={step} data-state={index < done ? 'done' : index === done ? 'current' : 'ahead'} aria-current={index === done ? 'step' : undefined}>
            <span className={s.stepDot} aria-hidden="true" />
            <span>{step}</span>
          </li>
        ))}
      </ol>

      {questions.length > 0 ? (
        <div className={s.resultQuestions}>
          <div className={s.resultHead} aria-hidden="true">
            <span className={s.headSupport}>Support</span>
            <span className={s.headScale}><i>0%</i><i>50%</i><i>100%</i></span>
            <span className={s.headOppose}>Oppose</span>
            <span className={s.headAbstain}>Abstain</span>
            <span className={s.headTotal}>Counted</span>
          </div>
          {questions.map((question) => (
            <article key={question.id} className={s.resultQuestion} aria-label={`Question ${question.id}: ${question.label}`}>
              <header>
                <span className={s.resultNumber}>Q{question.id}</span>
                <h3>{question.label}</h3>
              </header>
              <div className={s.resultRows} role="table" aria-label={`Answers to question ${question.id} by electorate`}>
                {resultRows(result, question.id).map((row) => {
                  const cells = row.answers?.length === 3 ? row.answers.map((answer) => ({ answer, percent: share(answer, row.answers!) })) : null;
                  const figure = (cell: { answer: ResultAnswer; percent: number | null }) => (cell.percent === null ? '—' : `${PERCENT.format(cell.percent)}%`);
                  const spoken = (cell: { answer: ResultAnswer; percent: number | null }) => `${cell.answer.label}: ${cell.percent === null ? 'no votes' : `${PERCENT.format(cell.percent)}%`}, ${COUNT.format(cell.answer.zec)} ${row.unit}`;
                  return (
                    <div key={row.id} className={s.resultRow} role="row" data-waiting={cells === null}>
                      <strong role="rowheader">{row.name}</strong>
                      {cells ? (
                        <>
                          <span role="cell" className={s.cellSupport} aria-label={spoken(cells[0])}><b>{figure(cells[0])}</b><i>{COUNT.format(cells[0].answer.zec)}</i></span>
                          <span className={s.resultBar} aria-hidden="true">
                            <span data-answer="0" style={{ width: `${cells[0].percent ?? 0}%` }} />
                            <span data-answer="2" style={{ width: `${cells[2].percent ?? 0}%` }} />
                            <span data-answer="1" style={{ width: `${cells[1].percent ?? 0}%` }} />
                          </span>
                          <span role="cell" className={s.cellOppose} aria-label={spoken(cells[1])}><b>{figure(cells[1])}</b><i>{COUNT.format(cells[1].answer.zec)}</i></span>
                          <span role="cell" className={s.cellAbstain} aria-label={spoken(cells[2])}><b>{figure(cells[2])}</b><i>{COUNT.format(cells[2].answer.zec)}</i></span>
                          <span role="cell" className={s.resultTotal}>{COUNT.format(totalOf(row.answers!))} {row.unit}</span>
                        </>
                      ) : <span role="cell" className={s.resultAwaited}>Tally awaited</span>}
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className={s.resultWaiting}>
          {result.phase === 'open'
            ? 'The answers stay encrypted while the poll is open. They appear here when the vote chain and each panel publish their tally.'
            : 'The poll has closed. The answers appear here when the vote chain and each panel publish their tally.'}
        </p>
      )}

      <div className={s.audit}>
        <h3>Verification</h3>
        {auditGroups(result).map((group) => {
          const passed = passedOf(group.checks);
          const failed = group.checks.filter((check) => check.state === 'failed').length;
          return (
            <details key={group.id} className={s.auditGroup} data-state={failed ? 'failed' : passed === group.checks.length ? 'passed' : 'pending'}>
              <summary>
                <strong>{group.name}</strong>
                <small>{group.system}</small>
                <span className={s.auditCount}>
                  {failed > 0 ? `${failed} does not match` : <><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>{passed}/{group.checks.length} checked</>}
                </span>
              </summary>
              <ul className={s.resultChecks}>
                {group.checks.map((check) => (
                  <li key={check.id} data-state={check.state}>
                    <CheckMark state={check.state} />
                    <div><strong>{check.label}</strong><span>{check.detail}</span></div>
                    <em>{CHECK[check.state]}</em>
                  </li>
                ))}
              </ul>
              {group.fingerprint && <p className={s.resultFingerprint}>Tally SHA-256 <code>{group.fingerprint}</code></p>}
              <p className={s.auditSources}>Read from{' '}{group.sources.map((source, index) => <span key={source.href}>{index > 0 && ' · '}<a href={source.href} target="_blank" rel="noopener noreferrer">{source.label} ↗</a></span>)}</p>
            </details>
          );
        })}
      </div>

      <p className={b.note}>All poll results are advisory and non-binding.</p>
    </section>
  );
}
