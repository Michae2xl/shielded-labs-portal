import type { CSSProperties } from 'react';
import type { ShareQueue } from '@/lib/shielded-preview/poll-turnout/share-queue';
import type { BodyTurnout, TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { dayLabel, formatCount, stampLabel } from '@/lib/shielded-preview/poll-turnout/view';
import s from './coinholder-activity.module.css';

const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 });
const DAY = 86_400_000;
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });

/** A count short enough to sit on a day's bar: 21,247 reads as 21.2k. */
const short = (value: number): string => (value < 1_000 ? String(value) : `${(value / 1_000).toFixed(value < 100_000 ? 1 : 0)}k`);

/** When a figure was read; a reading kept from before the source stopped answering says so. */
function Observed({ at, stale }: { at?: string | null; stale?: boolean }) {
  if (!at) return <span className={s.observed}>Awaiting a reading</span>;
  return (
    <span className={s.observed}>
      {stale ? 'Last available' : 'Observed'} <time dateTime={at}>{stampLabel(Date.parse(at))}</time>
    </span>
  );
}

/** A few shares are always mid-proof; only a real backlog (1% of the queue, or 50 shares) is called late. */
function QueueHealth({ queue }: { queue: ShareQueue }) {
  const late = queue.overdue + queue.failed;
  const servers = queue.servers === queue.asked ? `${queue.asked} servers answering` : `${queue.servers} of ${queue.asked} servers answering`;
  const behind = late >= Math.max(50, queue.waiting / 100);
  return <span className={s.line}>{servers}{behind ? `, ${formatCount(late)} shares running late` : ''}</span>;
}

/** Shares by the UTC day of their submission time: sent in a solid bar, still scheduled in an outlined one. */
function SharesByDay({ queue, now }: { queue: ShareQueue; now: number }) {
  const top = Math.max(1, ...queue.days.map((d) => d.sent + d.waiting));
  const today = Math.floor(now / DAY) * DAY;
  return (
    <section className={s.days} aria-labelledby="coinholder-shares-by-day">
      <header className={s.daysHead}>
        <h4 id="coinholder-shares-by-day">Shares by day</h4>
        <ul className={s.legend}>
          <li><i className={s.keySent} aria-hidden="true" />Sent to the chain</li>
          <li><i className={s.keyWaiting} aria-hidden="true" />Scheduled</li>
        </ul>
      </header>
      <ol className={s.columns} style={{ '--days': queue.days.length } as CSSProperties}>
        {queue.days.map((d) => {
          const total = d.sent + d.waiting;
          const spoken = `${dayLabel(d.day)}: ${formatCount(d.sent)} sent, ${formatCount(d.waiting)} scheduled`;
          return (
            <li key={d.day} className={s.column} data-today={d.day === today || undefined} aria-label={spoken} title={spoken}>
              <span className={s.amount} aria-hidden="true">{total ? short(total) : ''}</span>
              <span className={s.stack} aria-hidden="true" style={{ height: total ? `${Math.max(3, (total / top) * 100).toFixed(1)}%` : 0 }}>
                {d.waiting > 0 && <i className={s.waiting} style={{ flexGrow: d.waiting }} />}
                {d.sent > 0 && <i className={s.sent} style={{ flexGrow: d.sent }} />}
              </span>
              <span className={s.date} aria-hidden="true">{new Date(d.day).getUTCDate()}{new Date(d.day).getUTCDate() === 1 && <small> {MONTH.format(d.day)}</small>}</span>
            </li>
          );
        })}
      </ol>
      <p className={s.note}>From the public queue summaries of the {queue.asked} submission servers, each share counted once. UTC days.</p>
    </section>
  );
}

/** Casts beside the last poll's, the shares counted on the chain, and those the servers still hold. Nothing is estimated from the casts: a cast can send fewer than 16 shares. */
export function CoinholderActivity({ snapshot, body, now, failed }: { snapshot: TurnoutSnapshot; body: BodyTurnout; now: number; failed?: boolean }) {
  const castRead = snapshot.casts;
  const casts = castRead?.data ? Object.values(castRead.data.questions).reduce((sum, n) => sum + n, 0) : null;
  const shares = body.value;
  // A cast count kept from an earlier reading can trail the shares: it is shown with its time, and nothing is derived from it.
  const current = !failed && casts !== null && castRead?.state === 'fetched';
  const earlier = snapshot.earlier;
  const queue = snapshot.queue?.data ?? null;
  const widest = Math.max(1, casts ?? 0, earlier?.casts ?? 0);
  // Sent means nothing is left anywhere: not waiting for its time, not being proven or retried, not failed.
  const drained = !failed && snapshot.queue?.state === 'fetched' && queue !== null && queue.waiting + queue.overdue + queue.failed === 0;
  const phase = snapshot.coinholderPhase ?? snapshot.phase;
  const final = (phase === 'counting' || phase === 'closed') && !failed && body.state === 'live';
  const settled = final ? 'Final count' : drained ? 'All scheduled shares sent' : null;
  return (
    <>
      <dl className={s.stats} aria-label="Coinholder activity across all questions">
        <div>
          <dt>Casts</dt>
          <dd className={s.figure}>{formatCount(casts)}</dd>
          {earlier && casts !== null && current && (
            <dd className={s.context}>
              <span className={s.line}>{casts > 0 && casts / earlier.casts < 0.005 ? '<1%' : percent.format(casts / earlier.casts)} of the {earlier.label}</span>
              <span className={s.compare} aria-hidden="true">
                <span>{snapshot.round.replace(/ poll$/, '')}</span><i className={s.barNow} style={{ width: `${(casts / widest) * 100}%` }} /><b>{formatCount(casts)}</b>
                <span>{earlier.label.replace(/ poll(?= |$)/, '')}</span><i className={s.barThen} style={{ width: `${(earlier.casts / widest) * 100}%` }} /><b>{formatCount(earlier.casts)}</b>
              </span>
              <span className={s.srOnly}>{earlier.label}: {formatCount(earlier.casts)} casts in all.</span>
            </dd>
          )}
          <dd><Observed at={castRead?.observedAt} stale={failed || castRead?.state === 'stale'} /></dd>
        </div>
        <div>
          <dt>Shares on chain</dt>
          <dd className={s.figure}>{formatCount(shares)}</dd>
          {shares !== null && (settled || earlier) && (
            <dd className={s.context}>
              {settled && <span className={s.line}>{settled}</span>}
              {earlier && <span className={s.line}>{earlier.label} ended with {formatCount(earlier.shares)}</span>}
            </dd>
          )}
          <dd><Observed at={body.observedAt} stale={failed || body.state === 'stale'} /></dd>
        </div>
        <div>
          <dt>In queue</dt>
          <dd className={s.figure}>{queue ? formatCount(queue.waiting, true) : '—'}</dd>
          {queue && (
            <dd className={s.context}>
              {queue.lastDueAt
                ? <span className={s.line}>shares scheduled through {dayLabel(Date.parse(queue.lastDueAt) - 1)}</span>
                : <span className={s.line}>no shares waiting</span>}
              {queue.perHour > 0 && <span className={s.line}>≈ {formatCount(queue.perHour)} an hour now</span>}
              <QueueHealth queue={queue} />
            </dd>
          )}
          <dd><Observed at={queue ? snapshot.queue?.observedAt : null} stale={failed || snapshot.queue?.state === 'stale'} /></dd>
        </div>
      </dl>
      {queue && <SharesByDay queue={queue} now={now} />}
    </>
  );
}
