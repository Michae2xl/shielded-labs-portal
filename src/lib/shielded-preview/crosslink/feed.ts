import { RELEASES } from '../crosslink-guide/guide';
import { history } from '../crosslink-guide/history';
import { earlierSetupVideos, milestoneVideos, workshops } from '../crosslink-guide/workshops';
import { editorialCatalog, editorialHref } from '../editorial/library';
import { crosslinkRoadmap } from './roadmap';

export const feedKinds = ['Post', 'Video', 'Release', 'Milestone'] as const;
export type FeedKind = typeof feedKinds[number];
export type FeedItem = { id: string; date: string; kind: FeedKind; title: string; href: string };

const releaseNotes = `${RELEASES}/tag/`;
/** The guide's timeline writes a release day as "13 Oct 2026". */
const isoDay = (value: string) => {
  const time = Date.parse(`${value} UTC`);
  if (Number.isNaN(time)) throw new Error(`Not a day: ${value}`);
  return new Date(time).toISOString().slice(0, 10);
};

/**
 * Everything dated the portal holds about Crosslink, in one list, newest first. Nothing is typed here:
 * posts come from the imported catalog, videos from the workshop records, releases from the guide's
 * timeline entries that cite release notes, and milestones from crosslink/roadmap.json.
 */
export function crosslinkFeed(): FeedItem[] {
  const roadmap = editorialCatalog.find(entry => entry.id === crosslinkRoadmap.documentId);
  const posts: FeedItem[] = editorialCatalog.filter(entry => entry.view === 'blog' && entry.projects.includes('crosslink'))
    .map(entry => ({ id: `post:${entry.id}`, date: entry.publishedAt.slice(0, 10), kind: 'Post', title: entry.title, href: editorialHref(entry) }));
  const videos: FeedItem[] = [
    ...workshops.map(item => ({ date: item.date, title: item.title, url: item.recording })),
    ...[...milestoneVideos, ...earlierSetupVideos].map(item => ({ date: item.published, title: item.title, url: item.url })),
  ].map(item => ({ id: `video:${item.url}`, date: item.date, kind: 'Video', title: item.title, href: item.url }));
  const releases: FeedItem[] = history.filter(event => event.source.startsWith(releaseNotes))
    .map(event => ({ id: `release:${event.source.slice(releaseNotes.length)}`, date: isoDay(event.date), kind: 'Release', title: event.title, href: event.source }));
  const milestones: FeedItem[] = crosslinkRoadmap.milestones
    .map(milestone => ({ id: `milestone:${milestone.anchor}`, date: milestone.date, kind: 'Milestone', title: `${milestone.step} · ${milestone.title}`, href: roadmap ? `${editorialHref(roadmap)}#${milestone.anchor}` : crosslinkRoadmap.source }));
  return [...releases, ...posts, ...videos, ...milestones].sort((a, b) => b.date.localeCompare(a.date));
}
