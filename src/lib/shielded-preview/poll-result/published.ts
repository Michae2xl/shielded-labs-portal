import type { PublishedResult } from './verify';

/**
 * The organizers' own posted result, by round id: ZEC per answer, in the order of the answers. Entered by hand
 * from their post once it exists; until then the panel says it is awaited.
 */
export const PUBLISHED_RESULTS: Record<string, PublishedResult> = {};
