'use client';

import { auditGroups, listedQuestions, passedOf, resultRows, totalOf, type CheckState, type CoinholderResult, type ResultCheck } from '@/lib/shielded-preview/poll-result/view';
import ResultBreakdown from './result-breakdown';
import s from './poll-site.module.css';

const COUNT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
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
                <span aria-hidden="true" data-answer="1">Abstain</span>
                <span aria-hidden="true" data-answer="2">Oppose</span>
                <span aria-hidden="true" className={s.headTotal}>Counted</span>
              </header>
              <div className={s.resultRows} role="table" aria-label={`Answers to question ${question.id} by electorate`}>
                {resultRows(result, question.id).map((row) => {
                  // NU7.1 publishes Oppose second and displays it to the right of Abstain.
                  const answers = row.answers?.length === 3 ? [row.answers[0], row.answers[2], row.answers[1]] : null;
                  return (
                    <div key={row.id} className={s.resultRow} role="row" data-waiting={answers === null}>
                      <strong role="rowheader">{row.name}</strong>
                      {answers ? (
                        <>
                          <ResultBreakdown answers={answers} unit={row.unit} base={row.base} />
                          <span role="cell" className={s.resultTotal}>{COUNT.format(row.base ?? totalOf(answers))} {row.unit}</span>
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
