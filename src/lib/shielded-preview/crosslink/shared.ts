import { REPOSITORY, RELEASES } from '../crosslink-guide/guide';
import { instructionsNotes, instructionsTag, releaseTag } from '../crosslink-guide/history';
import catalog from '../editorial/catalog.json';
import { faqTopics } from '../editorial/faq';
import { simulators } from '../editorial/simulators';
import zips from '../zips/index.json';
import { crosslinkRoadmap } from './roadmap';

const FAQ = 'crosslink-faq';
const ZIP_DRAFTS = 'pr-1216-';
const REPOSITORIES = ['crosslink_monolith', 'crosslink_book'];

export type SharedResource = { id: string; kind: string; title: string; href: string; publishedAt?: string };
export type CrosslinkShared = {
  /** Raised when a field changes meaning, so a reader can refuse a file it does not understand. */
  schema: 1;
  roadmap: { source: string; window: string; milestones: { step: string; date: string; title: string; name: string; detail: string }[] };
  /** The questions of the official FAQ, in the portal's topics; the answers stay on the source page. */
  faq: { source: string; updatedAt: string; topics: { id: string; label: string; questions: { id: string; question: string }[] }[] };
  /** `reviewed` is the release the guide was checked against; `instructions` the last one whose notes carry the walkthrough. */
  release: { reviewed: string; instructions: string; instructionsNotes: string; releases: string };
  resources: SharedResource[];
};

function entry(id: string) {
  const found = catalog.find(item => item.id === id);
  if (!found) throw new Error(`No catalog entry for ${id}`);
  return found;
}

/**
 * What the portal publishes about Crosslink, for another site to show without retyping it. Every link is a
 * public source address, never a portal page. `shared.json` is this value written to a file (shared.test.ts).
 */
export function crosslinkShared(): CrosslinkShared {
  const faq = entry(FAQ);
  const question = (id: string) => {
    const heading = faq.headings.find(item => item.id === id);
    if (!heading) throw new Error(`No FAQ question ${id}`);
    return { id, question: heading.title };
  };
  const pages: SharedResource[] = catalog.filter(item => item.projects.includes('crosslink'))
    .map(item => ({ id: item.id, kind: item.category, title: item.title, href: item.source, publishedAt: item.publishedAt.slice(0, 10) }));
  const models: SharedResource[] = simulators.filter(item => item.project === 'crosslink')
    .map(item => ({ id: item.id, kind: 'Simulator', title: item.model, href: item.source }));
  const drafts: SharedResource[] = zips.filter(item => item.id.startsWith(ZIP_DRAFTS))
    // The pull request, not a pinned revision: the link stays good while the drafts change.
    .map(item => ({ id: item.id, kind: 'ZIP draft', title: item.title, href: item.official }));
  const repositories: SharedResource[] = REPOSITORIES
    .map(name => ({ id: name, kind: 'Repository', title: name, href: REPOSITORY.replace(/[^/]+$/, name) }));
  return {
    schema: 1,
    roadmap: {
      source: crosslinkRoadmap.source,
      window: crosslinkRoadmap.window.label,
      milestones: crosslinkRoadmap.milestones.map(({ step, date, title, name, detail }) => ({ step, date, title, name, detail })),
    },
    faq: {
      source: faq.source,
      updatedAt: faq.updatedAt,
      topics: (faqTopics[FAQ] ?? []).map(topic => ({ id: topic.id, label: topic.label, questions: topic.questions.map(question) })),
    },
    release: { reviewed: releaseTag, instructions: instructionsTag, instructionsNotes, releases: RELEASES },
    resources: [...pages, ...models, ...drafts, ...repositories],
  };
}
