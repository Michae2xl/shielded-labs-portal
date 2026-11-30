import { describe, expect, it } from 'vitest';
import documents from '../editorial/documents.json';
import type { ContentNode } from '../editorial/types';
import { debates } from '../transparency/debates';
import { crosslinkStatus } from './status';

const plain = (node: ContentNode): string => typeof node === 'string' ? node : node.children.map(plain).join('');
const faq = documents.find(document => document.id === 'crosslink-faq')!;
const faqText = faq.body.map(node => plain(node as ContentNode)).join(' ');
const status = crosslinkStatus();

describe('Where Crosslink stands', () => {
  it('opens with the official sentence that calls it a proposal', () => {
    expect(status.quote).toBe('Crosslink is still a proposal that would need to go through the standard Zcash governance process and achieve strong community consensus before being included in a future network upgrade.');
    expect(faqText).toContain(status.quote);
    expect(status.source).toBe(faq.source);
  });

  it('names the steps in the words of the official FAQ, in its order', () => {
    expect(status.steps.map(step => step.id)).toEqual(['zip', 'discussion', 'feedback', 'upgrade']);
    const positions = status.steps.map(step => faqText.toLowerCase().indexOf(step.step.toLowerCase()));
    for (const position of positions) expect(position).toBeGreaterThan(-1);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('reads each state from the portal’s records instead of typing it', () => {
    const debate = debates.find(item => item.id === 'crosslink')!;
    const points = debate.sides.flatMap(side => side.points).length;
    const [zip, discussion, feedback, upgrade] = status.steps;
    expect(zip).toMatchObject({ state: '4 drafts in zcash/zips pull request 1216, status Draft', href: '#project-zips' });
    expect(discussion).toMatchObject({ state: `${points} arguments mapped across ${debate.sides.length} positions`, href: '?view=governance&section=transparency#debate-crosslink' });
    expect(feedback).toMatchObject({ state: 'No coinholder or ZCAP poll held', href: null });
    expect(upgrade).toMatchObject({ state: 'No upgrade record names Crosslink', href: null });
  });

  it('stays descriptive', () => {
    const copy = JSON.stringify(status.steps);
    for (const phrase of ['soon', 'expected', 'will be', 'on track', 'ahead']) expect(copy.toLowerCase()).not.toContain(phrase);
  });
});
