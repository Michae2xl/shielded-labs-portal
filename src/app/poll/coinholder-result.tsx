'use client';

import { auditGroups, listedQuestions, resultRows, totalOf, type CoinholderResult } from '@/lib/shielded-preview/poll-result/view';
import ResultBreakdown from './result-breakdown';
import { ResultQuestion, ResultVerification } from './result-layout';
import s from './poll-site.module.css';

const COUNT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** The NU7.1 answer breakdown and the checks behind each published tally. */
export default function CoinholderResult({ result }: { result: CoinholderResult }) {
  const questions = listedQuestions(result);
  return (
    <>
      {questions.length > 0 ? (
        <div className={s.resultQuestions}>
          {questions.map((question) => (
            <ResultQuestion key={question.id} id={question.id} label={question.label}
              answers={['Support', 'Abstain', 'Oppose']} totalLabel="Counted"
              tableLabel={`Answers to question ${question.id} by electorate`}>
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
            </ResultQuestion>
          ))}
        </div>
      ) : (
        <p className={s.resultWaiting}>
          {result.phase === 'open'
            ? 'The answers stay encrypted while the poll is open. They appear here when the vote chain and each panel publish their tally.'
            : 'The poll has closed. The answers appear here when the vote chain and each panel publish their tally.'}
        </p>
      )}

      <ResultVerification groups={auditGroups(result)} />
    </>
  );
}
