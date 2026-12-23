import { pollId } from '@/lib/shielded-preview/governance-polls';
import { getPollTurnout } from '@/lib/shielded-preview/poll-turnout/provider';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  if (process.env.SHIELDED_LABS_PREVIEW !== '1') return new Response('Not found', { status: 404 });
  const poll = pollId(new URL(request.url).searchParams.get('poll') ?? 'nu7-1');
  if (!poll) return new Response('Poll not found', { status: 404 });
  return Response.json(await getPollTurnout(poll), {
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
