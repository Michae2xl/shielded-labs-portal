import { z } from 'zod';

const stats = z.object({
  data: z.object({
    best_block_height: z.number().int().positive(),
    best_block_time: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
  }),
});

// ZecBlock /v1 returns heights and unix-second timestamps as decimal strings.
const zecblockBlocks = z.object({
  data: z.array(z.object({
    height: z.string().regex(/^[1-9]\d*$/),
    timestamp: z.string().regex(/^[1-9]\d*$/),
  })).min(1),
});

type Tip = { height: number; time: string };

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    next: { revalidate: 30 }, signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('Chain tip unavailable');
  return response.json();
}

async function blockchairTip(): Promise<Tip> {
  const { best_block_height, best_block_time } = stats.parse(await getJson('https://api.blockchair.com/zcash/stats')).data;
  return { height: best_block_height, time: new Date(best_block_time.replace(' ', 'T') + 'Z').toISOString() };
}

// Keyless fallback when Blockchair fails or rate-limits.
async function zecblockTip(): Promise<Tip> {
  const [block] = zecblockBlocks.parse(await getJson('https://api.zecblock.com/v1/blocks?limit=1')).data;
  return { height: Number(block.height), time: new Date(Number(block.timestamp) * 1000).toISOString() };
}

export async function GET() {
  if (process.env.SHIELDED_LABS_PREVIEW !== '1') return new Response(null, { status: 404 });
  try {
    const tip = await blockchairTip().catch(zecblockTip);
    return Response.json(tip, { headers: { 'Cache-Control': 'public, max-age=15' } });
  } catch {
    return Response.json({ error: 'Chain tip unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
