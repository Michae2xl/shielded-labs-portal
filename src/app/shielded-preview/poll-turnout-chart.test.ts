import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { chartReadingAt } from '@/lib/shielded-preview/poll-turnout/view';
import type { BodyTurnout } from '@/lib/shielded-preview/poll-turnout/turnout';
import { panelWindow, timeAt, TurnoutTrack, type Window } from './poll-turnout-chart';

const H = 3_600_000;
const OPEN = Date.parse('2026-11-16T00:00:00Z');
const CLOSE = Date.parse('2026-12-01T02:59:00Z');
const WHOLE: Window = { opens: OPEN, closes: CLOSE, now: CLOSE, start: OPEN, end: CLOSE };
const body = (series: BodyTurnout['series'], timing: BodyTurnout['timing'] = 'recorded') =>
  ({ id: 'zcap', kind: timing === 'recorded' ? 'siv' : 'helios', series, timing, value: series.at(-1)?.value ?? null, state: 'recorded', reference: null }) as BodyTurnout;
const draw = (series: BodyTurnout['series'], timing?: BodyTurnout['timing']) =>
  renderToStaticMarkup(createElement(TurnoutTrack, { body: body(series, timing), w: WHOLE, width: 250, height: 70, reading: null }));
const point = (hours: number, value: number) => ({ at: new Date(OPEN + hours * H).toISOString(), value });

