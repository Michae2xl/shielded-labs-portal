import type { ReactNode } from 'react';
import { passedOf, type AuditGroup, type CheckState, type ResultCheck } from '@/lib/shielded-preview/poll-result/view';
import ExternalLink from './external-link';
import s from './poll-site.module.css';

type QuestionProps = {
  id: number;
  label: string;
  headingId?: string;
  answers: string[];
  totalLabel: string;
  tableLabel: string;
  notice?: ReactNode;
  children: ReactNode;
  details?: ReactNode;
};

export function ResultQuestion({ id, label, headingId, answers, totalLabel, tableLabel, notice, children, details }: QuestionProps) {
  const table = <div className={s.resultRows} role="table" aria-label={tableLabel}>{children}</div>;
  return (
    <article className={s.resultQuestion} aria-label={`Question ${id}: ${label}`}>
      <header className={s.resultHead}>
        <span className={s.headName}><span className={s.resultNumber}>Q{id}</span><h3 id={headingId}>{label}</h3></span>
        {answers.map((answer, column) => <span key={answer} aria-hidden="true" data-answer={column}>{answer}</span>)}
        <span aria-hidden="true" className={s.headTotal}>{totalLabel}</span>
      </header>
      {notice ? <div className={s.pendingGrid}>
        <div className={s.resultNotice}>{notice}</div>
        {table}
      </div> : table}
      {details}
    </article>
  );
}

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

function stateOf(checks: ResultCheck[]): CheckState {
  if (checks.some(check => check.state === 'failed')) return 'failed';
  return checks.length && checks.every(check => check.state === 'passed') ? 'passed' : 'pending';
}

function AuditCount({ checks }: { checks: ResultCheck[] }) {
  const failed = checks.filter(check => check.state === 'failed').length;
  const passed = passedOf(checks);
  if (failed) return <span className={s.auditCount}>{failed} {failed === 1 ? 'does' : 'do'} not match</span>;
  if (!passed) return <span className={s.auditCount}>Pending</span>;
  return (
    <span className={s.auditCount}>
      {passed === checks.length && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>}
      {passed}/{checks.length} checked
    </span>
  );
}

export function ResultVerification({ groups }: { groups: AuditGroup[] }) {
  const allChecks = groups.flatMap(group => group.checks);
  return (
    <details className={s.audit} data-state={stateOf(allChecks)}>
      <summary className={s.auditHead}>
        <h3>Verification</h3>
        <small>{groups.length} electorates</small>
        <AuditCount checks={allChecks} />
      </summary>
      {groups.map(group => (
        <details key={group.id} className={s.auditGroup} data-state={stateOf(group.checks)}>
          <summary>
            <strong>{group.name}</strong>
            <small>{group.system}</small>
            <AuditCount checks={group.checks} />
          </summary>
          <ul className={s.resultChecks}>
            {group.checks.map(check => (
              <li key={check.id} data-state={check.state}>
                <CheckMark state={check.state} />
                <div><strong>{check.label}</strong><span>{check.detail}</span></div>
                <em>{CHECK[check.state]}</em>
              </li>
            ))}
          </ul>
          {group.fingerprint && <p className={s.resultFingerprint}>Tally SHA-256 <code>{group.fingerprint}</code></p>}
          {group.note && <p className={s.auditNote}>{group.note}</p>}
          {group.sources.length > 0 && <p className={s.auditSources}>Read from{' '}{group.sources.map((source, index) => (
            <span key={source.href}>{index > 0 && ' · '}<ExternalLink href={source.href}>{source.label}</ExternalLink></span>
          ))}</p>}
        </details>
      ))}
    </details>
  );
}
