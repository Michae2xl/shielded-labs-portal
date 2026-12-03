import { RELEASES } from '../crosslink-guide/guide';
import { instructionsTag, releaseDate, releaseTag, sourcesChecked } from '../crosslink-guide/history';
import { workshopsChecked } from '../crosslink-guide/workshops';
import { editorialCatalog, editorialHref } from '../editorial/library';
import { projectHref } from '../project-navigation';
import { projectZips } from '../project-summary';
import { debates } from '../transparency/debates';
import { bundledZips } from '../zips/library';
import { crosslinkFeed, type FeedItem } from './feed';
import { crosslinkRoadmap } from './roadmap';

/** Who may see an item. Every item of this first version comes from a published record, so each one is `public`. */
export type RoomMark = 'public' | 'internal' | 'draft';
/** A block with no source yet: what is missing, and the record it is waiting for. */
export type RoomGap = { missing: string; from: string };
export type RoomTile = { id: 'release' | 'next' | 'questions'; label: string; value: string | null; detail: string | null; href: string | null; gap: RoomGap | null };
export type RoomEntry = FeedItem & { mark: RoomMark };
export type RoomPeriod = { id: string; label: string; technical: RoomEntry[]; comms: RoomEntry[] };
export type RoomTimeline = { upcoming: { technical: RoomGap; comms: RoomGap }; periods: RoomPeriod[] };
export type RoomAttention = { id: 'instructions' | 'guide' | 'debate' | 'zips' | 'sources' | 'workshops'; text: string; href: string; mark: RoomMark };
export type RoomStage = { id: 'draft' | 'review' | 'scheduled' | 'published'; label: string; total: number | null; latest: RoomEntry[]; gap: RoomGap | null };
export type RoomVoice = { side: string; text: string; author: string; date: string; url: string };
export type RoomDebate = { total: number; sides: { label: string; total: number }[]; latest: RoomVoice[]; checkedOn: string; href: string };
export type RoomDoc = { id: string; title: string; kind: string; where: string; source: string; href: string; reviewed: string | null; owner: string | null; mark: RoomMark };

/** A record counts as due for another look once its last check is older than this. */
export const STALE_DAYS = 14;
const DAY = 86_400_000;
const PROJECT = 'crosslink';

/** A portal address as a link from a page outside the portal's own frame. */
export const portalLink = (href: string) => href.startsWith('?') ? `/${href}` : href;
export const roomDay = (value: string) => new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const isoDay = (value: string) => {
  const time = Date.parse(/^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : `${value} UTC`);
  if (Number.isNaN(time)) throw new Error(`Not a day: ${value}`);
  return new Date(time).toISOString().slice(0, 10);
};
const daysSince = (day: string, today: string) => Math.floor((Date.parse(isoDay(today)) - Date.parse(isoDay(day))) / DAY);
const host = (url: string) => new URL(url).hostname.replace(/^www\./, '');
const debate = () => {
  const found = debates.find(item => item.id === PROJECT);
  if (!found) throw new Error('The Crosslink room needs the debate record');
  return found;
};
const entry = (item: FeedItem): RoomEntry => ({ ...item, href: portalLink(item.href), mark: 'public' });

/** The release tag in the portal's own data answer; null when the answer carries none, so the page keeps the tag it has. */
export function releaseTagOf(raw: unknown): string | null {
  const tag = (raw as { crosslinkRelease?: { tag?: unknown } } | null)?.crosslinkRelease?.tag;
  return typeof tag === 'string' && /^v\d+(\.\d+)*$/.test(tag) ? tag : null;
}

/** The three status tiles read from records; the fourth, the live feature net, is read by the page itself. */
export function roomTiles(release?: string): RoomTile[] {
  const tag = release ?? releaseTag;
  const roadmap = editorialCatalog.find(item => item.id === crosslinkRoadmap.documentId);
  return [
    { id: 'release', label: 'Current release', value: tag, detail: tag === releaseTag ? `Released ${releaseDate}` : 'The latest release GitHub reports', href: `${RELEASES}/tag/${tag}`, gap: null },
    {
      id: 'next', label: 'Next milestone', value: null,
      detail: `Published target window for productionization: ${crosslinkRoadmap.window.label}`,
      href: roadmap ? portalLink(`${editorialHref(roadmap)}#${crosslinkRoadmap.window.anchor}`) : crosslinkRoadmap.source,
      gap: { missing: 'No upcoming milestone on record', from: 'The engineering roadmap' },
    },
    { id: 'questions', label: 'Design questions blocking engineers', value: null, detail: null, href: null, gap: { missing: 'No open design question on record', from: 'Tickets of the Crosslink repository' } },
  ];
}

const quarter = (date: string) => ({ id: `${date.slice(0, 4)}-Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`, label: `Q${Math.ceil(Number(date.slice(5, 7)) / 3)} ${date.slice(0, 4)}` });
const technicalKinds: FeedItem['kind'][] = ['Milestone', 'Release'];

/**
 * The two tracks on one time axis: a row per quarter, newest first, with what engineering shipped beside what
 * was published about it. Both tracks are past records; what comes next has no source yet and says so.
 */
