import { describe, expect, it } from 'vitest';
import { crosslinkRoadmap } from '../crosslink/roadmap';
import { debateDates } from './dates';
import { debates } from './debates';

describe('Published dates beside a debate', () => {
  it('lists Crosslink’s completed milestones and its published window, from the roadmap file', () => {
    const dates = debateDates({ id: 'crosslink' })!;
    expect(dates.summary).toBe('5 completed milestones · published window Q2 2026 - Q2 2027');
    expect(dates.source).toBe(crosslinkRoadmap.source);
    expect(dates.rows).toHaveLength(6);
    expect(dates.rows[0]).toEqual({ date: '2025-03-21', when: null, text: 'Milestone 1 · Placeholders and Processes' });
    expect(dates.rows.at(-1)).toEqual({ date: null, when: 'Q2 2026 - Q2 2027', text: 'Productionization Phase, published window' });
    expect(dates.rows.slice(0, 5).map(row => row.date)).toEqual(crosslinkRoadmap.milestones.map(milestone => milestone.date));
  });

  it('adds nothing to a debate without a dated roadmap', () => {
    for (const debate of debates.filter(item => item.id !== 'crosslink')) expect(debateDates(debate)).toBeNull();
  });
});
