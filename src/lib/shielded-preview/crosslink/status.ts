import record from '../governance-data/record.json';
import catalog from '../editorial/catalog.json';
import { projectHref } from '../project-navigation';
import { projectZips } from '../project-summary';
import { debates } from '../transparency/debates';
import { upcomingUpgrades } from '../upcoming-upgrades';
import { bundledZips } from '../zips/library';

export type CrosslinkStatusStep = {
  id: 'zip' | 'discussion' | 'feedback' | 'upgrade';
  /** The requirement, in the words of the official FAQ. */
  step: string;
  /** Where that requirement stands, counted from a portal record. */
  state: string;
  href: string | null;
};
export type CrosslinkStatus = { quote: string; source: string; steps: CrosslinkStatusStep[] };

const count = (total: number, one: string) => `${total} ${one}${total === 1 ? '' : 's'}`;
const names = (value: unknown) => JSON.stringify(value).toLowerCase().includes('crosslink');

/**
 * Crosslink against the governance process its own FAQ describes. The quote and the step names are the
 * source's words (status.test.ts checks them against the imported page); every state is read from a record
 * the portal already keeps, so the box cannot say more than those records do.
 */
export function crosslinkStatus(): CrosslinkStatus {
  const faq = catalog.find(entry => entry.id === 'crosslink-faq');
  const debate = debates.find(item => item.id === 'crosslink');
  if (!faq || !debate) throw new Error('Crosslink status needs the FAQ and the debate record');
  const drafts = projectZips({ id: 'crosslink' })?.rows ?? [];
  const pull = bundledZips.entries.find(entry => entry.id === drafts[0]?.id)?.pull?.number;
  const statuses = [...new Set(drafts.map(row => row.status))].join(' and ');
  const points = debate.sides.flatMap(side => side.points).length;
  const scheduled = upcomingUpgrades.some(names) || record.upgrades.some(names);
  return {
    quote: 'Crosslink is still a proposal that would need to go through the standard Zcash governance process and achieve strong community consensus before being included in a future network upgrade.',
    source: faq.source,
    steps: [
      { id: 'zip', step: 'Formally specified in a Zcash Improvement Proposal (ZIP)', state: drafts.length ? `${count(drafts.length, 'draft')} in zcash/zips pull request ${pull}, status ${statuses}` : 'No draft in the ZIP index', href: drafts.length ? '#project-zips' : null },
      { id: 'discussion', step: 'Discussed publicly', state: `${count(points, 'argument')} mapped across ${count(debate.sides.length, 'position')}`, href: projectHref('crosslink', 'debate') },
      { id: 'feedback', step: 'Coinholder and community panel feedback', state: debate.polls.length ? `${count(debate.polls.length, 'poll')} on record` : 'No coinholder or ZCAP poll held', href: null },
      { id: 'upgrade', step: 'Scheduled for inclusion in a future network upgrade', state: scheduled ? 'Named in an upgrade record' : 'No upgrade record names Crosslink', href: null },
    ],
  };
}
