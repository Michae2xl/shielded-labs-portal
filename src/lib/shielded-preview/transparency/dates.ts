import { crosslinkRoadmap } from '../crosslink/roadmap';
import type { Debate } from './debates';

/** A row is either a day (`date`) or a period the source gives in words (`when`). */
export type DebateDate = { date: string | null; when: string | null; text: string };
export type DebateDates = { summary: string; source: string; rows: DebateDate[] };

/**
 * The published dates behind a debated topic, so the governance portal shows them beside the arguments.
 * Only Crosslink has a dated roadmap; its rows come from crosslink/roadmap.json, the file the project page reads.
 */
export function debateDates(debate: Pick<Debate, 'id'>): DebateDates | null {
  if (debate.id !== 'crosslink') return null;
  const { milestones, window, source } = crosslinkRoadmap;
  return {
    summary: `${milestones.length} completed milestones · published window ${window.label}`,
    source,
    rows: [
      ...milestones.map(milestone => ({ date: milestone.date, when: null, text: `${milestone.step} · ${milestone.title}` })),
      { date: null, when: window.label, text: 'Productionization Phase, published window' },
    ],
  };
}
