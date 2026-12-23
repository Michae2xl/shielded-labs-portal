'use client';

import { auditGroups, listedQuestions, passedOf, resultRows, share, totalOf, type CheckState, type CoinholderResult, type ResultAnswer, type ResultCheck } from '@/lib/shielded-preview/poll-result/view';
import s from './poll-site.module.css';

const COUNT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const PERCENT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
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

/** A slim split of one electorate's answers: Support from the left, Oppose from the right, Abstain between them. */
function SplitBar({ cells, base }: { cells: { answer: ResultAnswer; percent: number | null }[]; base?: number }) {
  const [support, oppose, abstain] = cells.map((cell) => cell.percent ?? 0);
  const rest = base ? Math.max(0, 100 - support - oppose - abstain) : 0;
  const part = (answer: string, percent: number) => percent > 0 && <i key={answer} data-answer={answer} style={{ flexGrow: percent }} />;
  return <span className={s.split} aria-hidden="true"><span className={s.splitTrack}>{part('0', support)}{part('2', abstain)}{rest > 0.05 && part('none', rest)}{part('1', oppose)}</span></span>;
}

/** Failed when any check fails, passed when all pass, awaited otherwise. */
const stateOf = (checks: ResultCheck[]): CheckState => (checks.some((check) => check.state === 'failed') ? 'failed' : passedOf(checks) === checks.length ? 'passed' : 'pending');

/** "4/4 checked" with a tick, or how many checks do not match. */
function AuditCount({ checks }: { checks: ResultCheck[] }) {
  const failed = checks.filter((check) => check.state === 'failed').length;
  return (
    <span className={s.auditCount}>
      {failed > 0 ? `${failed} ${failed === 1 ? 'does' : 'do'} not match` : <><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>{passedOf(checks)}/{checks.length} checked</>}
    </span>
  );
}

/** The NU7.1 answer breakdown and the checks behind each published tally. */
export default function CoinholderResult({ result }: { result: CoinholderResult }) {
  const questions = listedQuestions(result);
  const groups = auditGroups(result);
  const allChecks = groups.flatMap((group) => group.checks);
  return (
    <>
      {questions.length > 0 ? (
        <div className={s.resultQuestions}>
          {questions.map((question) => (
            <article key={question.id} className={s.resultQuestion} aria-label={`Question ${question.id}: ${question.label}`}>
              <header className={s.resultHead}>
                <span className={s.headName}><span className={s.resultNumber}>Q{question.id}</span><h3>{question.label}</h3></span>
                <span aria-hidden="true" data-answer="0">Support</span>
                <span aria-hidden="true" data-answer="2">Abstain</span>
                <span aria-hidden="true" data-answer="1">Oppose</span>
                <span aria-hidden="true" className={s.headTotal}>Counted</span>
              </header>
              <div className={s.resultRows} role="table" aria-label={`Answers to question ${question.id} by electorate`}>
                {resultRows(result, question.id).map((row) => {
                  const cells = row.answers?.length === 3 ? row.answers.map((answer) => ({ answer, percent: share(answer, row.answers!, row.base) })) : null;
                  const figure = (cell: { answer: ResultAnswer; percent: number | null }) => (cell.percent === null ? '—' : `${PERCENT.format(cell.percent)}%`);
                  const spoken = (cell: { answer: ResultAnswer; percent: number | null }) => `${cell.answer.label}: ${cell.percent === null ? 'no votes' : `${PERCENT.format(cell.percent)}%`}, ${COUNT.format(cell.answer.zec)} ${row.unit}`;
                  return (
                    <div key={row.id} className={s.resultRow} role="row" data-waiting={cells === null}>
                      <strong role="rowheader">{row.name}</strong>
                      {cells && <SplitBar cells={cells} base={row.base} />}
                      {cells ? (
                        <>
                          {([[cells[0], 0], [cells[2], 2], [cells[1], 1]] as const).map(([cell, index]) => (
                            <span key={cell.answer.label} role="cell" className={s.resultCell} data-answer={index} aria-label={spoken(cell)}><b>{figure(cell)}</b><em aria-hidden="true">/</em><i>{COUNT.format(cell.answer.zec)}</i></span>
                          ))}
                          <span role="cell" className={s.resultTotal}>{COUNT.format(row.base ?? totalOf(row.answers!))} {row.unit}</span>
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

      <details className={s.audit} data-state={stateOf(allChecks)}>
        <summary className={s.auditHead}>
          <h3>Verification</h3>
          <small>{groups.length} electorates</small>
          <AuditCount checks={allChecks} />
        </summary>
        {groups.map((group) => (
          <details key={group.id} className={s.auditGroup} data-state={stateOf(group.checks)}>
            <summary>
              <strong>{group.name}</strong>
              <small>{group.system}</small>
              <AuditCount checks={group.checks} />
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
            {group.note && <p className={s.auditNote}>{group.note}</p>}
            <p className={s.auditSources}>Read from{' '}{group.sources.map((source, index) => <span key={source.href}>{index > 0 && ' · '}<a href={source.href} target="_blank" rel="noopener noreferrer">{source.label} ↗</a></span>)}</p>
          </details>
        ))}
      </details>
    </>
  );
}
