import type { PublishedResult } from './verify';

/**
 * The organizers' own posted result, by round id: ZEC per answer, in the order of the answers. Entered by hand
 * from their post once it exists; until then the panel says it is awaited.
 */
export const PUBLISHED_RESULTS: Record<string, PublishedResult> = {
  // NU7.1 poll: the organizers' post of the coinholder result in the forum's results topic (1 Dec 2026). It gives the
  // leading answer of each question in whole ZEC; the other answers are not in the post. Order: Support, Oppose, Abstain.
  '290ce255ee4c4d63457a55b3e72e07c579e44b6e578438a01c3eaad5c158991e': {
    href: 'https://forum.zcashcommunity.com/t/nu7-1-polling-results/59819/4',
    questions: {
      1: [2_123_265, null, null],
      2: [2_284_372, null, null],
      3: [null, 2_271_281, null],
      4: [null, 2_247_707, null],
      5: [2_267_820, null, null],
    },
  },
};
