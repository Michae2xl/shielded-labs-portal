import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { milestones } from '../content';
import { transparencyLaneIds } from '../transparency/lanes';
import { bundledZips } from '../zips/library';
import { crosslinkElsewhere } from './elsewhere';
import { crosslinkRoadmap } from './roadmap';
import { crosslinkStatus } from './status';

const rows = crosslinkElsewhere();
const row = (id: string) => rows.find(item => item.id === id)!;

describe('Crosslink elsewhere in the portal', () => {
  it('links each other page that shows Crosslink, once', () => {
    expect(rows.map(item => item.id)).toEqual(['milestones', 'involvement', 'upgrades', 'website']);
    expect(new Set(rows.map(item => item.href)).size).toBe(rows.length);
  });

  it('counts from the records those pages draw', () => {
    expect(milestones.filter(item => item.project === 'crosslink')).toHaveLength(crosslinkRoadmap.milestones.length);
    expect(row('milestones').detail).toBe(`${crosslinkRoadmap.milestones.length} prototype milestones, each with its own record`);
    const drafts = bundledZips.entries.filter(entry => entry.id.startsWith('pr-1216-'));
    expect(row('involvement').detail).toBe(`${drafts.length} Crosslink documents marked for Shielded Labs involvement`);
    expect(row('upgrades').detail).toBe(crosslinkStatus().steps.find(step => step.id === 'upgrade')!.state);
  });

  it('points at addresses the portal serves', () => {
    expect(row('milestones').href).toBe('?view=impact&section=engineering');
    const involvement = new URLSearchParams(row('involvement').href);
    expect(involvement.get('section')).toBe('transparency');
    expect(transparencyLaneIds).toContain(involvement.get('lane'));
    expect(row('upgrades').href).toBe('?view=governance&section=voting&lane=upgrades');
    expect(existsSync(`public${row('website').href}`)).toBe(true);
  });

  it('stays descriptive', () => {
    const copy = JSON.stringify(rows).toLowerCase();
    for (const phrase of ['soon', 'expected', 'will be', 'on track', 'ahead']) expect(copy).not.toContain(phrase);
  });
});
