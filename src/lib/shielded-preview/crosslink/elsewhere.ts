import { milestones } from '../content';
import { directoryHref } from '../directory';
import { disclosedDocuments } from '../transparency/involvement';
import { transparencyLanes } from '../transparency/lanes';
import { bundledZips } from '../zips/library';
import { crosslinkStatus } from './status';

export type ElsewhereRow = { id: 'milestones' | 'involvement' | 'upgrades' | 'website'; title: string; detail: string; href: string };

const count = (total: number, one: string) => `${total} ${one}${total === 1 ? '' : 's'}`;

/**
 * The pages outside the Crosslink project page that also show Crosslink, so the project page reaches all of them.
 * Each row is a link, never a copy: the count beside it is read from the record that page draws.
 */
export function crosslinkElsewhere(): ElsewhereRow[] {
  const prototype = milestones.filter(milestone => milestone.project === 'crosslink');
  const disclosed = disclosedDocuments([...bundledZips.entries]).filter(row => row.debates.includes('crosslink'));
  const upgrade = crosslinkStatus().steps.find(step => step.id === 'upgrade');
  const involvement = transparencyLanes.find(lane => lane.id === 'involvement');
  if (!upgrade || !involvement) throw new Error('Crosslink links need the upgrade step and the involvement view');
  return [
    { id: 'milestones', title: 'Milestones', detail: `${count(prototype.length, 'prototype milestone')}, each with its own record`, href: directoryHref('impact', 'engineering') },
    { id: 'involvement', title: `Transparency · ${involvement.name}`, detail: `${count(disclosed.length, 'Crosslink document')} marked for Shielded Labs involvement`, href: `?view=governance&section=transparency&lane=${involvement.id}` },
    { id: 'upgrades', title: 'Governance · Network upgrades', detail: upgrade.state, href: '?view=governance&section=voting&lane=upgrades' },
    { id: 'website', title: 'Website preview', detail: 'The Crosslink page of the Shielded Labs website preview', href: '/landing/crosslink.html' },
  ];
}
