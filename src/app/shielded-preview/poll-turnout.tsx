'use client';

import { useEffect, useState, type CSSProperties, type PointerEvent } from 'react';
import Image from 'next/image';
import type { PollId } from '@/lib/shielded-preview/governance-polls';
import { ZCAP_ROSTER, type BodyTurnout, type TurnoutSnapshot } from '@/lib/shielded-preview/poll-turnout/turnout';
import { createTurnoutStore, useTurnoutStore } from './use-turnout-store';
import { CoinholderShares, TurnoutByDayCard } from './poll-turnout-days';
import { CoinholderVote } from './coinholder-vote';
import { chartReadingAt, chartSpan, dailyRows, dayLabel, formatCount, pollDay, stampLabel, timeLabel, totalOnly } from '@/lib/shielded-preview/poll-turnout/view';
import { panelWindow, TurnoutTrack, useCrosshair, useWidth, type Window } from './poll-turnout-chart';
import s from './poll-turnout.module.css';

const TRACK_HEIGHT = 74;
type PanelState = 'live' | 'stale' | 'unavailable' | 'loading';

const TURNOUT_URL = '/api/shielded-preview/turnout';
const feeds = {
  'nu7-1': createTurnoutStore<TurnoutSnapshot>(TURNOUT_URL),
  'sapling-pause': createTurnoutStore<TurnoutSnapshot>(TURNOUT_URL + '?poll=sapling-pause'),
} satisfies Record<PollId, ReturnType<typeof createTurnoutStore<TurnoutSnapshot>>>;

export function usePollTurnout(poll: PollId = 'nu7-1') {
  return useTurnoutStore(feeds[poll]);
}

const LABEL: Record<PanelState, string> = { live: 'Live', stale: 'Last reading', unavailable: 'Unavailable', loading: 'Loading' };
function panelState(snapshot: TurnoutSnapshot | null, failed: boolean): PanelState {
  if (!snapshot) return failed ? 'unavailable' : 'loading';
  if (failed) return 'stale';
  return snapshot.bodies.some((b) => b.state === 'live') ? 'live' : snapshot.bodies.some((b) => b.state === 'stale') ? 'stale' : 'unavailable';
}

function subtitle(snapshot: TurnoutSnapshot, now: number) {
  const closes = stampLabel(Date.parse(snapshot.closesAt));
  if (snapshot.phase === 'upcoming') return `${snapshot.round} · opens ${dayLabel(Date.parse(snapshot.opensAt))}`;
  if (snapshot.phase === 'counting') return `${snapshot.round} · polls closed ${closes}, tally in progress`;
  if (snapshot.phase === 'closed') return `${snapshot.round} · voting closed`;
  const { day, days } = pollDay(snapshot, now);
  return `${snapshot.round} · day ${day} of ${days} · closes ${closes}`;
}

const percent = (share: number) => `${share > 0 && share < 0.01 ? '<1' : Math.round(share * 100)}%`;
/** The bar under a count, with a few words: the share of who may vote, or for the coinholder vote, of the last poll's votes. */
function meterOf(body: BodyTurnout, value: number | null): { share: number; label: string; extra: string | null } | null {
  if (value === null) return null;
  const p = body.previous;
  const denominator = body.eligible ?? body.listedMembers;
  if (denominator && denominator > 0) {
    const share = value / denominator;
    const label = `${percent(share)} of ${formatCount(denominator)}${body.eligible === null ? ' listed' : ''}`;
    return { share, label, extra: p?.eligible ? ` · ${p.note ?? 'last poll'} ${percent(p.value / p.eligible)}` : null };
  }
  if (body.kind === 'siv') return null;
  if (p && p.value > 0) return { share: value / p.value, label: `${percent(value / p.value)} of last poll`, extra: null };
  return null;
}
function meterGap(body: BodyTurnout, hover: number | null) {
  if (body.state === 'unavailable') return body.kind === 'vote-chain' ? 'Vote chain not answering' : 'Not read';
  if (hover !== null && body.kind === 'helios' && body.series.length && hover < Date.parse(body.series[0].at)) return 'Not open yet';
  if (hover !== null) return 'Not read at this time';
  return body.kind === 'vote-chain' ? 'No earlier poll' : 'Electorate not published';
}
/** Where the count comes from, and how fresh it is; a reading from today needs no date. */
function status(body: BodyTurnout, now: number) {
  if (body.state === 'unavailable') return body.kind === 'vote-chain' ? 'Not answering' : 'Unavailable';
  if (body.timing === 'recorded') {
    if (!body.observedAt) return 'Not read yet';
    const at = Date.parse(body.observedAt);
    const label = body.kind === 'siv' ? (body.state === 'stale' ? 'Delayed' : body.liveCounter ? 'Read' : body.state === 'live' ? 'Hourly' : 'Saved') : 'By hand';
    return dayLabel(at) === dayLabel(now) ? `${label} ${timeLabel(at)}` : `${label} ${dayLabel(at)}, ${timeLabel(at)}`;
  }
  if (body.timing === 'approximate') return 'Estimate';
  if (body.state === 'stale') return body.observedAt ? `Last read ${timeLabel(Date.parse(body.observedAt))}` : 'Last read';
  if (body.timing === 'snapshot' && body.observedAt) return `Updated ${timeLabel(Date.parse(body.observedAt))}`;
  return 'Live';
}

