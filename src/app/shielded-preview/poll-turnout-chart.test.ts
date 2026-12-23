import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { BodyTurnout } from '@/lib/shielded-preview/poll-turnout/turnout';
import { TurnoutTrack, type Window } from './poll-turnout-chart';

const H = 3_600_000;
const OPEN = Date.parse('2026-11-16T00:00:00Z');
const CLOSE = Date.parse('2026-12-01T02:59:00Z');
const WHOLE: Window = { opens: OPEN, closes: CLOSE, now: CLOSE, start: OPEN, end: CLOSE };
const body = (series: BodyTurnout['series'], timing: BodyTurnout['timing'] = 'recorded') =>
  ({ id: 'zcap', series, timing, value: series.at(-1)?.value ?? null, state: 'recorded', reference: null }) as BodyTurnout;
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
  it('keeps the first real marker when a second observation arrives, including a recorded zero', () => {
    expect(draw([point(23, 26), point(120, 26)]).match(/<circle/g)).toHaveLength(2);
    expect(draw([point(23, 0), point(120, 26)]).match(/<circle/g)).toHaveLength(2);
  });
  it('marks each reading of a count read a few times, on a dotted line', () => {
    const markup = draw([point(0, 0), point(23, 24), point(120, 80), point(300, 130)]);
    expect(markup.match(/<circle/g)).toHaveLength(3);
    expect(markup).toMatch(/<path class="[^"]*" data-timing="recorded" d="/);
    expect(markup).not.toContain('data-dense');
    // Between a few readings the count is not known: no area is filled under the dotted line.
    expect(markup.match(/<path/g)).toHaveLength(1);
  });
  it('draws a count read every two hours like a counted one: a line over its area, ending in a dot, not a mark for each reading', () => {
    // 167 readings across the poll: at 250 px wide they are 1.5 px apart, and their rings would cover the line.
    const often = [point(0, 0), ...Array.from({ length: 167 }, (_, i) => point(2 + i * 2.15, 24 + Math.round(i * 0.73)))];
    const markup = draw(often);
    expect(markup).toContain('data-dense="true"');
    // The area under the line, then the line through the readings.
    expect(markup.match(/<path/g)).toHaveLength(2);
    expect(markup).toMatch(/data-dense="true" d="M[\d.]+ [\d.]+ L/);
    // The only circles are the end dot and its halo, both on the latest reading.
    const dots = Array.from(markup.matchAll(/<circle[^>]*cx="([\d.]+)"/g), (m) => Number(m[1]));
    expect(dots).toHaveLength(2);
    expect(dots[0]).toBe(dots[1]);
    expect(dots[0]).toBeGreaterThan(240);
    expect(markup).toMatch(/<g class="[^"]*" data-state="recorded"><circle/);
  });
  it('leaves counts with their own times as a step line over its area, with its end dot', () => {
    const markup = draw([point(0, 0), point(10, 1), point(40, 3)], 'exact');
    expect(markup).not.toContain('data-dense');
    expect(markup).toMatch(/d="M[\d.]+ [\d.]+ H/);
    expect(markup.match(/<path/g)).toHaveLength(2);
    expect(markup.match(/<circle/g)).toHaveLength(2);
  });
});