export function roomTimeline(feed: FeedItem[] = crosslinkFeed()): RoomTimeline {
  const periods = feed.reduce<RoomPeriod[]>((rows, item) => {
    const { id, label } = quarter(item.date);
    const row = rows.find(period => period.id === id) ?? { id, label, technical: [], comms: [] };
    const track = technicalKinds.includes(item.kind) ? 'technical' : 'comms';
    return [...rows.filter(period => period.id !== id), { ...row, [track]: [...row[track], entry(item)] }];
  }, []).sort((a, b) => b.id.localeCompare(a.id));
  return {
    upcoming: {
      technical: { missing: 'No upcoming technical milestone on record', from: 'The engineering roadmap' },
      comms: { missing: 'No planned communication on record', from: 'The communications plan' },
    },
    periods,
  };
}

/**
 * What is waiting for someone, as far as the published records can tell: a guide behind the release it describes,
 * and checks older than STALE_DAYS. `today` is a day such as 2026-12-02.
 */
export function roomAttention(today: string, release?: string): RoomAttention[] {
  const tag = release ?? releaseTag;
  const participate = portalLink(projectHref(PROJECT, 'participate'));
  const zips = projectZips({ id: PROJECT });
  const due = (id: RoomAttention['id'], what: string, checked: string, href: string): RoomAttention[] => {
    const days = daysSince(checked, today);
    return days > STALE_DAYS ? [{ id, text: `${what} last checked on ${roomDay(isoDay(checked))}, ${days} days ago`, href, mark: 'public' }] : [];
  };
  return [
    ...(tag !== releaseTag ? [{ id: 'guide' as const, text: `The test guide was reviewed against ${releaseTag}; GitHub reports ${tag}`, href: participate, mark: 'public' as const }] : []),
    ...(instructionsTag !== tag ? [{ id: 'instructions' as const, text: `Step-by-step instructions were last published with ${instructionsTag}; the current release is ${tag}`, href: participate, mark: 'public' as const }] : []),
    ...due('debate', 'Debate sources', debate().verifiedOn, portalLink(projectHref(PROJECT, 'debate'))),
    ...(zips ? due('zips', 'ZIP index', zips.syncedAt, portalLink(`${projectHref(PROJECT)}#project-zips`)) : []),
    ...due('sources', 'Test guide links', sourcesChecked, participate),
    ...due('workshops', 'Workshop recordings', workshopsChecked, participate),
  ];
}
/** The kinds of waiting item the room is meant to hold and cannot read yet. */
export const attentionGaps: RoomGap[] = [
  { missing: 'Design questions blocking engineers', from: 'Tickets of the Crosslink repository' },
  { missing: 'Documents waiting for review', from: 'The index of documents, with owners' },
  { missing: 'Drafts waiting for approval', from: 'Where drafts are kept' },
  { missing: 'New objections in the forum', from: 'A record of the last visit to the debate' },
];

/** The communications pipeline: only what is already published has a record. */
export function roomComms(feed: FeedItem[] = crosslinkFeed()): RoomStage[] {
  const published = feed.filter(item => !technicalKinds.includes(item.kind)).map(entry);
  const gap: RoomGap = { missing: 'Nothing on record', from: 'Where drafts are kept' };
  return [
    { id: 'draft', label: 'Draft', total: null, latest: [], gap },
    { id: 'review', label: 'Review', total: null, latest: [], gap },
    { id: 'scheduled', label: 'Scheduled', total: null, latest: [], gap },
    { id: 'published', label: 'Published', total: published.length, latest: published.slice(0, 4), gap: null },
  ];
}

/** The debate in short: how many arguments each position holds and the newest ones, from the same record as the Debate tab. */
export function roomDebate(): RoomDebate {
  const record = debate();
  const voices = record.sides.flatMap(side => side.points.map(point => ({ side: side.short, text: point.text, author: point.author, date: point.date, url: point.url })));
  return {
    total: voices.length,
    sides: record.sides.map(side => ({ label: side.short, total: side.points.length })),
    latest: [...voices].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4),
    checkedOn: record.verifiedOn,
    href: portalLink(projectHref(PROJECT, 'debate')),
  };
}

/** The published documents the portal already imports. Owners are not recorded anywhere yet, so none is named. */
export function roomDocs(): RoomDoc[] {
  const zips = projectZips({ id: PROJECT });
  const imported: RoomDoc[] = editorialCatalog.filter(item => item.view === 'resources' && item.projects.includes(PROJECT) && /^https?:/.test(item.source))
    .map(item => ({ id: item.id, title: item.title, kind: item.category, where: host(item.source), source: item.source, href: portalLink(editorialHref(item)), reviewed: item.observedAt ? item.observedAt.slice(0, 10) : null, owner: null, mark: 'public' }));
  const drafts: RoomDoc[] = (zips?.rows ?? []).map(row => {
    const pull = bundledZips.entries.find(item => item.id === row.id)?.pull?.number;
    const href = portalLink(row.href);
    return { id: row.id, title: `${row.label} · ${row.title}`, kind: `ZIP · ${row.status}`, where: pull ? `zcash/zips pull request ${pull}` : 'zcash/zips', source: pull ? `https://github.com/zcash/zips/pull/${pull}` : href, href, reviewed: zips ? zips.syncedAt.slice(0, 10) : null, owner: null, mark: 'public' };
  });
  return [...imported, ...drafts];
}
export const docsGap: RoomGap = { missing: 'Internal documents and the owner of each document', from: 'A list of documents, with owners' };
