import { pollId } from '@/lib/shielded-preview/governance-polls';
import { readNu71Miners, readSaplingMiners } from '@/lib/shielded-preview/miner-poll/read';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (process.env.SHIELDED_LABS_PREVIEW !== '1') return new Response(null, { status: 404 });
  const poll = pollId(new URL(request.url).searchParams.get('poll') ?? 'nu7-1');
  if (!poll) return new Response(null, { status: 404 });
  try {
    const read = poll === 'sapling-pause' ? readSaplingMiners : readNu71Miners;
    return Response.json(await read(fetch), {
      headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60' },
    });
  } catch {
    return Response.json({ error: 'Miner tally unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
