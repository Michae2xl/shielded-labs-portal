import roadmap from './roadmap.json';

/** A completed prototype milestone: `title` and `anchor` as the roadmap page publishes it, `name` and `detail` as the portal summarises it. */
export type CrosslinkMilestone = { step: string; date: string; title: string; anchor: string; name: string; detail: string };
export type CrosslinkRoadmap = {
  /** The roadmap page every milestone and the target window cite, and its imported copy. */
  source: string; documentId: string;
  /** The published productionization window: a target, in the source's own words. */
  window: { label: string; anchor: string };
  /** Oldest first. */
  milestones: CrosslinkMilestone[];
};

/**
 * The one place that holds Crosslink's milestones and target window. The Milestones page (content.ts),
 * the project page (project-publications.ts) and the data shared with other sites (shared.ts) all read it.
 */
export const crosslinkRoadmap: CrosslinkRoadmap = roadmap;
