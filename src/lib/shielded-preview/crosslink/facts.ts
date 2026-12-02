import { releaseTag } from '../crosslink-guide/history';
import { projectHref } from '../project-navigation';
import { projectZips } from '../project-summary';
import { debates } from '../transparency/debates';
import { bundledZips } from '../zips/library';
import { crosslinkRoadmap } from './roadmap';

export type CrosslinkFact = { id: 'milestones' | 'release' | 'zips' | 'debate'; value: string; label: string; href: string };

const plural = (total: number, one: string) => `${one}${total === 1 ? '' : 's'}`;

/**
 * Where Crosslink is, in four figures the portal already keeps, for the top of its page. Nothing is typed:
 * each value is counted from the record its link opens. `release` is the newest release the portal has read;
 * without one, the release the test guide was checked against.
 */
export function crosslinkFacts(release?: string): CrosslinkFact[] {
  const milestones = crosslinkRoadmap.milestones.length;
  const drafts = projectZips({ id: 'crosslink' })?.rows ?? [];
  const pull = bundledZips.entries.find(entry => entry.id === drafts[0]?.id)?.pull?.number;
  const debate = debates.find(item => item.id === 'crosslink');
  const points = debate?.sides.flatMap(side => side.points).length ?? 0;
  return [
    { id: 'milestones', value: String(milestones), label: `prototype ${plural(milestones, 'milestone')} completed`, href: projectHref('crosslink', 'progress') },
    { id: 'release', value: release ?? releaseTag, label: 'latest feature-net release', href: projectHref('crosslink', 'participate') },
    { id: 'zips', value: String(drafts.length), label: pull ? `ZIP ${plural(drafts.length, 'draft')} in pull request ${pull}` : `ZIP ${plural(drafts.length, 'draft')}`, href: `${projectHref('crosslink')}#project-zips` },
    { id: 'debate', value: String(points), label: `${plural(points, 'argument')} mapped in the debate`, href: projectHref('crosslink', 'debate') },
  ];
}
