'use client';

import { useCallback, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { BodyTurnout } from '@/lib/shielded-preview/poll-turnout/turnout';
import { type ChartReading, chartSpan, lineEnd, markedReadings, niceMax } from '@/lib/shielded-preview/poll-turnout/view';
import s from './poll-turnout.module.css';

const HOUR = 3_600_000;
const PAD_TOP = 3;
const PAD_BOTTOM = 3;
/** A reading's mark and its ring: readings closer than this would cover each other. */
const MARK_GAP = 9;

/** The poll's window, now, and the span the chart shows (the whole poll, or the part so far). */
export interface Window {
  opens: number;
  closes: number;
  now: number;
  start: number;
  end: number;
}

// Start “So far” at the first SIV reading or the panel's own Helios opening.
// “Whole poll” keeps every electorate on the same calendar.
export function panelWindow(body: Pick<BodyTurnout, 'kind' | 'series'>, w: Window, range: 'so-far' | 'whole'): Window {
  if (range === 'whole' || w.now >= w.closes) return w;
  const observed = body.kind === 'siv' && body.series.length >= 2;
  const opened = body.kind === 'helios' && body.series[0]?.value === 0;
  if (!observed && !opened) return w;
  const first = Date.parse(body.series[0].at);
  if (!(first > w.start && first < w.now)) return w;
  return { ...w, ...chartSpan(first, w.closes, w.now, range) };
}

/** The pixel width of an element, measured from when it mounts and kept current as it resizes. */
export function useWidth<T extends HTMLElement>(): [(node: T | null) => () => void, number] {
  const [width, setWidth] = useState(0);
  const ref = useCallback((node: T | null) => {
    if (!node) return () => {};
    // Measured at once too: a page in a background tab gets no resize notice until it is shown.
    setWidth(Math.round(node.getBoundingClientRect().width));
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

const xOf = (t: number, w: Window, width: number) => ((Math.min(Math.max(t, w.start), w.end) - w.start) / (w.end - w.start)) * width;

/** The time under the pointer, held between the poll's opening and now. */
export function timeAt(clientX: number, rect: DOMRect, w: Window): number {
  const share = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  return Math.max(w.opens, Math.min(w.start + share * (w.end - w.start), Math.min(w.now, w.closes)));
}

/** SIV connects observed totals, while ballots with exact times use steps. */
export function TurnoutTrack({ body, w, width, height, reading }: { body: BodyTurnout; w: Window; width: number; height: number; reading: ChartReading | null }) {
  if (width <= 0) return <svg className={s.track} height={height} aria-hidden="true" />;
  const end = lineEnd(body, w.now);
  // An earlier round's pace, drawn up to the end of the span in view; the scale makes room for it.
  const reference = (body.reference?.points ?? []).filter((p) => Date.parse(p.at) <= w.end);
  const top = niceMax(Math.max(body.value ?? 0, ...body.series.map((p) => p.value), ...reference.map((p) => p.value)));
  const y = (v: number) => PAD_TOP + (1 - v / top) * (height - PAD_TOP - PAD_BOTTOM);
  const points = body.series.map((p) => ({ x: xOf(Date.parse(p.at), w, width), y: y(p.value) }));
  const nowX = xOf(w.now, w, width);
  const base = y(0);
  const singleReading = body.timing === 'recorded' && points.length === 1;
  let line = '';
  if (points.length && end !== null && !singleReading) {
    if (body.timing === 'recorded') line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    else line = `${points.map((p, i) => (i ? `H${p.x.toFixed(1)} V${p.y.toFixed(1)}` : `M${p.x.toFixed(1)} ${p.y.toFixed(1)}`)).join(' ')} H${xOf(end, w, width).toFixed(1)}`;
  }
  const referenceLine = reference.length > 1 ? reference.map((p, i) => `${i ? 'L' : 'M'}${xOf(Date.parse(p.at), w, width).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ') : '';
  const last = points.at(-1);
  const endX = end === null ? null : xOf(end, w, width);
  // Only older histories include an opening baseline. A new history starts at the first observed total.
  const first = body.series[0];
  const openingZero = first?.value === 0 && Date.parse(first.at) === w.opens;
  // Only hand-entered histories need individual markers. SIV keeps the same
  // solid line, fill and final dot at every card width and sampling frequency.
  const manual = body.kind === 'recorded' && !singleReading;
  const marks = manual ? markedReadings(points.slice(openingZero ? 1 : 0), MARK_GAP).marks : [];
  const continuous = marks.length === 0;
  return (
    <svg className={s.track} width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <rect className={s.elapsed} x={0} y={PAD_TOP} width={nowX} height={base - PAD_TOP} />
      <line className={s.grid} x1={0} x2={width} y1={PAD_TOP + 0.5} y2={PAD_TOP + 0.5} />
      <line className={s.baseline} x1={0} x2={width} y1={base + 0.5} y2={base + 0.5} />
      {referenceLine && <path className={s.reference} d={referenceLine} />}
      {line && continuous && <path className={s.area} d={`${line} V${base} H${points[0].x.toFixed(1)} Z`} />}
      {line && <path className={s.line} data-timing={body.timing} data-marked={!continuous || undefined} d={line} />}
      <line className={s.now} x1={nowX + 0.5} x2={nowX + 0.5} y1={PAD_TOP} y2={base} />
      {marks.map((p) => <circle key={p.x} className={s.reading} cx={p.x} cy={p.y} r={3.5} />)}
      {last && endX !== null && continuous && (
        <g className={s.end} data-state={body.state}>
          <circle className={s.halo} cx={endX} cy={last.y} r={4} />
          <circle className={s.dot} cx={endX} cy={last.y} r={4} />
        </g>
      )}
      {reading && (
        <g className={s.crosshair}>
          <line x1={xOf(reading.at, w, width) + 0.5} x2={xOf(reading.at, w, width) + 0.5} y1={PAD_TOP} y2={base} />
          {reading.value !== null && <circle className={s.dot} cx={xOf(reading.at, w, width)} cy={y(reading.value)} r={4} />}
        </g>
      )}
    </svg>
  );
}

/** Pointer and arrow keys move one shared crosshair across every track. */
export function useCrosshair(w: Window | null) {
  const [hover, setHover] = useState<number | null>(null);
  const onPointer = (event: PointerEvent<HTMLElement>, track: Window) => {
    const target = event.currentTarget.querySelector('svg');
    if (target) setHover(timeAt(event.clientX, target.getBoundingClientRect(), track));
  };
  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    if (!w) return;
    const latest = Math.min(w.now, w.closes);
    const from = hover ?? latest;
    const moves: Record<string, number> = { ArrowLeft: from - 6 * HOUR, ArrowRight: from + 6 * HOUR, Home: w.opens, End: latest };
    if (event.key === 'Escape') setHover(null);
    else if (event.key in moves) {
      event.preventDefault();
      setHover(Math.min(latest, Math.max(w.opens, moves[event.key])));
    }
  };
  return { hover, onPointer, onKey, clear: () => setHover(null) };
}
