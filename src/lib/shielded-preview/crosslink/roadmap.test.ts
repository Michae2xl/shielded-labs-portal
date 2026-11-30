import { describe, expect, it } from 'vitest';
import { milestones } from '../content';
import { projectPublications } from '../project-publications';
import publications from '../project-publications.json';
import { crosslinkRoadmap } from './roadmap';

describe('Crosslink roadmap, kept in one file', () => {
  it('lists the five prototype milestones in order', () => {
    expect(crosslinkRoadmap.milestones.map(milestone => milestone.step)).toEqual(['Milestone 1', 'Milestone 2', 'Milestone 3', 'Milestone 4', 'Milestone 5']);
    const dates = crosslinkRoadmap.milestones.map(milestone => milestone.date);
    for (const date of dates) expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect([...dates].sort()).toEqual(dates);
    expect(new URL(crosslinkRoadmap.source).hostname).toBe('shieldedlabs.net');
  });

  it('feeds the Milestones page', () => {
    const shown = milestones.filter(milestone => milestone.project === 'crosslink');
    expect(shown).toEqual(crosslinkRoadmap.milestones.map(milestone => ({ date: milestone.date, name: milestone.name, detail: milestone.detail, type: 'Engineering', project: 'crosslink', source: crosslinkRoadmap.source, recordType: 'Prototype milestone', step: milestone.step })));
    expect(shown.map(milestone => milestone.name)).toEqual(['Foundation in place', 'BFT prototype', 'Consensus integration', 'Staking semantics', 'Pre-productionization']);
  });

  it('feeds the project page with the roadmap’s own titles, newest first, and its target window', () => {
    const { records, next } = projectPublications.crosslink;
    expect(records.map(record => record.title)).toEqual(['Pre-Productionization, Tech Debt, Final Refactoring', 'Staking Transaction Semantics', 'PoW Consensus', 'Disconnected BFT', 'Placeholders and Processes']);
    expect(records.map(record => record.date)).toEqual([...crosslinkRoadmap.milestones].reverse().map(milestone => milestone.date));
    for (const record of records) expect(record).toMatchObject({ source: crosslinkRoadmap.source, documentId: crosslinkRoadmap.documentId, dateLabel: 'Completed' });
    expect(next.window).toBe('Q2 2026 - Q2 2027');
    expect(next.window).toBe(crosslinkRoadmap.window.label);
  });

  it('is the only place that holds them', () => {
    expect(publications.projects.crosslink).not.toHaveProperty('records');
    expect(publications.projects.crosslink.next).not.toHaveProperty('window');
  });
});
