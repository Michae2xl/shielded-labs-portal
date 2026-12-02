import { describe, expect, it } from 'vitest';
import { releaseTag } from '../crosslink-guide/history';
import { debates } from '../transparency/debates';
import { bundledZips } from '../zips/library';
import { crosslinkFacts } from './facts';
import { crosslinkRoadmap } from './roadmap';

describe('Crosslink at a glance', () => {
  it('counts each figure from the record its link opens', () => {
    const debate = debates.find(item => item.id === 'crosslink')!;
    const drafts = bundledZips.entries.filter(entry => entry.pull?.number === 1216);
    expect(crosslinkFacts('v19')).toEqual([
      { id: 'milestones', value: String(crosslinkRoadmap.milestones.length), label: 'prototype milestones completed', href: '?view=projects&project=crosslink&section=progress' },
      { id: 'release', value: 'v19', label: 'latest feature-net release', href: '?view=projects&project=crosslink&section=participate' },
      { id: 'zips', value: String(drafts.length), label: 'ZIP drafts in pull request 1216', href: '?view=projects&project=crosslink#project-zips' },
      { id: 'debate', value: String(debate.sides.flatMap(side => side.points).length), label: 'arguments mapped in the debate', href: '?view=projects&project=crosslink&section=debate' },
    ]);
  });

  it('falls back to the release the guide was checked against', () => {
    expect(crosslinkFacts().find(fact => fact.id === 'release')!.value).toBe(releaseTag);
  });

  it('stays descriptive', () => {
    const copy = JSON.stringify(crosslinkFacts()).toLowerCase();
    for (const phrase of ['soon', 'expected', 'will be', 'on track', 'ahead']) expect(copy).not.toContain(phrase);
  });
});
