import type { ReactNode } from 'react';
import { share, totalOf, type ResultAnswer } from '@/lib/shielded-preview/poll-result/view';
import s from './poll-site.module.css';

const COUNT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const PERCENT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

type Props = { answers: ResultAnswer[]; unit: string; base?: number; source?: ReactNode; countFormat?: Intl.NumberFormat };

/** One electorate's published answers, in the same order as the column headings. */
export default function ResultBreakdown({ answers, unit, base, source, countFormat = COUNT }: Props) {
  const answered = totalOf(answers);
  const cells = answers.map(answer => ({ answer, percent: share(answer, answers, base ?? answered) }));
  const segments = cells.map(({ percent }, column) => ({ key: String(column), percent: percent ?? 0 }));
  // The archived miner poll includes blocks that left this question unanswered.
  if (base) {
    const unanswered = (base - answered) / base * 100;
    if (unanswered > 0.05) segments.splice(-1, 0, { key: 'none', percent: unanswered });
  }
  return <>
    <span className={s.split} data-source={source ? true : undefined} role={source ? 'cell' : undefined} aria-hidden={source ? undefined : true}>
      <span className={s.splitTrack} aria-hidden="true">
        {segments.filter(segment => segment.percent > 0).map(segment => (
          <i key={segment.key} data-answer={segment.key} style={{ flexGrow: segment.percent }} />
        ))}
      </span>
      {source}
    </span>
    {cells.map(({ answer, percent }, column) => {
      const figure = percent === null ? null : PERCENT.format(percent) + '%';
      const count = countFormat.format(answer.zec);
      return (
        <span key={answer.label} role="cell" className={s.resultCell} data-answer={column} data-label={answer.label}
          aria-label={answer.label + ': ' + (figure ?? 'no votes') + ', ' + count + ' ' + unit}>
          <b>{figure ?? '—'}</b><em aria-hidden="true">/</em><i>{count}</i>
        </span>
      );
    })}
  </>;
}