describe('a panel’s turnout chart', () => {
  it('marks the first observed total at its own time without drawing an invented history', () => {
    const markup = draw([point(23, 26)]);
    const dots = Array.from(markup.matchAll(/<circle[^>]*cx="([\d.]+)" cy="([\d.]+)"/g), m => [Number(m[1]), Number(m[2])]);
    expect(dots).toHaveLength(2); // The end dot and its halo.
    expect(dots[0]).toEqual(dots[1]);
    expect(dots[0][0]).toBeCloseTo(250 * 23 * H / (CLOSE - OPEN));
    expect(dots[0][1]).toBeCloseTo(3 + (1 - 26 / 50) * 64);
    expect(markup).not.toContain('<text');
    expect(markup).not.toContain('<path');
    expect(draw([])).not.toContain('<circle');
  });
  it('keeps only the final marker when a second SIV observation arrives, including a recorded zero', () => {
    expect(draw([point(23, 26), point(120, 26)]).match(/<circle/g)).toHaveLength(2);
    expect(draw([point(23, 0), point(120, 26)]).match(/<circle/g)).toHaveLength(2);
  });
  it.each([125, 250, 470])('draws Sapling SIV as a filled, continuous line at %i px from the first real reading', width => {
    const series = [point(21, 26), point(22, 27), point(23, 31), point(27, 34), point(34, 36), point(42, 44), point(45, 45)];
    const zcap = { ...body(series), state: 'live' as const };
    const w = { ...WHOLE, now: OPEN + 45 * H, end: OPEN + 47 * H };
    const track = panelWindow(zcap, w, 'so-far');
    const markup = renderToStaticMarkup(createElement(TurnoutTrack, { body: zcap, w: track, width, height: 70, reading: null }));
    expect(track.start).toBe(OPEN + 21 * H);
    expect(markup).not.toContain('data-marked');
    expect(markup.match(/<path/g)).toHaveLength(2);
    const line = markup.match(/data-timing="recorded" d="([^"]+)"/)![1];
    expect(line).toMatch(/^M0\.0 50\.4 L/);
    expect(line.match(/ L/g)).toHaveLength(series.length - 1);
    expect(markup.match(/<circle/g)).toHaveLength(2);
    expect(markup).toContain('data-state="live"');
    const rect = { width, left: 0 } as DOMRect;
    expect(chartReadingAt(zcap, timeAt(0, rect, track))).toEqual({ at: track.start, value: 26 });
    expect(chartReadingAt(zcap, timeAt(width, rect, track))).toEqual({ at: w.now, value: 45 });
    expect(chartReadingAt(zcap, w.start).value).toBeNull();
    expect(panelWindow(zcap, w, 'whole')).toBe(w);
    expect(panelWindow(zcap, WHOLE, 'so-far')).toBe(WHOLE);
    expect(panelWindow(body(series.slice(0, 1)), w, 'so-far')).toBe(w);
    expect(panelWindow(body(series, 'exact'), w, 'so-far')).toBe(w);
  });
  it('starts a late Helios chart at its own opening and leaves earlier days empty', () => {
    const panel = body([point(107, 0), point(108, 4)], 'exact');
    const w = { ...WHOLE, now: OPEN + 109 * H };
    const track = panelWindow(panel, w, 'so-far');
    expect(track.start).toBe(OPEN + 107 * H);
    expect(chartReadingAt(panel, track.start - 1).value).toBeNull();
    expect(chartReadingAt(panel, track.start).value).toBe(0);
    expect(chartReadingAt(panel, w.now).value).toBe(4);
    expect(panelWindow(panel, w, 'whole')).toBe(w);
  });
  it('keeps the last known SIV total at its own time even if the feed is delayed', () => {
    const zcap = { ...body([point(20, 26), point(30, 26)]), state: 'stale' as const };
    const markup = renderToStaticMarkup(createElement(TurnoutTrack, { body: zcap, w: WHOLE, width: 250, height: 70, reading: null }));
    expect(markup).toMatch(/data-state="stale"><circle/);
    expect(Number(markup.match(/<circle[^>]+cx="([\d.]+)"/)![1])).toBeCloseTo(250 * 30 * H / (CLOSE - OPEN));
    expect(markup).not.toContain('data-marked');
  });
  it('keeps a sparse manually recorded count dotted', () => {
    const manual = { ...body([point(0, 0), point(23, 24), point(120, 80), point(300, 130)]), kind: 'recorded' as const };
    const markup = renderToStaticMarkup(createElement(TurnoutTrack, { body: manual, w: WHOLE, width: 250, height: 70, reading: null }));
    expect(markup.match(/<circle/g)).toHaveLength(3);
    expect(markup).toMatch(/<path class="[^"]*" data-timing="recorded" data-marked="true" d="/);
    // Between a few readings the count is not known: no area is filled under the dotted line.
    expect(markup.match(/<path/g)).toHaveLength(1);
  });
  it('draws a count read every two hours like a counted one: a line over its area, ending in a dot, not a mark for each reading', () => {
    // 167 readings across the poll: at 250 px wide they are 1.5 px apart, and their rings would cover the line.
    const often = [point(0, 0), ...Array.from({ length: 167 }, (_, i) => point(2 + i * 2.15, 24 + Math.round(i * 0.73)))];
    const markup = draw(often);
    expect(markup).not.toContain('data-marked');
    // The area under the line, then the line through the readings.
    expect(markup.match(/<path/g)).toHaveLength(2);
    expect(markup).toMatch(/data-timing="recorded" d="M[\d.]+ [\d.]+ L/);
    // The only circles are the end dot and its halo, both on the latest reading.
    const dots = Array.from(markup.matchAll(/<circle[^>]*cx="([\d.]+)"/g), (m) => Number(m[1]));
    expect(dots).toHaveLength(2);
    expect(dots[0]).toBe(dots[1]);
    expect(dots[0]).toBeGreaterThan(240);
    expect(markup).toMatch(/<g class="[^"]*" data-state="recorded"><circle/);
  });
  it('leaves counts with their own times as a step line over its area, with its end dot', () => {
    const markup = draw([point(0, 0), point(10, 1), point(40, 3)], 'exact');
    expect(markup).not.toContain('data-marked');
    expect(markup).toMatch(/d="M[\d.]+ [\d.]+ H/);
    expect(markup.match(/<path/g)).toHaveLength(2);
    expect(markup.match(/<circle/g)).toHaveLength(2);
  });
});
