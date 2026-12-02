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
  it('marks each reading of a count read a few times, on a dotted line', () => {
    const markup = draw([point(0, 0), point(23, 24), point(120, 80), point(300, 130)]);
    expect(markup.match(/<circle/g)).toHaveLength(3);
    expect(markup).toMatch(/<path class="[^"]*" data-timing="recorded" d="/);
    expect(markup).not.toContain('data-dense');
  });
  it('draws a count read every two hours as one line to its latest reading, not a mark for each', () => {
    // 167 readings across the poll: at 250 px wide they are 1.5 px apart, and their rings would cover the line.
    const often = [point(0, 0), ...Array.from({ length: 167 }, (_, i) => point(2 + i * 2.15, 24 + Math.round(i * 0.73)))];
    const markup = draw(often);
    expect(markup.match(/<circle/g)).toHaveLength(1);
    expect(markup).toContain('data-dense="true"');
    const latest = /<circle[^>]*cx="([\d.]+)"/.exec(markup)!;
    expect(Number(latest[1])).toBeGreaterThan(240);
  });
  it('leaves counts with their own times as a step line with its end dot', () => {
    const markup = draw([point(0, 0), point(10, 1), point(40, 3)], 'exact');
    expect(markup).not.toContain('data-dense');
    expect(markup).toMatch(/d="M[\d.]+ [\d.]+ H/);
  });
});
