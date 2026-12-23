import 'server-only';
import { z } from 'zod';
import { SAPLING_COINHOLDERS } from '../governance-polls';
import { CAST_EVENTS, parseCastPage, parseStatus, statusUrl, txSearchUrl, type CastCount } from './vote-chain';

export type GetJson = (url: string, limits: { timeout: number; maxBytes: number }) => Promise<unknown>;

const PAGE_SIZE = 16;
// Each run reads a few pages and keeps its place, so a long backlog is worked through over several runs.
const PAGE_LIMIT = 6;
// A page of casts is about 1.5 MB and the archive node has taken over 30 s to send one.
const PAGE_TIMEOUT = 60_000;
const archive = z.object({ result: z.object({
  node_info: z.object({ network: z.literal('zvote-1'), other: z.object({ tx_index: z.literal('on') }) }),
  sync_info: z.object({ catching_up: z.literal(false), earliest_block_height: z.literal('1') }),
}) });

// Count of all three indexed event types from genesis through this block, across every page: the full recount
// through block 11,517,175, carried forward by this scanner on 27 Nov and again on 30 Nov 2026.
// This aggregate lets new server instances replay only the subsequent blocks.
const NU71_CHECKPOINT = {
  round: '290ce255ee4c4d63457a55b3e72e07c579e44b6e578438a01c3eaad5c158991e',
  time: Date.parse('2026-11-30T13:42:20.531Z'),
  count: { height: 11756426, questions: { 1: 3845, 2: 3845, 3: 3847, 4: 3847, 5: 3856 } } satisfies CastCount,
};
// First complete Sapling scan across all three zvote-1 event indexes. Two successful
// delegate_and_cast_vote_batch transactions each committed to the single question.
const SAPLING_CHECKPOINT = {
  round: SAPLING_COINHOLDERS.round,
  time: Date.parse('2026-12-23T21:39:46.455Z'),
  count: { height: 13185977, questions: { 1: 2 } } satisfies CastCount,
};
export function castCheckpoint(round: string, now: number) {
  return [NU71_CHECKPOINT, SAPLING_CHECKPOINT].find(checkpoint => checkpoint.round === round && now >= checkpoint.time) ?? null;
}

function startWindow(tip: { height: number; time: number }) {
  return {
    tip,
    streams: CAST_EVENTS.map((event) => ({
      event, page: 1, total: null as number | null, complete: false, seen: new Set<string>(), counts: new Map<number, number>(),
    })),
  };
}

/** Publish only after all three event indexes have been read through the same finalized block. */
export function createVoteChainScanner(round: string, ids: number[], getJson: GetJson, now: () => number) {
  const seed = castCheckpoint(round, now());
  let previous: CastCount = seed?.count ?? { height: 0, questions: Object.fromEntries(ids.map((id) => [id, 0])) };
  let window: ReturnType<typeof startWindow> | null = null;

  async function advance(stream: ReturnType<typeof startWindow>['streams'][number], tip: number) {
    for (let i = 0; i < PAGE_LIMIT && !stream.complete; i++) {
      const url = txSearchUrl(stream.event, round, previous.height, tip, stream.page, PAGE_SIZE);
      const page = parseCastPage(await getJson(url, { timeout: PAGE_TIMEOUT, maxBytes: 5_000_000 }), stream.event, round);
      const expected = Math.min(PAGE_SIZE, page.total - stream.seen.size);
      if (page.txs !== expected || (stream.total !== null && page.total !== stream.total) ||
          new Set(page.hashes).size !== page.txs || page.hashes.some((hash) => stream.seen.has(hash))) {
        throw new Error('Incomplete or repeated cast page');
      }
      const additions = new Map<number, number>();
      for (const cast of page.casts) {
        if (cast.height <= previous.height || cast.height > tip || !cast.questions?.length || cast.questions.some((id) => !ids.includes(id))) {
          throw new Error('Cannot attribute all cast commitments');
        }
        for (const id of cast.questions) additions.set(id, (additions.get(id) ?? 0) + 1);
      }
      for (const [id, count] of additions) stream.counts.set(id, (stream.counts.get(id) ?? 0) + count);
      for (const hash of page.hashes) stream.seen.add(hash);
      stream.total = page.total;
      stream.page++;
      stream.complete = stream.seen.size === page.total;
    }
  }

  return async () => {
    if (!window) {
      const raw = await getJson(statusUrl(), { timeout: 12_000, maxBytes: 200_000 });
      archive.parse(raw);
      const tip = parseStatus(raw);
      if (tip.height < previous.height) throw new Error('Archive is behind the last reading');
      window = startWindow(tip);
    }
    const { tip, streams } = window;
    const attempts = await Promise.allSettled(streams.map((s) => advance(s, tip.height)));
    if (attempts.some((a) => a.status === 'rejected') || streams.some((s) => !s.complete)) throw new Error('Cast count pending');
    const questions = { ...previous.questions };
    for (const stream of streams) for (const [id, count] of stream.counts) questions[id] += count;
    previous = { height: tip.height, questions };
    window = null;
    return { data: previous, observedAt: tip.time };
  };
}
