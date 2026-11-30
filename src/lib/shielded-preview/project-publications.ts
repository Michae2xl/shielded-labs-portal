import type { Project } from './content';
import { crosslinkRoadmap } from './crosslink/roadmap';
import publications from './project-publications.json';

export type PublicationReference = {
  source: string;
  documentId?: string;
  anchor?: string;
  publishedAt?: string;
};
export type PublicationExcerpt = PublicationReference & {
  text: string | null;
  detail?: string;
  ellipsisStart?: boolean;
  ellipsisEnd?: boolean;
  window?: string;
  steps?: string[];
};
export type PublicationRecord = PublicationReference & {
  title: string;
  href?: string;
  date?: string;
  dateLabel?: 'Completed' | 'Published';
};
export type ProjectPublication = {
  presentation: PublicationExcerpt & { text: string };
  badge?: PublicationExcerpt & { text: string };
  progress: PublicationExcerpt & { text: string };
  next: PublicationExcerpt;
  recordsHeading: string;
  records: PublicationRecord[];
  summaryReferences?: boolean;
};

// Exact source wording, including the source's own uncertainty and target language.
// A null next-step text is absence in the cited reference, not a project cancellation.
type StoredPublication = Omit<ProjectPublication, 'records'> & { records?: PublicationRecord[] };
const stored = publications.projects as Record<Project['id'], StoredPublication>;
// Crosslink's completed milestones and target window live in crosslink/roadmap.json, which the Milestones
// page and the data shared with other sites also read. Newest first, as the other projects list theirs.
const crosslink: ProjectPublication = {
  ...stored.crosslink,
  next: { ...stored.crosslink.next, window: crosslinkRoadmap.window.label },
  records: [...crosslinkRoadmap.milestones].reverse().map(milestone => ({ source: crosslinkRoadmap.source, documentId: crosslinkRoadmap.documentId, anchor: milestone.anchor, title: milestone.title, date: milestone.date, dateLabel: 'Completed' })),
};
export const projectPublications = { ...stored, crosslink } as Record<Project['id'], ProjectPublication>;
export const projectCopyReviewedAt = publications.reviewedAt;

export function publicationQuote(excerpt: PublicationExcerpt): string | null {
  return excerpt.text === null ? null : `${excerpt.ellipsisStart ? '…' : ''}${excerpt.text}${excerpt.ellipsisEnd ? '…' : ''}`;
}