/** Who the card is: logos alone, or links when a mark leads somewhere (the wallets that vote). */
function Logos({ logos }: { logos: BodyTurnout['logos'] }) {
  if (logos.some((logo) => logo.href))
    return (
      <div className={s.logos}>
        {logos.map((logo) => (
          <a key={logo.src} className={s.logoLink} href={logo.href} target="_blank" rel="noopener noreferrer" aria-label={`${logo.name}, wallet site`} title={logo.name}>
            <Image className={s.logo} data-shape={logo.shape} src={logo.src} alt="" width={40} height={40} />
          </a>
        ))}
      </div>
    );
  return (
    <div className={s.logos} role="img" aria-label={logos.map((l) => l.name).join(', ')}>
      {logos.map((logo) => (
        <Image key={logo.src} className={s.logo} data-shape={logo.shape} src={logo.src} alt="" width={40} height={40} title={logo.name} />
      ))}
    </div>
  );
}

function BodyCard({ body, w, hover, onPointer, onLeave }: { body: BodyTurnout; w: Window; hover: number | null; onPointer: (e: PointerEvent<HTMLElement>) => void; onLeave: () => void }) {
  const [chartRef, width] = useWidth<HTMLDivElement>();
  const reading = hover !== null ? chartReadingAt(body, hover) : null;
  const shown = reading ? reading.value : body.value;
  const meter = meterOf(body, shown);
  return (
    <li className={s.card} data-slot={body.slot} data-state={body.state} data-kind={body.kind}>
      <div className={s.top}>
        <div className={s.who}>
          {body.logos.length > 0 && <Logos logos={body.logos} />}
          <h4 className={s.name}>{body.name}</h4>
        </div>
        <p className={s.value}>
          <strong>{formatCount(shown, body.approximate && hover === null)}</strong>
          <span>{shown === 1 ? 'ballot' : 'ballots'}</span>
        </p>
      </div>
      <div className={s.meter} aria-hidden="true">
        <span style={{ width: `${Math.min(100, (meter?.share ?? 0) * 100).toFixed(1)}%` }} />
      </div>
      <p className={s.meterLabel} data-hover={hover !== null || undefined}>
        {reading ? (
          reading.value === null ? meterGap(body, hover) : `At ${stampLabel(reading.at)}`
        ) : meter ? (
          <>
            {body.listedMembers && body.eligible === null
              ? <a href={ZCAP_ROSTER + '/edit#gid=0'} target="_blank" rel="noopener noreferrer"
                  aria-label={meter.label + ' members on the public ZCAP list. Election eligibility unconfirmed.'}
                  title="Reference based on the public ZCAP member list. The eligible count for this election is unpublished.">{meter.label}&nbsp;↗</a>
              : meter.label}
            {meter.extra && <span className={s.extra}>{meter.extra}</span>}
          </>
        ) : (
          meterGap(body, hover)
        )}
      </p>
      <div ref={chartRef} className={s.chart} onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={onLeave}>
        <TurnoutTrack body={body} w={w} width={width} height={TRACK_HEIGHT} reading={reading} />
      </div>
      <div className={s.span} aria-hidden="true">
        <span title={stampLabel(w.start)}>{dayLabel(w.start)}</span>
        <span>{w.end >= w.closes ? dayLabel(w.closes) : 'Now'}</span>
      </div>
      <p className={s.source}>
        <i className={s.dot} data-state={body.state} aria-hidden="true" />
        {status(body, w.now)} ·{' '}
        <a href={body.source.href} target="_blank" rel="noopener noreferrer">
          {body.source.label} ↗
        </a>
      </p>
    </li>
  );
}

type TurnoutCardProps = { snapshot: TurnoutSnapshot | null; failed?: boolean; now?: number };

export function PollTurnoutCard({ snapshot, failed, now: nowProp, poll = 'nu7-1' }: TurnoutCardProps & { poll?: PollId }) {
  const now = nowProp ?? (snapshot ? Date.parse(snapshot.checkedAt) : 0);
  const archive = poll === 'nu7-1';
  const coinholders = snapshot?.bodies.find(body => body.unit === 'shares');
  return <>
    <section className={s.panel} id={archive ? 'poll-turnout-questions' : 'round-coinholder-activity'} aria-labelledby="coinholder-question-heading" tabIndex={-1}>
      {snapshot ? <>
        <CoinholderVote snapshot={snapshot} walletLogos={coinholders && <Logos logos={coinholders.logos} />} now={now} failed={failed} />
        {coinholders && <CoinholderShares body={coinholders} questions={snapshot.questions} failed={failed} />}
      </> : <>
        <header className={s.head}><h3 id="coinholder-question-heading">Coinholder activity by question</h3></header>
        <p className={s.waiting}>{failed ? 'Coinholder activity unavailable right now.' : 'Reading coinholder activity.'}</p>
      </>}
    </section>
    <PanelTurnout id={archive ? 'poll-turnout' : 'round-panels'} snapshot={snapshot} failed={failed} now={now} />
  </>;
}

/** Panel cards and daily ballots are the same for every round. */
export function PanelTurnout({ snapshot, failed = false, now: nowProp, id = 'poll-turnout' }: TurnoutCardProps & { id?: string }) {
  const [range, setRange] = useState<'so-far' | 'whole'>('so-far');
  const now = nowProp ?? (snapshot ? Date.parse(snapshot.checkedAt) : 0);
  const opens = snapshot ? Date.parse(snapshot.opensAt) : 0;
  const closes = snapshot ? Date.parse(snapshot.closesAt) : 0;
  const w: Window | null = snapshot ? { opens, closes, now, ...chartSpan(opens, closes, now, range) } : null;
  const crosshair = useCrosshair(w);
  // A total copied by hand has no turnout to show: it appears in the results alone.
  const panels = snapshot ? { ...snapshot, bodies: snapshot.bodies
    .filter(body => body.unit === 'ballots' && !totalOnly(body))
    .map(body => failed && body.state === 'live' ? { ...body, state: 'stale' as const } : body),
  } : null;
  const state = panelState(panels, failed);
  return (
    <section className={s.panel} id={id} tabIndex={-1} aria-labelledby="poll-turnout-heading" data-state={state}>
      <header className={s.head}>
        <div>
          <h3 id="poll-turnout-heading">Panels</h3>
          {snapshot && <p className={s.sub}>{subtitle(snapshot, now)}</p>}
        </div>
        <div className={s.controls}>
          {snapshot && snapshot.phase === 'open' && (
            <div className={s.range} role="group" aria-label="Time span" data-range={range}>
              {(['so-far', 'whole'] as const).map((value) => (
                <button key={value} type="button" aria-pressed={range === value} onClick={() => setRange(value)}>
                  {value === 'so-far' ? 'So far' : 'Whole poll'}
                </button>
              ))}
            </div>
          )}
          <span className={s.state} data-state={state}>
            <span className={s.pulse} aria-hidden="true" />
            {LABEL[state]}
          </span>
        </div>
      </header>
      {snapshot && w && panels ? (
        <>
          <ol
            className={s.cards}
            style={{ '--cards': Math.min(5, panels.bodies.length) } as CSSProperties}
            tabIndex={0}
            aria-label="Turnout by body. Arrow keys move every chart along the poll; Escape clears."
            onKeyDown={crosshair.onKey}
            onBlur={crosshair.clear}
          >
            {panels.bodies.map((body) => {
              const track = panelWindow(body, w, range);
              return <BodyCard key={body.id} body={body} w={track} hover={crosshair.hover}
                onPointer={event => crosshair.onPointer(event, track)} onLeave={crosshair.clear} />;
            })}
          </ol>
          <div className={s.srOnly}>
            <table>
              <caption>Cumulative panel ballots by UTC day.{panels.bodies.some(body => body.kind === 'siv') && ' ZCAP uses the latest observation available by that point.'}</caption>
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  {panels.bodies.map((b) => (
                    <th key={b.id} scope="col">
                      {b.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dailyRows(panels, now).map((row) => (
                  <tr key={row.day}>
                    <th scope="row">{dayLabel(row.day)}</th>
                    {row.values.map((v, i) => (
                      <td key={panels.bodies[i].id}>{formatCount(v)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className={s.waiting}>{failed ? 'Turnout unavailable right now.' : 'Reading panel turnout.'}</p>
      )}
      <TurnoutByDayCard snapshot={panels} now={now} />
    </section>
  );
}

export default function PollTurnout({ poll = 'nu7-1' }: { poll?: PollId }) {
  const { snapshot, failed } = usePollTurnout(poll);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);
  return <PollTurnoutCard poll={poll} snapshot={snapshot} failed={failed} now={now ?? undefined} />;
}
